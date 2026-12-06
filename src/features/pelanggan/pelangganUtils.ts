import type { Pelanggan } from '../../types/domain';

export type PelangganFilter = 'semua' | 'belum_lunas' | 'belum_ada_kasbon' | 'lunas';
export type PelangganDisplayStatus = 'belum_lunas' | 'belum_ada_kasbon' | 'lunas';
export type PelangganSort = 'terbaru' | 'terbesar';

export function getPelangganDisplayStatus(
  pelanggan: Pick<Pelanggan, 'status' | 'totalUtang' | 'totalBayar' | 'sisaUtang'>,
): PelangganDisplayStatus {
  if (pelanggan.status === 'belum_lunas' || pelanggan.sisaUtang > 0) {
    return 'belum_lunas';
  }
  if (pelanggan.totalUtang === 0 && pelanggan.totalBayar === 0) {
    return 'belum_ada_kasbon';
  }
  return 'lunas';
}

export interface WarungSummary {
  totalKasbon: number;
  uangMasuk: number;
  countSemua: number;
  countBelumLunas: number;
  countBelumAdaKasbon: number;
  countLunas: number;
}

export interface FilteredPelangganResult {
  belumLunas: Pelanggan[];
  belumAdaKasbon: Pelanggan[];
  lunas: Pelanggan[];
  allVisible: Pelanggan[];
}

export interface BulkDeleteSummary {
  count: number;
  belumLunasCount: number;
  totalSisaKasbon: number;
  requiresGuard: boolean;
}

export function computeWarungSummary(pelangganList: ReadonlyArray<Pelanggan>): WarungSummary {
  let totalKasbon = 0;
  let uangMasuk = 0;
  let countBelumLunas = 0;
  let countBelumAdaKasbon = 0;
  let countLunas = 0;

  for (const item of pelangganList) {
    totalKasbon += Math.max(0, item.sisaUtang);
    uangMasuk += Math.max(0, item.totalBayar);
    const displayStatus = getPelangganDisplayStatus(item);
    if (displayStatus === 'belum_lunas') {
      countBelumLunas += 1;
    } else if (displayStatus === 'belum_ada_kasbon') {
      countBelumAdaKasbon += 1;
    } else {
      countLunas += 1;
    }
  }

  return {
    totalKasbon,
    uangMasuk,
    countSemua: pelangganList.length,
    countBelumLunas,
    countBelumAdaKasbon,
    countLunas,
  };
}

function getRecencyKey(item: Pelanggan): string {
  return item.lastDate || item.updatedAt || item.createdAt;
}

function comparePelanggan(a: Pelanggan, b: Pelanggan, sort: PelangganSort): number {
  if (sort === 'terbesar') {
    const diff = b.sisaUtang - a.sisaUtang;
    if (diff !== 0) return diff;
  }

  const timeDiff = getRecencyKey(b).localeCompare(getRecencyKey(a));
  if (timeDiff !== 0) return timeDiff;

  const updatedDiff = b.updatedAt.localeCompare(a.updatedAt);
  if (updatedDiff !== 0) return updatedDiff;

  return a.nama.localeCompare(b.nama, 'id-ID');
}

export function filterAndSortPelanggan(
  pelangganList: ReadonlyArray<Pelanggan>,
  options: {
    query: string;
    filter: PelangganFilter;
    sort: PelangganSort;
  },
): FilteredPelangganResult {
  const normalizedQuery = options.query.trim().toLowerCase();

  const matchingQuery = normalizedQuery
    ? pelangganList.filter(
        (item) =>
          item.nama.toLowerCase().includes(normalizedQuery) ||
          item.catatan.toLowerCase().includes(normalizedQuery),
      )
    : [...pelangganList];

  const sorted = [...matchingQuery].sort((a, b) => comparePelanggan(a, b, options.sort));

  const belumLunas = sorted.filter((item) => getPelangganDisplayStatus(item) === 'belum_lunas');
  const belumAdaKasbon = sorted.filter(
    (item) => getPelangganDisplayStatus(item) === 'belum_ada_kasbon',
  );
  const lunas = sorted.filter((item) => getPelangganDisplayStatus(item) === 'lunas');

  const allVisible =
    options.filter === 'belum_lunas'
      ? belumLunas
      : options.filter === 'belum_ada_kasbon'
        ? belumAdaKasbon
        : options.filter === 'lunas'
          ? lunas
          : sorted;

  return {
    belumLunas,
    belumAdaKasbon,
    lunas,
    allVisible,
  };
}

export function computeBulkDeleteSummary(
  pelangganList: ReadonlyArray<Pelanggan>,
  selectedIds: ReadonlySet<string> | ReadonlyArray<string>,
): BulkDeleteSummary {
  const idSet = selectedIds instanceof Set ? selectedIds : new Set(selectedIds);
  let count = 0;
  let belumLunasCount = 0;
  let totalSisaKasbon = 0;

  for (const item of pelangganList) {
    if (!idSet.has(item.idPelanggan)) continue;
    count += 1;
    if (item.status === 'belum_lunas' || item.sisaUtang > 0) {
      belumLunasCount += 1;
      totalSisaKasbon += Math.max(0, item.sisaUtang);
    }
  }

  return {
    count,
    belumLunasCount,
    totalSisaKasbon,
    requiresGuard: totalSisaKasbon > 0,
  };
}

const shortDateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
});

const fullDateFormatter = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

export function formatShortDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }
  return shortDateFormatter.format(date);
}

export function formatFullDate(dateStr: string): string {
  const date = new Date(dateStr);
  if (Number.isNaN(date.getTime())) {
    return dateStr;
  }
  return fullDateFormatter.format(date);
}
