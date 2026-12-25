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
  verifySecret,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  jsonWithCookie,
  methodNotAllowedResponse,
  verifySameOriginMutation,
} from './_lib/http.js';
import { getStorageQuotaConfig } from './_lib/storageQuota.js';
import {
  authMePatchSchema,
  parseJsonBody,
  resolveAccountStatus,
  toWarungProfile,
  type WarungDoc,
} from './_lib/validation.js';
import {
  WarungNotFoundError,
  WarungPhoneConflictError,
  updateWarungAccountAtomic,
} from './_lib/warungPhones.js';

/**
 * GET /api/auth-me — Cek sesi aktif (Admin 24 jam ketat atau Warung sliding 7 hari + adminWhatsapp privat).
 * PATCH /api/auth-me — Ubah nama warung atau nomor HP/WA warung aktif
 *   (ubah nomor HP wajib verifikasi passwordSaatIni & naikkan sessionVersion).
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'GET' && req.method !== 'PATCH') {
      return methodNotAllowedResponse(['GET', 'PATCH']);
    }

    const originError = verifySameOriginMutation(req);
    if (originError) {
      return originError;
    }

    const session = await requireSession(req);
    if (!session) {
      return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
    }

    if (session.role === 'admin') {
      if (req.method === 'PATCH') {
        return errorResponse('Profil Admin tidak dapat diubah dari endpoint ini.', 403);
      }
      return jsonResponse(
        {
          role: 'admin',
          admin: {
            role: 'admin',
            username: session.username,
          },
        },
        { status: 200 },
      );
    }

    try {
      const db = getFirestoreDb();
      const warungRef = db.collection('warung').doc(session.idWarung);
      const doc = await warungRef.get();

      if (!doc.exists) {
        return jsonWithCookie(
          { error: 'Akun warung tidak ditemukan. Silakan masuk kembali.' },
          buildClearSessionCookie(req),
          401,
        );
      }

      const data = doc.data() as Partial<WarungDoc>;

      if (!isSessionVersionValid(session, data)) {
        return jsonWithCookie(
          { error: 'Sesi sudah berakhir. Silakan masuk kembali.' },
          buildClearSessionCookie(req),
          401,
        );
      }

      const accountStatus = resolveAccountStatus(data);
      if (accountStatus === 'pending') {
        return jsonWithCookie(
          { error: 'Akun Anda masih menunggu konfirmasi Admin.', code: 'account_pending' },
          buildClearSessionCookie(req),
          403,
        );
      }

      if (accountStatus === 'disabled') {
        const reason =
          typeof data.disabledReason === 'string' && data.disabledReason.trim().length > 0
            ? data.disabledReason.trim()
            : '';
        return jsonWithCookie(
          {
            error: reason
              ? `Akun warung Anda sedang dinonaktifkan (${reason}). Hubungi Admin Kasbonin.`
              : 'Akun warung Anda sedang dinonaktifkan. Hubungi Admin Kasbonin.',
            code: 'account_disabled',
          },
          buildClearSessionCookie(req),
          403,
        );
      }

      if (req.method === 'GET') {
        const [warung, config] = await Promise.all([
          Promise.resolve(toWarungProfile(doc.id, data)),
          getStorageQuotaConfig(db),
        ]);
        const refreshedToken = await signWarungSessionToken({
          idWarung: warung.idWarung,
          namaWarung: warung.namaWarung,
          nomorWa: warung.nomorWa ?? session.nomorWa,
          sessionVersion: resolveSessionVersion(data.sessionVersion),
        });
        return jsonWithCookie(
          {
            role: 'warung',
            warung,
            ...(config.adminWhatsapp ? { adminWhatsapp: config.adminWhatsapp } : {}),
          },
          buildSessionCookie(refreshedToken, req, WARUNG_SESSION_MAX_AGE_SECONDS),
          200,
        );
      }

      const parsed = await parseJsonBody(req, authMePatchSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      const currentPhoneKey =
        typeof data.phoneKey === 'string' && data.phoneKey
          ? data.phoneKey
          : typeof data.nomorWa === 'string'
            ? data.nomorWa
            : '';

      const nextNomorWa = parsed.data.nomorWa;
      const isChangingPhone = nextNomorWa !== undefined && nextNomorWa !== currentPhoneKey;

      if (isChangingPhone) {
        if (!parsed.data.passwordSaatIni) {
          return errorResponse(
            'Password saat ini wajib diisi untuk mengubah nomor HP / WhatsApp.',
            400,
          );
        }
        if (
          !data.passwordHash ||
          !(await verifySecret(parsed.data.passwordSaatIni, data.passwordHash))
        ) {
          return errorResponse('Password saat ini tidak sesuai.', 400);
        }
      }

      const updatedAt = new Date().toISOString();
      const updates: Record<string, unknown> = {};

      if (parsed.data.namaWarung !== undefined) {
        const nextNama = normalizeNamaWarung(parsed.data.namaWarung);
        updates.namaWarung = nextNama;
        updates.namaWarungKey = toNamaWarungKey(nextNama);
      }

      let nextSessionVersion = resolveSessionVersion(data.sessionVersion);
      if (isChangingPhone) {
        nextSessionVersion += 1;
        updates.sessionVersion = nextSessionVersion;
      }

      let updatedData: Partial<WarungDoc>;
      try {
        updatedData = await updateWarungAccountAtomic(db, {
          idWarung: doc.id,
          ...(isChangingPhone ? { nextNomorWa, nextPhoneKey: nextNomorWa } : {}),
          updates,
          updatedAt,
        });
      } catch (err) {
        if (err instanceof WarungNotFoundError) {
          return jsonWithCookie(
            { error: err.message },
            buildClearSessionCookie(req),
            401,
          );
        }
        if (err instanceof WarungPhoneConflictError) {
          return errorResponse(err.message, 409);
        }
        throw err;
      }

      const finalProfile = toWarungProfile(doc.id, updatedData);
      const token = await signWarungSessionToken({
        idWarung: doc.id,
        namaWarung: finalProfile.namaWarung,
        nomorWa: finalProfile.nomorWa ?? session.nomorWa,
        sessionVersion: nextSessionVersion,
      });
      const cookie = buildSessionCookie(token, req, WARUNG_SESSION_MAX_AGE_SECONDS);

      return jsonWithCookie(
        {
          warung: finalProfile,
        },
        cookie,
        200,
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses sesi warung.');
    }
  },
};
