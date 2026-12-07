import type { AvatarTone } from '../../components/ui';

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
    errors.passwordLama = 'Password lama wajib diisi.';
  }

  if (!values.passwordBaru) {
    errors.passwordBaru = 'Password baru wajib diisi.';
  } else if (values.passwordBaru.length < 4) {
    errors.passwordBaru = 'Password baru minimal 4 karakter.';
  } else if (values.passwordLama && values.passwordBaru === values.passwordLama) {
    errors.passwordBaru = 'Password baru harus berbeda dari password lama.';
  }

  if (!values.konfirmasiPassword) {
    errors.konfirmasiPassword = 'Konfirmasi password wajib diisi.';
  } else if (values.konfirmasiPassword !== values.passwordBaru) {
    errors.konfirmasiPassword = 'Konfirmasi password tidak cocok.';
  }

  return errors;
}

export function validateRecoveryPassword(password: string): string | undefined {
  if (!password) {
    return 'Password saat ini wajib diisi.';
  }
  return undefined;
}
