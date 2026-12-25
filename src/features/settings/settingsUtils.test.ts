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
      nomorWa: '6281287654391',
    };

    it('allows changing nama warung alone without requiring current password', () => {
      const changes = detectProfilChanges(
        { namaWarung: 'Warung Maju', nomorWa: '081287654391' },
        current,
      );
      expect(changes.namaChanged).toBe(true);
      expect(changes.waChanged).toBe(false);
      expect(changes.requiresPassword).toBe(false);

      expect(
        validateProfilWarungForm(
          {
            namaWarung: 'Warung Maju',
            nomorWa: '081287654391',
            passwordSaatIni: '',
          },
          current,
        ),
      ).toEqual({});
    });

    it('validates WA format, rejects dummy numbers, and requires current password when WA changes', () => {
      expect(
        validateProfilWarungForm(
          {
            namaWarung: 'Warung Nusantara',
            nomorWa: '123',
            passwordSaatIni: '',
          },
          current,
        ),
      ).toEqual({
        nomorWa: 'Format nomor HP tidak valid (10–15 digit, diawali 08 atau 628).',
        passwordSaatIni:
          'Kata sandi saat ini wajib diisi untuk mengubah nomor HP / WhatsApp.',
      });

      expect(
        validateProfilWarungForm(
          {
            namaWarung: 'Warung Nusantara',
            nomorWa: '081111111111',
            passwordSaatIni: 'rahasia',
          },
          current,
        ),
      ).toEqual({
        nomorWa: 'Nomor HP tidak valid atau terdeteksi sebagai nomor contoh/palsu.',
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
        passwordLama: 'Kata sandi lama wajib diisi.',
        passwordBaru: 'Kata sandi baru minimal 6 karakter.',
        konfirmasiPassword: 'Konfirmasi kata sandi wajib diisi.',
      });

      expect(
        validateChangePasswordForm({
          passwordLama: '123456',
          passwordBaru: '123456',
          konfirmasiPassword: '999999',
        }),
      ).toEqual({
        passwordBaru: 'Kata sandi baru harus berbeda dari kata sandi lama.',
        konfirmasiPassword: 'Konfirmasi kata sandi tidak cocok.',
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
