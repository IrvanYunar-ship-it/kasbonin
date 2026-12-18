import type { DendaSkema, Pelanggan, StatusPelanggan, Transaksi } from '../types/domain';

export interface SaldoSummary {
  totalUtang: number;
  totalBayar: number;
  sisaUtang: number;
  status: StatusPelanggan;
  progressPct: number;
}

export type TenggatStatusKind = 'tidak_ada' | 'aman' | 'mendekati' | 'jatuh_tempo' | 'lewat';

export interface TenggatDendaStatus {
  hasJatuhTempo: boolean;
  jatuhTempoDateKey: string | null;
  status: TenggatStatusKind;
  selisihHari: number;
  hariTerlambat: number;
  hariMenujuTenggat: number;
  dendaNominal: number;
  dendaSkema: DendaSkema;
  dendaKeterangan: string;
  dendaDibebaskan: boolean;
  dendaAktif: number;
  kelipatanDenda: number;
  totalTagihan: number;
  perluPengingat: boolean;
}

export const DENDA_MENDEKATI_HARI = 3;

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

/**
 * Menormalisasi nomor WhatsApp ke format internasional tanpa `+` (contoh: 0812... -> 62812...).
 */
export function normalisasiNomorWa(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  if (digits.startsWith('8')) {
    return `62${digits}`;
  }
  return digits;
}

export function isValidNomorWa(raw: string): boolean {
  const normalized = normalisasiNomorWa(raw);
  return /^\d{9,15}$/.test(normalized);
}

/**
 * Mendeteksi pola nomor HP palsu/contoh (digit kembar, urutan naik/turun, pola berulang).
 */
export function isDummyPhoneNumber(raw: string): boolean {
  const digits = normalisasiNomorWa(raw).replace(/[^\d]/g, '');
  if (!digits) return true;

  const subscriber = digits.startsWith('62') ? digits.slice(2) : digits;
  const targets = [digits, subscriber].filter((s) => s.length >= 6);

  for (const seq of targets) {
    if (/^(\d)\1+$/.test(seq) || /(\d)\1{5,}/.test(seq)) {
      return true;
    }

    let ascRun = 1;
    let descRun = 1;
    for (let i = 1; i < seq.length; i += 1) {
      const prev = seq.charCodeAt(i - 1) - 48;
      const curr = seq.charCodeAt(i) - 48;
      ascRun = curr === (prev + 1) % 10 ? ascRun + 1 : 1;
      descRun = curr === (prev + 9) % 10 ? descRun + 1 : 1;
      if (ascRun >= 6 || descRun >= 6) {
        return true;
      }
    }

    const repeatCandidates = seq.startsWith('8') && seq.length >= 7 ? [seq, seq.slice(1)] : [seq];
    for (const candidate of repeatCandidates) {
      for (const unitLen of [2, 3]) {
        if (candidate.length >= unitLen * 3) {
          const unit = candidate.slice(0, unitLen);
          const repeated = unit
            .repeat(Math.ceil(candidate.length / unitLen))
            .slice(0, candidate.length);
          if (repeated === candidate) {
            return true;
          }
        }
      }
    }
  }

  return false;
}

/**
 * Validasi nomor HP pemilik warung: harus format Indonesia 628... (10–15 digit) dan bukan nomor dummy.
 */
export function isValidWarungPhone(raw: string): boolean {
  const normalized = normalisasiNomorWa(raw);
  return /^628\d{7,12}$/.test(normalized) && !isDummyPhoneNumber(normalized);
}

function toLocalNoonDate(input: Date | string): Date | null {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return new Date(input.getFullYear(), input.getMonth(), input.getDate(), 12, 0, 0, 0);
  }
  const trimmed = input.trim();
  if (!trimmed) return null;
  const dateOnlyMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateOnlyMatch) {
    const year = Number.parseInt(dateOnlyMatch[1], 10);
    const month = Number.parseInt(dateOnlyMatch[2], 10);
    const day = Number.parseInt(dateOnlyMatch[3], 10);
    const parsed = new Date(year, month - 1, day, 12, 0, 0, 0);
    if (
      parsed.getFullYear() === year &&
      parsed.getMonth() === month - 1 &&
      parsed.getDate() === day
    ) {
      return parsed;
    }
    return null;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate(), 12, 0, 0, 0);
}

function formatLocalDateKeyFromDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Menghitung status tenggat jatuh tempo dan akumulasi denda keterlambatan pelanggan.
 * Mendukung skema `sekali`, `harian`, dan `bulanan`, serta opsi `dendaDibebaskan`.
 */
export function hitungStatusTenggatDenda(
  pelanggan: Pick<
    Pelanggan,
    | 'sisaUtang'
    | 'jatuhTempo'
    | 'dendaNominal'
    | 'dendaSkema'
    | 'dendaKeterangan'
    | 'dendaDibebaskan'
  >,
  referenceDate: Date = new Date(),
): TenggatDendaStatus {
  const sisaUtang = Math.max(0, Math.round(pelanggan.sisaUtang || 0));
  const dendaNominal = Math.max(0, Math.round(pelanggan.dendaNominal ?? 0));
  const dendaSkema: DendaSkema =
    pelanggan.dendaSkema === 'harian' || pelanggan.dendaSkema === 'bulanan'
      ? pelanggan.dendaSkema
      : 'sekali';
  const dendaKeterangan = (pelanggan.dendaKeterangan ?? '').trim();
  const dendaDibebaskan = Boolean(pelanggan.dendaDibebaskan);

  const dueNoon = pelanggan.jatuhTempo ? toLocalNoonDate(pelanggan.jatuhTempo) : null;
  const refNoon = toLocalNoonDate(referenceDate) ?? new Date();

  if (!dueNoon) {
    return {
      hasJatuhTempo: false,
      jatuhTempoDateKey: null,
      status: 'tidak_ada',
      selisihHari: 0,
      hariTerlambat: 0,
      hariMenujuTenggat: 0,
      dendaNominal,
      dendaSkema,
      dendaKeterangan,
      dendaDibebaskan,
      dendaAktif: 0,
      kelipatanDenda: 0,
      totalTagihan: sisaUtang,
      perluPengingat: false,
    };
  }

  const jatuhTempoDateKey = formatLocalDateKeyFromDate(dueNoon);
  const selisihHari = Math.round((dueNoon.getTime() - refNoon.getTime()) / 86_400_000);
  const hariTerlambat = Math.max(0, -selisihHari);
  const hariMenujuTenggat = Math.max(0, selisihHari);

  if (sisaUtang <= 0) {
    return {
      hasJatuhTempo: true,
      jatuhTempoDateKey,
      status: 'aman',
      selisihHari,
      hariTerlambat,
      hariMenujuTenggat,
      dendaNominal,
      dendaSkema,
      dendaKeterangan,
      dendaDibebaskan,
      dendaAktif: 0,
      kelipatanDenda: 0,
      totalTagihan: 0,
      perluPengingat: false,
    };
  }

  let status: TenggatStatusKind = 'aman';
  if (selisihHari < 0) {
    status = 'lewat';
  } else if (selisihHari === 0) {
    status = 'jatuh_tempo';
  } else if (selisihHari <= DENDA_MENDEKATI_HARI) {
    status = 'mendekati';
  }

  let kelipatanDenda = 0;
  let dendaAktif = 0;
  if (status === 'lewat' && !dendaDibebaskan && dendaNominal > 0) {
    if (dendaSkema === 'sekali') {
      kelipatanDenda = 1;
    } else if (dendaSkema === 'harian') {
      kelipatanDenda = hariTerlambat;
    } else {
      kelipatanDenda = Math.ceil(hariTerlambat / 30);
    }
    dendaAktif = dendaNominal * kelipatanDenda;
  }

  return {
    hasJatuhTempo: true,
    jatuhTempoDateKey,
    status,
    selisihHari,
    hariTerlambat,
    hariMenujuTenggat,
    dendaNominal,
    dendaSkema,
    dendaKeterangan,
    dendaDibebaskan,
    dendaAktif,
    kelipatanDenda,
    totalTagihan: sisaUtang + dendaAktif,
    perluPengingat: status === 'mendekati' || status === 'jatuh_tempo' || status === 'lewat',
  };
}
