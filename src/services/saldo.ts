import type { StatusPelanggan, Transaksi } from '../types/domain';

export interface SaldoSummary {
  totalUtang: number;
  totalBayar: number;
  sisaUtang: number;
  status: StatusPelanggan;
  progressPct: number;
}

/**
 * Menghitung ulang saldo pelanggan dari riwayat transaksi.
 * Selaras dengan method Pelanggan.hitungUlangSaldo() pada StarUML.
 */
export function hitungUlangSaldo(
  transaksiList: ReadonlyArray<Pick<Transaksi, 'tipe' | 'nominal'>>,
): SaldoSummary {
  let totalUtang = 0;
  let totalBayar = 0;

  for (const tx of transaksiList) {
    const nominal = Math.max(0, Math.round(tx.nominal));
    if (tx.tipe === 'utang') {
      totalUtang += nominal;
    } else if (tx.tipe === 'bayar') {
      totalBayar += nominal;
    }
  }

  const sisaUtang = Math.max(0, totalUtang - totalBayar);
  const status: StatusPelanggan = sisaUtang > 0 ? 'belum_lunas' : 'lunas';
  const progressPct =
    totalUtang > 0 ? Math.min(100, Math.round((totalBayar / totalUtang) * 100)) : 100;

  return {
    totalUtang,
    totalBayar,
    sisaUtang,
    status,
    progressPct,
  };
}

export function formatRupiah(amount: number): string {
  const safeAmount = Math.max(0, Math.round(amount));
  const formatted = new Intl.NumberFormat('id-ID').format(safeAmount);
  return `Rp ${formatted}`;
}

export function splitRupiah(amount: number): { prefix: string; angka: string } {
  const formatted = formatRupiah(amount);
  return {
    prefix: 'Rp',
    angka: formatted.replace(/^Rp\s*/, ''),
  };
}

export function parseRupiah(input: string): number {
  const digits = input.replace(/\D/g, '');
  if (!digits) return 0;
  return Number.parseInt(digits, 10);
}

export function isValidRecoveryCode(code: string): boolean {
  return /^WRG-\d{4}-[A-Z0-9]{4}$/.test(code.trim().toUpperCase());
}
