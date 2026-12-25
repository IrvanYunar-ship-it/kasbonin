import type { AvatarTone } from '../../components/ui';
import { isDummyPhoneNumber, isValidWarungPhone, normalisasiNomorWa } from '../../services/saldo';

export interface DeveloperMember {
  name: string;
  role?: string;
  tone: AvatarTone;
}

export const DEVELOPER_TEAM: readonly DeveloperMember[] = [
  { name: 'Muh. Irvan', role: 'Ketua', tone: 'mauve' },
  { name: 'Andi Alfajri Ramadhan', tone: 'rose' },
  { name: 'Dwi Andika Saputra', tone: 'orchid' },
  { name: 'Muh. Alfiyansah', tone: 'periwinkle' },
  { name: 'Ratnawati', tone: 'peach' },
  { name: 'Yuliani Rusdin', tone: 'mauve' },
  { name: 'Nur Ilmi', tone: 'rose' },
];

/** Versi aplikasi — satu sumber kebenaran dari `version` di package.json (via `define` di vite.config.ts). */
export const APP_VERSION = `v${__APP_VERSION__}`;
export const APP_DESCRIPTION = 'Aplikasi catatan kasbon warung, tetap bisa dipakai tanpa internet.';

export function formatLastSynced(isoString: string | null, now?: Date): string {
  if (!isoString) return 'Belum pernah';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return 'Belum pernah';

  const current = now ?? new Date();
  const diffMs = current.getTime() - parsed.getTime();

  if (diffMs < 60_000) {
    return 'Baru saja';
  }
  if (diffMs < 3_600_000) {
    return `${Math.floor(diffMs / 60_000)} menit lalu`;
  }
  if (diffMs < 86_400_000) {
    return `${Math.floor(diffMs / 3_600_000)} jam lalu`;
  }

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function validateNamaWarung(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Nama warung wajib diisi.';
  }
  if (trimmed.length < 2) {
    return 'Nama warung minimal 2 karakter.';
  }
  if (trimmed.length > 80) {
    return 'Nama warung maksimal 80 karakter.';
  }
  return undefined;
}

export interface ProfilWarungFormValues {
  namaWarung: string;
  nomorWa: string;
  passwordSaatIni: string;
}

export interface ProfilWarungCurrentValues {
  namaWarung: string;
  nomorWa: string;
}

export interface ProfilWarungFormErrors {
  namaWarung?: string;
  nomorWa?: string;
  passwordSaatIni?: string;
}

export function detectProfilChanges(
  values: Pick<ProfilWarungFormValues, 'namaWarung' | 'nomorWa'>,
  current: ProfilWarungCurrentValues,
) {
  const nextNama = values.namaWarung.trim();
  const nextWaRaw = values.nomorWa.trim();
  const nextWaNormalized = nextWaRaw ? normalisasiNomorWa(nextWaRaw) : '';
  const currentWaNormalized = current.nomorWa.trim()
    ? normalisasiNomorWa(current.nomorWa.trim())
    : '';

  const namaChanged = nextNama !== current.namaWarung.trim();
  const waChanged = nextWaNormalized !== currentWaNormalized;

  return {
    namaChanged,
    waChanged,
    hasAnyChange: namaChanged || waChanged,
    requiresPassword: waChanged,
  };
}

export function validateProfilWarungForm(
  values: ProfilWarungFormValues,
  current: ProfilWarungCurrentValues,
): ProfilWarungFormErrors {
  const errors: ProfilWarungFormErrors = {};
  const changes = detectProfilChanges(values, current);

  const namaErr = validateNamaWarung(values.namaWarung);
  if (namaErr) {
    errors.namaWarung = namaErr;
  }

  if (changes.waChanged) {
    const trimmedWa = values.nomorWa.trim();
    const normalizedWa = normalisasiNomorWa(trimmedWa);
    if (!trimmedWa) {
      errors.nomorWa = 'Nomor HP / WhatsApp wajib diisi.';
    } else if (!/^628\d{7,12}$/.test(normalizedWa)) {
      errors.nomorWa = 'Format nomor HP tidak valid (10–15 digit, diawali 08 atau 628).';
    } else if (isDummyPhoneNumber(normalizedWa) || !isValidWarungPhone(trimmedWa)) {
      errors.nomorWa = 'Nomor HP tidak valid atau terdeteksi sebagai nomor contoh/palsu.';
    }
  }

  if (changes.requiresPassword && !values.passwordSaatIni) {
    errors.passwordSaatIni = 'Kata sandi saat ini wajib diisi untuk mengubah nomor HP / WhatsApp.';
  }

  return errors;
}

export interface ChangePasswordFormValues {
  passwordLama: string;
  passwordBaru: string;
  konfirmasiPassword: string;
}

export interface ChangePasswordFormErrors {
  passwordLama?: string;
  passwordBaru?: string;
  konfirmasiPassword?: string;
}

export function validateChangePasswordForm(
  values: ChangePasswordFormValues,
): ChangePasswordFormErrors {
  const errors: ChangePasswordFormErrors = {};

  if (!values.passwordLama) {
    errors.passwordLama = 'Kata sandi lama wajib diisi.';
  }

  if (!values.passwordBaru) {
    errors.passwordBaru = 'Kata sandi baru wajib diisi.';
  } else if (values.passwordBaru.length < 6) {
    errors.passwordBaru = 'Kata sandi baru minimal 6 karakter.';
  } else if (values.passwordLama && values.passwordBaru === values.passwordLama) {
    errors.passwordBaru = 'Kata sandi baru harus berbeda dari kata sandi lama.';
  }

  if (!values.konfirmasiPassword) {
    errors.konfirmasiPassword = 'Konfirmasi kata sandi wajib diisi.';
  } else if (values.konfirmasiPassword !== values.passwordBaru) {
    errors.konfirmasiPassword = 'Konfirmasi kata sandi tidak cocok.';
  }

  return errors;
}
