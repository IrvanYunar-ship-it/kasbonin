import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NotaPrinter,
  buatTautanWa,
  buatTeksWaBantuanAdmin,
  buatTeksWaKodeUndangan,
  buatTeksWaPersetujuanAkun,
  buatTeksWaResetPassword,
  defaultNotaPrinter,
  formatTanggalCetak,
  formatTanggalItemNota,
} from './notaPrinter';
import { formatRupiah } from './saldo';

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

interface FakeTextarea {
  value: string;
  style: Record<string, string>;
  setAttribute: ReturnType<typeof vi.fn>;
  select: ReturnType<typeof vi.fn>;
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

interface FakeDomOptions {
  blob?: Blob | null;
  nullContext?: boolean;
  execCommand?: () => boolean;
  fontsReady?: Promise<unknown>;
}

function installFakeDom(options: FakeDomOptions = {}) {
  const canvases: FakeCanvas[] = [];
  const anchors: FakeAnchor[] = [];
  const textareas: FakeTextarea[] = [];
  const blob = options.blob === undefined ? new Blob(['png'], { type: 'image/png' }) : options.blob;

  const body = {
    appendChild: vi.fn(),
    removeChild: vi.fn(),
  };

  const documentStub = {
    body,
    documentElement: {},
    fonts: { ready: options.fontsReady ?? Promise.resolve() },
    execCommand: vi.fn(options.execCommand ?? (() => true)),
    createElement: vi.fn((tag: string) => {
      if (tag === 'canvas') {
        const ctx = createFakeCtx();
        const canvas: FakeCanvas = {
          width: 0,
          height: 0,
          ctx,
          getContext: vi.fn(() => (options.nullContext ? null : ctx)),
          toBlob: vi.fn((cb: (b: Blob | null) => void) => cb(blob)),
        };
        canvases.push(canvas);
        return canvas;
      }
      if (tag === 'a') {
        const anchor: FakeAnchor = { href: '', download: '', click: vi.fn() };
        anchors.push(anchor);
        return anchor;
      }
      const textarea: FakeTextarea = {
        value: '',
        style: {},
        setAttribute: vi.fn(),
        select: vi.fn(),
      };
      textareas.push(textarea);
      return textarea;
    }),
  };

  vi.stubGlobal('document', documentStub);
  return { documentStub, body, canvases, anchors, textareas };
}

const pelangganUtang = { nama: 'Pelanggan 1', sisaUtang: 50_000 };
const pelangganLunas = { nama: 'Pelanggan 1', sisaUtang: 0 };

const transaksiContoh = [
  {
    tipe: 'bayar' as const,
    nominal: 20_000,
    catatanBarang: 'Pembayaran tunai',
    tanggal: '2026-12-06',
    createdAt: '2026-12-06T08:00:00.000Z',
  },
  {
    tipe: 'utang' as const,
    nominal: 70_000,
    catatanBarang: 'Barang A',
    tanggal: '2026-12-05',
    createdAt: '2026-12-05T08:00:00.000Z',
  },
];

describe('notaPrinter format tanggal', () => {
  it('formats tanggal cetak from Date, ISO string, and falls back for invalid input', () => {
    expect(formatTanggalCetak(new Date(2026, 11, 5))).toBe('05 Des 2026');
    expect(formatTanggalCetak(new Date(2026, 0, 31))).toBe('31 Jan 2026');
    expect(formatTanggalCetak(new Date(2026, 4, 9, 12).toISOString())).toBe('09 Mei 2026');
    expect(formatTanggalCetak('bukan-tanggal-sama-sekali')).toBe('bukan-tang');
    expect(formatTanggalCetak(new Date('invalid'))).toBe('');
    expect(formatTanggalCetak()).toMatch(/^\d{2} [A-Za-z]{3} \d{4}$/);
  });

  it('formats tanggal item nota as DD/MM for date-only, ISO timestamps, and invalid values', () => {
    expect(formatTanggalItemNota('2026-12-05')).toBe('05/12');
    expect(formatTanggalItemNota('  2026-01-09  ')).toBe('09/01');
    expect(formatTanggalItemNota(new Date(2026, 11, 5, 12).toISOString())).toBe('05/12');
    expect(formatTanggalItemNota('tidak valid')).toBe('tidak');
    expect(formatTanggalItemNota('')).toBe('');
  });
});

describe('NotaPrinter.buatFormatNota & buildWhatsAppUrl', () => {
  const printer = new NotaPrinter();
  const tanggalCetak = new Date(2026, 11, 5);

  it('orders transactions chronologically with +/- signs and TOTAL SISA KASBON', () => {
    const text = printer.buatFormatNota(
      'Warung Maju',
      pelangganUtang,
      transaksiContoh,
      tanggalCetak,
    );
    const lines = text.split('\n');

    expect(lines[0]).toBe('*WARUNG MAJU*');
    expect(text).toContain('Pelanggan: Pelanggan 1');
    expect(text).toContain('Tgl Cetak: 05 Des 2026');
    expect(text).toContain(`- 05/12: Barang A (+${formatRupiah(70_000)})`);
    expect(text).toContain(`- 06/12: Pembayaran tunai (-${formatRupiah(20_000)})`);
    expect(text.indexOf('Barang A')).toBeLessThan(text.indexOf('Pembayaran tunai'));
    expect(text).toContain(`*TOTAL SISA KASBON: ${formatRupiah(50_000)}*`);
    expect(lines[lines.length - 1]).toBe('Terima kasih telah berbelanja');
  });

  it('breaks ties on same tanggal using createdAt and does not mutate the input', () => {
    const input = [
      { tipe: 'utang' as const, nominal: 2_000, catatanBarang: 'Kedua', tanggal: '2026-12-05', createdAt: '2026-12-05T10:00:00.000Z' },
      { tipe: 'utang' as const, nominal: 1_000, catatanBarang: 'Pertama', tanggal: '2026-12-05', createdAt: '2026-12-05T09:00:00.000Z' },
    ];
    const snapshot = JSON.parse(JSON.stringify(input));
    const text = printer.buatFormatNota('Warung', pelangganUtang, input, tanggalCetak);

    expect(text.indexOf('Pertama')).toBeLessThan(text.indexOf('Kedua'));
    expect(input).toEqual(snapshot);
  });

  it('renders placeholder for empty transactions and zero saldo', () => {
    const text = printer.buatFormatNota('Warung', pelangganLunas, [], tanggalCetak);

    expect(text).toContain('- Belum ada transaksi');
    expect(text).toContain(`*TOTAL SISA KASBON: ${formatRupiah(0)}*`);
  });

  it('renders itemized transactions in text receipt with qty breakdown', () => {
    const text = printer.buatFormatNota(
      'Warung Maju',
      { nama: 'Pelanggan 1', sisaUtang: 31_000 },
      [
        {
          tipe: 'utang',
          nominal: 31_000,
          catatanBarang: 'Barang A ×2, Barang B',
          items: [
            { nama: 'Barang A', qty: 2, harga: 5_000 },
            { nama: 'Barang B', qty: 1, harga: 21_000 },
          ],
          tanggal: '2026-12-05',
        },
      ],
      tanggalCetak,
    );

    expect(text).toContain(`- 05/12: Kasbon 2 barang (+${formatRupiah(31_000)})`);
    expect(text).toContain(
      `  • Barang A (2× ${formatRupiah(5_000)} = ${formatRupiah(10_000)})`,
    );
    expect(text).toContain(`  • Barang B (${formatRupiah(21_000)})`);
  });

  it('builds a wa.me URL with encoded text', () => {
    const url = printer.buildWhatsAppUrl('Halo & salam\nbaris 2');
    expect(url).toBe(`https://wa.me/?text=${encodeURIComponent('Halo & salam\nbaris 2')}`);
    expect(decodeURIComponent(url.split('text=')[1])).toBe('Halo & salam\nbaris 2');
  });

  it('exposes thermal-58mm as default paper and a shared default instance', () => {
    expect(printer.formatKertas).toBe('thermal-58mm');
    expect(new NotaPrinter('a4').formatKertas).toBe('a4');
    expect(defaultNotaPrinter).toBeInstanceOf(NotaPrinter);
  });
});

describe('NotaPrinter.salinTeksNota', () => {
  const printer = new NotaPrinter();

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('uses navigator.clipboard.writeText when available', async () => {
    const writeText = vi.fn(async () => undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { documentStub } = installFakeDom();

    await expect(printer.salinTeksNota('isi nota')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('isi nota');
    expect(documentStub.execCommand).not.toHaveBeenCalled();
  });

  it('falls back to execCommand when clipboard API rejects', async () => {
    const writeText = vi.fn(async () => {
      throw new Error('ditolak');
    });
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const { documentStub, body, textareas } = installFakeDom();

    await expect(printer.salinTeksNota('isi nota')).resolves.toBe(true);
    expect(documentStub.execCommand).toHaveBeenCalledWith('copy');
    expect(textareas[0].value).toBe('isi nota');
    expect(textareas[0].select).toHaveBeenCalled();
    expect(body.appendChild).toHaveBeenCalledWith(textareas[0]);
    expect(body.removeChild).toHaveBeenCalledWith(textareas[0]);
  });

  it('falls back to execCommand when clipboard API is missing and reports its result', async () => {
    vi.stubGlobal('navigator', {});
    const { body } = installFakeDom({ execCommand: () => false });

    await expect(printer.salinTeksNota('x')).resolves.toBe(false);
    expect(body.removeChild).toHaveBeenCalledTimes(1);
  });

  it('returns false and cleans up when execCommand throws', async () => {
    vi.stubGlobal('navigator', {});
    const { body } = installFakeDom({
      execCommand: () => {
        throw new Error('tidak didukung');
      },
    });

    await expect(printer.salinTeksNota('x')).resolves.toBe(false);
    expect(body.removeChild).toHaveBeenCalledTimes(1);
  });

  it('returns false when neither clipboard nor document is available', async () => {
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('document', undefined);

    await expect(printer.salinTeksNota('x')).resolves.toBe(false);
  });
});

describe('NotaPrinter canvas & PNG export', () => {
  const printer = new NotaPrinter();

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders canvas at 2x scale with total label, rows, and BELUM LUNAS status', () => {
    const { canvases } = installFakeDom();
    const canvas = printer.renderNotaCanvas(
      'Warung Maju',
      pelangganUtang,
      transaksiContoh,
      new Date(2026, 11, 5),
    ) as unknown as FakeCanvas;

    expect(canvas.width).toBe(760);
    expect(canvas.height).toBeGreaterThanOrEqual(800);
    expect(canvases).toHaveLength(2);
    expect(canvas.ctx.scale).toHaveBeenCalledWith(2, 2);

    const drawn = canvas.ctx.fillText.mock.calls.map((call) => String(call[0]));
    expect(drawn).toContain('TOTAL SISA KASBON');
    expect(drawn).toContain(formatRupiah(50_000));
    expect(drawn).toContain('BELUM LUNAS');
    expect(drawn).toContain(`+${formatRupiah(70_000)}`);
    expect(drawn).toContain(`-${formatRupiah(20_000)}`);
    expect(drawn).toContain('05/12');
    expect(drawn).not.toContain('Belum ada transaksi');
  });

  it('renders empty-state text without status pill when there are no transactions', () => {
    installFakeDom();
    const canvas = printer.renderNotaCanvas(
      'Warung',
      pelangganLunas,
      [],
    ) as unknown as FakeCanvas;

    const drawn = canvas.ctx.fillText.mock.calls.map((call) => String(call[0]));
    expect(drawn).toContain('Belum ada transaksi');
    expect(drawn.some((text) => text.includes('LUNAS'))).toBe(false);
  });

  it('renders ✓ LUNAS status pill when sisaUtang is 0 and transactions exist', () => {
    installFakeDom();
    const canvas = printer.renderNotaCanvas('Warung', pelangganLunas, [
      { tipe: 'utang', nominal: 20_000, catatanBarang: 'Beras', tanggal: '2026-12-05' },
      { tipe: 'bayar', nominal: 20_000, catatanBarang: 'Lunas', tanggal: '2026-12-06' },
    ]) as unknown as FakeCanvas;

    const drawn = canvas.ctx.fillText.mock.calls.map((call) => String(call[0]));
    expect(drawn).toContain('✓ LUNAS');
    expect(drawn).not.toContain('BELUM LUNAS');
  });

  it('reads --brand-start and --brand-end CSS tokens for top gradient strip', () => {
    const gradientStops: Array<[number, string]> = [];
    const { canvases } = installFakeDom();
    vi.stubGlobal('getComputedStyle', () => ({
      getPropertyValue: (name: string) => {
        if (name === '--brand-start') return '#A21CAF';
        if (name === '--brand-end') return '#DB2777';
        if (name === '--primary') return '#D946EF';
        if (name === '--primary-pink') return '#F472B6';
        return '';
      },
    }));

    const originalCreateElement = document.createElement;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = originalCreateElement(tag);
      if (tag === 'canvas') {
        const fakeCanvas = el as unknown as FakeCanvas;
        fakeCanvas.ctx.createLinearGradient = () => ({
          addColorStop: (offset: number, color: string) => {
            gradientStops.push([offset, color]);
          },
        });
      }
      return el;
    }) as typeof document.createElement);

    printer.renderNotaCanvas('Warung', pelangganUtang, transaksiContoh);
    expect(canvases.length).toBe(2);
    expect(gradientStops).toEqual([
      [0, '#A21CAF'],
      [1, '#DB2777'],
    ]);
  });

  it('wraps long item notes into multiple lines and grows canvas height', () => {
    installFakeDom();
    const pendek = printer.renderNotaCanvas('Warung', pelangganUtang, [
      { tipe: 'utang', nominal: 1_000, catatanBarang: 'Gula', tanggal: '2026-12-05' },
    ]) as unknown as FakeCanvas;
    const panjang = printer.renderNotaCanvas('Warung', pelangganUtang, [
      {
        tipe: 'utang',
        nominal: 1_000,
        catatanBarang: `Gula pasir ${'beras minyak goreng telur '.repeat(6)}${'x'.repeat(80)}`,
        tanggal: '2026-12-05',
      },
    ]) as unknown as FakeCanvas;

    expect(panjang.height).toBeGreaterThan(pendek.height);
  });

  it('renders itemized sub-rows on canvas and expands height per item', () => {
    installFakeDom();
    const single = printer.renderNotaCanvas('Warung', pelangganUtang, [
      {
        tipe: 'utang',
        nominal: 10_000,
        catatanBarang: 'Barang A',
        tanggal: '2026-12-05',
      },
    ]) as unknown as FakeCanvas;

    const multiItem = printer.renderNotaCanvas('Warung', pelangganUtang, [
      {
        tipe: 'utang',
        nominal: 45_000,
        catatanBarang: 'Barang A ×2, Barang B, Barang C, Barang D, Barang E',
        items: [
          { nama: 'Barang A', qty: 2, harga: 5_000 },
          { nama: 'Barang B', qty: 1, harga: 10_000 },
          { nama: 'Barang C', qty: 1, harga: 5_000 },
          { nama: 'Barang D', qty: 1, harga: 10_000 },
          { nama: 'Barang E', qty: 1, harga: 10_000 },
          { nama: 'Barang F', qty: 1, harga: 5_000 },
          { nama: 'Barang G', qty: 1, harga: 5_000 },
        ],
        tanggal: '2026-12-05',
      },
    ]) as unknown as FakeCanvas;

    const drawn = multiItem.ctx.fillText.mock.calls.map((call) => String(call[0]));
    expect(drawn).toContain('Kasbon (7 barang)');
    expect(drawn.some((line) => line.includes('• Barang A ×2 @5.000'))).toBe(true);
    expect(drawn).toContain('10.000');
    expect(multiItem.height).toBeGreaterThan(single.height);
  });

  it('throws descriptive errors without document or 2D context', () => {
    vi.stubGlobal('document', undefined);
    expect(() => printer.renderNotaCanvas('Warung', pelangganUtang, [])).toThrow(
      'Canvas hanya tersedia di lingkungan browser.',
    );

    vi.unstubAllGlobals();
    installFakeDom({ nullContext: true });
    expect(() => printer.renderNotaCanvas('Warung', pelangganUtang, [])).toThrow(
      'Gagal menginisialisasi konteks Canvas 2D.',
    );
  });

  it('buatPdfNota generates a valid PDF Blob with tenggat, denda, and bukti bayar info', async () => {
    const blob = await printer.buatPdfNota(
      'Warung',
      {
        nama: 'Bu Siti',
        sisaUtang: 50_000,
        jatuhTempo: '2026-12-01',
        dendaNominal: 5_000,
        dendaSkema: 'sekali',
        dendaKeterangan: 'Denda keterlambatan',
      },
      [
        ...transaksiContoh,
        {
          tipe: 'bayar',
          nominal: 10_000,
          catatanBarang: 'Cicilan transfer',
          tanggal: '2026-12-07',
          buktiBayarDataUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=',
        },
      ],
      new Date(2026, 11, 10),
    );

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(500);
  });

  it('unduhPdfNota triggers a PDF download with slugified filename and revokes URL', async () => {
    const { anchors, body } = installFakeDom();
    const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:nota-1');
    const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    const ok = await printer.unduhPdfNota(
      'Warung',
      { nama: '  Bu Siti / RT 02!  ', sisaUtang: 10_000 },
      transaksiContoh,
    );

    expect(ok).toBe(true);
    expect(createUrl).toHaveBeenCalledTimes(1);
    expect(anchors[0].href).toBe('blob:nota-1');
    expect(anchors[0].download).toMatch(/^nota-bu-siti-rt-02-\d{4}-\d{2}-\d{2}\.pdf$/);
    expect(anchors[0].click).toHaveBeenCalledTimes(1);
    expect(body.appendChild).toHaveBeenCalledWith(anchors[0]);
    expect(body.removeChild).toHaveBeenCalledWith(anchors[0]);

    expect(revokeUrl).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(revokeUrl).toHaveBeenCalledWith('blob:nota-1');
  });

  it('unduhPdfNota uses fallback filename for non-alphanumeric names', async () => {
    const { anchors } = installFakeDom();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:nota-2');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    await printer.unduhPdfNota('Warung', { nama: '###', sisaUtang: 0 }, []);

    expect(anchors[0].download).toMatch(/^nota-pelanggan-\d{4}-\d{2}-\d{2}\.pdf$/);
  });

  it('buatTeksPengingatWa and buatTautanWaPengingat format reminder message and normalized WA URL', () => {
    const teks = printer.buatTeksPengingatWa(
      'Warung Berkah',
      {
        nama: 'Pak Budi',
        sisaUtang: 100_000,
        jatuhTempo: '2026-12-05',
        dendaNominal: 10_000,
        dendaSkema: 'sekali',
        dendaKeterangan: 'Denda beras',
      },
      new Date(2026, 11, 10, 12, 0, 0),
    );

    expect(teks).toContain('Pak Budi');
    expect(teks).toContain('*Warung Berkah*');
    expect(teks).toContain('terlambat 5 hari');
    expect(teks).toContain('Pokok kasbon: Rp 100.000');
    expect(teks).toContain('Denda keterlambatan (Denda beras): Rp 10.000');
    expect(teks).toContain('*Total tagihan: Rp 110.000*');

    const urlWithNumber = printer.buatTautanWaPengingat('0812-3456-7890', teks);
    expect(urlWithNumber.startsWith('https://wa.me/6281234567890?text=')).toBe(true);

    const urlWithoutNumber = printer.buatTautanWaPengingat(undefined, teks);
    expect(urlWithoutNumber.startsWith('https://wa.me/?text=')).toBe(true);
  });

  it('builds Admin <-> Warung WhatsApp templates and normalized wa.me links', () => {
    const inviteMsg = buatTeksWaKodeUndangan({
      code: '4829',
      label: 'Warung Pak Budi',
      appUrl: 'https://kasbonin.vercel.app',
    });
    expect(inviteMsg).toContain('*4829*');
    expect(inviteMsg).toContain('Warung Pak Budi');
    expect(inviteMsg).toContain('24 jam');

    const approvalMsg = buatTeksWaPersetujuanAkun({
      namaWarung: 'Warung Sumber Rejeki',
      nomorWa: '6281287654391',
      appUrl: 'https://kasbonin.vercel.app',
    });
    expect(approvalMsg).toContain('*Warung Sumber Rejeki*');
    expect(approvalMsg).toContain('6281287654391');
    expect(approvalMsg).toContain('https://kasbonin.vercel.app');
    expect(approvalMsg).toContain('disetujui dan aktif');

    const resetMsg = buatTeksWaResetPassword({
      namaWarung: 'Warung Sumber Rejeki',
      nomorWa: '6281287654391',
      passwordBaru: 'Sementara123',
    });
    expect(resetMsg).toContain('6281287654391');
    expect(resetMsg).toContain('Sementara123');
    expect(resetMsg).toContain('Ganti Password');

    const helpMsg = buatTeksWaBantuanAdmin({
      namaWarung: 'Warung Sumber Rejeki',
      nomorWa: '6281287654391',
    });
    expect(helpMsg).toContain('Halo Admin Kasbonin');
    expect(helpMsg).toContain('*Warung Sumber Rejeki*');
    expect(helpMsg).toContain('6281287654391');

    const waLink = buatTautanWa('0812-8765-4391', approvalMsg);
    expect(waLink.startsWith('https://wa.me/6281287654391?text=')).toBe(true);
  });
});
