import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthApiError,
  fetchRegisterStatus,
  loginAccount,
  registerWarung,
} from './authApi';
import { isValidEmailFormat, validateAuthForm } from './validation';

describe('Auth Validation Helpers', () => {
  it('validates email format cleanly', () => {
    expect(isValidEmailFormat('warung@email.com')).toBe(true);
    expect(isValidEmailFormat('  Warung.Baru@Domain.id  ')).toBe(true);
    expect(isValidEmailFormat('bukan-email')).toBe(false);
    expect(isValidEmailFormat('')).toBe(false);
  });

  it('validates login form fields with email and password', () => {
    expect(
      validateAuthForm('login', {
        namaWarung: '',
        email: '   ',
        nomorWa: '',
        password: '',
        confirmPassword: '',
      }),
    ).toEqual({
      email: 'Email wajib diisi.',
      password: 'Password wajib diisi.',
    });

    expect(
      validateAuthForm('login', {
        namaWarung: '',
        email: 'salah-format',
        nomorWa: '',
        password: 'abc',
        confirmPassword: '',
      }),
    ).toEqual({
      email: 'Format email tidak valid.',
    });

    expect(
      validateAuthForm('login', {
        namaWarung: '',
        email: 'warung@email.com',
        nomorWa: '',
        password: 'rahasia',
        confirmPassword: '',
      }),
    ).toEqual({});
  });

  it('validates register form including nama warung, email, nomor WA, and min 6 char password', () => {
    expect(
      validateAuthForm('register', {
        namaWarung: 'A',
        email: 'warung@email.com',
        nomorWa: '123',
        password: '12345',
        confirmPassword: '',
      }),
    ).toEqual({
      namaWarung: 'Nama warung minimal 2 karakter.',
      nomorWa: 'Format nomor WhatsApp tidak valid (9–15 digit, diawali 08 atau 62).',
      password: 'Password minimal 6 karakter.',
      confirmPassword: 'Konfirmasi password wajib diisi.',
    });

    expect(
      validateAuthForm('register', {
        namaWarung: 'Warung Maju',
        email: 'warung@email.com',
        nomorWa: '081234567890',
        password: 'password123',
        confirmPassword: 'password124',
      }),
    ).toEqual({
      confirmPassword: 'Konfirmasi password tidak cocok.',
    });

    expect(
      validateAuthForm('register', {
        namaWarung: 'Warung Maju',
        email: 'warung@email.com',
        nomorWa: '0812-3456-7890',
        password: 'password123',
        confirmPassword: 'password123',
      }),
    ).toEqual({});
  });
});

describe('Auth API Client', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: true },
      configurable: true,
    });
  });

  it('blocks requests immediately when browser is offline', async () => {
    Object.defineProperty(globalThis, 'navigator', {
      value: { onLine: false },
      configurable: true,
    });

    await expect(
      loginAccount({ email: 'warung@email.com', password: 'password123' }),
    ).rejects.toThrow('Koneksi internet diperlukan untuk melanjutkan.');
  });

  it('calls /api/auth-register (GET & POST) and propagates error codes on pending login', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ allowSelfRegister: true, queueFull: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            status: 'pending',
            email: 'warung@email.com',
            message: 'Pendaftaran diterima.',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'Akun Anda masih menunggu konfirmasi Admin.',
            code: 'account_pending',
          }),
          { status: 403, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const status = await fetchRegisterStatus();
    expect(status).toEqual({ allowSelfRegister: true, queueFull: false });

    const reg = await registerWarung({
      namaWarung: 'Warung 1',
      email: 'warung@email.com',
      nomorWa: '081234567890',
      password: 'password123',
    });
    expect(reg.status).toBe('pending');
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/auth-register',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );

    try {
      await loginAccount({ email: 'warung@email.com', password: 'password123' });
      expect.unreachable('Should throw AuthApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(AuthApiError);
      const apiErr = err as AuthApiError;
      expect(apiErr.status).toBe(403);
      expect(apiErr.code).toBe('account_pending');
      expect(apiErr.message).toBe('Akun Anda masih menunggu konfirmasi Admin.');
    }
  });
});
