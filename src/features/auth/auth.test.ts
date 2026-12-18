import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AuthApiError,
  fetchRegisterStatus,
  loginAccount,
  registerWarung,
} from './authApi';
import { isValidInviteCodeFormat, validateAuthForm } from './validation';

describe('Auth Validation Helpers', () => {
  it('validates 4-digit invite code format cleanly', () => {
    expect(isValidInviteCodeFormat('4829')).toBe(true);
    expect(isValidInviteCodeFormat(' 9012 ')).toBe(true);
    expect(isValidInviteCodeFormat('123')).toBe(false);
    expect(isValidInviteCodeFormat('abcd')).toBe(false);
    expect(isValidInviteCodeFormat('')).toBe(false);
  });

  it('validates login form fields with identifier (Nomor HP / Username) and password', () => {
    expect(
      validateAuthForm('login', {
        identifier: '   ',
        kodeUndangan: '',
        namaWarung: '',
        nomorWa: '',
        password: '',
        confirmPassword: '',
      }),
    ).toEqual({
      identifier: 'Nomor HP atau username wajib diisi.',
      password: 'Password wajib diisi.',
    });

    expect(
      validateAuthForm('login', {
        identifier: '081298765432',
        kodeUndangan: '',
        namaWarung: '',
        nomorWa: '',
        password: 'rahasia',
        confirmPassword: '',
      }),
    ).toEqual({});

    expect(
      validateAuthForm('login', {
        identifier: 'admin',
        kodeUndangan: '',
        namaWarung: '',
        nomorWa: '',
        password: 'password-admin',
        confirmPassword: '',
      }),
    ).toEqual({});
  });

  it('validates register form including invite code, nama warung, non-dummy nomor WA, and min 6 char password', () => {
    expect(
      validateAuthForm('register', {
        identifier: '',
        kodeUndangan: '12',
        namaWarung: 'A',
        nomorWa: '081111111111',
        password: '12345',
        confirmPassword: '',
      }),
    ).toEqual({
      kodeUndangan: 'Kode undangan harus tepat 4 angka.',
      namaWarung: 'Nama warung minimal 2 karakter.',
      nomorWa: 'Nomor HP tidak valid atau terdeteksi sebagai nomor contoh/palsu.',
      password: 'Password minimal 6 karakter.',
      confirmPassword: 'Konfirmasi password wajib diisi.',
    });

    expect(
      validateAuthForm('register', {
        identifier: '',
        kodeUndangan: '4829',
        namaWarung: 'Warung Maju',
        nomorWa: '081234567890',
        password: 'password123',
        confirmPassword: 'password124',
      }),
    ).toEqual({
      nomorWa: 'Nomor HP tidak valid atau terdeteksi sebagai nomor contoh/palsu.',
      confirmPassword: 'Konfirmasi password tidak cocok.',
    });

    expect(
      validateAuthForm('register', {
        identifier: '',
        kodeUndangan: '4829',
        namaWarung: 'Warung Maju',
        nomorWa: '0813-4928-1740',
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
      loginAccount({ identifier: '081287654391', password: 'password123' }),
    ).rejects.toThrow('Koneksi internet diperlukan untuk melanjutkan.');
  });

  it('calls /api/auth-register (GET & POST) and propagates error codes', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ allowSelfRegister: true, quotaFull: false }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            role: 'warung',
            warung: {
              idWarung: 'w-1',
              namaWarung: 'Warung 1',
              nomorWa: '6281287654391',
              isActive: true,
              accountStatus: 'active',
            },
            message: 'Akun warung berhasil dibuat dan langsung aktif.',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: 'Kode undangan tidak ditemukan atau tidak valid.',
            code: 'invalid_invite_code',
          }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const status = await fetchRegisterStatus();
    expect(status).toEqual({ allowSelfRegister: true, quotaFull: false });

    const reg = await registerWarung({
      kodeUndangan: '4829',
      namaWarung: 'Warung 1',
      nomorWa: '6281287654391',
      password: 'password123',
    });
    expect(reg.role).toBe('warung');
    expect(reg.warung.accountStatus).toBe('active');
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/auth-register',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );

    try {
      await registerWarung({
        kodeUndangan: '9998',
        namaWarung: 'Warung 2',
        nomorWa: '6281287654392',
        password: 'password123',
      });
      expect.unreachable('Should throw AuthApiError');
    } catch (err) {
      expect(err).toBeInstanceOf(AuthApiError);
      const apiErr = err as AuthApiError;
      expect(apiErr.status).toBe(400);
      expect(apiErr.code).toBe('invalid_invite_code');
    }
  });
});
