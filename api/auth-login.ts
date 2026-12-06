import {
  buildSessionCookie,
  resolveSessionVersion,
  signSessionToken,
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
import { authLoginSchema, parseJsonBody, toWarungProfile, type WarungDoc } from './_lib/validation.js';

/**
 * POST /api/auth-login — Verifikasi kredensial warung & set cookie JWT HttpOnly.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return methodNotAllowedResponse(['POST']);
    }

    const parsed = await parseJsonBody(req, authLoginSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    try {
      const namaWarungKey = toNamaWarungKey(parsed.data.namaWarung);
      const db = getFirestoreDb();
      const snapshot = await db
        .collection('warung')
        .where('namaWarungKey', '==', namaWarungKey)
        .limit(1)
        .get();

      if (snapshot.empty) {
        return errorResponse('Nama warung atau password salah.', 401);
      }

      const doc = snapshot.docs[0];
      const data = doc.data() as Partial<WarungDoc>;
      if (!data.passwordHash || !(await verifySecret(parsed.data.password, data.passwordHash))) {
        return errorResponse('Nama warung atau password salah.', 401);
      }

      const warung = toWarungProfile(doc.id, data);
      const token = await signSessionToken({
        idWarung: warung.idWarung,
        namaWarung: warung.namaWarung,
        sessionVersion: resolveSessionVersion(data.sessionVersion),
      });
      const cookie = buildSessionCookie(token, req);

      return jsonWithCookie({ warung }, cookie, 200);
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal masuk ke akun warung.');
    }
  },
};
