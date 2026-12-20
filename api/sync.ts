import type { Firestore } from 'firebase-admin/firestore';
import {
  WARUNG_SESSION_MAX_AGE_SECONDS,
  buildClearSessionCookie,
  buildSessionCookie,
  isSessionVersionValid,
  normalizeNamaWarung,
  requireSession,
  resolveSessionVersion,
  signWarungSessionToken,
  toNamaWarungKey,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonWithCookie,
  methodNotAllowedResponse,
  verifySameOriginMutation,
} from './_lib/http.js';
import {
  estimateDocumentBytes,
  getStorageQuotaConfig,
  normalizeQuotaOverride,
  normalizeWarungUsageStats,
  recalculateAndPersistWarungUsageStats,
  resolveEffectiveWarungQuota,
} from './_lib/storageQuota.js';
import { maybeNotifyAdminStorageWarning } from './_lib/telegram.js';
import {
  SYNC_MAX_JSON_BODY_BYTES,
  parseJsonBody,
  pelangganUpsertPayloadSchema,
  resolveAccountStatus,
  syncPushSchema,
  toWarungProfile,
  transaksiUpsertPayloadSchema,
  warungUpsertPayloadSchema,
  type CloudPelanggan,
  type CloudTransaksi,
  type CloudTransaksiItem,
  type DendaSkema,
  type SyncFailedItem,
  type WarungDoc,
  type WarungUsageStats,
} from './_lib/validation.js';

function sanitizeDendaSkema(value: unknown): DendaSkema | undefined {
  if (value === 'sekali' || value === 'harian' || value === 'bulanan') {
    return value;
  }
  return undefined;
}

function mapDocToCloudPelanggan(
  docId: string,
  idWarung: string,
  raw: Record<string, unknown>,
): CloudPelanggan {
  const createdAt = typeof raw.createdAt === 'string' ? raw.createdAt : '';
  const updatedAt = typeof raw.updatedAt === 'string' ? raw.updatedAt : createdAt;
  const dendaSkema = sanitizeDendaSkema(raw.dendaSkema);

  return {
    idPelanggan: typeof raw.idPelanggan === 'string' && raw.idPelanggan ? raw.idPelanggan : docId,
    idWarung,
    nama: typeof raw.nama === 'string' ? raw.nama : '',
    catatan: typeof raw.catatan === 'string' ? raw.catatan : '',
    ...(typeof raw.nomorWa === 'string' && raw.nomorWa ? { nomorWa: raw.nomorWa } : {}),
    ...(typeof raw.jatuhTempo === 'string' && raw.jatuhTempo ? { jatuhTempo: raw.jatuhTempo } : {}),
    ...(typeof raw.dendaNominal === 'number' && Number.isFinite(raw.dendaNominal)
      ? { dendaNominal: raw.dendaNominal }
      : {}),
    ...(dendaSkema ? { dendaSkema } : {}),
    ...(typeof raw.dendaKeterangan === 'string' && raw.dendaKeterangan
      ? { dendaKeterangan: raw.dendaKeterangan }
      : {}),
    ...(typeof raw.dendaDibebaskan === 'boolean' ? { dendaDibebaskan: raw.dendaDibebaskan } : {}),
    totalUtang: typeof raw.totalUtang === 'number' ? raw.totalUtang : 0,
    totalBayar: typeof raw.totalBayar === 'number' ? raw.totalBayar : 0,
    sisaUtang: typeof raw.sisaUtang === 'number' ? raw.sisaUtang : 0,
    status: raw.status === 'belum_lunas' ? 'belum_lunas' : 'lunas',
    lastDate: typeof raw.lastDate === 'string' ? raw.lastDate : updatedAt,
    ...(typeof raw.lastNote === 'string' && raw.lastNote ? { lastNote: raw.lastNote } : {}),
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
    ...(typeof raw.buktiBayarDataUrl === 'string' && raw.buktiBayarDataUrl
      ? { buktiBayarDataUrl: raw.buktiBayarDataUrl }
      : {}),
    ...(typeof raw.buktiBayarSizeBytes === 'number' && Number.isFinite(raw.buktiBayarSizeBytes)
      ? { buktiBayarSizeBytes: raw.buktiBayarSizeBytes }
      : {}),
    ...(typeof raw.isDenda === 'boolean' ? { isDenda: raw.isDenda } : {}),
    tanggal: typeof raw.tanggal === 'string' ? raw.tanggal : createdAt,
    createdAt,
    updatedAt,
  };
}

async function fetchDocsSelective(
  db: Firestore,
  refs: FirebaseFirestore.DocumentReference[],
): Promise<FirebaseFirestore.DocumentSnapshot[]> {
  if (refs.length === 0) {
    return [];
  }
  const dbWithGetAll = db as Firestore & {
    getAll?: (...docRefs: FirebaseFirestore.DocumentReference[]) => Promise<FirebaseFirestore.DocumentSnapshot[]>;
  };
  if (typeof dbWithGetAll.getAll === 'function') {
    return dbWithGetAll.getAll(...refs);
  }
  return Promise.all(refs.map((ref) => ref.get()));
}

/**
 * GET /api/sync — Pull data awal pelanggan & transaksi milik warung (+ perpanjang sliding session 7 hari).
 * POST /api/sync — Sinkronisasi idempoten antrean offline ke Cloud Firestore dengan penegakan kuota
 *   & pembaruan `usageStats` incremental (tanpa full-collection scan).
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'GET' && req.method !== 'POST') {
      return methodNotAllowedResponse(['GET', 'POST']);
    }

    const originError = verifySameOriginMutation(req);
    if (originError) {
      return originError;
    }

    const session = await requireSession(req);
    if (!session) {
      return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
    }

    if (session.role !== 'warung') {
      return errorResponse('Sesi Admin tidak dapat menggunakan endpoint sinkronisasi warung.', 403);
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

      if (!isSessionVersionValid(session, warungData)) {
        return jsonWithCookie(
          { error: 'Sesi sudah berakhir. Silakan masuk kembali.' },
          buildClearSessionCookie(req),
          401,
        );
      }

      const accountStatus = resolveAccountStatus(warungData);
      if (accountStatus === 'pending') {
        return jsonWithCookie(
          { error: 'Akun Anda masih menunggu konfirmasi Admin.', code: 'account_pending' },
          buildClearSessionCookie(req),
          403,
        );
      }

      if (accountStatus === 'disabled') {
        return jsonWithCookie(
          {
            error: 'Akun warung Anda sedang dinonaktifkan. Hubungi Admin Kasbonin.',
            code: 'account_disabled',
          },
          buildClearSessionCookie(req),
          403,
        );
      }

      const warungNomorWa =
        typeof warungData.nomorWa === 'string' ? warungData.nomorWa : session.nomorWa;
      const latestSessionVersion = resolveSessionVersion(warungData.sessionVersion);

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

        const refreshedToken = await signWarungSessionToken({
          idWarung: session.idWarung,
          namaWarung:
            typeof warungData.namaWarung === 'string' ? warungData.namaWarung : session.namaWarung,
          nomorWa: warungNomorWa,
          sessionVersion: latestSessionVersion,
        });

        return jsonWithCookie(
          {
            warung: toWarungProfile(warungDoc.id, warungData),
            pelanggan,
            transaksi,
            syncedAt: new Date().toISOString(),
          },
          buildSessionCookie(refreshedToken, req, WARUNG_SESSION_MAX_AGE_SECONDS),
          200,
        );
      }

      const parsed = await parseJsonBody(req, syncPushSchema, {
        maxBytes: SYNC_MAX_JSON_BODY_BYTES,
      });
      if (!parsed.ok) {
        return parsed.response;
      }

      const syncedIds: number[] = [];
      const failedIds: number[] = [];
      const failedItems: SyncFailedItem[] = [];
      let updatedNamaWarung: string | null = null;

      const recordFailure = (itemId: number | undefined, failure: Omit<SyncFailedItem, 'id'>) => {
        if (itemId === undefined) return;
        failedIds.push(itemId);
        failedItems.push({ id: itemId, ...failure });
      };

      const hasDataUpsert = parsed.data.items.some(
        (item) =>
          item.action === 'upsert' &&
          (item.entityType === 'pelanggan' || item.entityType === 'transaksi'),
      );
      const hasDataMutation = parsed.data.items.some(
        (item) => item.entityType === 'pelanggan' || item.entityType === 'transaksi',
      );

      const existingPelangganBytes = new Map<string, number>();
      const existingTransaksiMeta = new Map<string, { bytes: number; hasProof: boolean }>();

      const quotaConfig = hasDataUpsert ? await getStorageQuotaConfig(db) : null;
      const effectiveQuota = quotaConfig
        ? resolveEffectiveWarungQuota(quotaConfig, normalizeQuotaOverride(warungData.quotaOverride))
        : null;

      let currentPelangganCount = 0;
      let currentTransaksiCount = 0;
      let currentBuktiCount = 0;
      let currentEstimatedBytes = 0;

      let initialEstimatedBytes = 0;
      let committedPelangganCount = 0;
      let committedTransaksiCount = 0;
      let committedBuktiCount = 0;
      let committedEstimatedBytes = 0;
      let hasCommittedDataDelta = false;

      if (hasDataMutation) {
        const baseStats =
          normalizeWarungUsageStats(warungData.usageStats) ??
          (await recalculateAndPersistWarungUsageStats(db, session.idWarung, warungData));

        initialEstimatedBytes = baseStats.estimatedBytes;
        currentPelangganCount = baseStats.pelangganCount;
        currentTransaksiCount = baseStats.transaksiCount;
        currentBuktiCount = baseStats.buktiBayarCount;
        currentEstimatedBytes = baseStats.estimatedBytes;

        committedPelangganCount = baseStats.pelangganCount;
        committedTransaksiCount = baseStats.transaksiCount;
        committedBuktiCount = baseStats.buktiBayarCount;
        committedEstimatedBytes = baseStats.estimatedBytes;

        // Hanya baca dokumen target spesifik yang disentuh dalam batch ini (bukan full-collection scan)
        const pelangganIds = new Set<string>();
        const transaksiIds = new Set<string>();
        for (const item of parsed.data.items) {
          if (item.entityType === 'pelanggan') {
            pelangganIds.add(item.entityId);
          } else if (item.entityType === 'transaksi') {
            transaksiIds.add(item.entityId);
          }
        }

        const pelangganRefs = Array.from(pelangganIds).map((id) =>
          warungRef.collection('pelanggan').doc(id),
        );
        const transaksiRefs = Array.from(transaksiIds).map((id) =>
          warungRef.collection('transaksi').doc(id),
        );

        const [pelangganSnaps, transaksiSnaps] = await Promise.all([
          fetchDocsSelective(db, pelangganRefs),
          fetchDocsSelective(db, transaksiRefs),
        ]);

        for (const snap of pelangganSnaps) {
          if (!snap.exists) continue;
          const data = snap.data() as Record<string, unknown> | undefined;
          if (!data) continue;
          existingPelangganBytes.set(snap.id, estimateDocumentBytes(data));
        }

        for (const snap of transaksiSnaps) {
          if (!snap.exists) continue;
          const data = snap.data() as Record<string, unknown> | undefined;
          if (!data) continue;
          const bytes = estimateDocumentBytes(data);
          const hasProof =
            typeof data.buktiBayarDataUrl === 'string' && data.buktiBayarDataUrl.length > 0;
          existingTransaksiMeta.set(snap.id, { bytes, hasProof });
        }
      }

      type BatchWriteOp =
        | {
            kind: 'set';
            queueId?: number;
            ref: FirebaseFirestore.DocumentReference;
            data: CloudPelanggan | CloudTransaksi;
            merge?: boolean;
            statsDelta: {
              pelangganDelta: number;
              transaksiDelta: number;
              buktiDelta: number;
              bytesDelta: number;
            };
          }
        | {
            kind: 'delete';
            queueId?: number;
            ref: FirebaseFirestore.DocumentReference;
            statsDelta: {
              pelangganDelta: number;
              transaksiDelta: number;
              buktiDelta: number;
              bytesDelta: number;
            };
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
            committedPelangganCount = Math.max(
              0,
              committedPelangganCount + op.statsDelta.pelangganDelta,
            );
            committedTransaksiCount = Math.max(
              0,
              committedTransaksiCount + op.statsDelta.transaksiDelta,
            );
            committedBuktiCount = Math.max(0, committedBuktiCount + op.statsDelta.buktiDelta);
            committedEstimatedBytes = Math.max(
              0,
              committedEstimatedBytes + op.statsDelta.bytesDelta,
            );
            hasCommittedDataDelta = true;

            if (op.queueId !== undefined) {
              syncedIds.push(op.queueId);
            }
          }
        } catch (batchError) {
          console.error('[kasbonin-api] Sync batch commit error:', batchError);
          for (const op of opsToCommit) {
            recordFailure(op.queueId, {
              reason: 'server_error',
              message: 'Gagal menyimpan perubahan ke server.',
              permanent: false,
            });
          }
        }
      };

      for (const item of parsed.data.items) {
        if (item.entityType === 'pelanggan') {
          const pelangganDocRef = warungRef.collection('pelanggan').doc(item.entityId);
          if (item.action === 'delete') {
            const prevBytes = existingPelangganBytes.get(item.entityId);
            let pelangganDelta = 0;
            let bytesDelta = 0;
            if (prevBytes !== undefined) {
              existingPelangganBytes.delete(item.entityId);
              pelangganDelta = -1;
              bytesDelta = -prevBytes;
              currentPelangganCount = Math.max(0, currentPelangganCount - 1);
              currentEstimatedBytes = Math.max(0, currentEstimatedBytes - prevBytes);
            }
            pendingBatchOps.push({
              kind: 'delete',
              queueId: item.id,
              ref: pelangganDocRef,
              statsDelta: {
                pelangganDelta,
                transaksiDelta: 0,
                buktiDelta: 0,
                bytesDelta,
              },
            });
          } else {
            const payloadResult = pelangganUpsertPayloadSchema.safeParse(item.payload);
            if (payloadResult.success) {
              const cloudRecord: CloudPelanggan = {
                ...payloadResult.data,
                idPelanggan: item.entityId,
                idWarung: session.idWarung,
              };
              const nextBytes = estimateDocumentBytes(
                cloudRecord as unknown as Record<string, unknown>,
              );
              const prevBytes = existingPelangganBytes.get(item.entityId);
              const isNewPelanggan = prevBytes === undefined;
              const bytesDelta = nextBytes - (prevBytes ?? 0);
              const projectedPelangganCount = currentPelangganCount + (isNewPelanggan ? 1 : 0);
              const projectedBytes = Math.max(0, currentEstimatedBytes + bytesDelta);

              if (
                effectiveQuota &&
                isNewPelanggan &&
                projectedPelangganCount > effectiveQuota.maxPelanggan
              ) {
                recordFailure(item.id, {
                  reason: 'quota_exceeded',
                  message: `Kuota pelanggan maksimal (${effectiveQuota.maxPelanggan}) telah tercapai. Hubungi Admin Kasbonin.`,
                  permanent: false,
                });
              } else if (effectiveQuota && projectedBytes > effectiveQuota.maxStorageBytes) {
                recordFailure(item.id, {
                  reason: 'quota_exceeded',
                  message: 'Kuota penyimpanan warung penuh. Hubungi Admin Kasbonin.',
                  permanent: false,
                });
              } else {
                existingPelangganBytes.set(item.entityId, nextBytes);
                currentPelangganCount = projectedPelangganCount;
                currentEstimatedBytes = projectedBytes;
                pendingBatchOps.push({
                  kind: 'set',
                  queueId: item.id,
                  ref: pelangganDocRef,
                  data: cloudRecord,
                  merge: false,
                  statsDelta: {
                    pelangganDelta: isNewPelanggan ? 1 : 0,
                    transaksiDelta: 0,
                    buktiDelta: 0,
                    bytesDelta,
                  },
                });
              }
            } else {
              recordFailure(item.id, {
                reason: 'invalid_payload',
                message: payloadResult.error.issues[0]?.message ?? 'Data pelanggan tidak valid.',
                permanent: true,
              });
            }
          }
        } else if (item.entityType === 'transaksi') {
          const transaksiDocRef = warungRef.collection('transaksi').doc(item.entityId);
          if (item.action === 'delete') {
            const prevMeta = existingTransaksiMeta.get(item.entityId);
            let transaksiDelta = 0;
            let buktiDelta = 0;
            let bytesDelta = 0;
            if (prevMeta) {
              existingTransaksiMeta.delete(item.entityId);
              transaksiDelta = -1;
              buktiDelta = prevMeta.hasProof ? -1 : 0;
              bytesDelta = -prevMeta.bytes;
              currentTransaksiCount = Math.max(0, currentTransaksiCount - 1);
              currentBuktiCount = Math.max(0, currentBuktiCount + buktiDelta);
              currentEstimatedBytes = Math.max(0, currentEstimatedBytes - prevMeta.bytes);
            }
            pendingBatchOps.push({
              kind: 'delete',
              queueId: item.id,
              ref: transaksiDocRef,
              statsDelta: {
                pelangganDelta: 0,
                transaksiDelta,
                buktiDelta,
                bytesDelta,
              },
            });
          } else {
            const payloadResult = transaksiUpsertPayloadSchema.safeParse(item.payload);
            if (payloadResult.success) {
              const { items: rawItems, ...restPayload } = payloadResult.data;
              const cleanItems = rawItems && rawItems.length > 0 ? rawItems : undefined;
              const cloudRecord: CloudTransaksi = {
                ...restPayload,
                ...(cleanItems ? { items: cleanItems } : {}),
                idTransaksi: item.entityId,
                idWarung: session.idWarung,
              };

              const nextBytes = estimateDocumentBytes(
                cloudRecord as unknown as Record<string, unknown>,
              );
              const nextHasProof = Boolean(
                cloudRecord.buktiBayarDataUrl && cloudRecord.buktiBayarDataUrl.length > 0,
              );
              const prevMeta = existingTransaksiMeta.get(item.entityId);
              const isNewTransaksi = prevMeta === undefined;
              const bytesDelta = nextBytes - (prevMeta?.bytes ?? 0);
              const buktiDelta = (nextHasProof ? 1 : 0) - (prevMeta?.hasProof ? 1 : 0);
              const projectedTransaksiCount = currentTransaksiCount + (isNewTransaksi ? 1 : 0);
              const projectedBytes = Math.max(0, currentEstimatedBytes + bytesDelta);
              const projectedBuktiCount = Math.max(0, currentBuktiCount + buktiDelta);

              if (
                effectiveQuota &&
                isNewTransaksi &&
                projectedTransaksiCount > effectiveQuota.maxTransaksi
              ) {
                recordFailure(item.id, {
                  reason: 'quota_exceeded',
                  message: `Kuota transaksi maksimal (${effectiveQuota.maxTransaksi}) telah tercapai. Hubungi Admin Kasbonin.`,
                  permanent: false,
                });
              } else if (
                effectiveQuota &&
                nextHasProof &&
                projectedBuktiCount > effectiveQuota.maxBuktiBayar
              ) {
                recordFailure(item.id, {
                  reason: 'quota_exceeded',
                  message: `Kuota foto bukti pembayaran maksimal (${effectiveQuota.maxBuktiBayar}) telah tercapai.`,
                  permanent: false,
                });
              } else if (effectiveQuota && projectedBytes > effectiveQuota.maxStorageBytes) {
                recordFailure(item.id, {
                  reason: 'quota_exceeded',
                  message: 'Kuota penyimpanan warung penuh. Hubungi Admin Kasbonin.',
                  permanent: false,
                });
              } else {
                existingTransaksiMeta.set(item.entityId, {
                  bytes: nextBytes,
                  hasProof: nextHasProof,
                });
                currentTransaksiCount = projectedTransaksiCount;
                currentEstimatedBytes = projectedBytes;
                currentBuktiCount = projectedBuktiCount;
                pendingBatchOps.push({
                  kind: 'set',
                  queueId: item.id,
                  ref: transaksiDocRef,
                  data: cloudRecord,
                  merge: false,
                  statsDelta: {
                    pelangganDelta: 0,
                    transaksiDelta: isNewTransaksi ? 1 : 0,
                    buktiDelta,
                    bytesDelta,
                  },
                });
              }
            } else {
              recordFailure(item.id, {
                reason: 'invalid_payload',
                message: payloadResult.error.issues[0]?.message ?? 'Data transaksi tidak valid.',
                permanent: true,
              });
            }
          }
        } else if (item.entityType === 'warung') {
          await flushBatchOps();
          let failureInfo: Omit<SyncFailedItem, 'id'> | null = null;
          try {
            if (item.action !== 'upsert' || item.entityId !== session.idWarung) {
              failureInfo = {
                reason: 'forbidden_entity',
                message: 'Perubahan warung tidak sesuai dengan sesi aktif.',
                permanent: true,
              };
            } else {
              const payloadResult = warungUpsertPayloadSchema.safeParse(item.payload);
              if (!payloadResult.success) {
                failureInfo = {
                  reason: 'invalid_payload',
                  message: payloadResult.error.issues[0]?.message ?? 'Nama warung tidak valid.',
                  permanent: true,
                };
              } else {
                const nextNama = normalizeNamaWarung(payloadResult.data.namaWarung);
                const nextKey = toNamaWarungKey(nextNama);
                const updatedAt = payloadResult.data.updatedAt ?? new Date().toISOString();

                await warungRef.update({
                  namaWarung: nextNama,
                  namaWarungKey: nextKey,
                  updatedAt,
                });
                updatedNamaWarung = nextNama;
              }
            }
          } catch (itemError) {
            console.error('[kasbonin-api] Sync warung item error:', {
              entityId: item.entityId,
              error: itemError,
            });
            failureInfo = {
              reason: 'server_error',
              message: 'Gagal menyinkronkan nama warung ke server.',
              permanent: false,
            };
          }

          if (failureInfo === null) {
            if (item.id !== undefined) {
              syncedIds.push(item.id);
            }
          } else {
            recordFailure(item.id, failureInfo);
          }
        }

        if (pendingBatchOps.length >= FIRESTORE_BATCH_LIMIT) {
          await flushBatchOps();
        }
      }

      await flushBatchOps();

      const syncedAt = new Date().toISOString();
      if (hasDataMutation && hasCommittedDataDelta) {
        const nextUsageStats: WarungUsageStats = {
          pelangganCount: committedPelangganCount,
          transaksiCount: committedTransaksiCount,
          buktiBayarCount: committedBuktiCount,
          estimatedBytes: committedEstimatedBytes,
          updatedAt: syncedAt,
        };
        try {
          await warungRef.set({ usageStats: nextUsageStats }, { merge: true });
        } catch (statsError) {
          console.error('[kasbonin-api] Failed to persist warung usageStats:', statsError);
        }
      }

      if (quotaConfig && hasDataUpsert && syncedIds.length > 0) {
        const netAddedBytes = Math.max(0, committedEstimatedBytes - initialEstimatedBytes);
        await maybeNotifyAdminStorageWarning(db, quotaConfig, Date.now(), netAddedBytes);
      }

      const responseBody = {
        syncedIds,
        ...(failedIds.length > 0 ? { failedIds, failedItems } : {}),
        syncedAt,
      };

      const refreshedToken = await signWarungSessionToken({
        idWarung: session.idWarung,
        namaWarung:
          updatedNamaWarung ??
          (typeof warungData.namaWarung === 'string' ? warungData.namaWarung : session.namaWarung),
        nomorWa: warungNomorWa,
        sessionVersion: latestSessionVersion,
      });
      return jsonWithCookie(
        responseBody,
        buildSessionCookie(refreshedToken, req, WARUNG_SESSION_MAX_AGE_SECONDS),
        200,
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal menyinkronkan data warung.');
    }
  },
};
