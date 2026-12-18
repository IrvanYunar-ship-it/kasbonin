import type { Firestore } from 'firebase-admin/firestore';
import {
  resolveAccountStatus,
  type WarungAccountStatus,
  type WarungDoc,
  type WarungQuotaOverride,
} from './validation.js';

export const SPARK_PLAN_LIMIT_BYTES = 1024 * 1024 * 1024; // 1 GiB
const SYSTEM_CONFIG_COLLECTION = 'system_config';
const STORAGE_QUOTA_DOC_ID = 'storage_quota';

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
  updatedAt?: string;
}

export interface AdminWarungSummary {
  idWarung: string;
  namaWarung: string;
  email?: string;
  nomorWa?: string;
  isActive: boolean;
  accountStatus: WarungAccountStatus;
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

  if (typeof candidate.maxPelanggan === 'number' && Number.isInteger(candidate.maxPelanggan) && candidate.maxPelanggan >= 1) {
    result.maxPelanggan = candidate.maxPelanggan;
  }
  if (typeof candidate.maxTransaksi === 'number' && Number.isInteger(candidate.maxTransaksi) && candidate.maxTransaksi >= 1) {
    result.maxTransaksi = candidate.maxTransaksi;
  }
  if (typeof candidate.maxBuktiBayar === 'number' && Number.isInteger(candidate.maxBuktiBayar) && candidate.maxBuktiBayar >= 0) {
    result.maxBuktiBayar = candidate.maxBuktiBayar;
  }
  if (typeof candidate.maxStorageBytes === 'number' && Number.isInteger(candidate.maxStorageBytes) && candidate.maxStorageBytes >= 100_000) {
    result.maxStorageBytes = candidate.maxStorageBytes;
  }

  return Object.keys(result).length > 0 ? result : null;
}

export async function getStorageQuotaConfig(db: Firestore): Promise<StorageQuotaConfig> {
  const snap = await db.collection(SYSTEM_CONFIG_COLLECTION).doc(STORAGE_QUOTA_DOC_ID).get();
  if (!snap.exists) {
    return { ...DEFAULT_STORAGE_QUOTA_CONFIG };
  }

  const raw = (snap.data() ?? {}) as Record<string, unknown>;
  return {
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
    ...(typeof raw.updatedAt === 'string' ? { updatedAt: raw.updatedAt } : {}),
  };
}

export async function markStorageAlertSent(db: Firestore, isoTimestamp: string): Promise<void> {
  await db
    .collection(SYSTEM_CONFIG_COLLECTION)
    .doc(STORAGE_QUOTA_DOC_ID)
    .set({ lastStorageAlertAt: isoTimestamp }, { merge: true });
}

export async function saveStorageQuotaConfig(
  db: Firestore,
  patch: Partial<Omit<StorageQuotaConfig, 'updatedAt' | 'adminWhatsapp'>> & {
    adminWhatsapp?: string | null;
  },
): Promise<StorageQuotaConfig> {
  const current = await getStorageQuotaConfig(db);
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

  return nextConfig;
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

export async function computeWarungSummary(
  db: Firestore,
  idWarung: string,
  warungData: Partial<WarungDoc>,
  config: StorageQuotaConfig,
): Promise<AdminWarungSummary> {
  const warungRef = db.collection('warung').doc(idWarung);
  const [pelangganSnap, transaksiSnap] = await Promise.all([
    warungRef.collection('pelanggan').get(),
    warungRef.collection('transaksi').get(),
  ]);

  let estimatedBytes = estimateDocumentBytes(warungData as Record<string, unknown>);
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
    ...(typeof warungData.approvedAt === 'string' ? { approvedAt: warungData.approvedAt } : {}),
    pelangganCount: pelangganSnap.docs.length,
    transaksiCount: transaksiSnap.docs.length,
    buktiBayarCount,
    estimatedBytes,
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
    Math.min(100, (totalEstimatedBytes / Math.max(1, config.globalStorageLimitBytes)) * 100).toFixed(2),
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
