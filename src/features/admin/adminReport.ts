import { downloadBlobFile } from '../../services/browserExport';
import { formatTanggalCetak } from '../../services/notaPrinter';
import type { AdminStorageOverview, AdminWarungSummary } from '../../types/api';
import { formatStorageBytes } from './adminApi';

export type AccountSortKey = 'newest' | 'storage_desc' | 'pelanggan_desc' | 'name_asc';

export function sortAdminAccounts(
  accounts: ReadonlyArray<AdminWarungSummary>,
  sortBy: AccountSortKey,
): AdminWarungSummary[] {
  const list = [...accounts];
  if (sortBy === 'storage_desc') {
    list.sort((a, b) => {
      const diff = b.estimatedBytes - a.estimatedBytes;
      if (diff !== 0) return diff;
      return a.namaWarung.localeCompare(b.namaWarung, 'id-ID');
    });
  } else if (sortBy === 'pelanggan_desc') {
    list.sort((a, b) => {
      const diff = b.pelangganCount - a.pelangganCount;
      if (diff !== 0) return diff;
      return b.transaksiCount - a.transaksiCount;
    });
  } else if (sortBy === 'name_asc') {
    list.sort((a, b) => a.namaWarung.localeCompare(b.namaWarung, 'id-ID'));
  } else {
    list.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  }
  return list;
}

function formatStatusLabel(account: AdminWarungSummary): string {
  if (account.accountStatus === 'pending') return 'Menunggu';
  if (account.accountStatus === 'disabled' || !account.isActive) return 'Nonaktif';
  return 'Aktif';
}

function formatDateShort(iso?: string): string {
  if (!iso) return '-';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(parsed);
}

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function formatLocalDateStamp(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function buildAdminAccountsCsv(accounts: ReadonlyArray<AdminWarungSummary>): string {
  const headers = [
    'No',
    'Nama Warung',
    'Nomor HP',
    'Status',
    'Alasan Nonaktif',
    'Pelanggan',
    'Transaksi',
    'Foto Bukti',
    'Pemakaian (Byte)',
    'Pemakaian',
    'Tanggal Daftar',
  ];

  const rows = accounts.map((acc, idx) =>
    [
      idx + 1,
      acc.namaWarung,
      acc.nomorWa || acc.email || '-',
      formatStatusLabel(acc),
      acc.disabledReason ?? '',
      acc.pelangganCount,
      acc.transaksiCount,
      acc.buktiBayarCount,
      acc.estimatedBytes,
      formatStorageBytes(acc.estimatedBytes),
      formatDateShort(acc.createdAt),
    ]
      .map(escapeCsvCell)
      .join(','),
  );

  return `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')}`;
}

export function unduhCsvLaporanWarung(
  accounts: ReadonlyArray<AdminWarungSummary>,
  tanggalCetak: Date = new Date(),
): boolean {
  const csv = buildAdminAccountsCsv(accounts);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  return downloadBlobFile(blob, `laporan-warung-kasbonin-${formatLocalDateStamp(tanggalCetak)}.csv`);
}

export async function buatPdfLaporanWarung(
  accounts: ReadonlyArray<AdminWarungSummary>,
  overview?: AdminStorageOverview | null,
  tanggalCetak?: Date | string,
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const pageW = 210;
  const pageH = 297;
  const margin = 14;
  const contentW = pageW - margin * 2;

  const drawHeader = (isFirstPage: boolean) => {
    doc.setFillColor(246, 244, 240);
    doc.rect(0, 0, pageW, pageH, 'F');

    doc.setFillColor(47, 93, 68);
    doc.rect(0, 0, pageW, isFirstPage ? 26 : 16, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isFirstPage ? 15 : 11);
    doc.setTextColor(255, 255, 255);
    doc.text('Laporan Daftar Akun Warung — Kasbonin', margin, isFirstPage ? 12 : 10);

    if (isFirstPage) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.text(`Dicetak pada ${formatTanggalCetak(tanggalCetak)}`, margin, 19);
    }
  };

  drawHeader(true);
  let y = 34;

  // Ringkasan Metrik
  const totalPelanggan = accounts.reduce((sum, item) => sum + item.pelangganCount, 0);
  const totalTransaksi = accounts.reduce((sum, item) => sum + item.transaksiCount, 0);
  const totalBytes = accounts.reduce((sum, item) => sum + item.estimatedBytes, 0);
  const activeCount = accounts.filter((item) => item.accountStatus === 'active').length;

  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(224, 220, 212);
  doc.roundedRect(margin, y, contentW, 18, 2.5, 2.5, 'FD');

  const cols = [
    { label: 'Total Warung', val: `${accounts.length} (${activeCount} aktif)` },
    { label: 'Total Pelanggan', val: String(totalPelanggan) },
    { label: 'Total Transaksi', val: String(totalTransaksi) },
    {
      label: 'Pemakaian Data',
      val: overview
        ? `${formatStorageBytes(totalBytes)} (${overview.usagePercent.toFixed(1)}%)`
        : formatStorageBytes(totalBytes),
    },
  ];
  const colW = contentW / cols.length;
  cols.forEach((col, i) => {
    const x = margin + colW * i + 4;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(107, 114, 128);
    doc.text(col.label, x, y + 6.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(31, 41, 55);
    doc.text(col.val, x, y + 13);
  });

  y += 24;

  const drawTableHeader = () => {
    doc.setFillColor(235, 241, 237);
    doc.rect(margin, y, contentW, 8, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(47, 93, 68);
    doc.text('No', margin + 3, y + 5.5);
    doc.text('Nama Warung', margin + 12, y + 5.5);
    doc.text('Nomor HP', margin + 72, y + 5.5);
    doc.text('Status', margin + 110, y + 5.5);
    doc.text('Plg / Trx', margin + 146, y + 5.5, { align: 'right' });
    doc.text('Storage', pageW - margin - 3, y + 5.5, { align: 'right' });
    y += 8;
  };

  drawTableHeader();

  accounts.forEach((acc, idx) => {
    if (y > 272) {
      doc.addPage();
      drawHeader(false);
      y = 22;
      drawTableHeader();
    }

    const rowH = acc.disabledReason ? 11 : 8;
    doc.setFillColor(255, 255, 255);
    doc.rect(margin, y, contentW, rowH, 'F');
    doc.setDrawColor(232, 228, 220);
    doc.line(margin, y + rowH, pageW - margin, y + rowH);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(107, 114, 128);
    doc.text(String(idx + 1), margin + 3, y + 5.2);

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(31, 41, 55);
    const nama = acc.namaWarung.length > 28 ? `${acc.namaWarung.slice(0, 27)}…` : acc.namaWarung;
    doc.text(nama, margin + 12, y + 5.2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(75, 85, 99);
    doc.text(acc.nomorWa || acc.email || '-', margin + 72, y + 5.2);

    const status = formatStatusLabel(acc);
    if (status === 'Aktif') doc.setTextColor(21, 122, 76);
    else if (status === 'Menunggu') doc.setTextColor(180, 83, 9);
    else doc.setTextColor(190, 18, 60);
    doc.setFont('helvetica', 'bold');
    doc.text(status, margin + 110, y + 5.2);

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(55, 65, 81);
    doc.text(`${acc.pelangganCount} / ${acc.transaksiCount}`, margin + 146, y + 5.2, {
      align: 'right',
    });
    doc.text(formatStorageBytes(acc.estimatedBytes), pageW - margin - 3, y + 5.2, {
      align: 'right',
    });

    if (acc.disabledReason) {
      doc.setFontSize(7.5);
      doc.setTextColor(153, 27, 27);
      const reasonText =
        acc.disabledReason.length > 75
          ? `Alasan: ${acc.disabledReason.slice(0, 74)}…`
          : `Alasan: ${acc.disabledReason}`;
      doc.text(reasonText, margin + 12, y + 9.2);
    }

    y += rowH;
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(107, 114, 128);
  doc.text(`Kasbonin · Panel Admin`, pageW / 2, 288, { align: 'center' });

  return doc.output('blob');
}

export async function unduhPdfLaporanWarung(
  accounts: ReadonlyArray<AdminWarungSummary>,
  overview?: AdminStorageOverview | null,
  tanggalCetak: Date = new Date(),
): Promise<boolean> {
  const blob = await buatPdfLaporanWarung(accounts, overview, tanggalCetak);
  return downloadBlobFile(blob, `laporan-warung-kasbonin-${formatLocalDateStamp(tanggalCetak)}.pdf`);
}
