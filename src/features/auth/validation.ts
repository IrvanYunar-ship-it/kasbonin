import { isValidRecoveryCode } from '../../services/saldo';

export type AuthTab = 'login' | 'register';

export interface AuthFormValues {
  namaWarung: string;
  password: string;
  confirmPassword: string;
}

export type AuthFormErrors = Partial<Record<keyof AuthFormValues, string>>;

export interface ResetFormValues {
  namaWarung: string;
  recoveryCode: string;
  passwordBaru: string;
}

export type ResetFormErrors = Partial<Record<keyof ResetFormValues, string>>;

export function validateAuthForm(tab: AuthTab, values: AuthFormValues): AuthFormErrors {
  const errors: AuthFormErrors = {};

  if (!values.namaWarung.trim()) {
    errors.namaWarung = 'Nama warung wajib diisi.';
  }

  if (tab === 'login') {
    if (!values.password) {
      errors.password = 'Password wajib diisi.';
    }
    return errors;
  }

  if (values.password.length < 4) {
    errors.password = 'Password minimal 4 karakter.';
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Konfirmasi password wajib diisi.';
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Konfirmasi password tidak cocok.';
  }

  return errors;
}

export function validateResetForm(values: ResetFormValues): ResetFormErrors {
  const errors: ResetFormErrors = {};

  if (!values.namaWarung.trim()) {
    errors.namaWarung = 'Nama warung wajib diisi.';
  }

  const trimmedCode = values.recoveryCode.trim();
  if (!trimmedCode) {
    errors.recoveryCode = 'Kode pemulihan wajib diisi.';
  } else if (!isValidRecoveryCode(trimmedCode)) {
    errors.recoveryCode = 'Format kode pemulihan harus WRG-XXXX-XXXX.';
  }

  if (values.passwordBaru.length < 4) {
    errors.passwordBaru = 'Password baru minimal 4 karakter.';
  }

  return errors;
}
