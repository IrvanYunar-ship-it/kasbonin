import type { Pelanggan, Transaksi } from '../types/domain';
import { copyTextToClipboard, downloadBlobFile } from './browserExport';
import { formatTanggalCetak } from './notaPrinter';
import { formatRupiah } from './saldo';

export const HARI_SINGKAT = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'] as const;
export const HARI_LENGKAP = [
  'Senin',
  'Selasa',
  'Rabu',
  'Kamis',
  'Jumat',
  'Sabtu',
  'Minggu',
] as const;
export const BULAN_SINGKAT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
] as const;

export interface WeekRange {
  weekOffset: number;
  startDateKey: string;
  endDateKey: string;
  startDate: Date;
  endDate: Date;
  labelUtama: string;
  labelRentang: string;
  isCurrentWeek: boolean;
}

export interface RekapHarian {
  dateKey: string;
  dayIndex: number;
  labelHari: string;
  labelHariLengkap: string;
  labelTanggal: string;
  totalUtang: number;
  totalBayar: number;
  jumlahTransaksi: number;
  isToday: boolean;
}

export interface RekapAktivitasItem {
  transaksi: Transaksi;
  namaPelanggan: string;
  pelangganAda: boolean;
  dateKey: string;
  labelTanggal: string;
}

export type RekapArusKasStatus = 'surplus' | 'defisit' | 'seimbang' | 'kosong';

export interface RekapMingguanSummary {
  range: WeekRange;
  days: RekapHarian[];
  totalUtang: number;
  totalBayar: number;
  selisihMasuk: number;
  statusArusKas: RekapArusKasStatus;
  jumlahTransaksi: number;
  jumlahKasbon: number;
  jumlahBayar: number;
  maxNominalHarian: number;
  prevTotalUtang: number;
  prevTotalBayar: number;
  aktivitas: RekapAktivitasItem[];
}

export function formatDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateKey(dateKey: string): Date {
  const match = dateKey.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return new Date(Number.NaN);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  const day = Number.parseInt(match[3], 10);
  return new Date(year, month - 1, day, 12, 0, 0, 0);
}

export function extractLocalDateKey(isoOrDate: string): string | null {
  const trimmed = isoOrDate.trim();
  if (!trimmed) return null;

  const plainMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})$/);
  if (plainMatch) {
    return plainMatch[1];
  }

  const noonUtcMatch = trimmed.match(/^(\d{4}-\d{2}-\d{2})T12:00:00(?:\.000)?Z$/);
  if (noonUtcMatch) {
    return noonUtcMatch[1];
  }

  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return formatDateKey(parsed);
}

function formatDayMonth(date: Date, options?: { padDay?: boolean }): string {
  const dayNum = date.getDate();
  const day = options?.padDay ? String(dayNum).padStart(2, '0') : String(dayNum);
  const month = BULAN_SINGKAT[date.getMonth()] ?? 'Jan';
  return `${day} ${month}`;
}

function formatWeekRangeLabel(startDate: Date, endDate: Date): string {
  const startDay = startDate.getDate();
  const startMonth = BULAN_SINGKAT[startDate.getMonth()] ?? 'Jan';
  const startYear = startDate.getFullYear();

  const endDay = endDate.getDate();
  const endMonth = BULAN_SINGKAT[endDate.getMonth()] ?? 'Jan';
  const endYear = endDate.getFullYear();

  if (startYear === endYear && startDate.getMonth() === endDate.getMonth()) {
    return `${startDay} – ${endDay} ${endMonth} ${endYear}`;
  }
  if (startYear === endYear) {
    return `${startDay} ${startMonth} – ${endDay} ${endMonth} ${endYear}`;
  }
  return `${startDay} ${startMonth} ${startYear} – ${endDay} ${endMonth} ${endYear}`;
}

export function getWeekRange(weekOffset = 0, referenceDate: Date = new Date()): WeekRange {
  const offset = Number.isFinite(weekOffset) ? Math.min(0, Math.trunc(weekOffset)) : 0;
  const refNoon = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0,
  );
  const dayOfWeek = refNoon.getDay();
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

  const startDate = new Date(refNoon);
  startDate.setDate(refNoon.getDate() + diffToMonday + offset * 7);

  const endDate = new Date(startDate);
  endDate.setDate(startDate.getDate() + 6);

  const labelUtama =
    offset === 0
      ? 'Minggu Ini'
      : offset === -1
        ? 'Minggu Lalu'
        : `${Math.abs(offset)} Minggu Lalu`;

  return {
    weekOffset: offset,
    startDateKey: formatDateKey(startDate),
    endDateKey: formatDateKey(endDate),
    startDate,
    endDate,
    labelUtama,
    labelRentang: formatWeekRangeLabel(startDate, endDate),
    isCurrentWeek: offset === 0,
  };
}

export function formatNominalRingkas(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) {
    return '0';
  }
  const rounded = Math.round(amount);
  if (rounded >= 1_000_000) {
    const val = (rounded / 1_000_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${val}jt`;
  }
  if (rounded >= 1_000) {
    const val = (rounded / 1_000).toFixed(1).replace(/\.0$/, '').replace('.', ',');
    return `${val}rb`;
  }
  return String(rounded);
}

export function computeChartScaleMax(maxNominal: number): number {
  if (!Number.isFinite(maxNominal) || maxNominal <= 0) {
    return 0;
  }
  const minTarget = Math.max(10_000, maxNominal);
  const exponent = Math.floor(Math.log10(minTarget));
  const magnitude = 10 ** exponent;
  const normalized = minTarget / magnitude;

  let niceFactor = 10;
  if (normalized <= 1) {
    niceFactor = 1;
  } else if (normalized <= 2) {
    niceFactor = 2;
  } else if (normalized <= 5) {
    niceFactor = 5;
  }

  return niceFactor * magnitude;
}

export function hitungRekapMingguan(
  transaksiList: ReadonlyArray<Transaksi>,
  pelangganList: ReadonlyArray<Pick<Pelanggan, 'idPelanggan' | 'nama'>>,
  options?: { weekOffset?: number; referenceDate?: Date },
): RekapMingguanSummary {
  const referenceDate = options?.referenceDate ?? new Date();
  const range = getWeekRange(options?.weekOffset ?? 0, referenceDate);
  const prevRange = getWeekRange(range.weekOffset - 1, referenceDate);
  const todayKey = formatDateKey(referenceDate);

  const pelangganMap = new Map<string, string>();
  for (const p of pelangganList) {
    pelangganMap.set(p.idPelanggan, p.nama);
  }

  const days: RekapHarian[] = [];
  const dayByKey = new Map<string, RekapHarian>();

  for (let i = 0; i < 7; i += 1) {
    const d = new Date(range.startDate);
    d.setDate(range.startDate.getDate() + i);
    const dateKey = formatDateKey(d);
    const entry: RekapHarian = {
      dateKey,
      dayIndex: i,
      labelHari: HARI_SINGKAT[i],
      labelHariLengkap: HARI_LENGKAP[i],
      labelTanggal: formatDayMonth(d),
      totalUtang: 0,
      totalBayar: 0,
      jumlahTransaksi: 0,
      isToday: dateKey === todayKey,
    };
    days.push(entry);
    dayByKey.set(dateKey, entry);
  }

  let totalUtang = 0;
  let totalBayar = 0;
  let jumlahTransaksi = 0;
  let jumlahKasbon = 0;
  let jumlahBayar = 0;
  let prevTotalUtang = 0;
  let prevTotalBayar = 0;
  const aktivitas: RekapAktivitasItem[] = [];

  for (const tx of transaksiList) {
    const dateKey = extractLocalDateKey(tx.tanggal);
    if (!dateKey) continue;

    const nominal = Number.isFinite(tx.nominal) ? Math.max(0, Math.round(tx.nominal)) : 0;

    if (dateKey >= range.startDateKey && dateKey <= range.endDateKey) {
      const daySlot = dayByKey.get(dateKey);
      if (daySlot) {
        if (tx.tipe === 'utang') {
          daySlot.totalUtang += nominal;
          totalUtang += nominal;
          jumlahKasbon += 1;
        } else if (tx.tipe === 'bayar') {
          daySlot.totalBayar += nominal;
          totalBayar += nominal;
          jumlahBayar += 1;
        }
        daySlot.jumlahTransaksi += 1;
        jumlahTransaksi += 1;

        const namaPelanggan = pelangganMap.get(tx.idPelanggan);
        aktivitas.push({
          transaksi: tx,
          namaPelanggan: namaPelanggan ?? 'Pelanggan terhapus',
          pelangganAda: namaPelanggan !== undefined,
          dateKey,
          labelTanggal: daySlot.labelTanggal,
        });
      }
    } else if (dateKey >= prevRange.startDateKey && dateKey <= prevRange.endDateKey) {
      if (tx.tipe === 'utang') {
        prevTotalUtang += nominal;
      } else if (tx.tipe === 'bayar') {
        prevTotalBayar += nominal;
      }
    }
  }

  aktivitas.sort((a, b) => {
    const dateDiff = b.dateKey.localeCompare(a.dateKey);
    if (dateDiff !== 0) return dateDiff;
    return (b.transaksi.createdAt ?? '').localeCompare(a.transaksi.createdAt ?? '');
  });

  const maxNominalHarian = days.reduce(
    (max, d) => Math.max(max, d.totalUtang, d.totalBayar),
    0,
  );
  const selisihMasuk = totalBayar - totalUtang;

  let statusArusKas: RekapArusKasStatus = 'kosong';
  if (jumlahTransaksi > 0) {
    if (totalBayar > totalUtang) {
      statusArusKas = 'surplus';
    } else if (totalUtang > totalBayar) {
      statusArusKas = 'defisit';
    } else {
      statusArusKas = 'seimbang';
    }
  }

  return {
    range,
    days,
    totalUtang,
    totalBayar,
    selisihMasuk,
    statusArusKas,
    jumlahTransaksi,
    jumlahKasbon,
    jumlahBayar,
    maxNominalHarian,
    prevTotalUtang,
    prevTotalBayar,
    aktivitas,
  };
}

export function buatTeksRekapMingguan(
  warungName: string,
  rekap: RekapMingguanSummary,
): string {
  const statusLine =
    rekap.statusArusKas === 'surplus'
      ? `Status: Uang masuk lebih besar (+${formatRupiah(rekap.selisihMasuk)})`
      : rekap.statusArusKas === 'defisit'
        ? `Status: Kasbon baru lebih besar (${formatRupiah(Math.abs(rekap.selisihMasuk))})`
        : rekap.statusArusKas === 'seimbang'
          ? 'Status: Arus kas seimbang'
          : 'Status: Belum ada transaksi';

  const dailyLines = rekap.days
    .filter((day) => day.jumlahTransaksi > 0)
    .map((day) => {
      const paddedDate = formatDayMonth(parseDateKey(day.dateKey), { padDay: true });
      return `- ${day.labelHari} (${paddedDate}): Kasbon ${formatRupiah(day.totalUtang)} | Bayar ${formatRupiah(day.totalBayar)}`;
    });

  return [
    `*${(warungName.trim() || 'WARUNG').toUpperCase()}*`,
    `Rekap Mingguan (${rekap.range.labelRentang})`,
    '--------------------------------',
    `Kasbon Baru: +${formatRupiah(rekap.totalUtang)} (${rekap.jumlahKasbon} catatan)`,
    `Uang Masuk: ↙ ${formatRupiah(rekap.totalBayar)} (${rekap.jumlahBayar} pembayaran)`,
    statusLine,
    ...(dailyLines.length > 0 ? ['Rincian Harian:', ...dailyLines] : ['- Belum ada transaksi']),
    '--------------------------------',
    'Dicatat dengan Kasbonin',
  ].join('\n');
}

export async function salinTeksRekap(text: string): Promise<boolean> {
  return copyTextToClipboard(text);
}

interface RekapCanvasThemeColors {
  bgApp: string;
  surfaceWhite: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderInput: string;
  debt: string;
  debtTint: string;
  debtBorder: string;
  paid: string;
  paidTint: string;
  paidBorder: string;
  primary: string;
  primaryPink: string;
  brandStart: string;
  brandEnd: string;
}

function readRekapThemeColors(): RekapCanvasThemeColors {
  const defaults: RekapCanvasThemeColors = {
    bgApp: '#F8F6FB',
    surfaceWhite: '#FFFFFF',
    textPrimary: '#1F152E',
    textSecondary: '#5B4E6E',
    textMuted: '#7C6E90',
    borderInput: '#EAE3F4',
    debt: '#E11D48',
    debtTint: '#FFF1F2',
    debtBorder: '#FECDD3',
    paid: '#059669',
    paidTint: '#ECFDF5',
    paidBorder: '#A7F3D0',
    primary: '#6D28D9',
    primaryPink: '#DB2777',
    brandStart: '#A21CAF',
    brandEnd: '#DB2777',
  };

  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') {
    return defaults;
  }

  const targetEl = document.body ?? document.documentElement;
  const styles = getComputedStyle(targetEl);
  const readVar = (name: string, fallback: string) => {
    const value = styles.getPropertyValue(name).trim();
    return value || fallback;
  };

  const primary = readVar('--primary', defaults.primary);
  const primaryPink = readVar('--primary-pink', defaults.primaryPink);

  return {
    bgApp: readVar('--bg-app', defaults.bgApp),
    surfaceWhite: readVar('--surface-white', defaults.surfaceWhite),
    textPrimary: readVar('--text-primary', defaults.textPrimary),
    textSecondary: readVar('--text-secondary', defaults.textSecondary),
    textMuted: readVar('--text-muted', defaults.textMuted),
    borderInput: readVar('--border-input', defaults.borderInput),
    debt: readVar('--debt', defaults.debt),
    debtTint: readVar('--debt-tint', defaults.debtTint),
    debtBorder: readVar('--debt-border', defaults.debtBorder),
    paid: readVar('--paid', defaults.paid),
    paidTint: readVar('--paid-tint', defaults.paidTint),
    paidBorder: readVar('--paid-border', defaults.paidBorder),
    primary,
    primaryPink,
    brandStart: readVar('--brand-start', primary),
    brandEnd: readVar('--brand-end', primaryPink),
  };
}

function drawTopRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h);
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
  ctx.fill();
}

export function renderRekapCanvas(
  warungName: string,
  rekap: RekapMingguanSummary,
  tanggalCetak: Date | string = new Date(),
): HTMLCanvasElement {
  if (typeof document === 'undefined') {
    throw new Error('Canvas hanya tersedia di lingkungan browser.');
  }

  const colors = readRekapThemeColors();
  const scale = 2;
  const width = 390;
  const height = 540;
  const outerPad = 16;
  const cardX = outerPad;
  const cardY = outerPad;
  const cardW = width - outerPad * 2;
  const cardH = height - outerPad * 2;
  const innerPad = 20;
  const contentLeft = cardX + innerPad;
  const contentRight = cardX + cardW - innerPad;
  const contentW = contentRight - contentLeft;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal menginisialisasi konteks Canvas 2D.');
  }

  ctx.scale(scale, scale);

  const uiFont = (size: number, weight = 600) =>
    `${weight} ${size}px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif`;

  ctx.fillStyle = colors.bgApp;
  ctx.fillRect(0, 0, width, height);

  // Kartu utama
  ctx.save();
  ctx.shadowColor = 'rgba(36, 22, 52, 0.12)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 8;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.fillStyle = colors.surfaceWhite;
  ctx.fill();
  ctx.restore();

  // Strip gradien atas
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.clip();
  const stripGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
  stripGrad.addColorStop(0, colors.brandStart);
  stripGrad.addColorStop(1, colors.brandEnd);
  ctx.fillStyle = stripGrad;
  ctx.fillRect(cardX, cardY, cardW, 6);
  ctx.restore();

  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 22);
  ctx.strokeStyle = colors.borderInput;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Header Warung & Periode
  let y = cardY + 34;
  ctx.textAlign = 'center';
  ctx.fillStyle = colors.textPrimary;
  ctx.font = uiFont(16, 800);
  ctx.fillText(warungName.trim() || 'Warung Kasbonin', width / 2, y, contentW);

  y += 20;
  ctx.fillStyle = colors.textSecondary;
  ctx.font = uiFont(12, 600);
  ctx.fillText(`Rekap Mingguan · ${rekap.range.labelRentang}`, width / 2, y);

  // 2 Kartu ringkasan sejajar
  y += 20;
  const gap = 10;
  const boxW = (contentW - gap) / 2;
  const boxH = 74;

  // Box Kasbon Baru
  ctx.beginPath();
  ctx.roundRect(contentLeft, y, boxW, boxH, 16);
  ctx.fillStyle = colors.debtTint;
  ctx.fill();
  ctx.strokeStyle = colors.debtBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = colors.debt;
  ctx.font = uiFont(11, 700);
  ctx.fillText('↗ Kasbon Baru', contentLeft + 12, y + 22);
  ctx.font = uiFont(15, 800);
  ctx.fillText(formatRupiah(rekap.totalUtang), contentLeft + 12, y + 44, boxW - 24);
  ctx.fillStyle = colors.textSecondary;
  ctx.font = uiFont(10.5, 600);
  ctx.fillText(`${rekap.jumlahKasbon} catatan`, contentLeft + 12, y + 61);

  // Box Uang Masuk
  const box2X = contentLeft + boxW + gap;
  ctx.beginPath();
  ctx.roundRect(box2X, y, boxW, boxH, 16);
  ctx.fillStyle = colors.paidTint;
  ctx.fill();
  ctx.strokeStyle = colors.paidBorder;
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = colors.paid;
  ctx.font = uiFont(11, 700);
  ctx.fillText('↙ Uang Masuk', box2X + 12, y + 22);
  ctx.font = uiFont(15, 800);
  ctx.fillText(formatRupiah(rekap.totalBayar), box2X + 12, y + 44, boxW - 24);
  ctx.fillStyle = colors.textSecondary;
  ctx.font = uiFont(10.5, 600);
  ctx.fillText(`${rekap.jumlahBayar} pembayaran`, box2X + 12, y + 61);

  // Pill Status Arus Kas
  y += boxH + 14;
  const isDefisit = rekap.statusArusKas === 'defisit';
  const statusText =
    rekap.statusArusKas === 'surplus'
      ? `Uang masuk lebih besar (+${formatRupiah(rekap.selisihMasuk)})`
      : rekap.statusArusKas === 'defisit'
        ? `Kasbon baru lebih besar (${formatRupiah(Math.abs(rekap.selisihMasuk))})`
        : rekap.statusArusKas === 'seimbang'
          ? 'Arus kas seimbang pekan ini'
          : 'Belum ada transaksi pekan ini';

  ctx.beginPath();
  ctx.roundRect(contentLeft, y, contentW, 30, 12);
  ctx.fillStyle = isDefisit ? colors.debtTint : colors.paidTint;
  ctx.fill();
  ctx.strokeStyle = isDefisit ? colors.debtBorder : colors.paidBorder;
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.fillStyle = isDefisit ? colors.debt : colors.paid;
  ctx.font = uiFont(11.5, 700);
  ctx.fillText(statusText, width / 2, y + 19, contentW - 16);

  // Judul & Legenda Grafik
  y += 50;
  ctx.textAlign = 'left';
  ctx.fillStyle = colors.textPrimary;
  ctx.font = uiFont(12.5, 800);
  ctx.fillText('Grafik 7 Hari', contentLeft, y);

  ctx.font = uiFont(10.5, 700);
  ctx.textAlign = 'right';
  ctx.fillStyle = colors.paid;
  ctx.fillText('● Bayar', contentRight, y);
  const bayarWidth = ctx.measureText('● Bayar').width;
  ctx.fillStyle = colors.debt;
  ctx.fillText('● Kasbon', contentRight - bayarWidth - 12, y);

  // Area Grafik Batang 7 Hari
  y += 16;
  const chartTop = y;
  const chartHeight = 148;
  const axisLabelW = 42;
  const plotLeft = contentLeft + axisLabelW;
  const plotRight = contentRight;
  const plotWidth = plotRight - plotLeft;
  const scaleMax = computeChartScaleMax(rekap.maxNominalHarian);

  const ticks = [1, 0.5, 0];
  ctx.font = uiFont(9.5, 600);
  for (const ratio of ticks) {
    const tickY = chartTop + (1 - ratio) * chartHeight;
    ctx.strokeStyle = colors.borderInput;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(plotLeft, tickY);
    ctx.lineTo(plotRight, tickY);
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillStyle = colors.textMuted;
    ctx.fillText(formatNominalRingkas(scaleMax * ratio), plotLeft - 6, tickY + 3);
  }

  const colW = plotWidth / 7;
  const barW = 10;
  const barGap = 4;

  rekap.days.forEach((day, index) => {
    const centerX = plotLeft + colW * index + colW / 2;
    const utangBarX = centerX - barW - barGap / 2;
    const bayarBarX = centerX + barGap / 2;

    if (scaleMax > 0) {
      if (day.totalUtang > 0) {
        const h = Math.max(4, (day.totalUtang / scaleMax) * chartHeight);
        ctx.fillStyle = colors.debt;
        drawTopRoundedBar(ctx, utangBarX, chartTop + chartHeight - h, barW, h, 3.5);
      }
      if (day.totalBayar > 0) {
        const h = Math.max(4, (day.totalBayar / scaleMax) * chartHeight);
        ctx.fillStyle = colors.paid;
        drawTopRoundedBar(ctx, bayarBarX, chartTop + chartHeight - h, barW, h, 3.5);
      }
    }

    ctx.textAlign = 'center';
    ctx.fillStyle = day.isToday ? colors.primary : colors.textSecondary;
    ctx.font = uiFont(10.5, day.isToday ? 800 : 600);
    ctx.fillText(day.labelHari, centerX, chartTop + chartHeight + 18);
  });

  // Footer
  const footerY = cardY + cardH - 22;
  ctx.textAlign = 'center';
  ctx.fillStyle = colors.textMuted;
  ctx.font = uiFont(10, 600);
  ctx.fillText(
    `Dicatat dengan Kasbonin · ${formatTanggalCetak(tanggalCetak)}`,
    width / 2,
    footerY,
  );

  return canvas;
}

export async function buatPdfRekapMingguan(
  warungName: string,
  rekap: RekapMingguanSummary,
  tanggalCetak: Date | string = new Date(),
): Promise<Blob> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageW = 210;
  const margin = 16;
  const contentW = pageW - margin * 2;
  let y = 20;

  // Header
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(31, 21, 46);
  doc.text(warungName.trim() || 'Warung Kasbonin', margin, y);
  y += 7;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(91, 78, 110);
  doc.text(`Rekap Mingguan · ${rekap.range.labelRentang}`, margin, y);
  doc.setFontSize(9.5);
  doc.text(`Dicetak: ${formatTanggalCetak(tanggalCetak)}`, pageW - margin, y, { align: 'right' });
  y += 5;

  doc.setDrawColor(196, 181, 253);
  doc.line(margin, y, pageW - margin, y);
  y += 8;

  // 2 Kartu Ringkasan
  const cardGap = 6;
  const cardW = (contentW - cardGap) / 2;
  const cardH = 24;

  // Kartu Kasbon Baru
  doc.setFillColor(255, 241, 242);
  doc.setDrawColor(253, 164, 175);
  doc.roundedRect(margin, y, cardW, cardH, 3, 3, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(225, 29, 72);
  doc.text('Kasbon Baru', margin + 5, y + 7);
  doc.setFontSize(13);
  doc.text(formatRupiah(rekap.totalUtang), margin + 5, y + 14.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(91, 78, 110);
  doc.text(`${rekap.jumlahKasbon} catatan`, margin + 5, y + 20);

  // Kartu Uang Masuk
  const card2X = margin + cardW + cardGap;
  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(110, 231, 183);
  doc.roundedRect(card2X, y, cardW, cardH, 3, 3, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(5, 150, 105);
  doc.text('Uang Masuk', card2X + 5, y + 7);
  doc.setFontSize(13);
  doc.text(formatRupiah(rekap.totalBayar), card2X + 5, y + 14.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(91, 78, 110);
  doc.text(`${rekap.jumlahBayar} pembayaran`, card2X + 5, y + 20);

  y += cardH + 6;

  // Status Arus Kas
  const statusText =
    rekap.statusArusKas === 'surplus'
      ? `Uang masuk lebih besar (+${formatRupiah(rekap.selisihMasuk)})`
      : rekap.statusArusKas === 'defisit'
        ? `Kasbon baru lebih besar (${formatRupiah(Math.abs(rekap.selisihMasuk))})`
        : rekap.statusArusKas === 'seimbang'
          ? 'Arus kas seimbang pekan ini'
          : 'Belum ada transaksi pekan ini';

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.setTextColor(rekap.statusArusKas === 'defisit' ? 225 : 5, rekap.statusArusKas === 'defisit' ? 29 : 150, rekap.statusArusKas === 'defisit' ? 72 : 105);
  doc.text(`Status Arus Kas: ${statusText}`, margin, y);
  y += 9;

  // Tabel Rincian 7 Hari
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(31, 21, 46);
  doc.text('Rincian Harian (Senin – Minggu)', margin, y);
  y += 5;

  // Table header
  doc.setFillColor(245, 240, 255);
  doc.rect(margin, y, contentW, 8, 'F');
  doc.setFontSize(9);
  doc.setTextColor(91, 78, 110);
  doc.text('Hari & Tanggal', margin + 3, y + 5.5);
  doc.text('Kasbon Baru', margin + 78, y + 5.5, { align: 'right' });
  doc.text('Uang Masuk', margin + 128, y + 5.5, { align: 'right' });
  doc.text('Transaksi', pageW - margin - 3, y + 5.5, { align: 'right' });
  y += 8;

  for (const day of rekap.days) {
    doc.setDrawColor(234, 227, 244);
    doc.line(margin, y + 7.5, pageW - margin, y + 7.5);
    doc.setFont('helvetica', day.isToday ? 'bold' : 'normal');
    doc.setFontSize(9);
    doc.setTextColor(31, 21, 46);
    doc.text(`${day.labelHariLengkap}, ${day.labelTanggal}`, margin + 3, y + 5);

    doc.setTextColor(225, 29, 72);
    doc.text(day.totalUtang > 0 ? `+${formatRupiah(day.totalUtang)}` : '-', margin + 78, y + 5, {
      align: 'right',
    });

    doc.setTextColor(5, 150, 105);
    doc.text(day.totalBayar > 0 ? formatRupiah(day.totalBayar) : '-', margin + 128, y + 5, {
      align: 'right',
    });

    doc.setTextColor(91, 78, 110);
    doc.text(`${day.jumlahTransaksi}`, pageW - margin - 3, y + 5, { align: 'right' });
    y += 7.5;
  }

  y += 8;

  // Grafik Batang 7 Hari sederhana
  const scaleMax = computeChartScaleMax(rekap.maxNominalHarian);
  if (scaleMax > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(31, 21, 46);
    doc.text('Grafik 7 Hari', margin, y);
    y += 5;

    const chartH = 36;
    const colW = contentW / 7;
    const barW = 5;

    doc.setDrawColor(234, 227, 244);
    doc.line(margin, y + chartH, pageW - margin, y + chartH);

    rekap.days.forEach((day, idx) => {
      const centerX = margin + colW * idx + colW / 2;
      if (day.totalUtang > 0) {
        const h = Math.max(1.5, (day.totalUtang / scaleMax) * chartH);
        doc.setFillColor(225, 29, 72);
        doc.rect(centerX - barW - 0.8, y + chartH - h, barW, h, 'F');
      }
      if (day.totalBayar > 0) {
        const h = Math.max(1.5, (day.totalBayar / scaleMax) * chartH);
        doc.setFillColor(5, 150, 105);
        doc.rect(centerX + 0.8, y + chartH - h, barW, h, 'F');
      }
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(91, 78, 110);
      doc.text(day.labelHari, centerX, y + chartH + 4.5, { align: 'center' });
    });
    y += chartH + 12;
  }

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(124, 110, 144);
  doc.text(`Dicatat dengan Kasbonin · ${formatTanggalCetak(tanggalCetak)}`, pageW / 2, 285, {
    align: 'center',
  });

  return doc.output('blob');
}

export async function unduhPdfRekap(
  warungName: string,
  rekap: RekapMingguanSummary,
  tanggalCetak?: Date | string,
): Promise<boolean> {
  const blob = await buatPdfRekapMingguan(warungName, rekap, tanggalCetak);
  const filename = `rekap-mingguan-${rekap.range.startDateKey}-sd-${rekap.range.endDateKey}.pdf`;
  return downloadBlobFile(blob, filename);
}

/** @deprecated Gunakan unduhPdfRekap() — dipertahankan sementara sampai Batch 4 memperbarui UI. */
export async function unduhGambarRekap(
  warungName: string,
  rekap: RekapMingguanSummary,
  tanggalCetak?: Date | string,
): Promise<boolean> {
  return unduhPdfRekap(warungName, rekap, tanggalCetak);
}
