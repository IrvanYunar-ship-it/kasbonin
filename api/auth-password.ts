import {
  WARUNG_SESSION_MAX_AGE_SECONDS,
  buildClearSessionCookie,
  buildSessionCookie,
  hashSecret,
  isSessionVersionValid,
  requireSession,
  resolveSessionVersion,
  signWarungSessionToken,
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
  authPasswordSchema,
  parseJsonBody,
  resolveAccountStatus,
  type WarungDoc,
} from './_lib/validation.js';

const passwordRateLimiter = createIpRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 menit
  maxAttempts: 10,
});

export function resetPasswordRateLimitForTests(): void {
  passwordRateLimiter.reset();
}

/**
 * POST /api/auth-password — Verifikasi password lama & simpan hash password baru (khusus Warung, wajib online).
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

    const session = await requireSession(req);
    if (!session) {
      return errorResponse('Sesi tidak aktif. Silakan masuk kembali.', 401);
    }

    if (session.role !== 'warung') {
      return errorResponse(
        'Password Admin hanya dapat diubah melalui pengaturan environment server.',
        403,
      );
    }

    const clientIp = getClientIp(req);
    const nowMs = Date.now();
    const rateKey = `${clientIp}:${session.idWarung}`;
    if (passwordRateLimiter.isLimited(rateKey, nowMs)) {
      return errorResponse(
        'Terlalu banyak percobaan ubah password. Coba lagi dalam beberapa menit.',
        429,
        undefined,
        'rate_limited',
      );
    }

    const parsed = await parseJsonBody(req, authPasswordSchema);
    if (!parsed.ok) {
      return parsed.response;
    }

    passwordRateLimiter.recordAttempt(rateKey, nowMs);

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

      const refreshedToken = await signWarungSessionToken({
        idWarung: doc.id,
        namaWarung: typeof data.namaWarung === 'string' ? data.namaWarung : session.namaWarung,
        nomorWa: typeof data.nomorWa === 'string' ? data.nomorWa : session.nomorWa,
        sessionVersion: nextSessionVersion,
      });
      return jsonWithCookie(
        { ok: true },
        buildSessionCookie(refreshedToken, req, WARUNG_SESSION_MAX_AGE_SECONDS),
        200,
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memperbarui password.');
    }
  },
};
