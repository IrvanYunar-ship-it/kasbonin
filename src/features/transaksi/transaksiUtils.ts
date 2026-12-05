import { formatTanggalCetak } from '../../services/notaPrinter';
import { formatRupiah } from '../../services/saldo';
import type { TransaksiTipe } from '../../types/domain';

export interface QuickNominalChip {
  label: string;
  amount: number;
}

export const KASBON_QUICK_CHIPS: ReadonlyArray<QuickNominalChip> = [
  { label: '+10rb', amount: 10_000 },
  { label: '+20rb', amount: 20_000 },
  { label: '+50rb', amount: 50_000 },
  { label: '+100rb', amount: 100_000 },
];

export const BAYAR_QUICK_CHIPS: ReadonlyArray<QuickNominalChip> = [
  { label: '+20rb', amount: 20_000 },
  { label: '+50rb', amount: 50_000 },
  { label: '+100rb', amount: 100_000 },
];

export const MAX_NOMINAL = 1_000_000_000;

export interface KasbonFormErrors {
  nominal?: string;
  catatanBarang?: string;
  tanggal?: string;
}

export interface BayarFormErrors {
  nominal?: string;
  catatan?: string;
  tanggal?: string;
}

export interface EditTransaksiFormErrors {
  nominal?: string;
  catatanBarang?: string;
  tanggal?: string;
}

function formatLocalDateInput(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getTodayDateInputValue(now: Date = new Date()): string {
  return formatLocalDateInput(now);
}

export function toDateInputValue(isoOrDate: string, fallback: Date = new Date()): string {
  const trimmed = isoOrDate.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return trimmed;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    return formatLocalDateInput(parsed);
  }
  return formatLocalDateInput(fallback);
}

export function dateInputToStoredTanggal(dateInput: string): string {
  const trimmed = dateInput.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return `${trimmed}T12:00:00.000Z`;
  }
  return new Date().toISOString();
}

export function formatTanggalInputHelper(
  dateInput: string,
  todayDateInput: string = getTodayDateInputValue(),
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    return 'Pilih tanggal transaksi';
  }
  const formatted = formatTanggalCetak(`${dateInput}T12:00:00.000Z`);
  if (dateInput === todayDateInput) {
    return `Hari ini (${formatted})`;
  }
  return formatted;
}

export function addQuickNominal(current: number, delta: number): number {
  const safeCurrent = Number.isFinite(current) && current > 0 ? Math.round(current) : 0;
  const safeDelta = Number.isFinite(delta) ? Math.round(delta) : 0;
  return Math.min(MAX_NOMINAL, Math.max(0, safeCurrent + safeDelta));
}

export function isTransaksiFormDirty(input: {
  nominal: number;
  catatan: string;
  tanggal: string;
  initialTanggal: string;
}): boolean {
  return (
    input.nominal > 0 ||
    input.catatan.trim().length > 0 ||
    input.tanggal !== input.initialTanggal
  );
}

function isValidDateInput(dateInput: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateInput)) {
    return false;
  }
  const [y, m, d] = dateInput.split('-').map((part) => Number.parseInt(part, 10));
  const parsed = new Date(Date.UTC(y, m - 1, d));
  return (
    parsed.getUTCFullYear() === y &&
    parsed.getUTCMonth() === m - 1 &&
    parsed.getUTCDate() === d
  );
}

export function validateKasbonForm(input: {
  nominal: number;
  catatanBarang: string;
  tanggal: string;
}): KasbonFormErrors {
  const errors: KasbonFormErrors = {};
  const rounded = Math.round(input.nominal);

  if (!Number.isFinite(rounded) || rounded <= 0) {
    errors.nominal = 'Jumlah kasbon harus lebih dari Rp 0.';
  } else if (rounded > MAX_NOMINAL) {
    errors.nominal = 'Jumlah kasbon terlalu besar.';
  }

  const trimmedNote = input.catatanBarang.trim();
  if (trimmedNote.length === 0) {
    errors.catatanBarang = 'Rincian barang wajib diisi.';
  } else if (trimmedNote.length > 500) {
    errors.catatanBarang = 'Rincian barang maksimal 500 karakter.';
  }

  if (!input.tanggal || !isValidDateInput(input.tanggal)) {
    errors.tanggal = 'Tanggal tidak valid.';
  }

  return errors;
}

export function validateBayarForm(input: {
  nominal: number;
  sisaUtang: number;
  catatan: string;
  tanggal: string;
}): BayarFormErrors {
  const errors: BayarFormErrors = {};
  const rounded = Math.round(input.nominal);

  if (input.sisaUtang <= 0) {
    errors.nominal = 'Pelanggan ini sudah lunas (tidak ada sisa kasbon).';
  } else if (!Number.isFinite(rounded) || rounded <= 0) {
    errors.nominal = 'Jumlah bayar harus lebih dari Rp 0.';
  } else if (rounded > input.sisaUtang) {
    errors.nominal = `Jumlah bayar melebihi sisa kasbon (${formatRupiah(input.sisaUtang)}).`;
  }

  if (input.catatan.trim().length > 500) {
    errors.catatan = 'Catatan maksimal 500 karakter.';
  }

  if (!input.tanggal || !isValidDateInput(input.tanggal)) {
    errors.tanggal = 'Tanggal tidak valid.';
  }

  return errors;
}

export function validateEditTransaksiForm(input: {
  tipe: TransaksiTipe;
  nominal: number;
  catatanBarang: string;
  tanggal: string;
  maxBayar?: number;
}): EditTransaksiFormErrors {
  const errors: EditTransaksiFormErrors = {};
  const rounded = Math.round(input.nominal);

  if (!Number.isFinite(rounded) || rounded <= 0) {
    errors.nominal = 'Nominal harus lebih dari Rp 0.';
  } else if (rounded > MAX_NOMINAL) {
    errors.nominal = 'Nominal terlalu besar.';
  } else if (
    input.tipe === 'bayar' &&
    input.maxBayar !== undefined &&
    rounded > input.maxBayar
  ) {
    errors.nominal = `Jumlah bayar melebihi total kasbon (${formatRupiah(input.maxBayar)}).`;
  }

  const trimmedNote = input.catatanBarang.trim();
  if (input.tipe === 'utang' && trimmedNote.length === 0) {
    errors.catatanBarang = 'Rincian barang wajib diisi.';
  } else if (trimmedNote.length > 500) {
    errors.catatanBarang = 'Catatan maksimal 500 karakter.';
  }

  if (!input.tanggal || !isValidDateInput(input.tanggal)) {
    errors.tanggal = 'Tanggal tidak valid.';
  }

  return errors;
}
