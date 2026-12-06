import {
  buildClearSessionCookie,
  buildSessionCookie,
  hashSecret,
  isSessionVersionValid,
  requireSession,
  resolveSessionVersion,
  signSessionToken,
  verifySecret,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http.js';
import { authPasswordSchema, parseJsonBody, type WarungDoc } from './_lib/validation.js';

/**
 * POST /api/auth-password — Verifikasi password lama & simpan hash password baru (wajib online).
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return methodNotAllowedResponse(['POST']);
    }

    const session = await requireSession(req);
    if (!session) {
      return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
    }

    const parsed = await parseJsonBody(req, authPasswordSchema);
    if (!parsed.ok) {
      return parsed.response;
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

      if (!data.passwordHash || !(await verifySecret(parsed.data.passwordLama, data.passwordHash))) {
        return errorResponse('Password lama tidak sesuai.', 400);
      }

      const passwordHash = await hashSecret(parsed.data.passwordBaru);
      const nextSessionVersion = resolveSessionVersion(data.sessionVersion) + 1;
      const updatedAt = new Date().toISOString();

      await warungRef.update({
        passwordHash,
        sessionVersion: nextSessionVersion,
        updatedAt,
      });

      const refreshedToken = await signSessionToken({
        idWarung: doc.id,
        namaWarung: typeof data.namaWarung === 'string' ? data.namaWarung : session.namaWarung,
        sessionVersion: nextSessionVersion,
      });
      return jsonWithCookie({ ok: true }, buildSessionCookie(refreshedToken, req), 200);
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memperbarui password.');
    }
  },
};
