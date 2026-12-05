import type { Context } from '@netlify/functions';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  normalizeNamaWarung,
  requireSession,
  signSessionToken,
  toNamaWarungKey,
} from './_lib/auth';
import { getFirestoreDb } from './_lib/firebase';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http';
import {
  parseJsonBody,
  pelangganUpsertPayloadSchema,
  syncPushSchema,
  toWarungProfile,
  transaksiUpsertPayloadSchema,
  warungUpsertPayloadSchema,
  type CloudPelanggan,
  type CloudTransaksi,
  type CloudTransaksiItem,
  type WarungDoc,
} from './_lib/validation';

function mapDocToCloudPelanggan(
  docId: string,
  idWarung: string,
  raw: Record<string, unknown>,
): CloudPelanggan {
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : '';
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt;

  return {
    idPelanggan: typeof raw.idPelanggan === 'string' && raw.idPelanggan ? raw.idPelanggan : docId,
    idWarung,
    nama: typeof raw.nama === 'string' ? raw.nama : '',
    catatan: typeof raw.catatan === 'string' ? raw.catatan : '',
    totalUtang: typeof raw.totalUtang === 'number' ? raw.totalUtang : 0,
    totalBayar: typeof raw.totalBayar === 'number' ? raw.totalBayar : 0,
    sisaUtang: typeof raw.sisaUtang === 'number' ? raw.sisaUtang : 0,
    status: raw.status === 'belum_lunas' ? 'belum_lunas' : 'lunas',
    lastDate: typeof raw.lastDate === 'string' ? raw.lastDate : updatedAt,
    createdAt,
    updatedAt,
  };
}

function sanitizeCloudTransaksiItems(rawItems: unknown): CloudTransaksiItem[] | undefined {
  if (!Array.isArray(rawItems)) return undefined;
  const cleaned: CloudTransaksiItem[] = [];
  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const candidate = entry as Record<string, unknown>;
    const nama = typeof candidate.nama === 'string' ? candidate.nama.trim().slice(0, 120) : '';
    const qty = typeof candidate.qty === 'number' && Number.isInteger(candidate.qty) ? candidate.qty : 0;
    const harga = typeof candidate.harga === 'number' && Number.isFinite(candidate.harga) ? candidate.harga : 0;
    if (!nama || qty < 1 || qty > 9999 || harga <= 0) continue;
    cleaned.push({ nama, qty, harga });
    if (cleaned.length >= 100) break;
  }
  return cleaned.length > 0 ? cleaned : undefined;
}

function mapDocToCloudTransaksi(
  docId: string,
  idWarung: string,
  raw: Record<string, unknown>,
): CloudTransaksi {
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : '';
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt;
  const items = sanitizeCloudTransaksiItems(raw.items);

  return {
    idTransaksi: typeof raw.idTransaksi === 'string' && raw.idTransaksi ? raw.idTransaksi : docId,
    idPelanggan: typeof raw.idPelanggan === 'string' ? raw.idPelanggan : '',
    idWarung,
    tipe: raw.tipe === 'bayar' ? 'bayar' : 'utang',
    nominal: typeof raw.nominal === 'number' ? raw.nominal : 0,
    catatanBarang: typeof raw.catatanBarang === 'string' ? raw.catatanBarang : '',
    ...(items ? { items } : {}),
    tanggal: typeof raw.tanggal === 'string' ? raw.tanggal : createdAt,
    createdAt,
    updatedAt,
  };
}

/**
 * GET /api/sync — Pull data awal pelanggan & transaksi milik warung.
 * POST /api/sync — Sinkronisasi idempoten antrean offline ke Cloud Firestore.
 */
export default async function handler(req: Request, _context: Context): Promise<Response> {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return methodNotAllowedResponse(['GET', 'POST']);
  }

  const session = await requireSession(req);
  if (!session) {
    return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
  }

  try {
    const db = getFirestoreDb();
    const warungRef = db.collection('warung').doc(session.idWarung);
    const warungDoc = await warungRef.get();

    if (!warungDoc.exists) {
      return jsonWithCookie(
        { error: 'Akun warung tidak ditemukan. Silakan masuk kembali.' },
        buildClearSessionCookie(req),
        401,
      );
    }

    const warungData = warungDoc.data() as Partial<WarungDoc>;

    if (req.method === 'GET') {
      const [pelangganSnap, transaksiSnap] = await Promise.all([
        warungRef.collection('pelanggan').get(),
        warungRef.collection('transaksi').get(),
      ]);

      const pelanggan = pelangganSnap.docs.map((doc) =>
        mapDocToCloudPelanggan(doc.id, session.idWarung, doc.data() as Record<string, unknown>),
      );
      const transaksi = transaksiSnap.docs.map((doc) =>
        mapDocToCloudTransaksi(doc.id, session.idWarung, doc.data() as Record<string, unknown>),
      );

      return jsonResponse(
        {
          warung: toWarungProfile(warungDoc.id, warungData),
          pelanggan,
          transaksi,
          syncedAt: new Date().toISOString(),
        },
        { status: 200 },
      );
    }

    const parsed = await parseJsonBody(req, syncPushSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    const syncedIds: number[] = [];
    const failedIds: number[] = [];
    let currentNamaWarungKey = warungData.namaWarungKey ?? '';
    let updatedNamaWarung: string | null = null;

    type BatchWriteOp =
      | {
          kind: 'set';
          queueId?: number;
          ref: FirebaseFirestore.DocumentReference;
          data: CloudPelanggan | CloudTransaksi;
          merge?: boolean;
        }
      | {
          kind: 'delete';
          queueId?: number;
          ref: FirebaseFirestore.DocumentReference;
        };

    const pendingBatchOps: BatchWriteOp[] = [];
    const FIRESTORE_BATCH_LIMIT = 450;

    const flushBatchOps = async () => {
      if (pendingBatchOps.length === 0) return;
      const opsToCommit = pendingBatchOps.splice(0, pendingBatchOps.length);
      try {
        const batch = db.batch();
        for (const op of opsToCommit) {
          if (op.kind === 'delete') {
            batch.delete(op.ref);
          } else if (op.merge === false) {
            batch.set(op.ref, op.data);
          } else {
            batch.set(op.ref, op.data, { merge: true });
          }
        }
        await batch.commit();
        for (const op of opsToCommit) {
          if (op.queueId !== undefined) {
            syncedIds.push(op.queueId);
          }
        }
      } catch (batchError) {
        console.error('[kasbonin-api] Sync batch commit error:', batchError);
        for (const op of opsToCommit) {
          if (op.queueId !== undefined) {
            failedIds.push(op.queueId);
          }
        }
      }
    };

    for (const item of parsed.data.items) {
      if (item.entityType === 'pelanggan') {
        const pelangganDocRef = warungRef.collection('pelanggan').doc(item.entityId);
        if (item.action === 'delete') {
          pendingBatchOps.push({
            kind: 'delete',
            queueId: item.id,
            ref: pelangganDocRef,
          });
        } else {
          const payloadResult = pelangganUpsertPayloadSchema.safeParse(item.payload);
          if (payloadResult.success) {
            const cloudRecord: CloudPelanggan = {
              ...payloadResult.data,
              idPelanggan: item.entityId,
              idWarung: session.idWarung,
            };
            pendingBatchOps.push({
              kind: 'set',
              queueId: item.id,
              ref: pelangganDocRef,
              data: cloudRecord,
            });
          } else if (item.id !== undefined) {
            failedIds.push(item.id);
          }
        }
      } else if (item.entityType === 'transaksi') {
        const transaksiDocRef = warungRef.collection('transaksi').doc(item.entityId);
        if (item.action === 'delete') {
          pendingBatchOps.push({
            kind: 'delete',
            queueId: item.id,
            ref: transaksiDocRef,
          });
        } else {
          const payloadResult = transaksiUpsertPayloadSchema.safeParse(item.payload);
          if (payloadResult.success) {
            const { items: rawItems, ...restPayload } = payloadResult.data;
            const cleanItems =
              rawItems && rawItems.length > 0 ? rawItems : undefined;
            const cloudRecord: CloudTransaksi = {
              ...restPayload,
              ...(cleanItems ? { items: cleanItems } : {}),
              idTransaksi: item.entityId,
              idWarung: session.idWarung,
            };
            pendingBatchOps.push({
              kind: 'set',
              queueId: item.id,
              ref: transaksiDocRef,
              data: cloudRecord,
              merge: false,
            });
          } else if (item.id !== undefined) {
            failedIds.push(item.id);
          }
        }
      } else if (item.entityType === 'warung') {
        await flushBatchOps();
        let itemSuccess = false;
        try {
          if (item.action === 'upsert' && item.entityId === session.idWarung) {
            const payloadResult = warungUpsertPayloadSchema.safeParse(item.payload);
            if (payloadResult.success) {
              const nextNama = normalizeNamaWarung(payloadResult.data.namaWarung);
              const nextKey = toNamaWarungKey(nextNama);

              let hasConflict = false;
              if (nextKey !== currentNamaWarungKey) {
                const duplicate = await db
                  .collection('warung')
                  .where('namaWarungKey', '==', nextKey)
                  .limit(1)
                  .get();
                hasConflict = duplicate.docs.some((doc) => doc.id !== session.idWarung);
              }

              if (!hasConflict) {
                const updatedAt = payloadResult.data.updatedAt ?? new Date().toISOString();
                await warungRef.update({
                  namaWarung: nextNama,
                  namaWarungKey: nextKey,
                  updatedAt,
                });
                currentNamaWarungKey = nextKey;
                updatedNamaWarung = nextNama;
                itemSuccess = true;
              }
            }
          }
        } catch (itemError) {
          console.error('[kasbonin-api] Sync warung item error:', {
            entityId: item.entityId,
            error: itemError,
          });
        }

        if (item.id !== undefined) {
          if (itemSuccess) {
            syncedIds.push(item.id);
          } else {
            failedIds.push(item.id);
          }
        }
      }

      if (pendingBatchOps.length >= FIRESTORE_BATCH_LIMIT) {
        await flushBatchOps();
      }
    }

    await flushBatchOps();

    const responseBody = {
      syncedIds,
      ...(failedIds.length > 0 ? { failedIds } : {}),
      syncedAt: new Date().toISOString(),
    };

    if (updatedNamaWarung !== null) {
      const refreshedToken = await signSessionToken({
        idWarung: session.idWarung,
        namaWarung: updatedNamaWarung,
      });
      return jsonWithCookie(responseBody, buildSessionCookie(refreshedToken, req), 200);
    }

    return jsonResponse(responseBody, { status: 200 });
  } catch (error) {
    return handleUnexpectedError(error, 'Gagal menyinkronkan data warung.');
  }
}
