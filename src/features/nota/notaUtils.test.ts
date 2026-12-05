import { describe, expect, it } from 'vitest';
import { NotaPrinter } from '../../services/notaPrinter';
import type { Transaksi } from '../../types/domain';
import { sortTransaksiChronological } from './notaUtils';

const sampleTransaksi: Array<
  Pick<Transaksi, 'idTransaksi' | 'tipe' | 'nominal' | 'catatanBarang' | 'tanggal' | 'createdAt'>
> = [
  {
    idTransaksi: 'tx-3',
    tipe: 'utang',
    nominal: 75_500,
    catatanBarang: 'Barang A, Barang B',
    tanggal: '2026-10-25T12:00:00.000Z',
    createdAt: '2026-10-25T10:00:00.000Z',
  },
  {
    idTransaksi: 'tx-1',
    tipe: 'utang',
    nominal: 100_000,
    catatanBarang: 'Barang C, Barang D',
    tanggal: '2026-10-15T12:00:00.000Z',
    createdAt: '2026-10-15T09:00:00.000Z',
  },
  {
    idTransaksi: 'tx-2',
    tipe: 'bayar',
    nominal: 50_000,
    catatanBarang: 'Pembayaran tunai',
    tanggal: '2026-10-20T12:00:00.000Z',
    createdAt: '2026-10-20T09:00:00.000Z',
  },
];

describe('notaUtils & NotaPrinter integration', () => {
  it('sorts transactions chronologically by tanggal and createdAt', () => {
    const sorted = sortTransaksiChronological(sampleTransaksi);
    expect(sorted.map((tx) => tx.idTransaksi)).toEqual(['tx-1', 'tx-2', 'tx-3']);
  });

  it('builds formatted receipt text with TOTAL SISA KASBON and WhatsApp URL', () => {
    const printer = new NotaPrinter();
    const sorted = sortTransaksiChronological(sampleTransaksi);
    const notaText = printer.buatFormatNota(
      'Nama Warung',
      { nama: 'Pelanggan 1', sisaUtang: 125_500 },
      sorted,
      new Date('2026-12-05T12:00:00.000Z'),
    );

    expect(notaText).toContain('*NAMA WARUNG*');
    expect(notaText).toContain('Pelanggan: Pelanggan 1');
    expect(notaText).toContain('- 15/10: Barang C, Barang D (+Rp 100.000)');
    expect(notaText).toContain('- 20/10: Pembayaran tunai (-Rp 50.000)');
    expect(notaText).toContain('*TOTAL SISA KASBON: Rp 125.500*');

    const waUrl = printer.buildWhatsAppUrl(notaText);
    expect(waUrl.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(waUrl.replace('https://wa.me/?text=', ''))).toBe(notaText);
  });
});
