import { randomUUID } from 'node:crypto';
import {
  hashSecret,
  normalizeNamaWarung,
  toNamaWarungKey,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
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
  resolveAccountStatus,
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
const UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/auth-register — Status publik ringan pendaftaran mandiri (tanpa membocorkan info sensitif).
 * POST /api/auth-register — Daftar akun warung baru berstatus pending (menunggu persetujuan Admin)
 *   dengan pengaman anti-spam senyap (Nomor HP unik & non-dummy, honeypot, rate-limit per IP, batas kuota akun, & saklar tutup pendaftaran).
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
        const checkId = new URL(req.url).searchParams.get('checkId')?.trim() ?? '';
        if (checkId) {
          if (!UUID_V4_PATTERN.test(checkId)) {
            return errorResponse('Parameter checkId tidak valid.', 400);
          }

          const snap = await db.collection('warung').doc(checkId).get();
          if (!snap.exists) {
            return jsonResponse(
              { status: 'rejected' },
              { status: 200, headers: { 'Cache-Control': 'no-store' } },
            );
          }

          const status = resolveAccountStatus(snap.data() as Partial<WarungDoc>);
          return jsonResponse(
            { status },
            { status: 200, headers: { 'Cache-Control': 'no-store' } },
          );
        }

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
        isActive: false,
        accountStatus: 'pending',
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
        idWarung,
        namaWarung,
        nomorWa,
      });

      const warung = toWarungProfile(idWarung, docData);

      return jsonResponse(
        {
          role: 'warung',
          status: 'pending',
          warung,
          message:
            'Pendaftaran berhasil dikirim. Akun Anda menunggu persetujuan Admin sebelum dapat masuk.',
        },
        { status: 201 },
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses pendaftaran akun warung.');
    }
  },
};
