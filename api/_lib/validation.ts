import { z } from 'zod';
import { errorResponse } from './http.js';

export type WarungAccountStatus = 'pending' | 'active' | 'disabled';

export interface WarungQuotaOverride {
  maxPelanggan?: number;
  maxTransaksi?: number;
  maxBuktiBayar?: number;
  maxStorageBytes?: number;
}

export interface WarungUsageStats {
  pelangganCount: number;
  transaksiCount: number;
  buktiBayarCount: number;
  estimatedBytes: number;
  updatedAt?: string;
}

export interface WarungDoc {
  namaWarung: string;
  namaWarungKey: string;
  email?: string;
  emailKey?: string;
  nomorWa?: string;
  phoneKey?: string;
  passwordHash: string;
  isActive?: boolean;
  accountStatus?: WarungAccountStatus;
  disabledReason?: string;
  approvedAt?: string;
  quotaOverride?: WarungQuotaOverride | null;
  usageStats?: WarungUsageStats | null;
  sessionVersion?: number;
  createdAt?: string;
  updatedAt?: string;
}

export function resolveAccountStatus(data: {
  accountStatus?: unknown;
  isActive?: unknown;
}): WarungAccountStatus {
  if (
    data.accountStatus === 'pending' ||
    data.accountStatus === 'active' ||
    data.accountStatus === 'disabled'
  ) {
    return data.accountStatus;
  }
  return data.isActive === false ? 'disabled' : 'active';
}

export type SyncFailureReason =
  | 'warung_name_conflict'
  | 'invalid_payload'
  | 'forbidden_entity'
  | 'quota_exceeded'
  | 'account_disabled'
  | 'server_error';

export interface SyncFailedItem {
  id: number;
  reason: SyncFailureReason;
  message?: string;
  permanent: boolean;
}

export interface WarungProfile {
  idWarung: string;
  namaWarung: string;
  email?: string;
  nomorWa?: string;
  isActive?: boolean;
  accountStatus?: WarungAccountStatus;
  disabledReason?: string;
  approvedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export type DendaSkema = 'sekali' | 'harian' | 'bulanan';

export interface CloudPelanggan {
  idPelanggan: string;
  idWarung: string;
  nama: string;
  catatan: string;
  nomorWa?: string;
  jatuhTempo?: string;
  dendaNominal?: number;
  dendaSkema?: DendaSkema;
  dendaKeterangan?: string;
  dendaDibebaskan?: boolean;
  totalUtang: number;
  totalBayar: number;
  sisaUtang: number;
  status: 'belum_lunas' | 'lunas';
  lastDate: string;
  lastNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CloudTransaksiItem {
  nama: string;
  qty: number;
  harga: number;
}

export interface CloudTransaksi {
  idTransaksi: string;
  idPelanggan: string;
  idWarung: string;
  tipe: 'utang' | 'bayar';
  nominal: number;
  catatanBarang: string;
  items?: CloudTransaksiItem[];
  buktiBayarDataUrl?: string;
  buktiBayarSizeBytes?: number;
  isDenda?: boolean;
  tanggal: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Memastikan field sensitif (`passwordHash`, `emailKey`, `phoneKey`, `namaWarungKey`)
 * tidak pernah ikut dikirim ke browser.
 */
export function toWarungProfile(idWarung: string, data: Partial<WarungDoc>): WarungProfile {
  const accountStatus = resolveAccountStatus(data);
  const profile: WarungProfile = {
    idWarung,
    namaWarung: typeof data.namaWarung === 'string' ? data.namaWarung : '',
    isActive: accountStatus === 'active',
    accountStatus,
  };

  if (typeof data.email === 'string' && data.email.trim().length > 0) {
    profile.email = data.email;
  }
  if (typeof data.nomorWa === 'string' && data.nomorWa.trim().length > 0) {
    profile.nomorWa = data.nomorWa;
  }
  if (typeof data.approvedAt === 'string') {
    profile.approvedAt = data.approvedAt;
  }
  if (typeof data.disabledReason === 'string' && data.disabledReason.trim().length > 0) {
    profile.disabledReason = data.disabledReason.trim();
  }
  if (typeof data.createdAt === 'string') {
    profile.createdAt = data.createdAt;
  }
  if (typeof data.updatedAt === 'string') {
    profile.updatedAt = data.updatedAt;
  }

  return profile;
}

export const namaWarungSchema = z
  .string()
  .trim()
  .min(1, 'Nama warung wajib diisi.')
  .max(80, 'Nama warung maksimal 80 karakter.');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Format email tidak valid.')
  .max(120, 'Email maksimal 120 karakter.');

export const passwordSchema = z
  .string()
  .min(6, 'Password minimal 6 karakter.')
  .max(128, 'Password maksimal 128 karakter.');

export const currentPasswordSchema = z
  .string()
  .min(1, 'Password wajib diisi.')
  .max(128, 'Password terlalu panjang.');

export function normalizeNomorWa(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export const nomorWaRequiredSchema = z
  .string()
  .trim()
  .min(1, 'Nomor WhatsApp wajib diisi.')
  .transform(normalizeNomorWa)
  .refine(
    (val) => /^\d{9,15}$/.test(val),
    'Format nomor WhatsApp tidak valid (9–15 digit, contoh: 081234567890).',
  );

export const nomorWaOptionalSchema = z
  .string()
  .trim()
  .transform((val) => (val === '' ? '' : normalizeNomorWa(val)))
  .refine(
    (val) => val === '' || /^\d{9,15}$/.test(val),
    'Format nomor WhatsApp tidak valid (9–15 digit, contoh: 081234567890).',
  );

export function isDummyPhoneNumber(normalizedPhone: string): boolean {
  const digits = normalizedPhone.replace(/[^\d]/g, '');
  if (!digits) return true;

  // Periksa bagian lokal setelah kode negara 62 (atau seluruh digit)
  const subscriber = digits.startsWith('62') ? digits.slice(2) : digits;
  const targets = [digits, subscriber].filter((s) => s.length >= 6);

  for (const seq of targets) {
    // 1. Semua digit sama atau >= 6 digit identik berurutan (misal 08111111111 / 62800000000)
    if (/^(\d)\1+$/.test(seq) || /(\d)\1{5,}/.test(seq)) {
      return true;
    }

    // 2. Urutan angka naik/turun >= 6 digit berturut-turut (misal 1234567890, 987654321)
    let ascRun = 1;
    let descRun = 1;
    for (let i = 1; i < seq.length; i += 1) {
      const prev = seq.charCodeAt(i - 1) - 48;
      const curr = seq.charCodeAt(i) - 48;
      if (curr === (prev + 1) % 10) {
        ascRun += 1;
      } else {
        ascRun = 1;
      }
      if (curr === (prev + 9) % 10) {
        descRun += 1;
      } else {
        descRun = 1;
      }
      if (ascRun >= 6 || descRun >= 6) {
        return true;
      }
    }

    // 3. Pola pendek 2-3 digit yang diulang penuh (misal 081212121212 / 812121212)
    const repeatCandidates = seq.startsWith('8') && seq.length >= 7 ? [seq, seq.slice(1)] : [seq];
    for (const candidate of repeatCandidates) {
      for (const unitLen of [2, 3]) {
        if (candidate.length >= unitLen * 3) {
          const unit = candidate.slice(0, unitLen);
          const repeated = unit
            .repeat(Math.ceil(candidate.length / unitLen))
            .slice(0, candidate.length);
          if (repeated === candidate) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

export function isValidWarungPhoneNormalized(normalizedPhone: string): boolean {
  return /^628\d{7,12}$/.test(normalizedPhone) && !isDummyPhoneNumber(normalizedPhone);
}

export const warungPhoneRequiredSchema = z
  .string()
  .trim()
  .min(1, 'Nomor HP / WhatsApp wajib diisi.')
  .transform(normalizeNomorWa)
  .refine(
    (val) => /^628\d{7,12}$/.test(val),
    'Format nomor HP tidak valid (10–15 digit, diawali 08 atau 628).',
  )
  .refine(
    (val) => !isDummyPhoneNumber(val),
    'Nomor HP tidak valid atau terdeteksi sebagai nomor contoh/palsu.',
  );

export const authLoginSchema = z.object({
  identifier: z
    .string()
    .trim()
    .min(1, 'Nomor HP atau username wajib diisi.')
    .max(120, 'Nomor HP atau username terlalu panjang.'),
  password: currentPasswordSchema,
});

export const authRegisterSchema = z.object({
  namaWarung: namaWarungSchema,
  nomorWa: warungPhoneRequiredSchema,
  password: passwordSchema,
  website: z.string().max(200).optional(),
});

export const authMePatchSchema = z
  .object({
    namaWarung: namaWarungSchema.optional(),
    nomorWa: warungPhoneRequiredSchema.optional(),
    passwordSaatIni: currentPasswordSchema.optional(),
  })
  .refine(
    (data) => data.namaWarung !== undefined || data.nomorWa !== undefined,
    'Minimal satu data profil (nama warung atau nomor WhatsApp) wajib diisi.',
  );

export const authPasswordSchema = z.object({
  passwordLama: currentPasswordSchema,
  passwordBaru: passwordSchema,
});

export const firestoreDocIdSchema = z
  .string()
  .trim()
  .min(1, 'ID dokumen wajib diisi.')
  .max(128, 'ID dokumen terlalu panjang.')
  .refine(
    (val) => !val.includes('/') && val !== '.' && val !== '..' && !/^__.*__$/.test(val),
    'ID dokumen tidak valid.',
  );

export const warungQuotaOverrideSchema = z
  .object({
    maxPelanggan: z.number().int().min(1).max(100_000).optional(),
    maxTransaksi: z.number().int().min(1).max(1_000_000).optional(),
    maxBuktiBayar: z.number().int().min(0).max(50_000).optional(),
    maxStorageBytes: z.number().int().min(100_000).max(1_073_741_824).optional(),
  })
  .strict();

export const disabledReasonSchema = z
  .string()
  .trim()
  .max(240, 'Alasan nonaktif maksimal 240 karakter.');

export const adminCreateWarungSchema = z.object({
  namaWarung: namaWarungSchema,
  nomorWa: warungPhoneRequiredSchema,
  password: passwordSchema,
  isActive: z.boolean().optional().default(true),
  disabledReason: disabledReasonSchema.nullable().optional(),
  quotaOverride: warungQuotaOverrideSchema.nullable().optional(),
});

export const adminUpdateWarungSchema = z.object({
  idWarung: firestoreDocIdSchema,
  action: z.literal('approve').optional(),
  namaWarung: namaWarungSchema.optional(),
  nomorWa: warungPhoneRequiredSchema.optional(),
  isActive: z.boolean().optional(),
  disabledReason: disabledReasonSchema.nullable().optional(),
  passwordBaru: passwordSchema.optional(),
  quotaOverride: warungQuotaOverrideSchema.nullable().optional(),
});

export const adminDeleteWarungSchema = z.union([
  z.object({
    action: z.literal('purge_pending'),
  }),
  z.object({
    idWarung: firestoreDocIdSchema,
  }),
]);

export const adminStoragePatchSchema = z.object({
  maxWarungAccounts: z.number().int().min(1).max(10_000).optional(),
  maxPelangganPerWarung: z.number().int().min(1).max(100_000).optional(),
  maxTransaksiPerWarung: z.number().int().min(1).max(1_000_000).optional(),
  maxBuktiBayarPerWarung: z.number().int().min(0).max(50_000).optional(),
  maxStorageBytesPerWarung: z.number().int().min(100_000).max(1_073_741_824).optional(),
  globalStorageLimitBytes: z.number().int().min(1_000_000).max(1_073_741_824).optional(),
  warningThresholdPercent: z.number().int().min(50).max(95).optional(),
  allowSelfRegister: z.boolean().optional(),
  adminWhatsapp: nomorWaOptionalSchema.nullable().optional(),
});

export const adminPurgeProofsSchema = z.object({
  action: z.literal('purge_old_proofs'),
  olderThanDays: z.number().int().min(1).max(3650),
  idWarung: firestoreDocIdSchema.optional(),
});

export const syncQueueItemSchema = z.object({
  id: z.number().int().nonnegative().optional(),
  entityType: z.enum(['pelanggan', 'transaksi', 'warung']),
  entityId: firestoreDocIdSchema,
  action: z.enum(['upsert', 'delete']),
  payload: z.record(z.unknown()),
  createdAt: z.string().min(1, 'createdAt wajib diisi.').max(64),
  attempts: z.number().int().nonnegative().optional().default(0),
});

export const syncPushSchema = z.object({
  items: z.array(syncQueueItemSchema).max(500, 'Maksimal 500 item per permintaan sinkronisasi.'),
});

const MAX_MONETARY_AMOUNT = 100_000_000_000;
export const DEFAULT_MAX_JSON_BODY_BYTES = 32 * 1024; // 32 KB untuk endpoint auth & admin
export const SYNC_MAX_JSON_BODY_BYTES = 3_500_000; // 3,5 MB (margin aman di bawah limit 4,5 MB Vercel)

export const pelangganUpsertPayloadSchema = z.object({
  idPelanggan: firestoreDocIdSchema.optional(),
  nama: z.string().trim().min(1, 'Nama pelanggan wajib diisi.').max(120),
  catatan: z.string().max(500).optional().default(''),
  nomorWa: z.string().trim().max(32).optional(),
  jatuhTempo: z.string().trim().max(64).optional(),
  dendaNominal: z.number().finite().min(0).max(1_000_000_000).optional(),
  dendaSkema: z.enum(['sekali', 'harian', 'bulanan']).optional(),
  dendaKeterangan: z.string().trim().max(160).optional(),
  dendaDibebaskan: z.boolean().optional(),
  totalUtang: z.number().finite().min(0).max(MAX_MONETARY_AMOUNT),
  totalBayar: z.number().finite().min(0).max(MAX_MONETARY_AMOUNT),
  sisaUtang: z.number().finite().min(0).max(MAX_MONETARY_AMOUNT),
  status: z.enum(['belum_lunas', 'lunas']),
  lastDate: z.string().min(1).max(64),
  lastNote: z.string().max(500).optional(),
  createdAt: z.string().min(1).max(64),
  updatedAt: z.string().min(1).max(64),
});

export const transaksiItemSchema = z.object({
  nama: z.string().trim().min(1, 'Nama barang wajib diisi.').max(120),
  qty: z.number().int().min(1).max(9999),
  harga: z.number().finite().positive().max(1_000_000_000),
});

export const buktiBayarDataUrlSchema = z
  .string()
  .max(150_000, 'Ukuran foto bukti pembayaran melebihi batas (maks. 100 KB).')
  .refine(
    (val) => /^data:image\/(webp|jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(val),
    'Format foto bukti pembayaran tidak valid.',
  );

export const transaksiUpsertPayloadSchema = z.object({
  idTransaksi: firestoreDocIdSchema.optional(),
  idPelanggan: firestoreDocIdSchema,
  tipe: z.enum(['utang', 'bayar']),
  nominal: z.number().finite().positive().max(MAX_MONETARY_AMOUNT),
  catatanBarang: z.string().max(500).optional().default(''),
  items: z.array(transaksiItemSchema).max(100).optional(),
  buktiBayarDataUrl: buktiBayarDataUrlSchema.optional(),
  buktiBayarSizeBytes: z.number().int().min(0).max(110_000).optional(),
  isDenda: z.boolean().optional(),
  tanggal: z.string().min(1).max(64),
  createdAt: z.string().min(1).max(64),
  updatedAt: z.string().min(1).max(64),
});

export const warungUpsertPayloadSchema = z.object({
  namaWarung: namaWarungSchema,
  updatedAt: z.string().min(1).max(64).optional(),
});

export async function parseJsonBody<T>(
  req: Request,
  schema: z.ZodType<T>,
  options?: { maxBytes?: number },
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  const maxBytes = options?.maxBytes ?? DEFAULT_MAX_JSON_BODY_BYTES;
  const contentLengthHeader = req.headers.get('content-length');
  if (contentLengthHeader) {
    const declaredBytes = Number.parseInt(contentLengthHeader, 10);
    if (Number.isFinite(declaredBytes) && declaredBytes > maxBytes) {
      return {
        ok: false,
        response: errorResponse('Ukuran permintaan melebihi batas yang diizinkan.', 413),
      };
    }
  }

  let rawText: string;
  try {
    rawText = await req.text();
  } catch {
    return {
      ok: false,
      response: errorResponse('Format JSON permintaan tidak valid.', 400),
    };
  }

  if (Buffer.byteLength(rawText, 'utf8') > maxBytes) {
    return {
      ok: false,
      response: errorResponse('Ukuran permintaan melebihi batas yang diizinkan.', 413),
    };
  }

  let raw: unknown;
  try {
    raw = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: errorResponse('Format JSON permintaan tidak valid.', 400),
    };
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return {
      ok: false,
      response: errorResponse(
        firstIssue?.message ?? 'Data permintaan tidak valid.',
        400,
        parsed.error.flatten(),
      ),
    };
  }

  return { ok: true, data: parsed.data };
}
