import { describe, expect, it } from 'vitest';
import {
  DEVELOPER_TEAM,
  formatLastSynced,
  validateChangePasswordForm,
  validateNamaWarung,
  validateRecoveryPassword,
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

  describe('validateChangePasswordForm', () => {
    it('returns no errors when valid', () => {
      expect(
        validateChangePasswordForm({
          passwordLama: '1234',
          passwordBaru: '5678',
          konfirmasiPassword: '5678',
        }),
      ).toEqual({});
    });

    it('validates empty fields, short new password, same password, and mismatch', () => {
      expect(
        validateChangePasswordForm({
          passwordLama: '',
          passwordBaru: '123',
          konfirmasiPassword: '',
        }),
      ).toEqual({
        passwordLama: 'Password lama wajib diisi.',
        passwordBaru: 'Password baru minimal 4 karakter.',
        konfirmasiPassword: 'Konfirmasi password wajib diisi.',
      });

      expect(
        validateChangePasswordForm({
          passwordLama: '1234',
          passwordBaru: '1234',
          konfirmasiPassword: '9999',
        }),
      ).toEqual({
        passwordBaru: 'Password baru harus berbeda dari password lama.',
        konfirmasiPassword: 'Konfirmasi password tidak cocok.',
      });
    });
  });

  describe('validateRecoveryPassword', () => {
    it('requires current password', () => {
      expect(validateRecoveryPassword('')).toBe('Password saat ini wajib diisi.');
      expect(validateRecoveryPassword('rahasia')).toBeUndefined();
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
