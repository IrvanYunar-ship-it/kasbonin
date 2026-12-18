import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  WARUNG_SESSION_MAX_AGE_SECONDS,
  buildSessionCookie,
  resolveSessionVersion,
  signAdminSessionToken,
  signWarungSessionToken,
  toEmailKey,
  verifyAdminCredentials,
  verifySecret,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonWithCookie,
  methodNotAllowedResponse,
} from './_lib/http.js';
import {
  authLoginSchema,
  parseJsonBody,
  resolveAccountStatus,
  toWarungProfile,
  type WarungDoc,
} from './_lib/validation.js';

const GENERIC_LOGIN_ERROR = 'Email atau password salah.';

/**
 * POST /api/auth-login — Verifikasi kredensial Admin (env) atau Warung (Firestore)
 * menggunakan Email + Password & set cookie JWT HttpOnly.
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
      const adminMatch = verifyAdminCredentials(parsed.data.email, parsed.data.password);
      if (adminMatch) {
        const token = await signAdminSessionToken({
          email: adminMatch.email,
          adminFingerprint: adminMatch.fingerprint,
        });
        const cookie = buildSessionCookie(token, req, ADMIN_SESSION_MAX_AGE_SECONDS);
        return jsonWithCookie(
          {
            role: 'admin',
            admin: {
              role: 'admin',
              email: adminMatch.email,
            },
          },
          cookie,
          200,
        );
      }

      const emailKey = toEmailKey(parsed.data.email);
      const db = getFirestoreDb();
      const snapshot = await db
        .collection('warung')
        .where('emailKey', '==', emailKey)
        .limit(1)
        .get();

      if (snapshot.empty) {
        return errorResponse(GENERIC_LOGIN_ERROR, 401);
      }

      const doc = snapshot.docs[0];
      const data = doc.data() as Partial<WarungDoc>;
      if (!data.passwordHash || !(await verifySecret(parsed.data.password, data.passwordHash))) {
        return errorResponse(GENERIC_LOGIN_ERROR, 401);
      }

      const accountStatus = resolveAccountStatus(data);
      if (accountStatus === 'pending') {
        return errorResponse(
          'Akun Anda masih menunggu konfirmasi Admin.',
          403,
          undefined,
          'account_pending',
        );
      }

      if (accountStatus === 'disabled') {
        return errorResponse(
          'Akun warung Anda sedang dinonaktifkan. Hubungi Admin Kasbonin.',
          403,
          undefined,
          'account_disabled',
        );
      }

      const warung = toWarungProfile(doc.id, data);
      const token = await signWarungSessionToken({
        idWarung: warung.idWarung,
        namaWarung: warung.namaWarung,
        email: warung.email ?? emailKey,
        sessionVersion: resolveSessionVersion(data.sessionVersion),
      });
      const cookie = buildSessionCookie(token, req, WARUNG_SESSION_MAX_AGE_SECONDS);

      return jsonWithCookie({ role: 'warung', warung }, cookie, 200);
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal masuk ke akun.');
    }
  },
};
