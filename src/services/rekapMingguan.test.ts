import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pelanggan, Transaksi } from '../types/domain';
import {
  buatPdfRekapMingguan,
  buatTeksRekapMingguan,
  computeChartScaleMax,
  extractLocalDateKey,
  formatNominalRingkas,
  getWeekRange,
  hitungRekapMingguan,
  renderRekapCanvas,
  salinTeksRekap,
  unduhPdfRekap,
} from './rekapMingguan';

function makeTx(
  idTransaksi: string,
  tipe: 'utang' | 'bayar',
  nominal: number,
  tanggal: string,
  options?: { idPelanggan?: string; createdAt?: string; catatanBarang?: string },
): Transaksi {
  return {
    idTransaksi,
    idPelanggan: options?.idPelanggan ?? 'p-1',
    idWarung: 'w-1',
    tipe,
    nominal,
    catatanBarang: options?.catatanBarang ?? (tipe === 'utang' ? 'Beras' : 'Cicilan'),
    tanggal,
    createdAt: options?.createdAt ?? `${tanggal.slice(0, 10)}T12:00:00.000Z`,
    updatedAt: `${tanggal.slice(0, 10)}T12:00:00.000Z`,
    syncStatus: 'synced',
  };
}

function makePelanggan(idPelanggan: string, nama: string): Pick<Pelanggan, 'idPelanggan' | 'nama'> {
  return { idPelanggan, nama };
}

type FakeCtx = Record<string, unknown> & {
  fillText: ReturnType<typeof vi.fn>;
  scale: ReturnType<typeof vi.fn>;
};

interface FakeCanvas {
  width: number;
  height: number;
  ctx: FakeCtx;
  getContext: ReturnType<typeof vi.fn>;
  toBlob: ReturnType<typeof vi.fn>;
}

interface FakeAnchor {
  href: string;
  download: string;
  click: ReturnType<typeof vi.fn>;
}

function createFakeCtx(): FakeCtx {
  const store: Record<string, unknown> = {
    measureText: (text: string) => ({ width: String(text).length * 6 }),
    createLinearGradient: () => ({ addColorStop: vi.fn() }),
  };
  return new Proxy(store, {
    get(target, prop: string) {
      if (!(prop in target)) {
        target[prop] = vi.fn();
      }
      return target[prop];
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  }) as FakeCtx;
}

function installFakeDom(options: { blob?: Blob | null; nullContext?: boolean } = {}) {
  const canvases: FakeCanvas[] = [];
  const anchors: FakeAnchor[] = [];
  const blob = options.blob === undefined ? new Blob(['png'], { type: 'image/png' }) : options.blob;

  const body = {
    appendChild: vi.fn(),
    removeChild: vi.fn(),
  };

  const documentStub = {
    body,
    documentElement: {},
    fonts: { ready: Promise.resolve() },
    execCommand: vi.fn(() => true),
    createElement: vi.fn((tag: string) => {
      if (tag === 'canvas') {
        const ctx = createFakeCtx();
        const canvas: FakeCanvas = {
          width: 0,
          height: 0,
          ctx,
          getContext: vi.fn(() => (options.nullContext ? null : ctx)),
          toBlob: vi.fn((cb: (value: Blob | null) => void) => cb(blob)),
        };
        canvases.push(canvas);
        return canvas;
      }
      if (tag === 'a') {
        const anchor: FakeAnchor = {
          href: '',
          download: '',
          click: vi.fn(),
        };
        anchors.push(anchor);
        return anchor;
      }
      return {};
    }),
  };

  vi.stubGlobal('document', documentStub);
  return { canvases, anchors, body };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('extractLocalDateKey', () => {
  it('mengenali format YYYY-MM-DD dan noon UTC ISO', () => {
    expect(extractLocalDateKey('2026-12-05')).toBe('2026-12-05');
    expect(extractLocalDateKey('2026-12-05T12:00:00.000Z')).toBe('2026-12-05');
    expect(extractLocalDateKey('2026-12-05T12:00:00Z')).toBe('2026-12-05');
  });

  it('mengembalikan null untuk string kosong atau tanggal tidak valid', () => {
    expect(extractLocalDateKey('')).toBeNull();
    expect(extractLocalDateKey('bukan-tanggal')).toBeNull();
  });
});

describe('getWeekRange', () => {
  it('menghitung pekan Senin-Minggu dengan benar untuk hari Senin, Rabu, dan Minggu', () => {
    // 2026-11-30 adalah Senin, 2026-12-02 Rabu, 2026-12-06 Minggu
    const monday = getWeekRange(0, new Date(2026, 10, 30, 9, 0, 0));
    const wednesday = getWeekRange(0, new Date(2026, 11, 2, 15, 0, 0));
    const sunday = getWeekRange(0, new Date(2026, 11, 6, 23, 0, 0));

    expect(monday.startDateKey).toBe('2026-11-30');
    expect(monday.endDateKey).toBe('2026-12-06');
    expect(wednesday.startDateKey).toBe('2026-11-30');
    expect(wednesday.endDateKey).toBe('2026-12-06');
    expect(sunday.startDateKey).toBe('2026-11-30');
    expect(sunday.endDateKey).toBe('2026-12-06');
    expect(sunday.labelUtama).toBe('Minggu Ini');
    expect(sunday.labelRentang).toBe('30 Nov – 6 Des 2026');
    expect(sunday.isCurrentWeek).toBe(true);
  });

  it('menangani lintas tahun, weekOffset mundur, dan clamp offset masa depan', () => {
    const refJan = new Date(2026, 0, 2, 12, 0, 0); // Jumat 2 Jan 2026
    const crossYear = getWeekRange(0, refJan);
    expect(crossYear.startDateKey).toBe('2025-12-29');
    expect(crossYear.endDateKey).toBe('2026-01-04');
    expect(crossYear.labelRentang).toBe('29 Des 2025 – 4 Jan 2026');

    const lastWeek = getWeekRange(-1, new Date(2026, 11, 9, 12, 0, 0)); // pekan 30 Nov - 6 Des
    expect(lastWeek.labelUtama).toBe('Minggu Lalu');
    expect(lastWeek.isCurrentWeek).toBe(false);

    const twoWeeksAgo = getWeekRange(-2, new Date(2026, 11, 16, 12, 0, 0));
    expect(twoWeeksAgo.labelUtama).toBe('2 Minggu Lalu');
    expect(twoWeeksAgo.startDateKey).toBe('2026-11-30');

    const clampedFuture = getWeekRange(3, new Date(2026, 11, 5, 12, 0, 0));
    expect(clampedFuture.weekOffset).toBe(0);
    expect(clampedFuture.isCurrentWeek).toBe(true);
  });
});

describe('formatNominalRingkas & computeChartScaleMax', () => {
  it('memformat angka ringkas dan memilih batas skala Y rapi', () => {
    expect(formatNominalRingkas(0)).toBe('0');
    expect(formatNominalRingkas(500)).toBe('500');
    expect(formatNominalRingkas(10_000)).toBe('10rb');
    expect(formatNominalRingkas(12_500)).toBe('12,5rb');
    expect(formatNominalRingkas(1_500_000)).toBe('1,5jt');
    expect(formatNominalRingkas(2_000_000)).toBe('2jt');

    expect(computeChartScaleMax(0)).toBe(0);
    expect(computeChartScaleMax(5_000)).toBe(10_000);
    expect(computeChartScaleMax(125_000)).toBe(200_000);
    expect(computeChartScaleMax(480_000)).toBe(500_000);
    expect(computeChartScaleMax(1_500_000)).toBe(2_000_000);
  });
});

describe('hitungRekapMingguan', () => {
  const refDate = new Date(2026, 11, 5, 12, 0, 0); // Sabtu 5 Des 2026 (pekan 30 Nov - 6 Des)
  const pelanggan = [makePelanggan('p-1', 'Pelanggan 1'), makePelanggan('p-2', 'Pelanggan 2')];

  it('mengembalikan rekap kosong yang valid saat belum ada transaksi pada pekan terpilih', () => {
    const rekap = hitungRekapMingguan([], pelanggan, { weekOffset: 0, referenceDate: refDate });
    expect(rekap.days).toHaveLength(7);
    expect(rekap.days[0].labelHari).toBe('Sen');
    expect(rekap.days[5].isToday).toBe(true);
    expect(rekap.totalUtang).toBe(0);
    expect(rekap.totalBayar).toBe(0);
    expect(rekap.jumlahTransaksi).toBe(0);
    expect(rekap.statusArusKas).toBe('kosong');
    expect(rekap.aktivitas).toEqual([]);
  });

  it('mengagregasi transaksi minggu ini, minggu lalu, urutan aktivitas, dan status arus kas', () => {
    const txs: Transaksi[] = [
      makeTx('t-prev', 'utang', 30_000, '2026-11-25T12:00:00.000Z', { idPelanggan: 'p-1' }),
      makeTx('t-prev-bayar', 'bayar', 15_000, '2026-11-28T12:00:00.000Z', { idPelanggan: 'p-2' }),
      makeTx('t-1', 'utang', 50_000, '2026-11-30T12:00:00.000Z', {
        idPelanggan: 'p-1',
        createdAt: '2026-11-30T08:00:00.000Z',
      }),
      makeTx('t-2', 'bayar', 80_000, '2026-12-05T12:00:00.000Z', {
        idPelanggan: 'p-2',
        createdAt: '2026-12-05T10:00:00.000Z',
      }),
      makeTx('t-3', 'utang', 10_000, '2026-12-05T12:00:00.000Z', {
        idPelanggan: 'p-hilang',
        createdAt: '2026-12-05T11:00:00.000Z',
      }),
    ];

    const rekap = hitungRekapMingguan(txs, pelanggan, { weekOffset: 0, referenceDate: refDate });
    expect(rekap.totalUtang).toBe(60_000);
    expect(rekap.totalBayar).toBe(80_000);
    expect(rekap.selisihMasuk).toBe(20_000);
    expect(rekap.statusArusKas).toBe('surplus');
    expect(rekap.jumlahTransaksi).toBe(3);
    expect(rekap.jumlahKasbon).toBe(2);
    expect(rekap.jumlahBayar).toBe(1);
    expect(rekap.maxNominalHarian).toBe(80_000);
    expect(rekap.prevTotalUtang).toBe(30_000);
    expect(rekap.prevTotalBayar).toBe(15_000);

    expect(rekap.days[0].totalUtang).toBe(50_000); // Senin 30 Nov
    expect(rekap.days[5].totalBayar).toBe(80_000); // Sabtu 5 Des
    expect(rekap.days[5].totalUtang).toBe(10_000);

    // Urut terbaru ke terlama
    expect(rekap.aktivitas.map((item) => item.transaksi.idTransaksi)).toEqual([
      't-3',
      't-2',
      't-1',
    ]);
    expect(rekap.aktivitas[0].namaPelanggan).toBe('Pelanggan terhapus');
    expect(rekap.aktivitas[0].pelangganAda).toBe(false);
    expect(rekap.aktivitas[1].namaPelanggan).toBe('Pelanggan 2');
    expect(rekap.aktivitas[1].pelangganAda).toBe(true);
  });

  it('menentukan status defisit dan seimbang dengan tepat', () => {
    const defisit = hitungRekapMingguan(
      [makeTx('t-1', 'utang', 40_000, '2026-12-02'), makeTx('t-2', 'bayar', 10_000, '2026-12-03')],
      pelanggan,
      { weekOffset: 0, referenceDate: refDate },
    );
    expect(defisit.statusArusKas).toBe('defisit');
    expect(defisit.selisihMasuk).toBe(-30_000);

    const seimbang = hitungRekapMingguan(
      [makeTx('t-1', 'utang', 25_000, '2026-12-02'), makeTx('t-2', 'bayar', 25_000, '2026-12-03')],
      pelanggan,
      { weekOffset: 0, referenceDate: refDate },
    );
    expect(seimbang.statusArusKas).toBe('seimbang');
    expect(seimbang.selisihMasuk).toBe(0);
  });
});

describe('ekspor teks & PNG rekap mingguan', () => {
  const refDate = new Date(2026, 11, 5, 12, 0, 0);
  const rekap = hitungRekapMingguan(
    [
      makeTx('t-1', 'utang', 45_000, '2026-12-01'),
      makeTx('t-2', 'bayar', 60_000, '2026-12-05'),
    ],
    [makePelanggan('p-1', 'Pelanggan 1')],
    { weekOffset: 0, referenceDate: refDate },
  );

  it('membuat ringkasan teks yang hanya mencantumkan hari bertransaksi', () => {
    const teks = buatTeksRekapMingguan('Warung Maju', rekap);
    expect(teks).toContain('*WARUNG MAJU*');
    expect(teks).toContain('Rekap Mingguan (30 Nov – 6 Des 2026)');
    expect(teks).toContain('Kasbon Baru: +Rp 45.000 (1 catatan)');
    expect(teks).toContain('Uang Masuk: ↙ Rp 60.000 (1 pembayaran)');
    expect(teks).not.toContain('Uang Masuk: -');
    expect(teks).toContain('- Sel (01 Des):');
    expect(teks).toContain('- Sab (05 Des):');
    expect(teks).not.toContain('- Sen (30 Nov):');
  });

  it('menyalin teks rekap melalui navigator.clipboard', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });

    const ok = await salinTeksRekap('ringkasan test');
    expect(ok).toBe(true);
    expect(writeText).toHaveBeenCalledWith('ringkasan test');
  });

  it('merender canvas, membuat PDF blob, dan mengunduh PDF rekap', async () => {
    const { canvases, anchors } = installFakeDom();
    const createObjectURL = vi.fn(() => 'blob:rekap-url');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });

    const canvas = renderRekapCanvas('Warung Maju', rekap, refDate);
    expect(canvas.width).toBe(780);
    expect(canvas.height).toBe(1080);
    expect(canvases.length).toBe(1);

    const blob = await buatPdfRekapMingguan('Warung Maju', rekap, refDate);
    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(500);

    const downloaded = await unduhPdfRekap('Warung Maju', rekap, refDate);
    expect(downloaded).toBe(true);
    expect(anchors).toHaveLength(1);
    expect(anchors[0].download).toBe('rekap-mingguan-2026-11-30-sd-2026-12-06.pdf');
    expect(anchors[0].click).toHaveBeenCalledTimes(1);
  });

  it('mengembalikan false saat document tidak tersedia untuk unduh PDF', async () => {
    vi.stubGlobal('document', undefined);
    const downloaded = await unduhPdfRekap('Warung Maju', rekap, refDate);
    expect(downloaded).toBe(false);
  });
});
