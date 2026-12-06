import {
  buildClearSessionCookie,
  generateRecoveryCode,
  hashSecret,
  isSessionVersionValid,
  requireSession,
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
import { authRecoveryCodeSchema, parseJsonBody, type WarungDoc } from './_lib/validation.js';

/**
 * POST /api/auth-recovery-code — Verifikasi password saat ini, regenerasi WRG-XXXX-XXXX baru & timpa recoveryCodeHash.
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

    const parsed = await parseJsonBody(req, authRecoveryCodeSchema);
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

      if (!data.passwordHash || !(await verifySecret(parsed.data.password, data.passwordHash))) {
        return errorResponse('Password tidak sesuai.', 400);
      }

      const recoveryCode = generateRecoveryCode();
      const recoveryCodeHash = await hashSecret(recoveryCode);
      const updatedAt = new Date().toISOString();

      await warungRef.update({
        recoveryCodeHash,
        updatedAt,
      });

      return jsonResponse({ recoveryCode }, { status: 200 });
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal membuat kode pemulihan baru.');
    }
  },
};
