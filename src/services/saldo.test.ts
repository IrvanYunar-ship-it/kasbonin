import { describe, expect, it } from 'vitest';
import { NotaPrinter } from './notaPrinter';
import {
  formatRupiah,
  hitungStatusTenggatDenda,
  hitungUlangSaldo,
  isValidNomorWa,
  isValidRecoveryCode,
  normalisasiNomorWa,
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

  it('normalizes and validates WhatsApp numbers', () => {
    expect(normalisasiNomorWa('0812-3456-7890')).toBe('6281234567890');
    expect(normalisasiNomorWa('+62 812 3456 7890')).toBe('6281234567890');
    expect(normalisasiNomorWa('81234567890')).toBe('6281234567890');
    expect(normalisasiNomorWa('')).toBe('');
    expect(isValidNomorWa('081234567890')).toBe(true);
    expect(isValidNomorWa('12345')).toBe(false);
  });
});

describe('hitungStatusTenggatDenda', () => {
  const ref = new Date(2026, 11, 10, 12, 0, 0); // 10 Des 2026

  it('returns tidak_ada when jatuhTempo is missing', () => {
    const res = hitungStatusTenggatDenda({ sisaUtang: 50_000 }, ref);
    expect(res.hasJatuhTempo).toBe(false);
    expect(res.status).toBe('tidak_ada');
    expect(res.dendaAktif).toBe(0);
    expect(res.totalTagihan).toBe(50_000);
    expect(res.perluPengingat).toBe(false);
  });

  it('detects aman, mendekati, and jatuh_tempo statuses', () => {
    const aman = hitungStatusTenggatDenda(
      { sisaUtang: 50_000, jatuhTempo: '2026-12-20', dendaNominal: 5_000 },
      ref,
    );
    expect(aman.status).toBe('aman');
    expect(aman.hariMenujuTenggat).toBe(10);
    expect(aman.dendaAktif).toBe(0);
    expect(aman.perluPengingat).toBe(false);

    const mendekati = hitungStatusTenggatDenda(
      { sisaUtang: 50_000, jatuhTempo: '2026-12-12', dendaNominal: 5_000 },
      ref,
    );
    expect(mendekati.status).toBe('mendekati');
    expect(mendekati.hariMenujuTenggat).toBe(2);
    expect(mendekati.dendaAktif).toBe(0);
    expect(mendekati.perluPengingat).toBe(true);

    const hariH = hitungStatusTenggatDenda(
      { sisaUtang: 50_000, jatuhTempo: '2026-12-10', dendaNominal: 5_000 },
      ref,
    );
    expect(hariH.status).toBe('jatuh_tempo');
    expect(hariH.selisihHari).toBe(0);
    expect(hariH.dendaAktif).toBe(0);
    expect(hariH.perluPengingat).toBe(true);
  });

  it('calculates denda for sekali, harian, and bulanan schemes and supports dendaDibebaskan', () => {
    const sekali = hitungStatusTenggatDenda(
      {
        sisaUtang: 100_000,
        jatuhTempo: '2026-12-05',
        dendaNominal: 10_000,
        dendaSkema: 'sekali',
      },
      ref,
    );
    expect(sekali.status).toBe('lewat');
    expect(sekali.hariTerlambat).toBe(5);
    expect(sekali.kelipatanDenda).toBe(1);
    expect(sekali.dendaAktif).toBe(10_000);
    expect(sekali.totalTagihan).toBe(110_000);

    const harian = hitungStatusTenggatDenda(
      {
        sisaUtang: 100_000,
        jatuhTempo: '2026-12-05',
        dendaNominal: 2_000,
        dendaSkema: 'harian',
      },
      ref,
    );
    expect(harian.kelipatanDenda).toBe(5);
    expect(harian.dendaAktif).toBe(10_000);
    expect(harian.totalTagihan).toBe(110_000);

    const bulanan = hitungStatusTenggatDenda(
      {
        sisaUtang: 100_000,
        jatuhTempo: '2026-11-05', // 35 hari terlambat -> 2 bulan berjalan
        dendaNominal: 10_000,
        dendaSkema: 'bulanan',
        dendaKeterangan: 'Beras 5kg',
      },
      ref,
    );
    expect(bulanan.hariTerlambat).toBe(35);
    expect(bulanan.kelipatanDenda).toBe(2);
    expect(bulanan.dendaAktif).toBe(20_000);
    expect(bulanan.totalTagihan).toBe(120_000);
    expect(bulanan.dendaKeterangan).toBe('Beras 5kg');

    const bebas = hitungStatusTenggatDenda(
      {
        sisaUtang: 100_000,
        jatuhTempo: '2026-12-05',
        dendaNominal: 10_000,
        dendaSkema: 'harian',
        dendaDibebaskan: true,
      },
      ref,
    );
    expect(bebas.status).toBe('lewat');
    expect(bebas.dendaAktif).toBe(0);
    expect(bebas.totalTagihan).toBe(100_000);
  });

  it('returns zero denda and no reminder when sisaUtang is 0', () => {
    const lunas = hitungStatusTenggatDenda(
      {
        sisaUtang: 0,
        jatuhTempo: '2026-12-01',
        dendaNominal: 10_000,
        dendaSkema: 'harian',
      },
      ref,
    );
    expect(lunas.dendaAktif).toBe(0);
    expect(lunas.totalTagihan).toBe(0);
    expect(lunas.perluPengingat).toBe(false);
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
