import { randomUUID } from 'node:crypto';
import {
  WARUNG_SESSION_MAX_AGE_SECONDS,
  buildSessionCookie,
  hashSecret,
  normalizeNamaWarung,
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
  verifySameOriginMutation,
} from './_lib/http.js';
import { createIpRateLimiter, getClientIp } from './_lib/rateLimit.js';
import {
  countCollectionDocs,
  createEmptyWarungUsageStats,
  getStorageQuotaConfig,
} from './_lib/storageQuota.js';
import { notifyAdminWarungRegistered } from './_lib/telegram.js';
import {
  authRegisterSchema,
  parseJsonBody,
  toWarungProfile,
  type WarungDoc,
} from './_lib/validation.js';
import {
  WarungPhoneConflictError,
  createWarungAccountAtomic,
} from './_lib/warungPhones.js';

const registerRateLimiter = createIpRateLimiter({
  windowMs: 10 * 60 * 1000, // 10 menit
  maxAttempts: 5,
});

export function resetRegisterRateLimitForTests(): void {
  registerRateLimiter.reset();
}

const PUBLIC_REGISTER_STATUS_CACHE = 'public, s-maxage=30, stale-while-revalidate=60';

/**
 * GET /api/auth-register — Status publik ringan pendaftaran mandiri (tanpa membocorkan info sensitif).
 * POST /api/auth-register — Daftar akun warung baru langsung aktif dengan pengaman anti-spam senyap
 *   (Nomor HP unik & non-dummy, honeypot, rate-limit per IP, batas kuota akun, & saklar tutup pendaftaran).
 */
export default {
  async fetch(req: Request): Promise<Response> {
    if (req.method !== 'GET' && req.method !== 'POST') {
      return methodNotAllowedResponse(['GET', 'POST']);
    }

    const originError = verifySameOriginMutation(req);
    if (originError) {
      return originError;
    }

    try {
      const db = getFirestoreDb();
      const config = await getStorageQuotaConfig(db);

      if (req.method === 'GET') {
        if (!config.allowSelfRegister) {
          return jsonResponse(
            { allowSelfRegister: false, quotaFull: false },
            { status: 200, headers: { 'Cache-Control': PUBLIC_REGISTER_STATUS_CACHE } },
          );
        }

        const totalWarungs = await countCollectionDocs(db.collection('warung'));
        const quotaFull = totalWarungs >= config.maxWarungAccounts;

        return jsonResponse(
          {
            allowSelfRegister: true,
            quotaFull,
          },
          { status: 200, headers: { 'Cache-Control': PUBLIC_REGISTER_STATUS_CACHE } },
        );
      }

      if (!config.allowSelfRegister) {
        return errorResponse(
          'Pendaftaran mandiri sedang ditutup. Hubungi Admin Kasbonin untuk pembuatan akun.',
          403,
          undefined,
          'registration_closed',
        );
      }

      const clientIp = getClientIp(req);
      const nowMs = Date.now();
      if (registerRateLimiter.isLimited(clientIp, nowMs)) {
        return errorResponse(
          'Terlalu banyak percobaan pendaftaran. Coba lagi dalam beberapa menit.',
          429,
          undefined,
          'rate_limited',
        );
      }

      const parsed = await parseJsonBody(req, authRegisterSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      // Field honeypot tersembunyi
      if (parsed.data.website && parsed.data.website.trim().length > 0) {
        return errorResponse('Permintaan pendaftaran tidak valid.', 400);
      }

      registerRateLimiter.recordAttempt(clientIp, nowMs);

      const totalWarungs = await countCollectionDocs(db.collection('warung'));
      if (totalWarungs >= config.maxWarungAccounts) {
        return errorResponse(
          'Kapasitas akun warung sedang penuh. Silakan hubungi Admin Kasbonin.',
          409,
          undefined,
          'registration_closed',
        );
      }

      const idWarung = randomUUID();
      const namaWarung = normalizeNamaWarung(parsed.data.namaWarung);
      const nomorWa = parsed.data.nomorWa;
      const nowIso = new Date(nowMs).toISOString();
      const passwordHash = await hashSecret(parsed.data.password);

      const baseDocData: WarungDoc = {
        namaWarung,
        namaWarungKey: toNamaWarungKey(namaWarung),
        nomorWa,
        phoneKey: nomorWa,
        passwordHash,
        isActive: true,
        accountStatus: 'active',
        approvedAt: nowIso,
        sessionVersion: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      const docData: WarungDoc = {
        ...baseDocData,
        usageStats: createEmptyWarungUsageStats(
          baseDocData as unknown as Record<string, unknown>,
          nowIso,
        ),
      };

      try {
        await createWarungAccountAtomic(db, {
          idWarung,
          docData,
          nowMs,
        });
      } catch (err) {
        if (err instanceof WarungPhoneConflictError) {
          return errorResponse(err.message, 409);
        }
        throw err;
      }

      await notifyAdminWarungRegistered({
        namaWarung,
        nomorWa,
      });

      const warung = toWarungProfile(idWarung, docData);
      const token = await signWarungSessionToken({
        idWarung: warung.idWarung,
        namaWarung: warung.namaWarung,
        nomorWa: warung.nomorWa ?? nomorWa,
        sessionVersion: 1,
      });
      const cookie = buildSessionCookie(token, req, WARUNG_SESSION_MAX_AGE_SECONDS);

      return jsonWithCookie(
        {
          role: 'warung',
          warung,
          message: 'Akun warung berhasil dibuat dan langsung aktif.',
        },
        cookie,
        201,
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses pendaftaran akun warung.');
    }
  },
};
