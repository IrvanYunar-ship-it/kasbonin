import { randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import {
  getAdminCredentials,
  hashSecret,
  normalizeEmail,
  normalizeNamaWarung,
  requireSession,
  resolveSessionVersion,
  toEmailKey,
  toNamaWarungKey,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  methodNotAllowedResponse,
} from './_lib/http.js';
import {
  computeWarungSummary,
  getStorageQuotaConfig,
  normalizeQuotaOverride,
} from './_lib/storageQuota.js';
import {
  adminCreateWarungSchema,
  adminDeleteWarungSchema,
  adminUpdateWarungSchema,
  parseJsonBody,
  resolveAccountStatus,
  type WarungDoc,
} from './_lib/validation.js';
import {
  WarungEmailConflictError,
  WarungNotFoundError,
  createWarungAccountAtomic,
  releaseWarungEmailLock,
  updateWarungAccountAtomic,
} from './_lib/warungEmails.js';

async function deleteSubcollectionDocs(
  db: Firestore,
  collectionRef: FirebaseFirestore.CollectionReference,
): Promise<number> {
  const snap = await collectionRef.get();
  if (snap.empty) {
    return 0;
  }

  const BATCH_LIMIT = 450;
  let deleted = 0;

  for (let i = 0; i < snap.docs.length; i += BATCH_LIMIT) {
    const chunk = snap.docs.slice(i, i + BATCH_LIMIT);
    const batch = db.batch();
    for (const doc of chunk) {
      batch.delete(doc.ref);
    }
    await batch.commit();
    deleted += chunk.length;
  }

  return deleted;
}

/**
 * GET /api/admin-accounts — Daftar akun warung beserta statistik pemakaian.
 * POST /api/admin-accounts — Tambah akun warung baru (cek batas maxWarungAccounts).
 * PATCH /api/admin-accounts — Edit nama/email/status aktif/kuota/reset password (+ naikkan sessionVersion).
 * DELETE /api/admin-accounts — Hapus akun warung permanen beserta seluruh subkoleksi pelanggan & transaksi.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (
      req.method !== 'GET' &&
      req.method !== 'POST' &&
      req.method !== 'PATCH' &&
      req.method !== 'DELETE'
    ) {
      return methodNotAllowedResponse(['GET', 'POST', 'PATCH', 'DELETE']);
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
      const config = await getStorageQuotaConfig(db);

      if (req.method === 'GET') {
        const warungSnap = await db.collection('warung').get();
        const accounts = await Promise.all(
          warungSnap.docs.map((doc) =>
            computeWarungSummary(db, doc.id, doc.data() as Partial<WarungDoc>, config),
          ),
        );

        accounts.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));

        let pending = 0;
        let active = 0;
        let disabled = 0;
        for (const acc of accounts) {
          if (acc.accountStatus === 'pending') pending += 1;
          else if (acc.accountStatus === 'disabled') disabled += 1;
          else active += 1;
        }

        return jsonResponse(
          {
            accounts,
            counts: {
              total: accounts.length,
              pending,
              active,
              disabled,
            },
            config,
            totalWarung: accounts.length,
            maxWarungAccounts: config.maxWarungAccounts,
          },
          { status: 200 },
        );
      }

      if (req.method === 'POST') {
        const parsed = await parseJsonBody(req, adminCreateWarungSchema);
        if (!parsed.ok) {
          return parsed.response;
        }

        const existingWarungs = await db.collection('warung').get();
        if (existingWarungs.docs.length >= config.maxWarungAccounts) {
          return errorResponse(
            `Batas maksimal akun warung (${config.maxWarungAccounts}) telah tercapai.`,
            409,
          );
        }

        const email = normalizeEmail(parsed.data.email);
        const adminCreds = getAdminCredentials();
        if (adminCreds && email === adminCreds.email) {
          return errorResponse('Email ini dicadangkan untuk akun Admin.', 409);
        }

        const idWarung = randomUUID();
        const namaWarung = normalizeNamaWarung(parsed.data.namaWarung);
        const now = new Date().toISOString();
        const passwordHash = await hashSecret(parsed.data.password);
        const quotaOverride = normalizeQuotaOverride(parsed.data.quotaOverride);

        const docData: WarungDoc = {
          namaWarung,
          namaWarungKey: toNamaWarungKey(namaWarung),
          email,
          emailKey: toEmailKey(email),
          ...(parsed.data.nomorWa ? { nomorWa: parsed.data.nomorWa } : {}),
          passwordHash,
          isActive: parsed.data.isActive,
          accountStatus: parsed.data.isActive ? 'active' : 'disabled',
          ...(parsed.data.isActive ? { approvedAt: now } : {}),
          quotaOverride,
          sessionVersion: 1,
          createdAt: now,
          updatedAt: now,
        };

        try {
          await createWarungAccountAtomic(db, { idWarung, docData });
        } catch (err) {
          if (err instanceof WarungEmailConflictError) {
            return errorResponse(err.message, 409);
          }
          throw err;
        }

        const account = await computeWarungSummary(db, idWarung, docData, config);
        return jsonResponse({ account }, { status: 201 });
      }

      if (req.method === 'PATCH') {
        const parsed = await parseJsonBody(req, adminUpdateWarungSchema);
        if (!parsed.ok) {
          return parsed.response;
        }

        const { idWarung, action, namaWarung, email, nomorWa, isActive, passwordBaru, quotaOverride } =
          parsed.data;
        const warungRef = db.collection('warung').doc(idWarung);
        const existingSnap = await warungRef.get();
        if (!existingSnap.exists) {
          return errorResponse('Akun warung tidak ditemukan.', 404);
        }

        const currentData = existingSnap.data() as Partial<WarungDoc>;
        const currentStatus = resolveAccountStatus(currentData);
        const updatedAt = new Date().toISOString();
        const updates: Record<string, unknown> = {};

        if (namaWarung !== undefined) {
          const normalized = normalizeNamaWarung(namaWarung);
          updates.namaWarung = normalized;
          updates.namaWarungKey = toNamaWarungKey(normalized);
        }

        if (nomorWa !== undefined) {
          updates.nomorWa = nomorWa ?? '';
        }

        let nextEmail: string | undefined;
        let nextEmailKey: string | undefined;
        if (email !== undefined) {
          nextEmail = normalizeEmail(email);
          const adminCreds = getAdminCredentials();
          if (adminCreds && nextEmail === adminCreds.email) {
            return errorResponse('Email ini dicadangkan untuk akun Admin.', 409);
          }
          nextEmailKey = toEmailKey(nextEmail);
        }

        let shouldBumpSession = false;
        if (action === 'approve') {
          updates.isActive = true;
          updates.accountStatus = 'active';
          updates.approvedAt = updatedAt;
        } else if (isActive !== undefined) {
          updates.isActive = isActive;
          updates.accountStatus = isActive ? 'active' : 'disabled';
          if (isActive && currentStatus === 'pending') {
            updates.approvedAt = updatedAt;
          }
          if (isActive === false) {
            shouldBumpSession = true;
          }
        }

        if (passwordBaru !== undefined) {
          updates.passwordHash = await hashSecret(passwordBaru);
          shouldBumpSession = true;
        }

        if (quotaOverride !== undefined) {
          updates.quotaOverride = normalizeQuotaOverride(quotaOverride);
        }

        if (shouldBumpSession) {
          updates.sessionVersion = resolveSessionVersion(currentData.sessionVersion) + 1;
        }

        let updatedDoc: Partial<WarungDoc>;
        try {
          updatedDoc = await updateWarungAccountAtomic(db, {
            idWarung,
            nextEmail,
            nextEmailKey,
            updates,
            updatedAt,
          });
        } catch (err) {
          if (err instanceof WarungNotFoundError) {
            return errorResponse(err.message, 404);
          }
          if (err instanceof WarungEmailConflictError) {
            return errorResponse(err.message, 409);
          }
          throw err;
        }

        const account = await computeWarungSummary(db, idWarung, updatedDoc, config);
        return jsonResponse({ account }, { status: 200 });
      }

      // DELETE
      const parsed = await parseJsonBody(req, adminDeleteWarungSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      if ('action' in parsed.data) {
        const warungSnap = await db.collection('warung').get();
        let deletedCount = 0;

        for (const doc of warungSnap.docs) {
          const warungData = doc.data() as Partial<WarungDoc>;
          if (resolveAccountStatus(warungData) !== 'pending') {
            continue;
          }
          const ref = db.collection('warung').doc(doc.id);
          await Promise.all([
            deleteSubcollectionDocs(db, ref.collection('pelanggan')),
            deleteSubcollectionDocs(db, ref.collection('transaksi')),
          ]);
          await releaseWarungEmailLock(db, doc.id, warungData.emailKey);
          await ref.delete();
          deletedCount += 1;
        }

        return jsonResponse(
          {
            ok: true,
            deletedCount,
          },
          { status: 200 },
        );
      }

      const { idWarung } = parsed.data;
      const warungRef = db.collection('warung').doc(idWarung);
      const warungSnap = await warungRef.get();
      if (!warungSnap.exists) {
        return errorResponse('Akun warung tidak ditemukan.', 404);
      }

      const warungData = warungSnap.data() as Partial<WarungDoc>;
      const [deletedPelanggan, deletedTransaksi] = await Promise.all([
        deleteSubcollectionDocs(db, warungRef.collection('pelanggan')),
        deleteSubcollectionDocs(db, warungRef.collection('transaksi')),
      ]);

      await releaseWarungEmailLock(db, idWarung, warungData.emailKey);
      await warungRef.delete();

      return jsonResponse(
        {
          ok: true,
          idWarung,
          deletedPelanggan,
          deletedTransaksi,
        },
        { status: 200 },
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses pengelolaan akun warung.');
    }
  },
};
