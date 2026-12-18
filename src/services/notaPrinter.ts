import type { Pelanggan, Transaksi, TransaksiItem } from '../types/domain';
import { copyTextToClipboard, downloadBlobFile } from './browserExport';
import {
  formatRupiah,
  hitungStatusTenggatDenda,
  isValidNomorWa,
  normalisasiNomorWa,
} from './saldo';

export function formatAngkaRibuan(nominal: number): string {
  const safe = Number.isFinite(nominal) ? Math.round(nominal) : 0;
  return new Intl.NumberFormat('id-ID').format(safe);
}

const BULAN_SINGKAT = [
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

export function formatTanggalCetak(date: Date | string = new Date()): string {
  const parsed = typeof date === 'string' ? new Date(date) : date;
  if (Number.isNaN(parsed.getTime())) {
    return typeof date === 'string' ? date.slice(0, 10) : '';
  }
  const day = String(parsed.getDate()).padStart(2, '0');
  const month = BULAN_SINGKAT[parsed.getMonth()] ?? 'Jan';
  const year = parsed.getFullYear();
  return `${day} ${month} ${year}`;
}

export function formatTanggalItemNota(isoOrDate: string): string {
  const trimmed = isoOrDate.trim();
  const exactDateMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (exactDateMatch) {
    return `${exactDateMatch[3]}/${exactDateMatch[2]}`;
  }
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    const day = String(parsed.getDate()).padStart(2, '0');
    const month = String(parsed.getMonth() + 1).padStart(2, '0');
    return `${day}/${month}`;
  }
  return trimmed.slice(0, 5);
}

function breakLongWord(ctx: CanvasRenderingContext2D, word: string, maxWidth: number): string[] {
  if (ctx.measureText(word).width <= maxWidth) {
    return [word];
  }
  const parts: string[] = [];
  let chunk = '';
  for (const ch of word) {
    const candidate = chunk + ch;
    if (chunk.length > 0 && ctx.measureText(candidate).width > maxWidth) {
      parts.push(chunk);
      chunk = ch;
    } else {
      chunk = candidate;
    }
  }
  if (chunk) {
    parts.push(chunk);
  }
  return parts;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const rawWords = text.trim().split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return ['-'];

  const words = rawWords.flatMap((word) => breakLongWord(ctx, word, maxWidth));
  const lines: string[] = [];
  let currentLine = words[0];

  for (let i = 1; i < words.length; i += 1) {
    const candidate = `${currentLine} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else {
      lines.push(currentLine);
      currentLine = words[i];
    }
  }
  lines.push(currentLine);
  return lines;
}

interface NotaCanvasThemeColors {
  bgApp: string;
  receiptBg: string;
  receiptBorder: string;
  receiptDivider: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  borderInput: string;
  debt: string;
  debtTint: string;
  paid: string;
  paidTint: string;
  primary: string;
  primaryPink: string;
  brandStart: string;
  brandEnd: string;
}

function readNotaThemeColors(): NotaCanvasThemeColors {
  const defaults: NotaCanvasThemeColors = {
    bgApp: '#F8F6FB',
    receiptBg: '#FFFFFF',
    receiptBorder: '#C4B5FD',
    receiptDivider: '#241634',
    textPrimary: '#1F152E',
    textSecondary: '#5B4E6E',
    textMuted: '#7C6E90',
    borderInput: '#EAE3F4',
    debt: '#E11D48',
    debtTint: '#FFF1F2',
    paid: '#059669',
    paidTint: '#ECFDF5',
    primary: '#6D28D9',
    primaryPink: '#DB2777',
    brandStart: '#6D28D9',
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
    receiptBg: readVar('--receipt-bg', readVar('--surface-white', defaults.receiptBg)),
    receiptBorder: readVar('--receipt-border', defaults.receiptBorder),
    receiptDivider: readVar('--receipt-divider', defaults.receiptDivider),
    textPrimary: readVar('--text-primary', defaults.textPrimary),
    textSecondary: readVar('--text-secondary', defaults.textSecondary),
    textMuted: readVar('--text-muted', defaults.textMuted),
    borderInput: readVar('--border-input', defaults.borderInput),
    debt: readVar('--debt', defaults.debt),
    debtTint: readVar('--debt-tint', defaults.debtTint),
    paid: readVar('--paid', defaults.paid),
    paidTint: readVar('--paid-tint', defaults.paidTint),
    primary,
    primaryPink,
    brandStart: readVar('--brand-start', primary),
    brandEnd: readVar('--brand-end', primaryPink),
  };
}

function slugifyFileName(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'pelanggan';
}

/**
 * Layanan pratinjau, salin teks, ekspor PDF,
 * dan format pesan WhatsApp untuk nota & pengingat pelanggan.
 * Selaras dengan class NotaPrinter pada StarUML & Layar 10.
 */
export type NotaPelangganInfo = Pick<Pelanggan, 'nama' | 'sisaUtang'> &
  Partial<
    Pick<
      Pelanggan,
      | 'nomorWa'
      | 'jatuhTempo'
      | 'dendaNominal'
      | 'dendaSkema'
      | 'dendaKeterangan'
      | 'dendaDibebaskan'
    >
  >;

export type NotaTransaksiItem = Pick<
  Transaksi,
  'tipe' | 'nominal' | 'catatanBarang' | 'tanggal'
> & {
  createdAt?: string;
  items?: ReadonlyArray<TransaksiItem>;
  buktiBayarDataUrl?: string;
  isDenda?: boolean;
};

function sortNotaTransaksi(transaksiList: ReadonlyArray<NotaTransaksiItem>): NotaTransaksiItem[] {
  return [...transaksiList].sort((a, b) => {
    const dateDiff = a.tanggal.localeCompare(b.tanggal);
    if (dateDiff !== 0) return dateDiff;
    return (a.createdAt ?? '').localeCompare(b.createdAt ?? '');
  });
}

function formatLocalDateStamp(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export class NotaPrinter {
  readonly formatKertas: 'thermal-58mm' | 'a4';

  constructor(formatKertas: 'thermal-58mm' | 'a4' = 'thermal-58mm') {
    this.formatKertas = formatKertas;
  }

  buatFormatNota(
    warungName: string,
    pelanggan: NotaPelangganInfo,
    transaksiList: ReadonlyArray<NotaTransaksiItem>,
    tanggalCetak?: Date | string,
  ): string {
    const chrono = sortNotaTransaksi(transaksiList);
    const lines = chrono.flatMap((tx) => {
      const sign = tx.tipe === 'bayar' ? '-' : '+';
      const tgl = formatTanggalItemNota(tx.tanggal);
      const buktiTag = tx.tipe === 'bayar' && tx.buktiBayarDataUrl ? ' [Ada bukti foto]' : '';
      const dendaTag = tx.isDenda ? ' [Denda]' : '';
      const txItems = tx.items && tx.items.length > 0 ? tx.items : null;
      if (!txItems) {
        return [`- ${tgl}: ${tx.catatanBarang}${dendaTag}${buktiTag} (${sign}${formatRupiah(tx.nominal)})`];
      }
      const header = `- ${tgl}: Kasbon ${txItems.length} barang (${sign}${formatRupiah(tx.nominal)})`;
      const subLines = txItems.map((item) => {
        const subtotal = item.qty * item.harga;
        if (item.qty > 1) {
          return `  • ${item.nama} (${item.qty}× ${formatRupiah(item.harga)} = ${formatRupiah(subtotal)})`;
        }
        return `  • ${item.nama} (${formatRupiah(item.harga)})`;
      });
      return [header, ...subLines];
    });

    const tenggat = hitungStatusTenggatDenda({
      sisaUtang: pelanggan.sisaUtang,
      jatuhTempo: pelanggan.jatuhTempo,
      dendaNominal: pelanggan.dendaNominal,
      dendaSkema: pelanggan.dendaSkema,
      dendaKeterangan: pelanggan.dendaKeterangan,
      dendaDibebaskan: pelanggan.dendaDibebaskan,
    });

    const tenggatLines: string[] = [];
    if (tenggat.hasJatuhTempo && tenggat.jatuhTempoDateKey && pelanggan.sisaUtang > 0) {
      tenggatLines.push(`Jatuh Tempo: ${formatTanggalCetak(tenggat.jatuhTempoDateKey)}`);
    }

    const summaryLines: string[] = [];
    if (tenggat.dendaAktif > 0) {
      summaryLines.push(`Pokok Kasbon: ${formatRupiah(pelanggan.sisaUtang)}`);
      summaryLines.push(
        `Denda Keterlambatan${tenggat.dendaKeterangan ? ` (${tenggat.dendaKeterangan})` : ''}: ${formatRupiah(tenggat.dendaAktif)}`,
      );
      summaryLines.push(`*TOTAL TAGIHAN: ${formatRupiah(tenggat.totalTagihan)}*`);
    } else {
      summaryLines.push(`*TOTAL SISA KASBON: ${formatRupiah(pelanggan.sisaUtang)}*`);
    }

    return [
      `*${warungName.toUpperCase()}*`,
      'Nota Catatan Kasbon Pelanggan',
      `Pelanggan: ${pelanggan.nama}`,
      `Tgl Cetak: ${formatTanggalCetak(tanggalCetak)}`,
      ...tenggatLines,
      '--------------------------------',
      ...(lines.length > 0 ? lines : ['- Belum ada transaksi']),
      '--------------------------------',
      ...summaryLines,
      'Terima kasih telah berbelanja',
    ].join('\n');
  }

  buatTeksPengingatWa(
    warungName: string,
    pelanggan: NotaPelangganInfo,
    tanggalReferensi: Date = new Date(),
  ): string {
    const tenggat = hitungStatusTenggatDenda(
      {
        sisaUtang: pelanggan.sisaUtang,
        jatuhTempo: pelanggan.jatuhTempo,
        dendaNominal: pelanggan.dendaNominal,
        dendaSkema: pelanggan.dendaSkema,
        dendaKeterangan: pelanggan.dendaKeterangan,
        dendaDibebaskan: pelanggan.dendaDibebaskan,
      },
      tanggalReferensi,
    );

    const namaWarung = warungName.trim() || 'Warung';
    const namaPelanggan = pelanggan.nama.trim() || 'Pelanggan';
    const dueLabel = tenggat.jatuhTempoDateKey
      ? formatTanggalCetak(tenggat.jatuhTempoDateKey)
      : '';

    let statusLine = 'Berikut informasi catatan kasbon Anda saat ini:';
    if (tenggat.status === 'lewat' && dueLabel) {
      statusLine = `Kasbon Anda telah melewati jatuh tempo (${dueLabel}, terlambat ${tenggat.hariTerlambat} hari).`;
    } else if (tenggat.status === 'jatuh_tempo' && dueLabel) {
      statusLine = `Kasbon Anda jatuh tempo hari ini (${dueLabel}).`;
    } else if (tenggat.status === 'mendekati' && dueLabel) {
      statusLine = `Kasbon Anda akan jatuh tempo dalam ${tenggat.hariMenujuTenggat} hari (${dueLabel}).`;
    }

    const detailLines = [`Pokok kasbon: ${formatRupiah(pelanggan.sisaUtang)}`];
    if (tenggat.dendaAktif > 0) {
      const ket = tenggat.dendaKeterangan ? ` (${tenggat.dendaKeterangan})` : '';
      detailLines.push(`Denda keterlambatan${ket}: ${formatRupiah(tenggat.dendaAktif)}`);
      detailLines.push(`*Total tagihan: ${formatRupiah(tenggat.totalTagihan)}*`);
    } else {
      detailLines.push(`*Total tagihan: ${formatRupiah(pelanggan.sisaUtang)}*`);
    }

    return [
      `Halo ${namaPelanggan},`,
      `Pesan pengingat dari *${namaWarung}*.`,
      '',
      statusLine,
      ...detailLines,
      '',
      'Terima kasih atas perhatian dan kerja samanya.',
    ].join('\n');
  }

  buatTautanWaPengingat(nomorWa: string | undefined, text: string): string {
    const normalized = nomorWa ? normalisasiNomorWa(nomorWa) : '';
    if (normalized && isValidNomorWa(normalized)) {
      return `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`;
    }
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  buildWhatsAppUrl(text: string): string {
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }

  async salinTeksNota(text: string): Promise<boolean> {
    return copyTextToClipboard(text);
  }

  renderNotaCanvas(
    warungName: string,
    pelanggan: Pick<Pelanggan, 'nama' | 'sisaUtang'>,
    transaksiList: ReadonlyArray<NotaTransaksiItem>,
    tanggalCetak?: Date | string,
  ): HTMLCanvasElement {
    if (typeof document === 'undefined') {
      throw new Error('Canvas hanya tersedia di lingkungan browser.');
    }

    const colors = readNotaThemeColors();
    const scale = 2;
    const width = 380;
    const outerPad = 16;
    const innerPad = 20;
    const contentLeft = outerPad + innerPad;
    const contentRight = width - outerPad - innerPad;
    const contentWidth = contentRight - contentLeft;
    const tglColX = contentLeft;
    const ketColX = contentLeft + 44;
    const maxKetWidth = contentRight - ketColX - 104;

    const measureCanvas = document.createElement('canvas');
    const measureCtx = measureCanvas.getContext('2d');
    if (!measureCtx) {
      throw new Error('Gagal menginisialisasi konteks Canvas 2D.');
    }

    const monoFont = (size: number, weight = 500) =>
      `${weight} ${size}px "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace`;

    measureCtx.font = monoFont(15, 700);
    const warungLines = wrapCanvasText(measureCtx, warungName.toUpperCase() || 'WARUNG', contentWidth);

    measureCtx.font = monoFont(11, 600);
    const pelangganLines = wrapCanvasText(measureCtx, pelanggan.nama || 'Pelanggan', contentWidth - 86);

    const chrono = sortNotaTransaksi(transaksiList);
    const preparedRows = chrono.map((tx) => {
      const txItems = tx.items && tx.items.length > 0 ? tx.items : null;
      const sign = tx.tipe === 'bayar' ? '-' : '+';

      if (!txItems) {
        measureCtx.font = monoFont(10, 500);
        const wrapped = wrapCanvasText(measureCtx, tx.catatanBarang, maxKetWidth);
        return {
          tgl: formatTanggalItemNota(tx.tanggal),
          lines: wrapped,
          amount: `${sign}${formatRupiah(tx.nominal)}`,
          isBayar: tx.tipe === 'bayar',
          isItemized: false,
          subItems: [] as Array<{ lines: string[]; subtotalText: string }>,
        };
      }

      measureCtx.font = monoFont(10, 700);
      const wrapped = wrapCanvasText(
        measureCtx,
        `Kasbon (${txItems.length} barang)`,
        maxKetWidth,
      );
      measureCtx.font = monoFont(9.5, 500);
      const subItems = txItems.map((item) => {
        const qtyLabel = item.qty > 1 ? ` ×${item.qty}` : '';
        const label = `• ${item.nama}${qtyLabel} @${formatAngkaRibuan(item.harga)}`;
        const subLines = wrapCanvasText(measureCtx, label, maxKetWidth - 8);
        const subtotalText = formatAngkaRibuan(item.qty * item.harga);
        return { lines: subLines, subtotalText };
      });

      return {
        tgl: formatTanggalItemNota(tx.tanggal),
        lines: wrapped,
        amount: `${sign}${formatRupiah(tx.nominal)}`,
        isBayar: tx.tipe === 'bayar',
        isItemized: true,
        subItems,
      };
    });

    const warungHeaderHeight = warungLines.length * 20;
    const pelangganMetaHeight = pelangganLines.length * 16;
    const rowsHeight =
      preparedRows.length > 0
        ? preparedRows.reduce((acc, row) => {
            const mainH = Math.max(1, row.lines.length) * 16;
            const subH =
              row.subItems.length > 0
                ? 4 +
                  row.subItems.reduce(
                    (subAcc, sub) => subAcc + Math.max(1, sub.lines.length) * 14 + 3,
                    0,
                  )
                : 0;
            return acc + mainH + subH + 10;
          }, 0)
        : 28;
    const hasDebt = pelanggan.sisaUtang > 0;
    const showStatusPill = hasDebt || preparedRows.length > 0;
    const statusSectionHeight = showStatusPill ? 132 : 96;
    const totalHeight = Math.max(
      showStatusPill ? 400 : 364,
      outerPad * 2 +
        34 +
        warungHeaderHeight +
        48 +
        pelangganMetaHeight +
        54 +
        rowsHeight +
        statusSectionHeight,
    );

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = totalHeight * scale;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Gagal membuat gambar nota PNG.');
    }

    ctx.scale(scale, scale);

    // Latar belakang lembut mengikuti tema aktif
    ctx.fillStyle = colors.bgApp;
    ctx.fillRect(0, 0, width, totalHeight);

    const cardX = outerPad;
    const cardY = outerPad;
    const cardW = width - outerPad * 2;
    const cardH = totalHeight - outerPad * 2;
    const radius = 16;

    // Kartu struk putih dengan bayangan halus & aksen gradien atas
    ctx.save();
    ctx.shadowColor = 'rgba(36, 22, 52, 0.12)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, radius);
    ctx.fillStyle = colors.receiptBg;
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, radius);
    ctx.clip();
    const stripGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
    stripGrad.addColorStop(0, colors.brandStart);
    stripGrad.addColorStop(1, colors.brandEnd);
    ctx.fillStyle = stripGrad;
    ctx.fillRect(cardX, cardY, cardW, 5);
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(cardX, cardY, cardW, cardH, radius);
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = colors.receiptBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    let y = cardY + 34;

    // Header warung (terbungkus rapi)
    ctx.fillStyle = colors.textPrimary;
    ctx.textAlign = 'center';
    ctx.font = monoFont(15, 700);
    warungLines.forEach((line, idx) => {
      ctx.fillText(line, width / 2, y + idx * 20);
    });

    y += (warungLines.length - 1) * 20 + 18;
    ctx.fillStyle = colors.textSecondary;
    ctx.font = monoFont(11, 500);
    ctx.fillText('Nota Catatan Kasbon Pelanggan', width / 2, y);

    y += 14;
    ctx.strokeStyle = colors.receiptDivider;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(contentLeft, y);
    ctx.lineTo(contentRight, y);
    ctx.stroke();

    // Info pelanggan & tanggal cetak (2 kolom sejajar pratinjau)
    y += 20;
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.textSecondary;
    ctx.font = monoFont(11, 500);
    ctx.fillText('Pelanggan', contentLeft, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = colors.textPrimary;
    ctx.font = monoFont(11, 600);
    pelangganLines.forEach((line, idx) => {
      ctx.fillText(line, contentRight, y + idx * 16);
    });

    y += Math.max(1, pelangganLines.length) * 16 + 4;
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.textSecondary;
    ctx.font = monoFont(11, 500);
    ctx.fillText('Tgl Cetak', contentLeft, y);

    ctx.textAlign = 'right';
    ctx.font = monoFont(11, 600);
    ctx.fillText(formatTanggalCetak(tanggalCetak), contentRight, y);

    y += 14;
    ctx.strokeStyle = colors.textMuted;
    ctx.beginPath();
    ctx.moveTo(contentLeft, y);
    ctx.lineTo(contentRight, y);
    ctx.stroke();

    // Header tabel transaksi
    y += 20;
    ctx.fillStyle = colors.textPrimary;
    ctx.font = monoFont(10, 700);
    ctx.textAlign = 'left';
    ctx.fillText('Tgl', tglColX, y);
    ctx.fillText('Keterangan', ketColX, y);
    ctx.textAlign = 'right';
    ctx.fillText('Jumlah', contentRight, y);

    y += 8;
    ctx.strokeStyle = colors.borderInput;
    ctx.beginPath();
    ctx.moveTo(contentLeft, y);
    ctx.lineTo(contentRight, y);
    ctx.stroke();

    y += 20;
    if (preparedRows.length === 0) {
      ctx.textAlign = 'center';
      ctx.fillStyle = colors.textSecondary;
      ctx.font = monoFont(11, 500);
      ctx.fillText('Belum ada transaksi', width / 2, y);
      y += 24;
    } else {
      for (const row of preparedRows) {
        ctx.textAlign = 'left';
        ctx.fillStyle = colors.textSecondary;
        ctx.font = monoFont(10, 500);
        ctx.fillText(row.tgl, tglColX, y);

        ctx.fillStyle = colors.textPrimary;
        ctx.font = monoFont(10, row.isItemized ? 700 : 500);
        row.lines.forEach((line, idx) => {
          ctx.fillText(line, ketColX, y + idx * 16);
        });

        ctx.textAlign = 'right';
        ctx.fillStyle = row.isBayar ? colors.paid : colors.debt;
        ctx.font = monoFont(10, 600);
        ctx.fillText(row.amount, contentRight, y);

        y += Math.max(1, row.lines.length) * 16;

        if (row.subItems.length > 0) {
          y += 4;
          for (const sub of row.subItems) {
            ctx.textAlign = 'left';
            ctx.fillStyle = colors.textSecondary;
            ctx.font = monoFont(9.5, 500);
            sub.lines.forEach((line, idx) => {
              ctx.fillText(line, ketColX + 6, y + idx * 14);
            });

            ctx.textAlign = 'right';
            ctx.fillText(sub.subtotalText, contentRight, y);

            y += Math.max(1, sub.lines.length) * 14 + 3;
          }
        }

        y += 10;
      }
    }

    // Ringkasan Total Sisa Kasbon + badge status
    y += 4;
    ctx.strokeStyle = colors.receiptDivider;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(contentLeft, y);
    ctx.lineTo(contentRight, y);
    ctx.stroke();

    y += 24;
    ctx.textAlign = 'left';
    ctx.fillStyle = colors.textPrimary;
    ctx.font = monoFont(12, 700);
    ctx.fillText('TOTAL SISA KASBON', contentLeft, y);

    ctx.textAlign = 'right';
    ctx.fillStyle = hasDebt ? colors.debt : colors.paid;
    ctx.font = monoFont(13, 700);
    ctx.fillText(formatRupiah(pelanggan.sisaUtang), contentRight, y);

    y += 14;
    ctx.strokeStyle = colors.receiptDivider;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(contentLeft, y);
    ctx.lineTo(contentRight, y);
    ctx.stroke();

    if (showStatusPill) {
      // Status pill
      y += 14;
      const statusLabel = hasDebt ? 'BELUM LUNAS' : '✓ LUNAS';
      ctx.font = monoFont(10, 700);
      const pillW = ctx.measureText(statusLabel).width + 20;
      const pillH = 22;
      const pillX = (width - pillW) / 2;
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(pillX, y, pillW, pillH, 11);
      ctx.fillStyle = hasDebt ? colors.debtTint : colors.paidTint;
      ctx.fill();
      ctx.strokeStyle = hasDebt ? colors.debt : colors.paid;
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = hasDebt ? colors.debt : colors.paid;
      ctx.textAlign = 'center';
      ctx.fillText(statusLabel, width / 2, y + 14.5);
      ctx.restore();
      y += 42;
    } else {
      y += 22;
    }

    // Footer
    ctx.textAlign = 'center';
    ctx.fillStyle = colors.textSecondary;
    ctx.font = monoFont(11, 500);
    ctx.fillText('Terima kasih telah berbelanja', width / 2, y);

    y += 16;
    ctx.fillStyle = colors.textMuted;
    ctx.font = monoFont(9, 500);
    ctx.fillText('Dicatat dengan Kasbonin', width / 2, y);

    return canvas;
  }

  async buatPdfNota(
    warungName: string,
    pelanggan: NotaPelangganInfo,
    transaksiList: ReadonlyArray<NotaTransaksiItem>,
    tanggalCetak?: Date | string,
  ): Promise<Blob> {
    const { jsPDF } = await import('jspdf');
    const chrono = sortNotaTransaksi(transaksiList);
    const tenggat = hitungStatusTenggatDenda({
      sisaUtang: pelanggan.sisaUtang,
      jatuhTempo: pelanggan.jatuhTempo,
      dendaNominal: pelanggan.dendaNominal,
      dendaSkema: pelanggan.dendaSkema,
      dendaKeterangan: pelanggan.dendaKeterangan,
      dendaDibebaskan: pelanggan.dendaDibebaskan,
    });

    const isA4 = this.formatKertas === 'a4';
    const pageWidth = isA4 ? 210 : 80;
    const margin = isA4 ? 18 : 6;
    const contentW = pageWidth - margin * 2;
    const lineH = isA4 ? 5.5 : 4.2;

    const estRows = chrono.reduce((acc, tx) => {
      const subCount = tx.items && tx.items.length > 0 ? tx.items.length : 0;
      return acc + 1 + subCount;
    }, 0);
    const estHeight = Math.max(
      isA4 ? 297 : 120,
      isA4 ? 297 : 68 + estRows * 5.2 + (tenggat.dendaAktif > 0 ? 18 : 0),
    );

    const doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: isA4 ? 'a4' : [pageWidth, estHeight],
    });

    let y = margin + 4;
    const centerX = pageWidth / 2;

    doc.setFont('courier', 'bold');
    doc.setFontSize(isA4 ? 14 : 11);
    doc.setTextColor(31, 21, 46);
    const warungTitle = (warungName.trim() || 'WARUNG').toUpperCase();
    const warungLines = doc.splitTextToSize(warungTitle, contentW) as string[];
    doc.text(warungLines, centerX, y, { align: 'center' });
    y += warungLines.length * (isA4 ? 6 : 4.5);

    doc.setFont('courier', 'normal');
    doc.setFontSize(isA4 ? 10 : 8);
    doc.setTextColor(91, 78, 110);
    doc.text('Nota Catatan Kasbon Pelanggan', centerX, y, { align: 'center' });
    y += lineH + 1;

    doc.setDrawColor(196, 181, 253);
    doc.line(margin, y, pageWidth - margin, y);
    y += lineH;

    const drawMetaRow = (label: string, value: string) => {
      doc.setFont('courier', 'normal');
      doc.setTextColor(91, 78, 110);
      doc.text(label, margin, y);
      doc.setFont('courier', 'bold');
      doc.setTextColor(31, 21, 46);
      doc.text(value, pageWidth - margin, y, { align: 'right' });
      y += lineH;
    };

    drawMetaRow('Pelanggan', pelanggan.nama || 'Pelanggan');
    drawMetaRow('Tgl Cetak', formatTanggalCetak(tanggalCetak));
    if (tenggat.hasJatuhTempo && tenggat.jatuhTempoDateKey && pelanggan.sisaUtang > 0) {
      const statusSuffix =
        tenggat.status === 'lewat'
          ? ` (Lewat ${tenggat.hariTerlambat}h)`
          : tenggat.status === 'jatuh_tempo'
            ? ' (Hari ini)'
            : '';
      drawMetaRow('Jatuh Tempo', `${formatTanggalCetak(tenggat.jatuhTempoDateKey)}${statusSuffix}`);
    }

    y += 1;
    doc.setDrawColor(234, 227, 244);
    doc.line(margin, y, pageWidth - margin, y);
    y += lineH;

    const descMaxW = contentW - (isA4 ? 48 : 26);
    if (chrono.length === 0) {
      doc.setFont('courier', 'normal');
      doc.setTextColor(124, 110, 144);
      doc.text('Belum ada transaksi', centerX, y, { align: 'center' });
      y += lineH;
    } else {
      for (const tx of chrono) {
        const sign = tx.tipe === 'bayar' ? '-' : '+';
        const tgl = formatTanggalItemNota(tx.tanggal);
        const amountStr = `${sign}${formatRupiah(tx.nominal)}`;
        const buktiTag = tx.tipe === 'bayar' && tx.buktiBayarDataUrl ? ' [Bukti foto]' : '';
        const dendaTag = tx.isDenda ? ' [Denda]' : '';
        const txItems = tx.items && tx.items.length > 0 ? tx.items : null;
        const label = txItems
          ? `${tgl} Kasbon (${txItems.length} brg)`
          : `${tgl} ${tx.catatanBarang}${dendaTag}${buktiTag}`;

        doc.setFont('courier', txItems ? 'bold' : 'normal');
        doc.setFontSize(isA4 ? 9.5 : 7.5);
        doc.setTextColor(31, 21, 46);
        const wrapped = doc.splitTextToSize(label, descMaxW) as string[];
        doc.text(wrapped, margin, y);

        doc.setFont('courier', 'bold');
        if (tx.tipe === 'bayar') {
          doc.setTextColor(5, 150, 105);
        } else {
          doc.setTextColor(225, 29, 72);
        }
        doc.text(amountStr, pageWidth - margin, y, { align: 'right' });
        y += Math.max(1, wrapped.length) * (lineH - 0.5);

        if (txItems) {
          doc.setFont('courier', 'normal');
          doc.setFontSize(isA4 ? 8.5 : 7);
          doc.setTextColor(91, 78, 110);
          for (const item of txItems) {
            const qtyText = item.qty > 1 ? ` ×${item.qty}` : '';
            const subLabel = `• ${item.nama}${qtyText}`;
            const subWrapped = doc.splitTextToSize(subLabel, descMaxW - 2) as string[];
            doc.text(subWrapped, margin + 2, y);
            doc.text(formatAngkaRibuan(item.qty * item.harga), pageWidth - margin, y, {
              align: 'right',
            });
            y += Math.max(1, subWrapped.length) * (lineH - 0.8);
          }
        }
        y += 1;
      }
    }

    y += 1;
    doc.setDrawColor(36, 22, 52);
    doc.line(margin, y, pageWidth - margin, y);
    y += lineH;

    doc.setFontSize(isA4 ? 10 : 8.5);
    if (tenggat.dendaAktif > 0) {
      drawMetaRow('Pokok Kasbon', formatRupiah(pelanggan.sisaUtang));
      drawMetaRow(
        tenggat.dendaKeterangan ? `Denda (${tenggat.dendaKeterangan})` : 'Denda Terlambat',
        formatRupiah(tenggat.dendaAktif),
      );
    }

    const totalAkhir = tenggat.dendaAktif > 0 ? tenggat.totalTagihan : pelanggan.sisaUtang;
    doc.setFont('courier', 'bold');
    doc.setFontSize(isA4 ? 11.5 : 9.5);
    doc.setTextColor(31, 21, 46);
    doc.text(tenggat.dendaAktif > 0 ? 'TOTAL TAGIHAN' : 'TOTAL SISA', margin, y);
    if (totalAkhir > 0) {
      doc.setTextColor(225, 29, 72);
    } else {
      doc.setTextColor(5, 150, 105);
    }
    doc.text(formatRupiah(totalAkhir), pageWidth - margin, y, { align: 'right' });
    y += lineH + 1;

    doc.setFont('courier', 'bold');
    doc.setFontSize(isA4 ? 9.5 : 8);
    doc.text(totalAkhir > 0 ? 'STATUS: BELUM LUNAS' : 'STATUS: LUNAS', centerX, y, {
      align: 'center',
    });
    y += lineH + 2;

    doc.setFont('courier', 'normal');
    doc.setFontSize(isA4 ? 8.5 : 7);
    doc.setTextColor(124, 110, 144);
    doc.text('Terima kasih telah berbelanja · Dicatat dengan Kasbonin', centerX, y, {
      align: 'center',
    });

    return doc.output('blob');
  }

  async unduhPdfNota(
    warungName: string,
    pelanggan: NotaPelangganInfo,
    transaksiList: ReadonlyArray<NotaTransaksiItem>,
    tanggalCetak?: Date | string,
  ): Promise<boolean> {
    const blob = await this.buatPdfNota(warungName, pelanggan, transaksiList, tanggalCetak);
    const dateStamp = formatLocalDateStamp();
    const filename = `nota-${slugifyFileName(pelanggan.nama)}-${dateStamp}.pdf`;
    return downloadBlobFile(blob, filename);
  }

  /** @deprecated Gunakan unduhPdfNota() — dipertahankan sementara sampai Batch 4 memperbarui UI. */
  async unduhGambarNota(
    warungName: string,
    pelanggan: NotaPelangganInfo,
    transaksiList: ReadonlyArray<NotaTransaksiItem>,
    tanggalCetak?: Date | string,
  ): Promise<boolean> {
    return this.unduhPdfNota(warungName, pelanggan, transaksiList, tanggalCetak);
  }
}

export const defaultNotaPrinter = new NotaPrinter();

/**
 * Helper tautan WhatsApp 1-tap untuk komunikasi Admin ↔ Warung.
 */
export function buatTautanWa(nomorWa: string | undefined, pesan: string): string {
  return defaultNotaPrinter.buatTautanWaPengingat(nomorWa, pesan);
}

/**
 * Template pesan WhatsApp dari Admin ke Pemilik Warung berisi Kode Undangan 4 angka sekali pakai.
 */
export function buatTeksWaKodeUndangan(params: {
  code: string;
  label?: string;
  appUrl?: string;
}): string {
  const code = params.code.trim();
  const labelLine = params.label?.trim() ? [`Catatan: ${params.label.trim()}`] : [];
  const urlLine = params.appUrl?.trim() ? [`Link aplikasi: ${params.appUrl.trim()}`] : [];

  return [
    'Halo pemilik warung,',
    '',
    'Berikut *Kode Undangan Kasbonin* untuk mendaftar akun warung Anda:',
    `Kode Undangan: *${code}*`,
    ...labelLine,
    ...urlLine,
    '',
    'Kode ini hanya berlaku *24 jam* dan untuk *1 kali pendaftaran* menggunakan Nomor HP/WA aktif Anda.',
    '',
    '— Admin Kasbonin',
  ].join('\n');
}

/**
 * Template pesan WhatsApp dari Admin ke Pemilik Warung saat akun disetujui aktif.
 */
export function buatTeksWaPersetujuanAkun(params: {
  namaWarung: string;
  nomorWa?: string;
  appUrl?: string;
}): string {
  const nama = params.namaWarung.trim() || 'Warung';
  const waLine = params.nomorWa?.trim() ? [`Nomor HP masuk: ${params.nomorWa.trim()}`] : [];
  const urlLine = params.appUrl?.trim() ? [`Link aplikasi: ${params.appUrl.trim()}`] : [];

  return [
    `Halo pemilik *${nama}*,`,
    '',
    'Akun Kasbonin Anda sudah *disetujui dan aktif*.',
    ...waLine,
    ...urlLine,
    '',
    'Silakan masuk menggunakan Nomor HP dan password yang didaftarkan. Simpan kontak ini jika suatu saat butuh bantuan atau lupa password.',
    '',
    '— Admin Kasbonin',
  ].join('\n');
}

/**
 * Template pesan WhatsApp dari Admin ke Pemilik Warung sesaat setelah reset password.
 */
export function buatTeksWaResetPassword(params: {
  namaWarung: string;
  nomorWa?: string;
  passwordBaru: string;
}): string {
  const nama = params.namaWarung.trim() || 'Warung';
  const waLine = params.nomorWa?.trim() ? [`Nomor HP masuk: ${params.nomorWa.trim()}`] : [];

  return [
    `Halo pemilik *${nama}*,`,
    '',
    'Password akun Kasbonin Anda sudah direset oleh Admin.',
    ...waLine,
    `Password sementara: ${params.passwordBaru}`,
    '',
    'Silakan masuk lalu segera ganti password melalui menu *Pengaturan Akun → Ganti Password* demi keamanan.',
    '',
    '— Admin Kasbonin',
  ].join('\n');
}

/**
 * Template pesan WhatsApp dari Pemilik Warung aktif ke Admin (hanya tampil di Pengaturan Akun).
 */
export function buatTeksWaBantuanAdmin(params: {
  namaWarung: string;
  nomorWa?: string;
}): string {
  const nama = params.namaWarung.trim() || 'Warung';
  const waLine = params.nomorWa?.trim() ? [`Nomor HP akun: ${params.nomorWa.trim()}`] : [];

  return [
    'Halo Admin Kasbonin,',
    '',
    `Saya dari *${nama}* ingin meminta bantuan terkait akun/aplikasi Kasbonin.`,
    ...waLine,
    '',
    'Kendala saya: ',
  ].join('\n');
}

