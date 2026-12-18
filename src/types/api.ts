import type { Pelanggan, SyncFailureReason, SyncQueueItem, Transaksi, UserRole } from './domain';

export interface ApiErrorResponse {
  error: string;
  details?: unknown;
}

export interface HealthResponse {
  status: 'ok';
  service: string;
  timestamp: string;
}

export interface WarungProfile {
  idWarung: string;
  namaWarung: string;
  email?: string;
  isActive?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminProfile {
  role: 'admin';
  email: string;
}

export interface AuthLoginRequest {
  email: string;
  password: string;
}

export interface AuthLoginResponse {
  role: UserRole;
  warung?: WarungProfile;
  admin?: AdminProfile;
}

export interface AuthLogoutResponse {
  ok: boolean;
}

export interface AuthMeGetResponse {
  role: UserRole;
  warung?: WarungProfile;
  admin?: AdminProfile;
}

export interface AuthMePatchRequest {
  namaWarung: string;
}

export interface AuthMePatchResponse {
  warung: WarungProfile;
}

export interface AuthPasswordRequest {
  passwordLama: string;
  passwordBaru: string;
}

export interface AuthPasswordResponse {
  ok: boolean;
}

export interface WarungQuotaOverride {
  maxPelanggan?: number;
  maxTransaksi?: number;
  maxBuktiBayar?: number;
  maxStorageBytes?: number;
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
  updatedAt?: string;
}

export interface AdminWarungSummary {
  idWarung: string;
  namaWarung: string;
  email: string;
  isActive: boolean;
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

export interface AdminAccountsListResponse {
  accounts: AdminWarungSummary[];
  config: StorageQuotaConfig;
  totalWarung: number;
  maxWarungAccounts: number;
}

export interface AdminCreateWarungRequest {
  namaWarung: string;
  email: string;
  password: string;
  isActive?: boolean;
  quotaOverride?: WarungQuotaOverride | null;
}

export interface AdminCreateWarungResponse {
  account: AdminWarungSummary;
}

export interface AdminUpdateWarungRequest {
  idWarung: string;
  namaWarung?: string;
  email?: string;
  isActive?: boolean;
  passwordBaru?: string;
  quotaOverride?: WarungQuotaOverride | null;
}

export interface AdminUpdateWarungResponse {
  account: AdminWarungSummary;
}

export interface AdminDeleteWarungRequest {
  idWarung: string;
}

export interface AdminDeleteWarungResponse {
  ok: boolean;
  idWarung: string;
  deletedPelanggan: number;
  deletedTransaksi: number;
}

export interface AdminStoragePatchRequest {
  maxWarungAccounts?: number;
  maxPelangganPerWarung?: number;
  maxTransaksiPerWarung?: number;
  maxBuktiBayarPerWarung?: number;
  maxStorageBytesPerWarung?: number;
  globalStorageLimitBytes?: number;
  warningThresholdPercent?: number;
}

export interface AdminStoragePatchResponse {
  config: StorageQuotaConfig;
}

export interface AdminPurgeProofsRequest {
  action: 'purge_old_proofs';
  olderThanDays: number;
  idWarung?: string;
}

export interface AdminPurgeProofsResponse {
  purgedCount: number;
  freedBytes: number;
  executedAt: string;
}

export type CloudPelanggan = Omit<Pelanggan, 'syncStatus'>;
export type CloudTransaksi = Omit<Transaksi, 'syncStatus'>;

export interface SyncPushRequest {
  items: SyncQueueItem[];
}

export interface SyncFailedItem {
  id: number;
  reason: SyncFailureReason;
  message?: string;
  permanent: boolean;
}

export interface SyncPushResponse {
  syncedIds: number[];
  failedIds?: number[];
  failedItems?: SyncFailedItem[];
  syncedAt: string;
}

export interface SyncPullResponse {
  warung: WarungProfile;
  pelanggan: CloudPelanggan[];
  transaksi: CloudTransaksi[];
  syncedAt: string;
}
