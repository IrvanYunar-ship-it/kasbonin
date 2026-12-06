import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  loginWarung,
  registerWarung,
  resetPasswordWarung,
} from './authApi';
import {
  clearPendingRecovery,
  loadPendingRecovery,
  savePendingRecovery,
} from './pendingRecovery';
import { validateAuthForm, validateResetForm } from './validation';

describe('Auth Validation Helpers', () => {
  it('validates login form fields', () => {
    expect(
      validateAuthForm('login', {
        namaWarung: '   ',
        password: '',
        confirmPassword: '',
      }),
    ).toEqual({
      namaWarung: 'Nama warung wajib diisi.',
      password: 'Password wajib diisi.',
    });

    expect(
      validateAuthForm('login', {
        namaWarung: 'Warung Maju',
        password: '123',
        confirmPassword: '',
      }),
    ).toEqual({});
  });

  it('validates register form minimum 4 char password and confirmation match', () => {
    expect(
      validateAuthForm('register', {
        namaWarung: 'Warung Baru',
        password: '123',
        confirmPassword: '',
      }),
    ).toEqual({
      password: 'Password minimal 4 karakter.',
      confirmPassword: 'Konfirmasi password wajib diisi.',
    });

    expect(
      validateAuthForm('register', {
        namaWarung: 'Warung Baru',
        password: 'abcd',
        confirmPassword: 'abce',
      }),
    ).toEqual({
      confirmPassword: 'Konfirmasi password tidak cocok.',
    });

    expect(
      validateAuthForm('register', {
        namaWarung: 'Warung Baru',
        password: 'abcd',
        confirmPassword: 'abcd',
      }),
    ).toEqual({});
  });

  it('validates reset password form with WRG-XXXX-XXXX recovery code', () => {
    expect(
      validateResetForm({
        namaWarung: '',
        recoveryCode: 'INVALID',
        passwordBaru: '12',
      }),
    ).toEqual({
      namaWarung: 'Nama warung wajib diisi.',
      recoveryCode: 'Format kode pemulihan harus WRG-XXXX-XXXX.',
      passwordBaru: 'Password baru minimal 4 karakter.',
    });

    expect(
      validateResetForm({
        namaWarung: 'Warung Maju',
        recoveryCode: 'wrg-1234-abcd',
        passwordBaru: 'baru123',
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
      loginWarung({ namaWarung: 'Warung 1', password: 'abcd' }),
    ).rejects.toThrow('Koneksi internet diperlukan untuk melanjutkan.');
  });

  it('calls /api/auth-register and /api/auth-reset and propagates server error messages', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            warung: { idWarung: 'w-1', namaWarung: 'Warung 1' },
            recoveryCode: 'WRG-1234-ABCD',
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: 'Nama warung atau kode pemulihan tidak cocok.' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const reg = await registerWarung({ namaWarung: 'Warung 1', password: 'abcd' });
    expect(reg.recoveryCode).toBe('WRG-1234-ABCD');
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/auth-register',
      expect.objectContaining({ method: 'POST', credentials: 'include' }),
    );

    await expect(
      resetPasswordWarung({
        namaWarung: 'Warung 1',
        recoveryCode: 'WRG-9999-ZZZZ',
        passwordBaru: 'baru123',
      }),
    ).rejects.toThrow('Nama warung atau kode pemulihan tidak cocok.');
  });
});

describe('Pending Recovery Session Storage', () => {
  it('saves, loads, and clears pending recovery code safely across refresh', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('sessionStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    });

    expect(loadPendingRecovery()).toBeNull();
    savePendingRecovery({
      warung: { idWarung: 'w-1', namaWarung: 'Warung Maju' },
      recoveryCode: 'WRG-1234-ABCD',
    });
    expect(loadPendingRecovery()).toEqual({
      warung: { idWarung: 'w-1', namaWarung: 'Warung Maju' },
      recoveryCode: 'WRG-1234-ABCD',
    });

    clearPendingRecovery();
    expect(loadPendingRecovery()).toBeNull();
    vi.unstubAllGlobals();
  });
});
