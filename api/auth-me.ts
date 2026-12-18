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
  jsonResponse,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http.js';
import {
  authMePatchSchema,
  parseJsonBody,
  resolveAccountStatus,
  toWarungProfile,
  type WarungDoc,
} from './_lib/validation.js';

/**
 * GET /api/auth-me — Cek sesi aktif (Admin 24 jam ketat atau Warung sliding 7 hari).
 * PATCH /api/auth-me — Ubah nama warung yang sedang login.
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
        const warung = toWarungProfile(doc.id, data);
        const refreshedToken = await signWarungSessionToken({
          idWarung: warung.idWarung,
          namaWarung: warung.namaWarung,
          email: warung.email ?? session.email,
          sessionVersion: resolveSessionVersion(data.sessionVersion),
        });
        return jsonWithCookie(
          { role: 'warung', warung },
          buildSessionCookie(refreshedToken, req, WARUNG_SESSION_MAX_AGE_SECONDS),
          200,
        );
      }

      const parsed = await parseJsonBody(req, authMePatchSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      const nextNama = normalizeNamaWarung(parsed.data.namaWarung);
      const nextKey = toNamaWarungKey(nextNama);
      const updatedAt = new Date().toISOString();

      await warungRef.update({
        namaWarung: nextNama,
        namaWarungKey: nextKey,
        updatedAt,
      });

      const updatedData: Partial<WarungDoc> = {
        ...data,
        namaWarung: nextNama,
        namaWarungKey: nextKey,
        updatedAt,
      };

      const token = await signWarungSessionToken({
        idWarung: doc.id,
        namaWarung: nextNama,
        email: typeof data.email === 'string' ? data.email : session.email,
        sessionVersion: resolveSessionVersion(updatedData.sessionVersion),
      });
      const cookie = buildSessionCookie(token, req, WARUNG_SESSION_MAX_AGE_SECONDS);

      return jsonWithCookie(
        {
          warung: toWarungProfile(doc.id, updatedData),
        },
        cookie,
        200,
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses sesi warung.');
    }
  },
};
