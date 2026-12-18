import { DEFAULT_API_TIMEOUT_MS, fetchWithTimeout } from '../../services/httpClient';
import type { ApiErrorCode, ApiErrorResponse, AuthMePatchRequest, AuthMePatchResponse } from '../../types/api';

export class SettingsApiError extends Error {
  readonly status: number;
  readonly code?: ApiErrorCode;

  constructor(message: string, status: number, code?: ApiErrorCode) {
    super(message);
    this.name = 'SettingsApiError';
    this.status = status;
    this.code = code;
  }
}

export async function updateProfilWarungServer(
  payload: AuthMePatchRequest,
): Promise<AuthMePatchResponse> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new SettingsApiError('Koneksi internet tidak tersedia.', 0);
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      '/api/auth-me',
      {
        method: 'PATCH',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      DEFAULT_API_TIMEOUT_MS,
    );
  } catch {
    throw new SettingsApiError('Tidak dapat terhubung ke server.', 0);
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
        : 'Gagal memperbarui profil warung.';
    throw new SettingsApiError(message, response.status, apiError?.code);
  }

  return data as AuthMePatchResponse;
}
