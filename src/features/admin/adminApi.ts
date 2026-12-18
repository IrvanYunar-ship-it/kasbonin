import type {
  AdminAccountsListResponse,
  AdminCreateInviteRequest,
  AdminCreateInviteResponse,
  AdminCreateWarungRequest,
  AdminCreateWarungResponse,
  AdminDeleteInviteRequest,
  AdminDeleteInviteResponse,
  AdminDeleteWarungRequest,
  AdminDeleteWarungResponse,
  AdminInvitesListResponse,
  AdminPurgeProofsRequest,
  AdminPurgeProofsResponse,
  AdminStorageOverview,
  AdminStoragePatchRequest,
  AdminStoragePatchResponse,
  AdminUpdateWarungRequest,
  AdminUpdateWarungResponse,
  ApiErrorCode,
  ApiErrorResponse,
} from '../../types/api';

export class AdminApiError extends Error {
  readonly status: number;
  readonly code?: ApiErrorCode;

  constructor(message: string, status: number, code?: ApiErrorCode) {
    super(message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = code;
  }
}

async function requestAdminJson<TRes>(
  url: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<TRes> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new AdminApiError('Koneksi internet diperlukan untuk Panel Admin.', 0);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AdminApiError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.', 0);
  }

  let data: unknown = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const apiError = data as Partial<ApiErrorResponse> | null;
    const message =
      apiError && typeof apiError.error === 'string' && apiError.error.trim().length > 0
        ? apiError.error
        : 'Permintaan admin gagal diproses.';
    throw new AdminApiError(message, response.status, apiError?.code);
  }

  return data as TRes;
}

export async function fetchAdminAccounts(): Promise<AdminAccountsListResponse> {
  return requestAdminJson<AdminAccountsListResponse>('/api/admin-accounts', 'GET');
}

export async function createAdminAccount(
  payload: AdminCreateWarungRequest,
): Promise<AdminCreateWarungResponse> {
  return requestAdminJson<AdminCreateWarungResponse>('/api/admin-accounts', 'POST', payload);
}

export async function updateAdminAccount(
  payload: AdminUpdateWarungRequest,
): Promise<AdminUpdateWarungResponse> {
  return requestAdminJson<AdminUpdateWarungResponse>('/api/admin-accounts', 'PATCH', payload);
}

export async function deleteAdminAccount(
  payload: AdminDeleteWarungRequest,
): Promise<AdminDeleteWarungResponse> {
  return requestAdminJson<AdminDeleteWarungResponse>('/api/admin-accounts', 'DELETE', payload);
}

export async function fetchAdminStorage(): Promise<AdminStorageOverview> {
  return requestAdminJson<AdminStorageOverview>('/api/admin-storage', 'GET');
}

export async function updateAdminStorageConfig(
  payload: AdminStoragePatchRequest,
): Promise<AdminStoragePatchResponse> {
  return requestAdminJson<AdminStoragePatchResponse>('/api/admin-storage', 'PATCH', payload);
}

export async function purgeOldProofs(
  payload: AdminPurgeProofsRequest,
): Promise<AdminPurgeProofsResponse> {
  return requestAdminJson<AdminPurgeProofsResponse>('/api/admin-storage', 'POST', payload);
}

export async function fetchAdminInvites(): Promise<AdminInvitesListResponse> {
  return requestAdminJson<AdminInvitesListResponse>('/api/admin-invites', 'GET');
}

export async function createAdminInvite(
  payload: AdminCreateInviteRequest,
): Promise<AdminCreateInviteResponse> {
  return requestAdminJson<AdminCreateInviteResponse>('/api/admin-invites', 'POST', payload);
}

export async function deleteAdminInvite(
  payload: AdminDeleteInviteRequest,
): Promise<AdminDeleteInviteResponse> {
  return requestAdminJson<AdminDeleteInviteResponse>('/api/admin-invites', 'DELETE', payload);
}

export function formatStorageBytes(bytes: number): string {
  const safe = Math.max(0, Number.isFinite(bytes) ? bytes : 0);
  const mb = safe / (1024 * 1024);
  if (mb >= 100) {
    return `${new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 }).format(mb)} MB`;
  }
  if (mb >= 1) {
    return `${new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(mb)} MB`;
  }
  const kb = Math.round(safe / 1024);
  return `${new Intl.NumberFormat('id-ID').format(kb)} KB`;
}

export function formatUsagePercent(percent: number): string {
  const safe = Math.max(0, Number.isFinite(percent) ? percent : 0);
  if (safe > 0 && safe < 0.01) {
    return '<0,01%';
  }
  return `${new Intl.NumberFormat('id-ID', {
    minimumFractionDigits: safe < 10 ? 2 : 1,
    maximumFractionDigits: safe < 10 ? 2 : 1,
  }).format(safe)}%`;
}
