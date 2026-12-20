import type { Pelanggan } from '../types/domain';
import { formatRupiah, hitungStatusTenggatDenda, type TenggatDendaStatus } from './saldo';

const PREF_AKTIF_KEY = 'kasbonin:pengingat:aktif';
const NOTIF_STATE_KEY = 'kasbonin:pengingat:notif-state';

export type IzinNotifikasiStatus = 'unsupported' | 'default' | 'granted' | 'denied';

export interface PengingatItem {
  pelanggan: Pelanggan;
  tenggat: TenggatDendaStatus;
}

export interface RingkasanPengingat {
  items: PengingatItem[];
  countPerluPengingat: number;
  countLewat: number;
  countJatuhTempo: number;
  countMendekati: number;
  adaYangPerlu: boolean;
}

export interface NotifikasiCopy {
  title: string;
  body: string;
  stateKey: string;
}

export interface KirimNotifikasiPengingatOptions {
  title: string;
  body: string;
  tag?: string;
}

interface PengingatNotifRecord {
  dateKey: string;
  stateKey: string;
}

/**
 * Mengelompokkan pelanggan yang perlu diingatkan berdasarkan status tenggat/denda,
 * diurutkan dari yang paling genting (paling lama lewat tenggat).
 */
export function hitungRingkasanPengingat(
  pelangganList: ReadonlyArray<Pelanggan>,
  referenceDate: Date = new Date(),
): RingkasanPengingat {
  const items: PengingatItem[] = [];

  for (const pelanggan of pelangganList) {
    if (pelanggan.sisaUtang <= 0 || !pelanggan.jatuhTempo) continue;
    const tenggat = hitungStatusTenggatDenda(pelanggan, referenceDate);
    if (!tenggat.perluPengingat) continue;
    items.push({ pelanggan, tenggat });
  }

  items.sort((a, b) => a.tenggat.selisihHari - b.tenggat.selisihHari);

  return {
    items,
    countPerluPengingat: items.length,
    countLewat: items.filter((item) => item.tenggat.status === 'lewat').length,
    countJatuhTempo: items.filter((item) => item.tenggat.status === 'jatuh_tempo').length,
    countMendekati: items.filter((item) => item.tenggat.status === 'mendekati').length,
    adaYangPerlu: items.length > 0,
  };
}

function formatLabelTanggalTenggat(dateKey: string): string {
  const parts = dateKey.split('-');
  if (parts.length !== 3) return dateKey;
  const [year, month, day] = parts.map(Number);
  const date = new Date(year, month - 1, day);
  if (Number.isNaN(date.getTime())) return dateKey;
  try {
    return new Intl.DateTimeFormat('id-ID', {
      weekday: 'long',
      day: 'numeric',
      month: 'short',
    }).format(date);
  } catch {
    return dateKey;
  }
}

function formatDaftarNama(names: readonly string[]): string {
  const trimmed = names.map((name) => name.trim()).filter(Boolean);
  if (trimmed.length === 0) return 'beberapa pelanggan';
  if (trimmed.length === 1) return trimmed[0];
  if (trimmed.length === 2) return `${trimmed[0]} dan ${trimmed[1]}`;
  const tiga = trimmed.slice(0, 3);
  const sisanya = trimmed.length - 3;
  if (sisanya > 0) {
    return `${tiga[0]}, ${tiga[1]}, ${tiga[2]} dan ${sisanya} lainnya`;
  }
  return `${tiga[0]}, ${tiga[1]}, dan ${tiga[2]}`;
}

/**
 * Menyusun judul & isi notifikasi (gaya lugas) dari ringkasan pengingat.
 * `stateKey` dipakai untuk supresi anti-spam per hari.
 */
export function buatCopyNotifikasi(ringkasan: RingkasanPengingat): NotifikasiCopy | null {
  const { items } = ringkasan;
  if (items.length === 0) return null;

  const stateKey = items
    .map(
      (item) =>
        `${item.pelanggan.idPelanggan}:${item.tenggat.status}:${item.tenggat.jatuhTempoDateKey ?? ''}`,
    )
    .join('|');

  if (items.length === 1) {
    const [item] = items;
    const nama = item.pelanggan.nama.trim() || 'Pelanggan';
    const total = formatRupiah(item.tenggat.totalTagihan);

    if (item.tenggat.status === 'lewat') {
      const dendaSuffix = item.tenggat.dendaAktif > 0 ? ', sudah termasuk denda' : '';
      return {
        title: 'Kasbon terlambat',
        body: `Kasbon ${nama} lewat ${item.tenggat.hariTerlambat} hari. Total ${total}${dendaSuffix}.`,
        stateKey,
      };
    }

    if (item.tenggat.status === 'jatuh_tempo') {
      return {
        title: 'Tagihan jatuh tempo',
        body: `Kasbon ${nama} jatuh tempo hari ini. Total ${total}.`,
        stateKey,
      };
    }

    const label = item.tenggat.jatuhTempoDateKey
      ? formatLabelTanggalTenggat(item.tenggat.jatuhTempoDateKey)
      : '';
    return {
      title: `Tenggat ${item.tenggat.hariMenujuTenggat} hari lagi`,
      body: `Kasbon ${nama} jatuh tempo ${label}.`,
      stateKey,
    };
  }

  const daftarNama = formatDaftarNama(items.map((item) => item.pelanggan.nama));
  const adaLewat = items.some((item) => item.tenggat.status === 'lewat');
  const adaJatuhTempoHariIni = items.some((item) => item.tenggat.status === 'jatuh_tempo');

  if (adaLewat) {
    return {
      title: `${items.length} kasbon terlambat`,
      body: `${daftarNama} sudah melewati batas jatuh tempo. Buka Kasbonin untuk rinciannya.`,
      stateKey,
    };
  }

  if (adaJatuhTempoHariIni) {
    return {
      title: `${items.length} kasbon jatuh tempo`,
      body: `${daftarNama} perlu diingatkan hari ini.`,
      stateKey,
    };
  }

  return {
    title: `${items.length} kasbon mendekati tenggat`,
    body: `${daftarNama} mendekati jatuh tempo. Buka Kasbonin untuk rinciannya.`,
    stateKey,
  };
}

export function dateKeyHariIni(reference: Date = new Date()): string {
  const year = reference.getFullYear();
  const month = String(reference.getMonth() + 1).padStart(2, '0');
  const day = String(reference.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function bacaPrefPengingat(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return window.localStorage.getItem(PREF_AKTIF_KEY) !== '0';
  } catch {
    return true;
  }
}

export function tulisPrefPengingat(aktif: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PREF_AKTIF_KEY, aktif ? '1' : '0');
  } catch {
    // abaikan jika storage diblokir
  }
}

export function statusIzinNotifikasi(): IzinNotifikasiStatus {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  return Notification.permission;
}

export async function mintaIzinNotifikasi(): Promise<IzinNotifikasiStatus> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return 'unsupported';
  }
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

/**
 * Mengirim notifikasi sistem. Jalur utama memakai `registration.showNotification`
 * (agar `notificationclick` di service worker bisa menangkap klik); fallback ke
 * konstruktor `Notification` untuk browser tanpa service worker.
 */
export async function kirimNotifikasiOs(
  options: KirimNotifikasiPengingatOptions,
): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  try {
    if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
      const registration = await navigator.serviceWorker.getRegistration();
      if (registration) {
        await registration.showNotification(options.title, {
          body: options.body,
          tag: options.tag,
          data: { jenis: 'pengingat' },
        });
        return true;
      }
    }
  } catch {
    // lanjut ke fallback konstruktor
  }

  try {
    new Notification(options.title, { body: options.body, tag: options.tag });
    return true;
  } catch {
    return false;
  }
}

function bacaStateMap(): Record<string, PengingatNotifRecord> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(NOTIF_STATE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, PengingatNotifRecord>)
      : {};
  } catch {
    return {};
  }
}

function tulisStateMap(map: Record<string, PengingatNotifRecord>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(NOTIF_STATE_KEY, JSON.stringify(map));
  } catch {
    // abaikan jika storage diblokir
  }
}

export function sudahDiberitahu(idWarung: string, dateKey: string, stateKey: string): boolean {
  const record = bacaStateMap()[idWarung];
  return Boolean(record && record.dateKey === dateKey && record.stateKey === stateKey);
}

export function tandaiTerkirim(idWarung: string, dateKey: string, stateKey: string): void {
  const map = bacaStateMap();
  map[idWarung] = { dateKey, stateKey };
  tulisStateMap(map);
}