import { formatTanggalCetak } from '../../services/notaPrinter';
import { formatRupiah } from '../../services/saldo';
import type { TransaksiItem, TransaksiTipe } from '../../types/domain';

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

export type KasbonInputMode = 'items' | 'direct';

export interface KasbonItemDraft {
  id: string;
  nama: string;
  qty: number;
  harga: number;
}

export interface KasbonItemRowError {
  nama?: string;
  qty?: string;
  harga?: string;
}

export type KasbonItemErrorField = keyof KasbonItemRowError;

export interface KasbonItemsFormErrors {
  items?: string;
  itemErrors?: Record<string, KasbonItemRowError>;
  tanggal?: string;
}

export function clearKasbonItemError(
  prev: KasbonItemsFormErrors,
  itemId: string,
  field: KasbonItemErrorField,
): KasbonItemsFormErrors {
  const existingRow = prev.itemErrors?.[itemId];
  if (!existingRow?.[field]) {
    return prev;
  }
  const nextRow: KasbonItemRowError = { ...existingRow, [field]: undefined };
  const hasRowErrors = Boolean(nextRow.nama || nextRow.qty || nextRow.harga);
  const nextItemErrors = { ...(prev.itemErrors ?? {}) };
  if (hasRowErrors) {
    nextItemErrors[itemId] = nextRow;
  } else {
    delete nextItemErrors[itemId];
  }
  return {
    ...prev,
    itemErrors: Object.keys(nextItemErrors).length > 0 ? nextItemErrors : undefined,
  };
}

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

let itemDraftSeq = 0;

export function createEmptyKasbonItemDraft(id?: string): KasbonItemDraft {
  itemDraftSeq += 1;
  const generatedId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `item-${Date.now()}-${itemDraftSeq}`;
  return {
    id: id ?? generatedId,
    nama: '',
    qty: 1,
    harga: 0,
  };
}

export function toKasbonItemDrafts(items: ReadonlyArray<TransaksiItem>): KasbonItemDraft[] {
  if (items.length === 0) {
    return [createEmptyKasbonItemDraft()];
  }
  return items.map((item) => ({
    ...createEmptyKasbonItemDraft(),
    nama: item.nama,
    qty: item.qty,
    harga: item.harga,
  }));
}

export function hitungSubtotalItem(item: Pick<KasbonItemDraft, 'qty' | 'harga'>): number {
  const safeQty = Number.isFinite(item.qty) && item.qty > 0 ? Math.round(item.qty) : 0;
  const safeHarga = Number.isFinite(item.harga) && item.harga > 0 ? Math.round(item.harga) : 0;
  return safeQty * safeHarga;
}

export function hitungTotalItems(items: ReadonlyArray<Pick<KasbonItemDraft, 'qty' | 'harga'>>): number {
  return items.reduce((sum, item) => sum + hitungSubtotalItem(item), 0);
}

export function hitungRingkasanQty(
  items: ReadonlyArray<Pick<KasbonItemDraft, 'nama' | 'qty' | 'harga'>>,
): { jenisBarang: number; totalQty: number } {
  let jenisBarang = 0;
  let totalQty = 0;
  for (const item of items) {
    if (item.nama.trim().length > 0 || item.harga > 0) {
      jenisBarang += 1;
      totalQty += Number.isFinite(item.qty) && item.qty > 0 ? Math.round(item.qty) : 1;
    }
  }
  return { jenisBarang, totalQty };
}

export function buildCatatanBarangFromItems(items: ReadonlyArray<TransaksiItem>): string {
  return items
    .map((item) => (item.qty > 1 ? `${item.nama} ×${item.qty}` : item.nama))
    .join(', ')
    .slice(0, 500);
}

export function isKasbonItemsDirty(input: {
  items: ReadonlyArray<KasbonItemDraft>;
  tanggal: string;
  initialTanggal: string;
}): boolean {
  const hasItemInput = input.items.some(
    (item) => item.nama.trim().length > 0 || item.harga > 0 || item.qty !== 1,
  );
  return hasItemInput || input.tanggal !== input.initialTanggal;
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

export function validateKasbonItemsForm(input: {
  items: ReadonlyArray<KasbonItemDraft>;
  tanggal: string;
}): {
  errors: KasbonItemsFormErrors;
  validItems: TransaksiItem[];
  totalNominal: number;
} {
  const errors: KasbonItemsFormErrors = {};
  const itemErrors: Record<string, KasbonItemRowError> = {};
  const validItems: TransaksiItem[] = [];

  const nonBlankRows = input.items.filter(
    (item) => item.nama.trim().length > 0 || (Number.isFinite(item.harga) && item.harga > 0),
  );

  if (nonBlankRows.length === 0) {
    errors.items = 'Masukkan minimal 1 barang dan harganya.';
  } else if (nonBlankRows.length > 100) {
    errors.items = 'Maksimal 100 barang dalam satu catatan.';
  } else {
    for (const item of nonBlankRows) {
      const rowError: KasbonItemRowError = {};
      const trimmedNama = item.nama.trim();

      if (trimmedNama.length === 0) {
        rowError.nama = 'Nama barang wajib diisi.';
      } else if (trimmedNama.length > 120) {
        rowError.nama = 'Nama barang maksimal 120 karakter.';
      }

      if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > 9999) {
        rowError.qty = 'Jumlah harus antara 1 sampai 9999.';
      }

      const roundedHarga = Math.round(item.harga);
      if (!Number.isFinite(item.harga) || roundedHarga <= 0) {
        rowError.harga = 'Harga wajib lebih dari Rp 0.';
      } else if (roundedHarga > MAX_NOMINAL) {
        rowError.harga = 'Harga terlalu besar.';
      }

      if (Object.keys(rowError).length > 0) {
        itemErrors[item.id] = rowError;
      } else {
        validItems.push({
          nama: trimmedNama,
          qty: item.qty,
          harga: roundedHarga,
        });
      }
    }
  }

  if (Object.keys(itemErrors).length > 0) {
    errors.itemErrors = itemErrors;
  }

  const totalNominal = validItems.reduce((sum, item) => sum + item.qty * item.harga, 0);
  if (totalNominal > MAX_NOMINAL) {
    errors.items = 'Total kasbon terlalu besar.';
  }

  if (!input.tanggal || !isValidDateInput(input.tanggal)) {
    errors.tanggal = 'Tanggal tidak valid.';
  }

  return { errors, validItems, totalNominal };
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
