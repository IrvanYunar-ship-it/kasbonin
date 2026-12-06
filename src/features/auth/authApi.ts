import type {
  ApiErrorResponse,
  AuthLoginRequest,
  AuthLoginResponse,
  AuthLogoutResponse,
  AuthPasswordRequest,
  AuthPasswordResponse,
  AuthRecoveryCodeRequest,
  AuthRecoveryCodeResponse,
  AuthRegisterRequest,
  AuthRegisterResponse,
  AuthResetRequest,
  AuthResetResponse,
} from '../../types/api';

export class AuthApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'AuthApiError';
    this.status = status;
  }
}

async function postAuthJson<TRes>(url: string, body?: unknown): Promise<TRes> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('Koneksi internet diperlukan untuk melanjutkan.');
  }

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      credentials: 'include',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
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
    throw new AuthApiError(message, response.status);
  }

  return data as TRes;
}

export async function loginWarung(payload: AuthLoginRequest): Promise<AuthLoginResponse> {
  return postAuthJson<AuthLoginResponse>('/api/auth-login', payload);
}

export async function registerWarung(payload: AuthRegisterRequest): Promise<AuthRegisterResponse> {
  return postAuthJson<AuthRegisterResponse>('/api/auth-register', payload);
}

export async function resetPasswordWarung(payload: AuthResetRequest): Promise<AuthResetResponse> {
  return postAuthJson<AuthResetResponse>('/api/auth-reset', payload);
}

export async function logoutWarung(): Promise<AuthLogoutResponse> {
  return postAuthJson<AuthLogoutResponse>('/api/auth-logout');
}

export async function updatePasswordWarung(
  payload: AuthPasswordRequest,
): Promise<AuthPasswordResponse> {
  return postAuthJson<AuthPasswordResponse>('/api/auth-password', payload);
}

export async function regenerateRecoveryCode(
  payload: AuthRecoveryCodeRequest,
): Promise<AuthRecoveryCodeResponse> {
  return postAuthJson<AuthRecoveryCodeResponse>('/api/auth-recovery-code', payload);
}

export async function copyRecoveryCodeToClipboard(code: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(code);
      return true;
    } catch {
      // Lanjutkan ke fallback textarea di bawah
    }
  }

  if (typeof document === 'undefined') {
    return false;
  }

  const textarea = document.createElement('textarea');
  textarea.value = code;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();

  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  } finally {
    document.body.removeChild(textarea);
  }

  return copied;
}

export function downloadRecoveryCodeFile(code: string, namaWarung?: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') {
    return;
  }

  const lines = [
    'Kasbonin — Kode Pemulihan Akun Warung',
    '=====================================',
    ...(namaWarung ? [`Nama Warung    : ${namaWarung}`] : []),
    `Kode Pemulihan : ${code}`,
    '',
    'Simpan kode ini di tempat yang aman.',
    'Gunakan kode ini untuk mereset password jika lupa kata sandi.',
  ];

  const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = 'kode-pemulihan-kasbonin.txt';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1000);
}
