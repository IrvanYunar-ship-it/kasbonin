import { randomUUID } from 'node:crypto';
import {
  getAdminCredentials,
  hashSecret,
  normalizeEmail,
  normalizeNamaWarung,
  toEmailKey,
  toNamaWarungKey,
} from './_lib/auth.js';
import { getFirestoreDb } from './_lib/firebase.js';
import {
  errorResponse,
  handleUnexpectedError,
  jsonResponse,
  methodNotAllowedResponse,
} from './_lib/http.js';
import { getStorageQuotaConfig } from './_lib/storageQuota.js';
import {
  authRegisterSchema,
  parseJsonBody,
  resolveAccountStatus,
  type WarungDoc,
} from './_lib/validation.js';
import { WarungEmailConflictError, createWarungAccountAtomic } from './_lib/warungEmails.js';

const IP_COOLDOWN_MS = 30_000; // 30 detik cooldown ringan per IP
const MAX_COOLDOWN_ENTRIES = 500;
const registerCooldownByIp = new Map<string, number>();

export function resetRegisterCooldownForTests(): void {
  registerCooldownByIp.clear();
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

function pruneExpiredCooldowns(nowMs: number): void {
  if (registerCooldownByIp.size <= MAX_COOLDOWN_ENTRIES) {
    return;
  }
  for (const [ip, ts] of registerCooldownByIp.entries()) {
    if (nowMs - ts >= IP_COOLDOWN_MS) {
      registerCooldownByIp.delete(ip);
    }
  }
}

/**
 * GET /api/auth-register — Status publik ringan pendaftaran mandiri (tanpa membocorkan jumlah akun).
 * POST /api/auth-register — Daftar mandiri akun warung berstatus awal `pending` (Menunggu Konfirmasi Admin)
 *   dengan 4 lapis anti-spam ringan: saklar `allowSelfRegister`, honeypot, cooldown IP, dan batas antrean.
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
          return jsonResponse({ allowSelfRegister: false, queueFull: false }, { status: 200 });
        }

        const warungSnap = await db.collection('warung').get();
        let pendingCount = 0;
        for (const doc of warungSnap.docs) {
          const data = doc.data() as Partial<WarungDoc>;
          if (resolveAccountStatus(data) === 'pending') {
            pendingCount += 1;
          }
        }

        const queueFull =
          pendingCount >= config.maxPendingAccounts ||
          warungSnap.docs.length >= config.maxWarungAccounts;

        return jsonResponse(
          {
            allowSelfRegister: true,
            queueFull,
          },
          { status: 200 },
        );
      }

      // Lapis 1: Cek saklar pendaftaran mandiri
      if (!config.allowSelfRegister) {
        return errorResponse(
          'Pendaftaran mandiri sedang ditutup. Hubungi Admin Kasbonin untuk pembuatan akun.',
          403,
          undefined,
          'registration_closed',
        );
      }

      const parsed = await parseJsonBody(req, authRegisterSchema);
      if (!parsed.ok) {
        return parsed.response;
      }

      // Lapis 2: Field honeypot tersembunyi (bot otomatis biasanya mengisi field ini)
      if (parsed.data.website && parsed.data.website.trim().length > 0) {
        return errorResponse('Permintaan pendaftaran tidak valid.', 400);
      }

      // Lapis 3: Cooldown ringan per-IP di memori server
      const clientIp = getClientIp(req);
      const nowMs = Date.now();
      pruneExpiredCooldowns(nowMs);
      const lastAttempt = registerCooldownByIp.get(clientIp);
      if (lastAttempt !== undefined && nowMs - lastAttempt < IP_COOLDOWN_MS) {
        return errorResponse(
          'Terlalu banyak percobaan pendaftaran. Coba lagi dalam beberapa detik.',
          429,
          undefined,
          'rate_limited',
        );
      }

      // Lapis 4: Batas keras antrean pending & total akun warung
      const warungSnap = await db.collection('warung').get();
      let pendingCount = 0;
      for (const doc of warungSnap.docs) {
        const data = doc.data() as Partial<WarungDoc>;
        if (resolveAccountStatus(data) === 'pending') {
          pendingCount += 1;
        }
      }

      if (
        pendingCount >= config.maxPendingAccounts ||
        warungSnap.docs.length >= config.maxWarungAccounts
      ) {
        return errorResponse(
          'Antrean pendaftaran sedang penuh. Silakan coba lagi nanti atau hubungi Admin Kasbonin.',
          409,
          undefined,
          'registration_closed',
        );
      }

      const email = normalizeEmail(parsed.data.email);
      const adminCreds = getAdminCredentials();
      if (adminCreds && email === adminCreds.email) {
        return errorResponse('Email sudah digunakan oleh akun lain.', 409);
      }

      const idWarung = randomUUID();
      const namaWarung = normalizeNamaWarung(parsed.data.namaWarung);
      const nowIso = new Date().toISOString();
      const passwordHash = await hashSecret(parsed.data.password);

      const docData: WarungDoc = {
        namaWarung,
        namaWarungKey: toNamaWarungKey(namaWarung),
        email,
        emailKey: toEmailKey(email),
        nomorWa: parsed.data.nomorWa,
        passwordHash,
        isActive: false,
        accountStatus: 'pending',
        sessionVersion: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      try {
        await createWarungAccountAtomic(db, { idWarung, docData });
      } catch (err) {
        if (err instanceof WarungEmailConflictError) {
          return errorResponse(err.message, 409);
        }
        throw err;
      }

      registerCooldownByIp.set(clientIp, nowMs);

      return jsonResponse(
        {
          status: 'pending',
          email,
          message:
            'Pendaftaran diterima. Akun Anda sedang menunggu konfirmasi Admin sebelum dapat masuk.',
        },
        { status: 201 },
      );
    } catch (error) {
      return handleUnexpectedError(error, 'Gagal memproses pendaftaran akun warung.');
    }
  },
};
