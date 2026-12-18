import { DEFAULT_API_TIMEOUT_MS, fetchWithTimeout } from '../../services/httpClient';
import type {
  ApiErrorCode,
  ApiErrorResponse,
  AuthLoginRequest,
  AuthLoginResponse,
  AuthLogoutResponse,
  AuthPasswordRequest,
  AuthPasswordResponse,
  AuthRegisterCheckResponse,
  AuthRegisterRequest,
  AuthRegisterResponse,
  AuthRegisterStatusResponse,
} from '../../types/api';

export class AuthApiError extends Error {
  readonly status: number;
  readonly code?: ApiErrorCode;
  readonly details?: unknown;

  constructor(message: string, status: number, code?: ApiErrorCode, details?: unknown) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function requestAuthJson<TRes>(
  url: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<TRes> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new AuthApiError('Koneksi internet diperlukan untuk melanjutkan.', 0);
  }

  let response: Response;
  try {
    response = await fetchWithTimeout(
      url,
      {
        method,
        credentials: 'include',
        headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      },
      DEFAULT_API_TIMEOUT_MS,
    );
  } catch {
    throw new AuthApiError(
      'Tidak dapat terhubung ke server. Periksa koneksi internet Anda.',
      0,
    );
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
        : 'Permintaan gagal diproses. Silakan coba lagi.';
    throw new AuthApiError(message, response.status, apiError?.code, apiError?.details);
  }

  return data as TRes;
}

export async function loginAccount(payload: AuthLoginRequest): Promise<AuthLoginResponse> {
  return requestAuthJson<AuthLoginResponse>('/api/auth-login', 'POST', payload);
}

export async function fetchRegisterStatus(): Promise<AuthRegisterStatusResponse> {
  return requestAuthJson<AuthRegisterStatusResponse>('/api/auth-register', 'GET');
}

export async function checkRegistrationStatus(
  idWarung: string,
): Promise<AuthRegisterCheckResponse> {
  return requestAuthJson<AuthRegisterCheckResponse>(
    `/api/auth-register?checkId=${encodeURIComponent(idWarung)}`,
    'GET',
  );
}

export async function registerWarung(
  payload: AuthRegisterRequest,
): Promise<AuthRegisterResponse> {
  return requestAuthJson<AuthRegisterResponse>('/api/auth-register', 'POST', payload);
}

export async function logoutWarung(): Promise<AuthLogoutResponse> {
  return requestAuthJson<AuthLogoutResponse>('/api/auth-logout', 'POST');
}

export async function updatePasswordWarung(
  payload: AuthPasswordRequest,
): Promise<AuthPasswordResponse> {
  return requestAuthJson<AuthPasswordResponse>('/api/auth-password', 'POST', payload);
}
