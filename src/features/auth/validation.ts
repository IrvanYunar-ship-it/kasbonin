import { isValidNomorWa } from '../../services/saldo';

export type AuthTab = 'login' | 'register';

export interface AuthFormValues {
  namaWarung: string;
  email: string;
  nomorWa: string;
  password: string;
  confirmPassword: string;
}

export type AuthFormErrors = Partial<Record<keyof AuthFormValues, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidEmailFormat(email: string): boolean {
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 && trimmed.length <= 120 && EMAIL_PATTERN.test(trimmed);
}

export function validateAuthForm(tab: AuthTab, values: AuthFormValues): AuthFormErrors {
  const errors: AuthFormErrors = {};

  const trimmedEmail = values.email.trim();
  if (!trimmedEmail) {
    errors.email = 'Email wajib diisi.';
  } else if (!isValidEmailFormat(trimmedEmail)) {
    errors.email = 'Format email tidak valid.';
  }

  if (tab === 'login') {
    if (!values.password) {
      errors.password = 'Password wajib diisi.';
    }
    return errors;
  }

  const trimmedNama = values.namaWarung.trim();
  if (!trimmedNama) {
    errors.namaWarung = 'Nama warung wajib diisi.';
  } else if (trimmedNama.length < 2) {
    errors.namaWarung = 'Nama warung minimal 2 karakter.';
  } else if (trimmedNama.length > 80) {
    errors.namaWarung = 'Nama warung maksimal 80 karakter.';
  }

  const trimmedWa = values.nomorWa.trim();
  if (!trimmedWa) {
    errors.nomorWa = 'Nomor WhatsApp wajib diisi.';
  } else if (!isValidNomorWa(trimmedWa)) {
    errors.nomorWa = 'Format nomor WhatsApp tidak valid (9–15 digit, diawali 08 atau 62).';
  }

  if (!values.password) {
    errors.password = 'Password wajib diisi.';
  } else if (values.password.length < 6) {
    errors.password = 'Password minimal 6 karakter.';
  }

  if (!values.confirmPassword) {
    errors.confirmPassword = 'Konfirmasi password wajib diisi.';
  } else if (values.confirmPassword !== values.password) {
    errors.confirmPassword = 'Konfirmasi password tidak cocok.';
  }

  return errors;
}
