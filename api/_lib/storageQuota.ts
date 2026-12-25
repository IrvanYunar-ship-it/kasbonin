import type { Firestore } from 'firebase-admin/firestore';
import {
  resolveAccountStatus,
  type WarungAccountStatus,
  type WarungDoc,
  type WarungQuotaOverride,
  type WarungUsageStats,
} from './validation.js';

export const SPARK_PLAN_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GiB
const SYSTEM_CONFIG_COLLECTION = 'system_config';
const STORAGE_QUOTA_DOC_ID = 'storage_quota';
const STORAGE_QUOTA_CACHE_TTL_MS = 60 * 1000; // 60 detik

interface CachedQuotaEntry {
  config: StorageQuotaConfig;
  expiresAt: number;
}

// WeakMap per instance Firestore: aman terhadap isolasi antar unit test mock,
// sekaligus efektif di production Vercel karena `getFirestoreDb()` singleton.
const quotaConfigCache = new WeakMap<Firestore, CachedQuotaEntry>();

export function invalidateStorageQuotaCache(db?: Firestore): void {
  if (db) {
    quotaConfigCache.delete(db);
  }
}

export interface EffectiveWarungQuota {
  maxPelanggan: number;
  maxTransaksi: number;
  maxBuktiBayar: number;
  maxStorageBytes: number;
}

export interface StorageQuotaConfig {
  maxWarungAccounts: number;
  maxPelangganPerWarung: number;
  maxTransaksiPerWarung: number;
  maxBuktiBayarPerWarung: number;
  maxStorageBytesPerWarung: number;
  globalStorageLimitBytes: number;
  warningThresholdPercent: number;
  allowSelfRegister: boolean;
  maxPendingAccounts: number;
  adminWhatsapp?: string;
  lastStorageAlertAt?: string;
  lastStorageCheckAt?: string;
  updatedAt?: string;
}

export interface AdminWarungSummary {
  idWarung: string;
  namaWarung: string;
  email?: string;
  nomorWa?: string;
  isActive: boolean;
  accountStatus: WarungAccountStatus;
  disabledReason?: string;
  approvedAt?: string;
  pelangganCount: number;
  transaksiCount: number;
  buktiBayarCount: number;
  estimatedBytes: number;
  quotaOverride?: WarungQuotaOverride | null;
  effectiveQuota: EffectiveWarungQuota;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminStorageOverview {
  config: StorageQuotaConfig;
  totalWarung: number;
  activeWarung: number;
  totalPelanggan: number;
  totalTransaksi: number;
  totalBuktiBayar: number;
  totalEstimatedBytes: number;
  sparkPlanLimitBytes: number;
  usagePercent: number;
  status: 'normal' | 'warning' | 'critical';
  perWarung: AdminWarungSummary[];
  generatedAt: string;
}

export const DEFAULT_STORAGE_QUOTA_CONFIG: StorageQuotaConfig = {
  maxWarungAccounts: 50,
  maxPelangganPerWarung: 500,
  maxTransaksiPerWarung: 5000,
  maxBuktiBayarPerWarung: 150,
  maxStorageBytesPerWarung: 15 * 1024 * 1024, // 15 MB
  globalStorageLimitBytes: 800 * 1024 * 1024, // 800 MB (margin aman di bawah 1 GiB Spark Plan)
  warningThresholdPercent: 80,
  allowSelfRegister: true,
  maxPendingAccounts: 15,
};

function positiveIntOrDefault(value: unknown, fallback: number, min = 0): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= min) {
    return value;
  }
  return fallback;
}

export function normalizeQuotaOverride(raw: unknown): WarungQuotaOverride | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const candidate = raw as Record<string, unknown>;
  const result: WarungQuotaOverride = {};

  if (
    typeof candidate.maxPelanggan === 'number' &&
    Number.isInteger(candidate.maxPelanggan) &&
    candidate.maxPelanggan >= 1
  ) {
    result.maxPelanggan = candidate.maxPelanggan;
  }
  if (
    typeof candidate.maxTransaksi === 'number' &&
    Number.isInteger(candidate.maxTransaksi) &&
    candidate.maxTransaksi >= 1
  ) {
    result.maxTransaksi = candidate.maxTransaksi;
  }
  if (
    typeof candidate.maxBuktiBayar === 'number' &&
    Number.isInteger(candidate.maxBuktiBayar) &&
    candidate.maxBuktiBayar >= 0
  ) {
    result.maxBuktiBayar = candidate.maxBuktiBayar;
  }
  if (
    typeof candidate.maxStorageBytes === 'number' &&
    Number.isInteger(candidate.maxStorageBytes) &&
    candidate.maxStorageBytes >= 100_000
  ) {
    result.maxStorageBytes = candidate.maxStorageBytes;
  }

  return Object.keys(result).length > 0 ? result : null;
}

export function normalizeWarungUsageStats(raw: unknown): WarungUsageStats | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const candidate = raw as Record<string, unknown>;
  const pelangganCount = candidate.pelangganCount;
  const transaksiCount = candidate.transaksiCount;
  const buktiBayarCount = candidate.buktiBayarCount;
  const estimatedBytes = candidate.estimatedBytes;

  if (
    typeof pelangganCount !== 'number' ||
    !Number.isInteger(pelangganCount) ||
    pelangganCount < 0 ||
    typeof transaksiCount !== 'number' ||
    !Number.isInteger(transaksiCount) ||
    transaksiCount < 0 ||
    typeof buktiBayarCount !== 'number' ||
    !Number.isInteger(buktiBayarCount) ||
    buktiBayarCount < 0 ||
    typeof estimatedBytes !== 'number' ||
    !Number.isFinite(estimatedBytes) ||
    estimatedBytes < 0
  ) {
    return null;
  }

  return {
    pelangganCount,
    transaksiCount,
    buktiBayarCount,
    estimatedBytes: Math.round(estimatedBytes),
    ...(typeof candidate.updatedAt === 'string' && candidate.updatedAt
      ? { updatedAt: candidate.updatedAt }
      : {}),
  };
}

export function createEmptyWarungUsageStats(
  warungData: Record<string, unknown>,
  updatedAt = new Date().toISOString(),
): WarungUsageStats {
  const { usageStats: _ignored, ...baseDoc } = warungData;
  return {
    pelangganCount: 0,
    transaksiCount: 0,
    buktiBayarCount: 0,
    estimatedBytes: estimateDocumentBytes(baseDoc),
    updatedAt,
  };
}

/**
 * Menghitung jumlah dokumen dalam koleksi memakai Firestore Aggregation Query `.count().get()`
 * (hanya 1 read per 1.000 dokumen), dengan fallback `.get().docs.length` untuk mock test.
 */
export async function countCollectionDocs(
  collectionRef: FirebaseFirestore.CollectionReference,
): Promise<number> {
  const withCount = collectionRef as FirebaseFirestore.CollectionReference & {
    count?: () => { get: () => Promise<{ data: () => { count: number } }> };
  };
  if (typeof withCount.count === 'function') {
    const aggSnap = await withCount.count().get();
    const count = aggSnap.data()?.count;
    if (typeof count === 'number' && Number.isFinite(count) && count >= 0) {
      return count;
    }
  }
  const snap = await collectionRef.get();
  return snap.docs.length;
}

export async function getStorageQuotaConfig(
  db: Firestore,
  options?: { bypassCache?: boolean },
): Promise<StorageQuotaConfig> {
  const now = Date.now();
  if (!options?.bypassCache) {
    const cached = quotaConfigCache.get(db);
    if (cached && now < cached.expiresAt) {
      return { ...cached.config };
    }
  }

  const snap = await db.collection(SYSTEM_CONFIG_COLLECTION).doc(STORAGE_QUOTA_DOC_ID).get();
  if (!snap.exists) {
    const fallback = { ...DEFAULT_STORAGE_QUOTA_CONFIG };
    quotaConfigCache.set(db, {
      config: fallback,
      expiresAt: now + STORAGE_QUOTA_CACHE_TTL_MS,
    });
    return { ...fallback };
  }

  const raw = (snap.data() ?? {}) as Record<string, unknown>;
  const resolved: StorageQuotaConfig = {
    maxWarungAccounts: positiveIntOrDefault(
      raw.maxWarungAccounts,
      DEFAULT_STORAGE_QUOTA_CONFIG.maxWarungAccounts,
      1,
    ),
    maxPelangganPerWarung: positiveIntOrDefault(
      raw.maxPelangganPerWarung,
      DEFAULT_STORAGE_QUOTA_CONFIG.maxPelangganPerWarung,
      1,
    ),
    maxTransaksiPerWarung: positiveIntOrDefault(
      raw.maxTransaksiPerWarung,
      DEFAULT_STORAGE_QUOTA_CONFIG.maxTransaksiPerWarung,
      1,
    ),
    maxBuktiBayarPerWarung: positiveIntOrDefault(
      raw.maxBuktiBayarPerWarung,
      DEFAULT_STORAGE_QUOTA_CONFIG.maxBuktiBayarPerWarung,
      0,
    ),
    maxStorageBytesPerWarung: positiveIntOrDefault(
      raw.maxStorageBytesPerWarung,
      DEFAULT_STORAGE_QUOTA_CONFIG.maxStorageBytesPerWarung,
      100_000,
    ),
    globalStorageLimitBytes: positiveIntOrDefault(
      raw.globalStorageLimitBytes,
      DEFAULT_STORAGE_QUOTA_CONFIG.globalStorageLimitBytes,
      1_000_000,
    ),
    warningThresholdPercent: positiveIntOrDefault(
      raw.warningThresholdPercent,
      DEFAULT_STORAGE_QUOTA_CONFIG.warningThresholdPercent,
      50,
    ),
    allowSelfRegister:
      typeof raw.allowSelfRegister === 'boolean'
        ? raw.allowSelfRegister
        : DEFAULT_STORAGE_QUOTA_CONFIG.allowSelfRegister,
    maxPendingAccounts: positiveIntOrDefault(
      raw.maxPendingAccounts,
      DEFAULT_STORAGE_QUOTA_CONFIG.maxPendingAccounts,
      1,
    ),
    ...(typeof raw.adminWhatsapp === 'string' && raw.adminWhatsapp.trim().length > 0
      ? { adminWhatsapp: raw.adminWhatsapp.trim() }
      : {}),
    ...(typeof raw.lastStorageAlertAt === 'string' && raw.lastStorageAlertAt.trim().length > 0
      ? { lastStorageAlertAt: raw.lastStorageAlertAt.trim() }
      : {}),
    ...(typeof raw.lastStorageCheckAt === 'string' && raw.lastStorageCheckAt.trim().length > 0
      ? { lastStorageCheckAt: raw.lastStorageCheckAt.trim() }
      : {}),
    ...(typeof raw.updatedAt === 'string' ? { updatedAt: raw.updatedAt } : {}),
  };

  quotaConfigCache.set(db, {
    config: resolved,
    expiresAt: now + STORAGE_QUOTA_CACHE_TTL_MS,
  });
  return { ...resolved };
}

export async function markStorageAlertSent(db: Firestore, isoTimestamp: string): Promise<void> {
  await db
    .collection(SYSTEM_CONFIG_COLLECTION)
    .doc(STORAGE_QUOTA_DOC_ID)
    .set(
      {
        lastStorageAlertAt: isoTimestamp,
        lastStorageCheckAt: isoTimestamp,
      },
      { merge: true },
    );
  invalidateStorageQuotaCache(db);
}

export async function markStorageCheckCompleted(
  db: Firestore,
  isoTimestamp: string,
): Promise<void> {
  await db
    .collection(SYSTEM_CONFIG_COLLECTION)
    .doc(STORAGE_QUOTA_DOC_ID)
    .set({ lastStorageCheckAt: isoTimestamp }, { merge: true });
  invalidateStorageQuotaCache(db);
}

export async function saveStorageQuotaConfig(
  db: Firestore,
  patch: Partial<Omit<StorageQuotaConfig, 'updatedAt' | 'adminWhatsapp'>> & {
    adminWhatsapp?: string | null;
  },
): Promise<StorageQuotaConfig> {
  const current = await getStorageQuotaConfig(db, { bypassCache: true });
  const updatedAt = new Date().toISOString();
  const { adminWhatsapp: rawAdminWa, ...restPatch } = patch;
  const nextConfig: StorageQuotaConfig = {
    ...current,
    ...restPatch,
    updatedAt,
  };

  if (rawAdminWa !== undefined) {
    const trimmed = typeof rawAdminWa === 'string' ? rawAdminWa.trim() : '';
    if (trimmed.length > 0) {
      nextConfig.adminWhatsapp = trimmed;
    } else {
      delete nextConfig.adminWhatsapp;
    }
  }

  await db
    .collection(SYSTEM_CONFIG_COLLECTION)
    .doc(STORAGE_QUOTA_DOC_ID)
    .set(nextConfig);

  quotaConfigCache.set(db, {
    config: nextConfig,
    expiresAt: Date.now() + STORAGE_QUOTA_CACHE_TTL_MS,
  });
  return { ...nextConfig };
}

export function estimateDocumentBytes(docData: Record<string, unknown>): number {
  try {
    return Buffer.byteLength(JSON.stringify(docData), 'utf8') + 64;
  } catch {
    return 128;
  }
}

export function resolveEffectiveWarungQuota(
  config: StorageQuotaConfig,
  override?: WarungQuotaOverride | null,
): EffectiveWarungQuota {
  return {
    maxPelanggan: override?.maxPelanggan ?? config.maxPelangganPerWarung,
    maxTransaksi: override?.maxTransaksi ?? config.maxTransaksiPerWarung,
    maxBuktiBayar: override?.maxBuktiBayar ?? config.maxBuktiBayarPerWarung,
    maxStorageBytes: override?.maxStorageBytes ?? config.maxStorageBytesPerWarung,
  };
}

/**
 * Menghitung ulang statistik pemakaian 1 warung secara penuh (1× lazy backfill untuk warung lama
 * atau pasca purge foto lama) lalu menyimpannya ke `warung/{idWarung}.usageStats`.
 */
export async function recalculateAndPersistWarungUsageStats(
  db: Firestore,
  idWarung: string,
  warungData: Partial<WarungDoc>,
): Promise<WarungUsageStats> {
  const warungRef = db.collection('warung').doc(idWarung);
  const [pelangganSnap, transaksiSnap] = await Promise.all([
    warungRef.collection('pelanggan').get(),
    warungRef.collection('transaksi').get(),
  ]);

  const { usageStats: _ignored, ...baseWarung } = warungData as Record<string, unknown>;
  let estimatedBytes = estimateDocumentBytes(baseWarung);
  for (const doc of pelangganSnap.docs) {
    estimatedBytes += estimateDocumentBytes(doc.data() as Record<string, unknown>);
  }

  let buktiBayarCount = 0;
  for (const doc of transaksiSnap.docs) {
    const data = doc.data() as Record<string, unknown>;
    estimatedBytes += estimateDocumentBytes(data);
    if (typeof data.buktiBayarDataUrl === 'string' && data.buktiBayarDataUrl.length > 0) {
      buktiBayarCount += 1;
    }
  }

  const stats: WarungUsageStats = {
    pelangganCount: pelangganSnap.docs.length,
    transaksiCount: transaksiSnap.docs.length,
    buktiBayarCount,
    estimatedBytes,
    updatedAt: new Date().toISOString(),
  };

  try {
    await warungRef.set({ usageStats: stats }, { merge: true });
  } catch {
    // Abaikan jika gagal backfill (mis. dokumen sedang dihapus); statistik tetap dikembalikan.
  }

  return stats;
}

export async function computeWarungSummary(
  db: Firestore,
  idWarung: string,
  warungData: Partial<WarungDoc>,
  config: StorageQuotaConfig,
): Promise<AdminWarungSummary> {
  const existingStats = normalizeWarungUsageStats(warungData.usageStats);
  const stats =
    existingStats ?? (await recalculateAndPersistWarungUsageStats(db, idWarung, warungData));

  const quotaOverride = normalizeQuotaOverride(warungData.quotaOverride);
  const effectiveQuota = resolveEffectiveWarungQuota(config, quotaOverride);
  const accountStatus = resolveAccountStatus(warungData);

  return {
    idWarung,
    namaWarung: typeof warungData.namaWarung === 'string' ? warungData.namaWarung : '',
    ...(typeof warungData.email === 'string' && warungData.email.trim().length > 0
      ? { email: warungData.email }
      : {}),
    ...(typeof warungData.nomorWa === 'string' && warungData.nomorWa.trim().length > 0
      ? { nomorWa: warungData.nomorWa }
      : {}),
    isActive: accountStatus === 'active',
    accountStatus,
    ...(typeof warungData.disabledReason === 'string' && warungData.disabledReason.trim().length > 0
      ? { disabledReason: warungData.disabledReason.trim() }
      : {}),
    ...(typeof warungData.approvedAt === 'string' ? { approvedAt: warungData.approvedAt } : {}),
    pelangganCount: stats.pelangganCount,
    transaksiCount: stats.transaksiCount,
    buktiBayarCount: stats.buktiBayarCount,
    estimatedBytes: stats.estimatedBytes,
    quotaOverride,
    effectiveQuota,
    ...(typeof warungData.createdAt === 'string' ? { createdAt: warungData.createdAt } : {}),
    ...(typeof warungData.updatedAt === 'string' ? { updatedAt: warungData.updatedAt } : {}),
  };
}

export async function computeAdminStorageOverview(db: Firestore): Promise<AdminStorageOverview> {
  const [config, warungSnap] = await Promise.all([
    getStorageQuotaConfig(db),
    db.collection('warung').get(),
  ]);

  const perWarung = await Promise.all(
    warungSnap.docs.map((doc) =>
      computeWarungSummary(db, doc.id, doc.data() as Partial<WarungDoc>, config),
    ),
  );

  perWarung.sort((a, b) => b.estimatedBytes - a.estimatedBytes);

  let activeWarung = 0;
  let totalPelanggan = 0;
  let totalTransaksi = 0;
  let totalBuktiBayar = 0;
  let totalEstimatedBytes = 0;

  for (const item of perWarung) {
    if (item.isActive) activeWarung += 1;
    totalPelanggan += item.pelangganCount;
    totalTransaksi += item.transaksiCount;
    totalBuktiBayar += item.buktiBayarCount;
    totalEstimatedBytes += item.estimatedBytes;
  }

  const usagePercent = Number(
    Math.min(100, (totalEstimatedBytes / Math.max(1, config.globalStorageLimitBytes)) * 100).toFixed(
      2,
    ),
  );
  const status: 'normal' | 'warning' | 'critical' =
    totalEstimatedBytes >= config.globalStorageLimitBytes || usagePercent >= 95
      ? 'critical'
      : usagePercent >= config.warningThresholdPercent
        ? 'warning'
        : 'normal';

  return {
    config,
    totalWarung: perWarung.length,
    activeWarung,
    totalPelanggan,
    totalTransaksi,
    totalBuktiBayar,
    totalEstimatedBytes,
    sparkPlanLimitBytes: SPARK_PLAN_LIMIT_BYTES,
    usagePercent,
    status,
    perWarung,
    generatedAt: new Date().toISOString(),
  };
}
