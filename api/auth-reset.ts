import {
  buildClearSessionCookie,
  hashSecret,
  normalizeRecoveryCode,
  resolveSessionVersion,
  toNamaWarungKey,
  verifySecret,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http.js';
import { authResetSchema, parseJsonBody, type WarungDoc } from './_lib/validation.js';

/**
 * POST /api/auth-reset — Verifikasi kode pemulihan WRG-XXXX-XXXX & reset password warung.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return methodNotAllowedResponse(['POST']);
    }

    const parsed = await parseJsonBody(req, authResetSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    try {
      const namaWarungKey = toNamaWarungKey(parsed.data.namaWarung);
      const recoveryCode = normalizeRecoveryCode(parsed.data.recoveryCode);
      const db = getFirestoreDb();

      const snapshot = await db
        .collection('warung')
        .where('namaWarungKey', '==', namaWarungKey)
        .limit(1)
        .get();

      if (snapshot.empty) {
        return errorResponse('Nama warung atau kode pemulihan tidak cocok.', 400);
      }

      const doc = snapshot.docs[0];
      const data = doc.data() as Partial<WarungDoc>;
      if (!data.recoveryCodeHash || !(await verifySecret(recoveryCode, data.recoveryCodeHash))) {
        return errorResponse('Nama warung atau kode pemulihan tidak cocok.', 400);
      }

      const passwordHash = await hashSecret(parsed.data.passwordBaru);
      const nextSessionVersion = resolveSessionVersion(data.sessionVersion) + 1;
      const updatedAt = new Date().toISOString();

      await doc.ref.update({
        passwordHash,
        sessionVersion: nextSessionVersion,
        updatedAt,
      });

      return jsonWithCookie({ ok: true }, buildClearSessionCookie(req), 200);
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal mereset password warung.');
    }
  },
};
