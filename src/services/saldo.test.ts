import { describe, expect, it } from 'vitest';
import { NotaPrinter } from './notaPrinter';
import {
  formatRupiah,
  hitungUlangSaldo,
  isValidRecoveryCode,
  parseRupiah,
  splitRupiah,
} from './saldo';

describe('saldo utilities', () => {
  it('calculates lunas when transaction list is empty', () => {
    expect(hitungUlangSaldo([])).toEqual({
      totalUtang: 0,
      totalBayar: 0,
      sisaUtang: 0,
      status: 'lunas',
      progressPct: 100,
    });
  });

  it('calculates partial payment as belum_lunas', () => {
    const result = hitungUlangSaldo([
      { tipe: 'utang', nominal: 100_000 },
      { tipe: 'utang', nominal: 50_000 },
      { tipe: 'bayar', nominal: 60_000 },
    ]);

    expect(result).toEqual({
      totalUtang: 150_000,
      totalBayar: 60_000,
      sisaUtang: 90_000,
      status: 'belum_lunas',
      progressPct: 40,
    });
  });

  it('calculates full payment and clamps overpayment to zero', () => {
    const exact = hitungUlangSaldo([
      { tipe: 'utang', nominal: 50_000 },
      { tipe: 'bayar', nominal: 50_000 },
    ]);
    expect(exact.status).toBe('lunas');
    expect(exact.sisaUtang).toBe(0);
    expect(exact.progressPct).toBe(100);

    const overpaid = hitungUlangSaldo([
      { tipe: 'utang', nominal: 50_000 },
      { tipe: 'bayar', nominal: 75_000 },
    ]);
    expect(overpaid.status).toBe('lunas');
    expect(overpaid.sisaUtang).toBe(0);
    expect(overpaid.progressPct).toBe(100);
  });

  it('formats, splits, and parses Rupiah strings', () => {
    expect(formatRupiah(50_000)).toBe('Rp 50.000');
    expect(formatRupiah(0)).toBe('Rp 0');
    expect(splitRupiah(50_000)).toEqual({ prefix: 'Rp', angka: '50.000' });
    expect(splitRupiah(-100)).toEqual({ prefix: 'Rp', angka: '0' });
    expect(parseRupiah('Rp 50.000')).toBe(50_000);
    expect(parseRupiah('')).toBe(0);
  });

  it('validates WRG-XXXX-XXXX recovery codes', () => {
    expect(isValidRecoveryCode('WRG-1234-ABCD')).toBe(true);
    expect(isValidRecoveryCode('wrg-1234-abcd')).toBe(true);
    expect(isValidRecoveryCode('WRG-123-ABCD')).toBe(false);
    expect(isValidRecoveryCode('INVALID-CODE')).toBe(false);
  });
});

describe('NotaPrinter', () => {
  it('formats nota text with Layar 10 terms and builds WhatsApp URL', () => {
    const printer = new NotaPrinter();
    const text = printer.buatFormatNota(
      'Warung Berkah',
      { nama: 'Pelanggan 1', sisaUtang: 30_000 },
      [
        {
          tipe: 'utang',
          nominal: 50_000,
          catatanBarang: 'Barang A, Barang B',
          tanggal: '2026-12-01T10:00:00.000Z',
        },
        {
          tipe: 'bayar',
          nominal: 20_000,
          catatanBarang: 'Pembayaran tunai',
          tanggal: '2026-12-03T10:00:00.000Z',
        },
      ],
      '2026-12-05T10:00:00.000Z',
    );

    expect(text).toContain('*WARUNG BERKAH*');
    expect(text).toContain('Nota Catatan Kasbon Pelanggan');
    expect(text).toContain('Pelanggan: Pelanggan 1');
    expect(text).toContain('Tgl Cetak: 05 Des 2026');
    expect(text).toContain('- 01/12: Barang A, Barang B (+Rp 50.000)');
    expect(text).toContain('- 03/12: Pembayaran tunai (-Rp 20.000)');
    expect(text).toContain('*TOTAL SISA KASBON: Rp 30.000*');

    const waUrl = printer.buildWhatsAppUrl(text);
    expect(waUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(waUrl.replace('https://wa.me/?text=', ''))).toBe(text);
  });
});
