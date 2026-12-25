import { recordAdminLog } from './_lib/adminLogs.js';
import { requireSession } from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  methodNotAllowedResponse,
  verifySameOriginMutation,
} from './_lib/http.js';
import {
  computeAdminStorageOverview,
  recalculateAndPersistWarungUsageStats,
  saveStorageQuotaConfig,
} from './_lib/storageQuota.js';
import {
  adminPurgeProofsSchema,
  adminStoragePatchSchema,
  parseJsonBody,
  type WarungDoc,
} from './_lib/validation.js';

/**
 * GET /api/admin-storage — Monitoring storage global vs Spark Plan 1 GiB & breakdown per warung.
 * PATCH /api/admin-storage — Simpan konfigurasi batas kuota global di system_config/storage_quota.
 * POST /api/admin-storage — Aksi pembersihan (purge_old_proofs) foto bukti lama tanpa menghapus transaksi.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'GET' && req.method !== 'PATCH' && req.method !== 'POST') {
      return methodNotAllowedResponse(['GET', 'PATCH', 'POST']);
    }

    const originError = verifySameOriginMutation(req);
    if (originError) {
      return originError;
    }

    const session = await requireSession(req);
    if (!session) {
      return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
    }
    if (session.role !== 'admin') {
      return errorResponse('Akses ditolak. Hanya Admin yang diizinkan.', 403);
    }

    try {
      const db = getFirestoreDb();

      if (req.method === 'GET') {
        const overview = await computeAdminStorageOverview(db);
        return jsonResponse(overview, { status: 200 });
      }

      if (req.method === 'PATCH') {
        const parsed = await parseJsonBody(req, adminStoragePatchSchema);
        if (!parsed.ok) {
          return parsed.response;
        }

        const config = await saveStorageQuotaConfig(db, parsed.data);
        await recordAdminLog(db, {
          action: 'update_storage_config',
          actor: session.username,
          summary: `Memperbarui pengaturan sistem & kuota (maks. ${config.maxWarungAccounts} warung, pendaftaran mandiri ${config.allowSelfRegister ? 'aktif' : 'ditutup'}).`,
        });
        return jsonResponse({ config }, { status: 200 });
      }

      // POST — purge_old_proofs
      const parsed = await parseJsonBody(req, adminPurgeProofsSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      const { olderThanDays, idWarung } = parsed.data;
      const cutoffMs = Date.now() - olderThanDays * 24 * 60 * 60 * 1000;
      const nowIso = new Date().toISOString();

      let targetWarungs: Array<{ id: string; data: Partial<WarungDoc> }>;
      if (idWarung) {
        const snap = await db.collection('warung').doc(idWarung).get();
        if (!snap.exists) {
          return errorResponse('Akun warung tidak ditemukan.', 404);
        }
        targetWarungs = [{ id: idWarung, data: (snap.data() ?? {}) as Partial<WarungDoc> }];
      } else {
        const allWarungs = await db.collection('warung').get();
        targetWarungs = allWarungs.docs.map((doc) => ({
          id: doc.id,
          data: (doc.data() ?? {}) as Partial<WarungDoc>,
        }));
      }

      let purgedCount = 0;
      let freedBytes = 0;

      for (const target of targetWarungs) {
        const warungId = target.id;
        const transaksiRef = db.collection('warung').doc(warungId).collection('transaksi');
        const transaksiSnap = await transaksiRef.get();

        const docsToUpdate: Array<{
          ref: FirebaseFirestore.DocumentReference;
          nextData: Record<string, unknown>;
          bytesFreed: number;
        }> = [];

        for (const doc of transaksiSnap.docs) {
          const data = doc.data() as Record<string, unknown>;
          const proofUrl = typeof data.buktiBayarDataUrl === 'string' ? data.buktiBayarDataUrl : '';
          if (!proofUrl) continue;

          const dateCandidate =
            typeof data.tanggal === 'string' && data.tanggal
              ? data.tanggal
              : typeof data.createdAt === 'string'
                ? data.createdAt
                : '';
          const parsedTime = Date.parse(dateCandidate);
          if (!Number.isFinite(parsedTime) || parsedTime > cutoffMs) {
            continue;
          }

          const bytesFreed =
            typeof data.buktiBayarSizeBytes === 'number' && data.buktiBayarSizeBytes > 0
              ? data.buktiBayarSizeBytes
              : Buffer.byteLength(proofUrl, 'utf8');

          const nextData: Record<string, unknown> = { ...data, updatedAt: nowIso };
          delete nextData.buktiBayarDataUrl;
          delete nextData.buktiBayarSizeBytes;

          docsToUpdate.push({ ref: doc.ref, nextData, bytesFreed });
        }

        const BATCH_LIMIT = 450;
        for (let i = 0; i < docsToUpdate.length; i += BATCH_LIMIT) {
          const chunk = docsToUpdate.slice(i, i + BATCH_LIMIT);
          const batch = db.batch();
          for (const entry of chunk) {
            batch.set(entry.ref, entry.nextData);
          }
          await batch.commit();
          for (const entry of chunk) {
            purgedCount += 1;
            freedBytes += entry.bytesFreed;
          }
        }

        if (docsToUpdate.length > 0) {
          await recalculateAndPersistWarungUsageStats(db, warungId, target.data);
        }
      }

      await recordAdminLog(db, {
        action: 'purge_old_proofs',
        actor: session.username,
        ...(idWarung ? { targetId: idWarung } : {}),
        summary: `Membersihkan ${purgedCount} foto bukti bayar (> ${olderThanDays} hari), menghemat ${Math.round(freedBytes / 1024)} KB.`,
      });

      return jsonResponse(
        {
          purgedCount,
          freedBytes,
          executedAt: nowIso,
        },
        { status: 200 },
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses pengelolaan penyimpanan.');
    }
  },
};
