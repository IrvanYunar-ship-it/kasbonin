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
} from './_lib/http.js';
import { getStorageQuotaConfig } from './_lib/storageQuota.js';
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

const REGISTER_WINDOW_MS = 10 * 60 * 1000; // 10 menit
const MAX_REGISTER_ATTEMPTS_PER_IP = 5;
const MAX_TRACKED_IPS = 500;

interface RegisterAttemptEntry {
  count: number;
  resetAt: number;
}

const registerAttemptsByIp = new Map<string, RegisterAttemptEntry>();

export function resetRegisterRateLimitForTests(): void {
  registerAttemptsByIp.clear();
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  return 'unknown';
}

function pruneExpiredRateLimits(nowMs: number): void {
  if (registerAttemptsByIp.size <= MAX_TRACKED_IPS) {
    return;
  }
  for (const [ip, entry] of registerAttemptsByIp.entries()) {
    if (nowMs >= entry.resetAt) {
      registerAttemptsByIp.delete(ip);
    }
  }
}

function isIpRateLimited(ip: string, nowMs: number): boolean {
  pruneExpiredRateLimits(nowMs);
  const entry = registerAttemptsByIp.get(ip);
  if (!entry) return false;
  if (nowMs >= entry.resetAt) {
    registerAttemptsByIp.delete(ip);
    return false;
  }
  return entry.count >= MAX_REGISTER_ATTEMPTS_PER_IP;
}

function recordRegisterAttempt(ip: string, nowMs: number): void {
  const current = registerAttemptsByIp.get(ip);
  if (!current || nowMs >= current.resetAt) {
    registerAttemptsByIp.set(ip, {
      count: 1,
      resetAt: nowMs + REGISTER_WINDOW_MS,
    });
    return;
  }
  current.count += 1;
}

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

    try {
      const db = getFirestoreDb();
      const config = await getStorageQuotaConfig(db);

      if (req.method === 'GET') {
        if (!config.allowSelfRegister) {
          return jsonResponse({ allowSelfRegister: false, quotaFull: false }, { status: 200 });
        }

        const warungSnap = await db.collection('warung').get();
        const quotaFull = warungSnap.docs.length >= config.maxWarungAccounts;

        return jsonResponse(
          {
            allowSelfRegister: true,
            quotaFull,
          },
          { status: 200 },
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
      if (isIpRateLimited(clientIp, nowMs)) {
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

      recordRegisterAttempt(clientIp, nowMs);

      const warungSnap = await db.collection('warung').get();
      if (warungSnap.docs.length >= config.maxWarungAccounts) {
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

      const docData: WarungDoc = {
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
