import type { Context } from '@netlify/functions';
import {
  buildClearSessionCookie,
  hashSecret,
  requireSession,
  verifySecret,
} from './_lib/auth';
import { getFirestoreDb } from './_lib/firebase';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http';
import { authPasswordSchema, parseJsonBody, type WarungDoc } from './_lib/validation';

/**
 * POST /api/auth-password — Verifikasi password lama & simpan hash password baru (wajib online).
 */
export default async function handler(req: Request, _context: Context): Promise<Response> {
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
    if (!data.passwordHash || !(await verifySecret(parsed.data.passwordLama, data.passwordHash))) {
      return errorResponse('Password lama tidak sesuai.', 400);
    }

    const passwordHash = await hashSecret(parsed.data.passwordBaru);
    const updatedAt = new Date().toISOString();

    await warungRef.update({
      passwordHash,
      updatedAt,
    });

    return jsonResponse({ ok: true }, { status: 200 });
  } catch (error) {
    return handleUnexpectedError(error, 'Gagal memperbarui password.');
  }
}
