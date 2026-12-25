import { randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { recordAdminLog } from './_lib/adminLogs.js';
import {
  hashSecret,
  normalizeNamaWarung,
  requireSession,
  resolveSessionVersion,
  toNamaWarungKey,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  methodNotAllowedResponse,
  verifySameOriginMutation,
} from './_lib/http.js';
import {
  computeWarungSummary,
  countCollectionDocs,
  createEmptyWarungUsageStats,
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
  WarungNotFoundError,
  WarungPhoneConflictError,
  createWarungAccountAtomic,
  releaseWarungPhoneLock,
  updateWarungAccountAtomic,
} from './_lib/warungPhones.js';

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
 * POST /api/admin-accounts — Tambah akun warung baru dengan Nomor HP + Password (cek batas maxWarungAccounts).
 * PATCH /api/admin-accounts — Edit nama/nomor HP/status aktif/kuota/reset password (+ naikkan sessionVersion).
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

        const existingWarungCount = await countCollectionDocs(db.collection('warung'));
        if (existingWarungCount >= config.maxWarungAccounts) {
          return errorResponse(
            `Batas maksimal akun warung (${config.maxWarungAccounts}) telah tercapai.`,
            409,
          );
        }

        const idWarung = randomUUID();
        const namaWarung = normalizeNamaWarung(parsed.data.namaWarung);
        const nomorWa = parsed.data.nomorWa;
        const now = new Date().toISOString();
        const passwordHash = await hashSecret(parsed.data.password);
        const quotaOverride = normalizeQuotaOverride(parsed.data.quotaOverride);
        const disabledReason =
          !parsed.data.isActive &&
          typeof parsed.data.disabledReason === 'string' &&
          parsed.data.disabledReason.trim().length > 0
            ? parsed.data.disabledReason.trim()
            : undefined;

        const baseDocData: WarungDoc = {
          namaWarung,
          namaWarungKey: toNamaWarungKey(namaWarung),
          nomorWa,
          phoneKey: nomorWa,
          passwordHash,
          isActive: parsed.data.isActive,
          accountStatus: parsed.data.isActive ? 'active' : 'disabled',
          ...(disabledReason ? { disabledReason } : {}),
          ...(parsed.data.isActive ? { approvedAt: now } : {}),
          quotaOverride,
          sessionVersion: 1,
          createdAt: now,
          updatedAt: now,
        };
        const docData: WarungDoc = {
          ...baseDocData,
          usageStats: createEmptyWarungUsageStats(
            baseDocData as unknown as Record<string, unknown>,
            now,
          ),
        };

        try {
          await createWarungAccountAtomic(db, { idWarung, docData });
        } catch (err) {
          if (err instanceof WarungPhoneConflictError) {
            return errorResponse(err.message, 409);
          }
          throw err;
        }

        const account = await computeWarungSummary(db, idWarung, docData, config);
        await recordAdminLog(db, {
          action: 'create_warung',
          actor: session.username,
          targetId: idWarung,
          targetName: namaWarung,
          summary: `Menambah akun warung "${namaWarung}" (${parsed.data.isActive ? 'aktif' : 'nonaktif'}).`,
        });
        return jsonResponse({ account }, { status: 201 });
      }

      if (req.method === 'PATCH') {
        const parsed = await parseJsonBody(req, adminUpdateWarungSchema);
        if (!parsed.ok) {
          return parsed.response;
        }

        const {
          idWarung,
          action,
          namaWarung,
          nomorWa,
          isActive,
          disabledReason,
          passwordBaru,
          quotaOverride,
        } = parsed.data;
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

        const currentPhoneKey =
          typeof currentData.phoneKey === 'string' && currentData.phoneKey
            ? currentData.phoneKey
            : typeof currentData.nomorWa === 'string'
              ? currentData.nomorWa
              : '';
        const isChangingPhone = nomorWa !== undefined && nomorWa !== currentPhoneKey;

        let shouldBumpSession = isChangingPhone;
        if (action === 'approve') {
          updates.isActive = true;
          updates.accountStatus = 'active';
          updates.approvedAt = updatedAt;
          updates.disabledReason = '';
        } else if (isActive !== undefined) {
          updates.isActive = isActive;
          updates.accountStatus = isActive ? 'active' : 'disabled';
          if (isActive) {
            updates.disabledReason = '';
            if (currentStatus === 'pending') {
              updates.approvedAt = updatedAt;
            }
          }
          if (isActive === false) {
            shouldBumpSession = true;
          }
        }

        if (disabledReason !== undefined && action !== 'approve' && isActive !== true) {
          updates.disabledReason =
            typeof disabledReason === 'string' && disabledReason.trim().length > 0
              ? disabledReason.trim()
              : '';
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
            ...(isChangingPhone ? { nextNomorWa: nomorWa, nextPhoneKey: nomorWa } : {}),
            updates,
            updatedAt,
          });
        } catch (err) {
          if (err instanceof WarungNotFoundError) {
            return errorResponse(err.message, 404);
          }
          if (err instanceof WarungPhoneConflictError) {
            return errorResponse(err.message, 409);
          }
          throw err;
        }

        const account = await computeWarungSummary(db, idWarung, updatedDoc, config);
        const targetLabel = account.namaWarung || currentData.namaWarung || idWarung;

        if (action === 'approve') {
          await recordAdminLog(db, {
            action: 'approve_warung',
            actor: session.username,
            targetId: idWarung,
            targetName: targetLabel,
            summary: `Menyetujui pendaftaran akun warung "${targetLabel}".`,
          });
        } else if (passwordBaru !== undefined) {
          await recordAdminLog(db, {
            action: 'reset_password',
            actor: session.username,
            targetId: idWarung,
            targetName: targetLabel,
            summary: `Mengatur ulang kata sandi warung "${targetLabel}".`,
          });
        } else if (isActive === false && currentStatus !== 'disabled') {
          const reasonNote =
            typeof updates.disabledReason === 'string' && updates.disabledReason
              ? ` (${updates.disabledReason})`
              : '';
          await recordAdminLog(db, {
            action: 'disable_warung',
            actor: session.username,
            targetId: idWarung,
            targetName: targetLabel,
            summary: `Menonaktifkan akun warung "${targetLabel}"${reasonNote}.`,
          });
        } else if (isActive === true && currentStatus === 'disabled') {
          await recordAdminLog(db, {
            action: 'enable_warung',
            actor: session.username,
            targetId: idWarung,
            targetName: targetLabel,
            summary: `Mengaktifkan kembali akun warung "${targetLabel}".`,
          });
        } else {
          await recordAdminLog(db, {
            action: 'update_warung',
            actor: session.username,
            targetId: idWarung,
            targetName: targetLabel,
            summary: `Memperbarui profil/kuota akun warung "${targetLabel}".`,
          });
        }

        return jsonResponse({ account }, { status: 200 });
      }

      // DELETE
      const parsed = await parseJsonBody(req, adminDeleteWarungSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      if ('action' in parsed.data) {
        const warungSnap = await db
          .collection('warung')
          .where('accountStatus', '==', 'pending')
          .get();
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
          await releaseWarungPhoneLock(db, doc.id, warungData.phoneKey ?? warungData.nomorWa);
          await ref.delete();
          deletedCount += 1;
        }

        await recordAdminLog(db, {
          action: 'purge_pending',
          actor: session.username,
          summary: `Membersihkan ${deletedCount} pendaftaran akun berstatus menunggu.`,
        });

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

      await releaseWarungPhoneLock(db, idWarung, warungData.phoneKey ?? warungData.nomorWa);
      await warungRef.delete();

      const deletedName =
        typeof warungData.namaWarung === 'string' && warungData.namaWarung
          ? warungData.namaWarung
          : idWarung;
      await recordAdminLog(db, {
        action: resolveAccountStatus(warungData) === 'pending' ? 'reject_warung' : 'delete_warung',
        actor: session.username,
        targetId: idWarung,
        targetName: deletedName,
        summary:
          resolveAccountStatus(warungData) === 'pending'
            ? `Menolak & menghapus pendaftaran "${deletedName}".`
            : `Menghapus akun warung "${deletedName}" (${deletedPelanggan} pelanggan, ${deletedTransaksi} transaksi).`,
      });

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
