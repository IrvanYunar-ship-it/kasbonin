import { isDummyPhoneNumber, isValidWarungPhone, normalisasiNomorWa } from '../../services/saldo';

export type AuthTab = 'login' | 'register';

export interface AuthFormValues {
  identifier: string;
  kodeUndangan: string;
  namaWarung: string;
  nomorWa: string;
  password: string;
  confirmPassword: string;
}

export type AuthFormErrors = Partial<Record<keyof AuthFormValues, string>>;

export function isValidInviteCodeFormat(code: string): boolean {
  return /^\d{4}$/.test(code.trim());
}

export function validateAuthForm(tab: AuthTab, values: AuthFormValues): AuthFormErrors {
  const errors: AuthFormErrors = {};

  if (tab === 'login') {
    const trimmedIdentifier = values.identifier.trim();
    if (!trimmedIdentifier) {
      errors.identifier = 'Nomor HP atau username wajib diisi.';
    } else if (trimmedIdentifier.length > 120) {
      errors.identifier = 'Nomor HP atau username terlalu panjang.';
    }
    if (!values.password) {
      errors.password = 'Password wajib diisi.';
    }
    return errors;
  }

  const trimmedCode = values.kodeUndangan.trim();
  if (!trimmedCode) {
    errors.kodeUndangan = 'Kode undangan wajib diisi.';
  } else if (!isValidInviteCodeFormat(trimmedCode)) {
    errors.kodeUndangan = 'Kode undangan harus tepat 4 angka.';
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
  const normalizedWa = normalisasiNomorWa(trimmedWa);
  if (!trimmedWa) {
    errors.nomorWa = 'Nomor HP / WhatsApp wajib diisi.';
  } else if (!/^628\d{7,12}$/.test(normalizedWa)) {
    errors.nomorWa = 'Format nomor HP tidak valid (10–15 digit, diawali 08 atau 628).';
  } else if (isDummyPhoneNumber(normalizedWa) || !isValidWarungPhone(trimmedWa)) {
    errors.nomorWa = 'Nomor HP tidak valid atau terdeteksi sebagai nomor contoh/palsu.';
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
