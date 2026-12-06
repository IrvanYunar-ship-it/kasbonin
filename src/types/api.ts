import type { Pelanggan, SyncFailureReason, SyncQueueItem, Transaksi } from './domain';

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
  createdAt?: string;
  updatedAt?: string;
}

export interface AuthRegisterRequest {
  namaWarung: string;
  password: string;
}

export interface AuthRegisterResponse {
  warung: WarungProfile;
  recoveryCode: string;
}

export interface AuthLoginRequest {
  namaWarung: string;
  password: string;
}

export interface AuthLoginResponse {
  warung: WarungProfile;
}

export interface AuthLogoutResponse {
  ok: boolean;
}

export interface AuthMeGetResponse {
  warung: WarungProfile;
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

export interface AuthRecoveryCodeRequest {
  password: string;
}

export interface AuthRecoveryCodeResponse {
  recoveryCode: string;
}

export interface AuthResetRequest {
  namaWarung: string;
  recoveryCode: string;
  passwordBaru: string;
}

export interface AuthResetResponse {
  ok: boolean;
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
