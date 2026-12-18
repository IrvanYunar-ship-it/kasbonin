import { copyTextToClipboard, downloadBlobFile } from '../../services/browserExport';
import type {
  ApiErrorResponse,
  AuthLogoutResponse,
  AuthPasswordRequest,
  AuthPasswordResponse,
  WarungProfile,
} from '../../types/api';

// TODO(Batch 3 / Poin 7): Hapus tipe & helper legacy ini saat AuthScreen direfactor ke Email + Password.
interface LegacyAuthLoginRequest {
  namaWarung: string;
  password: string;
}

interface LegacyAuthLoginResponse {
  warung: WarungProfile;
}

interface LegacyAuthRegisterRequest {
  namaWarung: string;
  password: string;
}

interface LegacyAuthRegisterResponse {
  warung: WarungProfile;
  recoveryCode: string;
}

interface LegacyAuthResetRequest {
  namaWarung: string;
  recoveryCode: string;
  passwordBaru: string;
}

interface LegacyAuthResetResponse {
  ok: boolean;
}

interface LegacyAuthRecoveryCodeRequest {
  password: string;
}

interface LegacyAuthRecoveryCodeResponse {
  recoveryCode: string;
}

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

export async function loginWarung(payload: LegacyAuthLoginRequest): Promise<LegacyAuthLoginResponse> {
  return postAuthJson<LegacyAuthLoginResponse>('/api/auth-login', payload);
}

export async function registerWarung(payload: LegacyAuthRegisterRequest): Promise<LegacyAuthRegisterResponse> {
  return postAuthJson<LegacyAuthRegisterResponse>('/api/auth-register', payload);
}

export async function resetPasswordWarung(payload: LegacyAuthResetRequest): Promise<LegacyAuthResetResponse> {
  return postAuthJson<LegacyAuthResetResponse>('/api/auth-reset', payload);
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
  payload: LegacyAuthRecoveryCodeRequest,
): Promise<LegacyAuthRecoveryCodeResponse> {
  return postAuthJson<LegacyAuthRecoveryCodeResponse>('/api/auth-recovery-code', payload);
}

export async function copyRecoveryCodeToClipboard(code: string): Promise<boolean> {
  return copyTextToClipboard(code);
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
  downloadBlobFile(blob, 'kode-pemulihan-kasbonin.txt');
}
