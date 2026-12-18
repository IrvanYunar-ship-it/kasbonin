import {
  WARUNG_SESSION_MAX_AGE_SECONDS,
  buildClearSessionCookie,
  buildSessionCookie,
  getAdminCredentials,
  isSessionVersionValid,
  normalizeEmail,
  normalizeNamaWarung,
  requireSession,
  resolveSessionVersion,
  signWarungSessionToken,
  toEmailKey,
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
  WarungEmailConflictError,
  WarungNotFoundError,
  updateWarungAccountAtomic,
} from './_lib/warungEmails.js';

/**
 * GET /api/auth-me — Cek sesi aktif (Admin 24 jam ketat atau Warung sliding 7 hari + adminWhatsapp privat).
 * PATCH /api/auth-me — Ubah nama warung, email, atau nomor WA warung aktif
 *   (ubah email/nomorWa wajib verifikasi passwordSaatIni; ubah email naikkan sessionVersion).
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'GET' && req.method !== 'PATCH') {
      return methodNotAllowedResponse(['GET', 'PATCH']);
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
            email: session.email,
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
        return jsonWithCookie(
          {
            error: 'Akun warung Anda sedang dinonaktifkan. Hubungi Admin Kasbonin.',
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
          email: warung.email ?? session.email,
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

      const currentEmailKey = typeof data.emailKey === 'string' ? data.emailKey : '';
      const currentNomorWa = typeof data.nomorWa === 'string' ? data.nomorWa : '';

      const nextEmail =
        parsed.data.email !== undefined ? normalizeEmail(parsed.data.email) : undefined;
      const nextEmailKey = nextEmail !== undefined ? toEmailKey(nextEmail) : undefined;
      const isChangingEmail = nextEmailKey !== undefined && nextEmailKey !== currentEmailKey;

      const nextNomorWa = parsed.data.nomorWa !== undefined ? parsed.data.nomorWa : undefined;
      const isChangingWa = nextNomorWa !== undefined && nextNomorWa !== currentNomorWa;

      if (isChangingEmail || isChangingWa) {
        if (!parsed.data.passwordSaatIni) {
          return errorResponse(
            'Password saat ini wajib diisi untuk mengubah email atau nomor WhatsApp.',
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

      if (isChangingEmail && nextEmail) {
        const adminCreds = getAdminCredentials();
        if (adminCreds && nextEmail === adminCreds.email) {
          return errorResponse('Email ini dicadangkan untuk akun Admin.', 409);
        }
      }

      const updatedAt = new Date().toISOString();
      const updates: Record<string, unknown> = {};

      if (parsed.data.namaWarung !== undefined) {
        const nextNama = normalizeNamaWarung(parsed.data.namaWarung);
        updates.namaWarung = nextNama;
        updates.namaWarungKey = toNamaWarungKey(nextNama);
      }

      if (nextNomorWa !== undefined) {
        updates.nomorWa = nextNomorWa;
      }

      let nextSessionVersion = resolveSessionVersion(data.sessionVersion);
      if (isChangingEmail) {
        nextSessionVersion += 1;
        updates.sessionVersion = nextSessionVersion;
      }

      let updatedData: Partial<WarungDoc>;
      try {
        updatedData = await updateWarungAccountAtomic(db, {
          idWarung: doc.id,
          ...(isChangingEmail ? { nextEmail, nextEmailKey } : {}),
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
        if (err instanceof WarungEmailConflictError) {
          return errorResponse(err.message, 409);
        }
        throw err;
      }

      const finalProfile = toWarungProfile(doc.id, updatedData);
      const token = await signWarungSessionToken({
        idWarung: doc.id,
        namaWarung: finalProfile.namaWarung,
        email: finalProfile.email ?? session.email,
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
