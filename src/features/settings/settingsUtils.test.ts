import { describe, expect, it } from 'vitest';
import {
  DEVELOPER_TEAM,
  detectProfilChanges,
  formatLastSynced,
  validateChangePasswordForm,
  validateNamaWarung,
  validateProfilWarungForm,
} from './settingsUtils';

describe('settingsUtils', () => {
  describe('formatLastSynced', () => {
    const baseNow = new Date('2026-12-05T12:00:00.000Z');

    it('returns "Belum pernah" for null or invalid date', () => {
      expect(formatLastSynced(null, baseNow)).toBe('Belum pernah');
      expect(formatLastSynced('', baseNow)).toBe('Belum pernah');
      expect(formatLastSynced('bukan-tanggal', baseNow)).toBe('Belum pernah');
    });

    it('returns "Baru saja" when elapsed time is under 1 minute or slightly negative', () => {
      expect(formatLastSynced('2026-12-05T11:59:30.000Z', baseNow)).toBe('Baru saja');
      expect(formatLastSynced('2026-12-05T12:00:10.000Z', baseNow)).toBe('Baru saja');
    });

    it('formats minutes and hours relative to now', () => {
      expect(formatLastSynced('2026-12-05T11:55:00.000Z', baseNow)).toBe('5 menit lalu');
      expect(formatLastSynced('2026-12-05T10:00:00.000Z', baseNow)).toBe('2 jam lalu');
    });

    it('formats full date when over 24 hours ago', () => {
      const result = formatLastSynced('2026-12-03T10:00:00.000Z', baseNow);
      expect(result).toContain('2026');
      expect(result).not.toBe('Belum pernah');
    });
  });

  describe('validateNamaWarung', () => {
    it('validates empty, short, long, and valid warung names', () => {
      expect(validateNamaWarung('   ')).toBe('Nama warung wajib diisi.');
      expect(validateNamaWarung('A')).toBe('Nama warung minimal 2 karakter.');
      expect(validateNamaWarung('A'.repeat(81))).toBe('Nama warung maksimal 80 karakter.');
      expect(validateNamaWarung('Warung Nusantara')).toBeUndefined();
    });
  });

  describe('validateProfilWarungForm', () => {
    const current = {
      namaWarung: 'Warung Nusantara',
      email: 'warung@email.com',
      nomorWa: '6281234567890',
    };

    it('allows changing nama warung alone without requiring current password', () => {
      const changes = detectProfilChanges(
        { namaWarung: 'Warung Maju', email: 'warung@email.com', nomorWa: '081234567890' },
        current,
      );
      expect(changes.namaChanged).toBe(true);
      expect(changes.emailChanged).toBe(false);
      expect(changes.waChanged).toBe(false);
      expect(changes.requiresPassword).toBe(false);

      expect(
        validateProfilWarungForm(
          {
            namaWarung: 'Warung Maju',
            email: 'warung@email.com',
            ulangiEmail: '',
            nomorWa: '081234567890',
            passwordSaatIni: '',
          },
          current,
        ),
      ).toEqual({});
    });

    it('requires email confirmation and current password when email changes', () => {
      expect(
        validateProfilWarungForm(
          {
            namaWarung: 'Warung Nusantara',
            email: 'baru@email.com',
            ulangiEmail: 'beda@email.com',
            nomorWa: '081234567890',
            passwordSaatIni: '',
          },
          current,
        ),
      ).toEqual({
        ulangiEmail: 'Konfirmasi email baru tidak cocok.',
        passwordSaatIni:
          'Password saat ini wajib diisi untuk mengubah email atau nomor WhatsApp.',
      });
    });

    it('validates WA format and requires current password when WA changes', () => {
      expect(
        validateProfilWarungForm(
          {
            namaWarung: 'Warung Nusantara',
            email: 'warung@email.com',
            ulangiEmail: '',
            nomorWa: '123',
            passwordSaatIni: '',
          },
          current,
        ),
      ).toEqual({
        nomorWa: 'Format nomor WhatsApp tidak valid (9–15 digit, diawali 08 atau 62).',
        passwordSaatIni:
          'Password saat ini wajib diisi untuk mengubah email atau nomor WhatsApp.',
      });
    });
  });

  describe('validateChangePasswordForm', () => {
    it('returns no errors when valid', () => {
      expect(
        validateChangePasswordForm({
          passwordLama: '123456',
          passwordBaru: '654321',
          konfirmasiPassword: '654321',
        }),
      ).toEqual({});
    });

    it('validates empty fields, short new password, same password, and mismatch', () => {
      expect(
        validateChangePasswordForm({
          passwordLama: '',
          passwordBaru: '12345',
          konfirmasiPassword: '',
        }),
      ).toEqual({
        passwordLama: 'Password lama wajib diisi.',
        passwordBaru: 'Password baru minimal 6 karakter.',
        konfirmasiPassword: 'Konfirmasi password wajib diisi.',
      });

      expect(
        validateChangePasswordForm({
          passwordLama: '123456',
          passwordBaru: '123456',
          konfirmasiPassword: '999999',
        }),
      ).toEqual({
        passwordBaru: 'Password baru harus berbeda dari password lama.',
        konfirmasiPassword: 'Konfirmasi password tidak cocok.',
      });
    });
  });

  describe('DEVELOPER_TEAM', () => {
    it('contains 7 Kelompok 2 RPL members with Muh. Irvan as Ketua', () => {
      expect(DEVELOPER_TEAM).toHaveLength(7);
      expect(DEVELOPER_TEAM[0]).toEqual({
        name: 'Muh. Irvan',
        role: 'Ketua',
        tone: 'mauve',
      });
    });
  });
});
