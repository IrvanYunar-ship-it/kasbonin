import {
  ADMIN_SESSION_MAX_AGE_SECONDS,
  WARUNG_SESSION_MAX_AGE_SECONDS,
  buildSessionCookie,
  resolveSessionVersion,
  signAdminSessionToken,
  signWarungSessionToken,
  verifyAdminCredentials,
  verifySecret,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonWithCookie,
  methodNotAllowedResponse,
  verifySameOriginMutation,
} from './_lib/http.js';
import { createIpRateLimiter, getClientIp } from './_lib/rateLimit.js';
import {
  authLoginSchema,
  normalizeNomorWa,
  parseJsonBody,
  resolveAccountStatus,
  toWarungProfile,
  type WarungDoc,
} from './_lib/validation.js';

const GENERIC_LOGIN_ERROR = 'Nomor HP / username atau password salah.';

const loginRateLimiter = createIpRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 menit
  maxAttempts: 15,
});

export function resetLoginRateLimitForTests(): void {
  loginRateLimiter.reset();
}

/**
 * POST /api/auth-login — Verifikasi kredensial Admin (Username + Password via env)
 * atau Warung (Nomor HP + Password via Firestore) & set cookie JWT HttpOnly.
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'POST') {
      return methodNotAllowedResponse(['POST']);
    }

    const originError = verifySameOriginMutation(req);
    if (originError) {
      return originError;
    }

    const clientIp = getClientIp(req);
    const nowMs = Date.now();
    if (loginRateLimiter.isLimited(clientIp, nowMs)) {
      return errorResponse(
        'Terlalu banyak percobaan masuk. Coba lagi dalam beberapa menit.',
        429,
        undefined,
        'rate_limited',
      );
    }

    const parsed = await parseJsonBody(req, authLoginSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    loginRateLimiter.recordAttempt(clientIp, nowMs);

    try {
      const adminMatch = verifyAdminCredentials(parsed.data.identifier, parsed.data.password);
      if (adminMatch) {
        const token = await signAdminSessionToken({
          username: adminMatch.username,
          adminFingerprint: adminMatch.fingerprint,
        });
        const cookie = buildSessionCookie(token, req, ADMIN_SESSION_MAX_AGE_SECONDS);
        return jsonWithCookie(
          {
            role: 'admin',
            admin: {
              role: 'admin',
              username: adminMatch.username,
            },
          },
          cookie,
          200,
        );
      }

      const phoneKey = normalizeNomorWa(parsed.data.identifier);
      if (!/^628\d{7,12}$/.test(phoneKey)) {
        return errorResponse(GENERIC_LOGIN_ERROR, 401);
      }

      const db = getFirestoreDb();
      let snapshot = await db
        .collection('warung')
        .where('phoneKey', '==', phoneKey)
        .limit(1)
        .get();

      if (snapshot.empty) {
        snapshot = await db
          .collection('warung')
          .where('nomorWa', '==', phoneKey)
          .limit(1)
          .get();
      }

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
          {
            idWarung: doc.id,
            namaWarung: data.namaWarung ?? '',
            nomorWa: data.nomorWa ?? '',
          },
          'account_pending',
        );
      }

      if (accountStatus === 'disabled') {
        const reason =
          typeof data.disabledReason === 'string' && data.disabledReason.trim().length > 0
            ? data.disabledReason.trim()
            : '';
        return errorResponse(
          reason
            ? `Akun warung Anda sedang dinonaktifkan (${reason}). Hubungi Admin Kasbonin.`
            : 'Akun warung Anda sedang dinonaktifkan. Hubungi Admin Kasbonin.',
          403,
          undefined,
          'account_disabled',
        );
      }

      const warung = toWarungProfile(doc.id, data);
      const token = await signWarungSessionToken({
        idWarung: warung.idWarung,
        namaWarung: warung.namaWarung,
        nomorWa: warung.nomorWa ?? phoneKey,
        sessionVersion: resolveSessionVersion(data.sessionVersion),
      });
      const cookie = buildSessionCookie(token, req, WARUNG_SESSION_MAX_AGE_SECONDS);

      return jsonWithCookie({ role: 'warung', warung }, cookie, 200);
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal masuk ke akun.');
    }
  },
};
