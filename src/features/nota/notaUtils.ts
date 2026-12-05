import type { Transaksi } from '../../types/domain';

export function sortTransaksiChronological<
  T extends Pick<Transaksi, 'tanggal'> & Partial<Pick<Transaksi, 'createdAt'>>,
>(transaksiList: ReadonlyArray<T>): T[] {
  return [...transaksiList].sort((a, b) => {
    const dateDiff = a.tanggal.localeCompare(b.tanggal);
    if (dateDiff !== 0) return dateDiff;
    return (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
  });
}
