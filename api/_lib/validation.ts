import { z } from 'zod';
import { errorResponse } from './http.js';

export interface WarungDoc {
  namaWarung: string;
  namaWarungKey: string;
  passwordHash: string;
  recoveryCodeHash: string;
  sessionVersion?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type SyncFailureReason =
  | 'warung_name_conflict'
  | 'invalid_payload'
  | 'forbidden_entity'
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
  createdAt?: string;
  updatedAt?: string;
}

export interface CloudPelanggan {
  idPelanggan: string;
  idWarung: string;
  nama: string;
  catatan: string;
  totalUtang: number;
  totalBayar: number;
  sisaUtang: number;
  status: 'belum_lunas' | 'lunas';
  lastDate: string;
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
  tanggal: string;
  createdAt: string;
  updatedAt: string;
}

/**
 * Memastikan field sensitif (`passwordHash`, `recoveryCodeHash`, `namaWarungKey`)
 * tidak pernah ikut dikirim ke browser.
 */
export function toWarungProfile(idWarung: string, data: Partial<WarungDoc>): WarungProfile {
  const profile: WarungProfile = {
    idWarung,
    namaWarung: typeof data.namaWarung === 'string' ? data.namaWarung : '',
  };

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

export const passwordSchema = z
  .string()
  .min(4, 'Password minimal 4 karakter.')
  .max(128, 'Password maksimal 128 karakter.');

export const currentPasswordSchema = z
  .string()
  .min(1, 'Password wajib diisi.')
  .max(128, 'Password terlalu panjang.');

export const recoveryCodeSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .refine(
    (val) => /^WRG-\d{4}-[A-Z0-9]{4}$/.test(val),
    'Format kode pemulihan harus WRG-XXXX-XXXX.',
  );

export const authRegisterSchema = z.object({
  namaWarung: namaWarungSchema,
  password: passwordSchema,
});

export const authLoginSchema = z.object({
  namaWarung: namaWarungSchema,
  password: currentPasswordSchema,
});

export const authMePatchSchema = z.object({
  namaWarung: namaWarungSchema,
});

export const authPasswordSchema = z.object({
  passwordLama: currentPasswordSchema,
  passwordBaru: passwordSchema,
});

export const authRecoveryCodeSchema = z.object({
  password: currentPasswordSchema,
});

export const authResetSchema = z.object({
  namaWarung: namaWarungSchema,
  recoveryCode: recoveryCodeSchema,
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

export const pelangganUpsertPayloadSchema = z.object({
  idPelanggan: firestoreDocIdSchema.optional(),
  nama: z.string().trim().min(1, 'Nama pelanggan wajib diisi.').max(120),
  catatan: z.string().max(500).optional().default(''),
  totalUtang: z.number().finite().min(0),
  totalBayar: z.number().finite().min(0),
  sisaUtang: z.number().finite().min(0),
  status: z.enum(['belum_lunas', 'lunas']),
  lastDate: z.string().min(1).max(64),
  createdAt: z.string().min(1).max(64),
  updatedAt: z.string().min(1).max(64),
});

export const transaksiItemSchema = z.object({
  nama: z.string().trim().min(1, 'Nama barang wajib diisi.').max(120),
  qty: z.number().int().min(1).max(9999),
  harga: z.number().finite().positive().max(1_000_000_000),
});

export const transaksiUpsertPayloadSchema = z.object({
  idTransaksi: firestoreDocIdSchema.optional(),
  idPelanggan: firestoreDocIdSchema,
  tipe: z.enum(['utang', 'bayar']),
  nominal: z.number().finite().positive(),
  catatanBarang: z.string().max(500).optional().default(''),
  items: z.array(transaksiItemSchema).max(100).optional(),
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
): Promise<{ ok: true; data: T } | { ok: false; response: Response }> {
  let raw: unknown;
  try {
    raw = await req.json();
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
