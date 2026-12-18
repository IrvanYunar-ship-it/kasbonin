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
import { INVITE_CODES_COLLECTION } from './_lib/inviteCodes.js';
import { getStorageQuotaConfig } from './_lib/storageQuota.js';
import { notifyAdminWarungRegistered } from './_lib/telegram.js';
import {
  authRegisterSchema,
  parseJsonBody,
  toWarungProfile,
  type WarungDoc,
} from './_lib/validation.js';
import {
  InviteCodeExpiredError,
  InviteCodeInvalidError,
  InviteCodeUsedError,
  WarungPhoneConflictError,
  createWarungAccountAtomic,
} from './_lib/warungPhones.js';

const FAILED_WINDOW_MS = 10 * 60 * 1000; // 10 menit
const MAX_FAILED_ATTEMPTS_PER_IP = 5;
const MAX_TRACKED_IPS = 500;

interface FailedAttemptEntry {
  count: number;
  resetAt: number;
}

const failedRegisterAttemptsByIp = new Map<string, FailedAttemptEntry>();

export function resetRegisterRateLimitForTests(): void {
  failedRegisterAttemptsByIp.clear();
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
  if (failedRegisterAttemptsByIp.size <= MAX_TRACKED_IPS) {
    return;
  }
  for (const [ip, entry] of failedRegisterAttemptsByIp.entries()) {
    if (nowMs >= entry.resetAt) {
      failedRegisterAttemptsByIp.delete(ip);
    }
  }
}

function isIpRateLimited(ip: string, nowMs: number): boolean {
  pruneExpiredRateLimits(nowMs);
  const entry = failedRegisterAttemptsByIp.get(ip);
  if (!entry) return false;
  if (nowMs >= entry.resetAt) {
    failedRegisterAttemptsByIp.delete(ip);
    return false;
  }
  return entry.count >= MAX_FAILED_ATTEMPTS_PER_IP;
}

function recordFailedAttempt(ip: string, nowMs: number): void {
  const current = failedRegisterAttemptsByIp.get(ip);
  if (!current || nowMs >= current.resetAt) {
    failedRegisterAttemptsByIp.set(ip, {
      count: 1,
      resetAt: nowMs + FAILED_WINDOW_MS,
    });
    return;
  }
  current.count += 1;
}

/**
 * GET /api/auth-register — Status publik ringan pendaftaran mandiri (tanpa membocorkan info sensitif).
 * POST /api/auth-register — Daftar akun warung baru menggunakan Kode Undangan 4 angka sekali pakai
 *   + Nomor HP non-dummy; akun langsung aktif dan mendapat cookie sesi 7 hari.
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
          'Terlalu banyak percobaan kode undangan gagal. Coba lagi dalam beberapa menit.',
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
        inviteCodeUsed: parsed.data.kodeUndangan,
        passwordHash,
        isActive: true,
        accountStatus: 'active',
        approvedAt: nowIso,
        sessionVersion: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      let inviteLabel: string | undefined;
      try {
        const created = await createWarungAccountAtomic(db, {
          idWarung,
          docData,
          inviteCode: parsed.data.kodeUndangan,
          nowMs,
        });
        inviteLabel = created.inviteLabel;
      } catch (err) {
        if (err instanceof InviteCodeExpiredError) {
          recordFailedAttempt(clientIp, nowMs);
          await db.collection(INVITE_CODES_COLLECTION).doc(parsed.data.kodeUndangan).delete();
          return errorResponse(err.message, 400, undefined, 'invite_code_expired');
        }
        if (err instanceof InviteCodeUsedError) {
          recordFailedAttempt(clientIp, nowMs);
          return errorResponse(err.message, 400, undefined, 'invite_code_used');
        }
        if (err instanceof InviteCodeInvalidError) {
          recordFailedAttempt(clientIp, nowMs);
          return errorResponse(err.message, 400, undefined, 'invalid_invite_code');
        }
        if (err instanceof WarungPhoneConflictError) {
          return errorResponse(err.message, 409);
        }
        throw err;
      }

      failedRegisterAttemptsByIp.delete(clientIp);

      await notifyAdminWarungRegistered({
        namaWarung,
        nomorWa,
        inviteCode: parsed.data.kodeUndangan,
        inviteLabel,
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
