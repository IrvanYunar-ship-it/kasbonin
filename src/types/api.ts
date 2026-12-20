import type {
  Pelanggan,
  SyncFailureReason,
  SyncQueueItem,
  Transaksi,
  UserRole,
  WarungAccountStatus,
} from './domain';

export type ApiErrorCode =
  | 'account_pending'
  | 'account_disabled'
  | 'registration_closed'
  | 'rate_limited';

export interface ApiErrorResponse {
  error: string;
  code?: ApiErrorCode;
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
  nomorWa?: string;
  isActive?: boolean;
  accountStatus?: WarungAccountStatus;
  approvedAt?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminProfile {
  role: 'admin';
  username: string;
}

export interface AuthRegisterStatusResponse {
  allowSelfRegister: boolean;
  quotaFull: boolean;
}

export type RegistrationCheckStatus = 'pending' | 'active' | 'disabled' | 'rejected';

export interface AuthRegisterCheckResponse {
  status: RegistrationCheckStatus;
}

export interface AuthRegisterRequest {
  namaWarung: string;
  nomorWa: string;
  password: string;
  website?: string;
}

export interface AuthRegisterResponse {
  role: 'warung';
  status?: 'pending' | 'active';
  warung: WarungProfile;
  message: string;
}

export interface AuthLoginRequest {
  identifier: string;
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
  adminWhatsapp?: string;
}

export interface AuthMePatchRequest {
  namaWarung?: string;
  nomorWa?: string;
  passwordSaatIni?: string;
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
  allowSelfRegister: boolean;
  adminWhatsapp?: string;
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

export interface AdminAccountsCounts {
  total: number;
  pending: number;
  active: number;
  disabled: number;
}

export interface AdminAccountsListResponse {
  accounts: AdminWarungSummary[];
  counts: AdminAccountsCounts;
  config: StorageQuotaConfig;
  totalWarung: number;
  maxWarungAccounts: number;
}

export interface AdminCreateWarungRequest {
  namaWarung: string;
  nomorWa: string;
  password: string;
  isActive?: boolean;
  quotaOverride?: WarungQuotaOverride | null;
}

export interface AdminCreateWarungResponse {
  account: AdminWarungSummary;
}

export interface AdminUpdateWarungRequest {
  idWarung: string;
  action?: 'approve';
  namaWarung?: string;
  nomorWa?: string;
  isActive?: boolean;
  passwordBaru?: string;
  quotaOverride?: WarungQuotaOverride | null;
}

export interface AdminUpdateWarungResponse {
  account: AdminWarungSummary;
}

export type AdminDeleteWarungRequest =
  | { idWarung: string }
  | { action: 'purge_pending' };

export interface AdminDeleteWarungResponse {
  ok: boolean;
  idWarung?: string;
  deletedPelanggan?: number;
  deletedTransaksi?: number;
  deletedCount?: number;
}

export interface AdminStoragePatchRequest {
  maxWarungAccounts?: number;
  maxPelangganPerWarung?: number;
  maxTransaksiPerWarung?: number;
  maxBuktiBayarPerWarung?: number;
  maxStorageBytesPerWarung?: number;
  globalStorageLimitBytes?: number;
  warningThresholdPercent?: number;
  allowSelfRegister?: boolean;
  adminWhatsapp?: string | null;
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
