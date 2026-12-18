import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowLeft, Check, Copy, Download, ReceiptText, Send } from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import { ClayButton, EmptyState, IconButton, KasboninMascot } from '../../components/ui';
import { localDb } from '../../db/localDb';
import { useToast } from '../../hooks';
import {
  defaultNotaPrinter,
  formatAngkaRibuan,
  formatTanggalCetak,
  formatTanggalItemNota,
} from '../../services/notaPrinter';
import { formatRupiah, hitungStatusTenggatDenda } from '../../services/saldo';
import { sortTransaksiChronological } from './notaUtils';

export interface PratinjauNotaScreenProps {
  warungName: string;
  idPelanggan: string;
  onBack: () => void;
}

export function PratinjauNotaScreen({
  warungName,
  idPelanggan,
  onBack,
}: PratinjauNotaScreenProps) {
  const { showToast } = useToast();
  const tanggalCetak = useMemo(() => new Date(), []);

  const pelanggan = useLiveQuery(
    async () => (await localDb.pelanggan.get(idPelanggan)) ?? null,
    [idPelanggan],
    undefined,
  );

  const rawTransaksi = useLiveQuery(
    () => localDb.transaksi.where('idPelanggan').equals(idPelanggan).toArray(),
    [idPelanggan],
    [],
  );

  const transaksiChrono = useMemo(
    () => sortTransaksiChronological(rawTransaksi),
    [rawTransaksi],
  );

  const [copied, setCopied] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tenggat = useMemo(
    () => (pelanggan ? hitungStatusTenggatDenda(pelanggan, tanggalCetak) : null),
    [pelanggan, tanggalCetak],
  );

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyNota = async () => {
    if (!pelanggan) return;
    const text = defaultNotaPrinter.buatFormatNota(
      warungName,
      pelanggan,
      transaksiChrono,
      tanggalCetak,
    );
    const ok = await defaultNotaPrinter.salinTeksNota(text);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
      showToast({
        message: 'Teks nota berhasil disalin',
        tone: 'success',
      });
    } else {
      showToast({
        message: 'Gagal menyalin teks nota. Periksa izin clipboard.',
        tone: 'danger',
      });
    }
  };

  const handleSavePdf = async () => {
    if (!pelanggan || isSavingPdf) return;
    setIsSavingPdf(true);
    try {
      const ok = await defaultNotaPrinter.unduhPdfNota(
        warungName,
        pelanggan,
        transaksiChrono,
        tanggalCetak,
      );
      if (ok) {
        showToast({
          message: 'Nota PDF berhasil disimpan',
          tone: 'success',
        });
      } else {
        showToast({
          message: 'Gagal membuat PDF nota.',
          tone: 'danger',
        });
      }
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menyimpan PDF nota.',
        tone: 'danger',
      });
    } finally {
      setIsSavingPdf(false);
    }
  };

  const handleSendWhatsApp = () => {
    if (!pelanggan) return;
    const text = defaultNotaPrinter.buatFormatNota(
      warungName,
      pelanggan,
      transaksiChrono,
      tanggalCetak,
    );
    const url = defaultNotaPrinter.buatTautanWaPengingat(pelanggan.nomorWa, text);
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    showToast({
      message: 'Membuka WhatsApp untuk kirim nota',
      tone: 'info',
    });
  };

  if (pelanggan === undefined) {
    return (
      <AppShell
        topBar={
          <TopBar
            title="Pratinjau Nota"
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
          />
        }
        contentClassName="gap-3 pt-4"
      >
        <div className="clay-skeleton h-80 rounded-[18px]" />
      </AppShell>
    );
  }

  if (pelanggan === null) {
    return (
      <AppShell
        topBar={
          <TopBar
            title="Pratinjau Nota"
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
          />
        }
      >
        <EmptyState
          icon={<ReceiptText className="w-6 h-6" />}
          title="Pelanggan tidak ditemukan"
          description="Data pelanggan ini mungkin sudah dihapus."
          actionLabel="Kembali"
          onAction={onBack}
        />
      </AppShell>
    );
  }

  return (
    <AppShell
      topBar={
        <TopBar
          title="Pratinjau Nota"
          leftAction={
            <IconButton aria-label="Kembali" onClick={onBack}>
              <ArrowLeft className="w-4 h-4" />
            </IconButton>
          }
          rightAction={
            <button
              type="button"
              onClick={handleCopyNota}
              aria-label="Salin teks nota"
              className="clay-press inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 min-h-[38px] text-xs font-bold cursor-pointer"
              style={{
                background: copied ? 'var(--paid-tint)' : 'var(--surface-white)',
                color: copied ? 'var(--paid)' : 'var(--text-primary)',
                border: copied
                  ? '1px solid var(--paid-border)'
                  : '1px solid var(--border-input)',
                boxShadow: 'var(--clay-input-shadow)',
              }}
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Tersalin' : 'Salin'}</span>
            </button>
          }
        />
      }
      bottomBar={
        <FixedBottomBar>
          <div className="grid grid-cols-[1.15fr_1fr] gap-2.5">
            <ClayButton
              variant="secondary"
              size="lg"
              fullWidth
              loading={isSavingPdf}
              leftIcon={<Download className="w-4 h-4 shrink-0" />}
              className="px-3.5 text-[13px] whitespace-nowrap"
              onClick={handleSavePdf}
            >
              Simpan PDF
            </ClayButton>
            <ClayButton
              variant="primary"
              size="lg"
              fullWidth
              leftIcon={<Send className="w-4 h-4 shrink-0" />}
              className="px-3.5 text-[13px] whitespace-nowrap"
              onClick={handleSendWhatsApp}
            >
              Kirim WA
            </ClayButton>
          </div>
        </FixedBottomBar>
      }
      contentClassName="gap-3 pt-4"
    >
      <article className="receipt-paper relative overflow-hidden flex flex-col gap-3">
        <header className="text-center pb-2.5 flex flex-col items-center" style={{ borderBottom: '1px solid var(--receipt-divider)' }}>
          <KasboninMascot
            mood={pelanggan.sisaUtang <= 0 ? 'celebrate' : 'default'}
            size="xs"
            monochrome
            className="mb-1 opacity-85"
          />
          <h2
            className="m-0 text-[15px] font-bold tracking-wide break-words"
            style={{ color: 'var(--text-primary)' }}
          >
            {warungName.toUpperCase()}
          </h2>
          <p className="m-0 mt-1 text-[11px]" style={{ color: 'var(--text-secondary)' }}>
            Nota Catatan Kasbon Pelanggan
          </p>
        </header>

        <div
          className="flex flex-col gap-1 pb-2.5 text-[11px]"
          style={{ borderBottom: '1px solid var(--text-muted)' }}
        >
          <div className="flex items-start justify-between gap-2">
            <span style={{ color: 'var(--text-secondary)' }}>Pelanggan</span>
            <span className="font-bold text-right break-words" style={{ color: 'var(--text-primary)' }}>
              {pelanggan.nama}
            </span>
          </div>
          <div className="flex items-start justify-between gap-2">
            <span style={{ color: 'var(--text-secondary)' }}>Tgl Cetak</span>
            <span className="tabular font-semibold text-right" style={{ color: 'var(--text-secondary)' }}>
              {formatTanggalCetak(tanggalCetak)}
            </span>
          </div>
          {tenggat?.hasJatuhTempo && pelanggan.sisaUtang > 0 ? (
            <div className="flex items-start justify-between gap-2">
              <span style={{ color: 'var(--text-secondary)' }}>Jatuh Tempo</span>
              <span
                className="tabular font-semibold text-right"
                style={{
                  color:
                    tenggat.status === 'lewat' || tenggat.status === 'jatuh_tempo'
                      ? 'var(--debt)'
                      : 'var(--text-primary)',
                }}
              >
                {formatTanggalCetak(tenggat.jatuhTempoDateKey ?? '')}
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex flex-col gap-2">
          <div
            className="grid grid-cols-[38px_1fr_auto] gap-1.5 pb-1.5 text-[10px] font-bold"
            style={{
              color: 'var(--text-primary)',
              borderBottom: '1px solid var(--border-input)',
            }}
          >
            <span>Tgl</span>
            <span>Keterangan</span>
            <span className="text-right">Jumlah</span>
          </div>

          {transaksiChrono.length === 0 ? (
            <p
              className="m-0 py-4 text-center text-[11px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              Belum ada transaksi
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {transaksiChrono.map((tx) => {
                const isBayar = tx.tipe === 'bayar';
                const txItems = tx.items && tx.items.length > 0 ? tx.items : null;

                if (!txItems) {
                  return (
                    <div
                      key={tx.idTransaksi}
                      className="grid grid-cols-[38px_1fr_auto] gap-1.5 items-start text-[11px] leading-snug"
                    >
                      <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                        {formatTanggalItemNota(tx.tanggal)}
                      </span>
                      <span className="break-words" style={{ color: 'var(--text-primary)' }}>
                        {tx.catatanBarang}
                      </span>
                      <span
                        className="tabular font-semibold text-right whitespace-nowrap"
                        style={{ color: isBayar ? 'var(--paid)' : 'var(--debt)' }}
                      >
                        {`${isBayar ? '-' : '+'}${formatRupiah(tx.nominal)}`}
                      </span>
                    </div>
                  );
                }

                return (
                  <div key={tx.idTransaksi} className="flex flex-col gap-1">
                    <div className="grid grid-cols-[38px_1fr_auto] gap-1.5 items-start text-[11px] leading-snug">
                      <span className="tabular" style={{ color: 'var(--text-secondary)' }}>
                        {formatTanggalItemNota(tx.tanggal)}
                      </span>
                      <span className="font-bold whitespace-nowrap" style={{ color: 'var(--text-primary)' }}>
                        {`Kasbon (${txItems.length} barang)`}
                      </span>
                      <span
                        className="tabular font-semibold text-right whitespace-nowrap"
                        style={{ color: isBayar ? 'var(--paid)' : 'var(--debt)' }}
                      >
                        {`${isBayar ? '-' : '+'}${formatRupiah(tx.nominal)}`}
                      </span>
                    </div>

                    <div className="pl-[44px] flex flex-col gap-0.5">
                      {txItems.map((item, idx) => (
                        <div
                          key={`${tx.idTransaksi}-item-${idx}`}
                          className="flex items-start justify-between gap-2 text-[10px] leading-snug"
                          style={{ color: 'var(--text-secondary)' }}
                        >
                          <span className="break-words min-w-0">
                            {`• ${item.nama}${item.qty > 1 ? ` ×${item.qty}` : ''} @${formatAngkaRibuan(item.harga)}`}
                          </span>
                          <span className="tabular whitespace-nowrap shrink-0">
                            {formatAngkaRibuan(item.qty * item.harga)}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="relative">
          <span
            aria-hidden="true"
            className="print-hide absolute -top-2.5 -left-[26px] w-5 h-5 rounded-full"
            style={{
              background: 'var(--bg-app)',
              border: '1.5px dashed var(--receipt-border)',
            }}
          />
          <span
            aria-hidden="true"
            className="print-hide absolute -top-2.5 -right-[26px] w-5 h-5 rounded-full"
            style={{
              background: 'var(--bg-app)',
              border: '1.5px dashed var(--receipt-border)',
            }}
          />

          <div
            className="py-2.5 flex flex-col gap-1.5"
            style={{
              borderTop: '1.5px solid var(--receipt-divider)',
              borderBottom: '1.5px solid var(--receipt-divider)',
            }}
          >
            {tenggat && tenggat.dendaAktif > 0 ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span style={{ color: 'var(--text-secondary)' }}>Pokok Kasbon</span>
                  <span className="tabular font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {formatRupiah(pelanggan.sisaUtang)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span style={{ color: 'var(--text-secondary)' }}>
                    {tenggat.dendaKeterangan
                      ? `Denda (${tenggat.dendaKeterangan})`
                      : 'Denda Keterlambatan'}
                  </span>
                  <span className="tabular font-semibold" style={{ color: 'var(--debt)' }}>
                    {`+${formatRupiah(tenggat.dendaAktif)}`}
                  </span>
                </div>
                <div
                  className="pt-1.5 flex items-center justify-between gap-2"
                  style={{ borderTop: '1px dashed var(--border-input)' }}
                >
                  <span className="text-xs font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    TOTAL TAGIHAN
                  </span>
                  <span
                    className="text-[13px] font-bold tabular whitespace-nowrap"
                    style={{ color: 'var(--debt)' }}
                  >
                    {formatRupiah(tenggat.totalTagihan)}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                  TOTAL SISA KASBON
                </span>
                <span
                  className="text-[13px] font-bold tabular whitespace-nowrap"
                  style={{ color: pelanggan.sisaUtang > 0 ? 'var(--debt)' : 'var(--paid)' }}
                >
                  {formatRupiah(pelanggan.sisaUtang)}
                </span>
              </div>
            )}
          </div>
        </div>

        {pelanggan.sisaUtang === 0 && transaksiChrono.length > 0 ? (
          <div className="flex justify-center pt-0.5">
            <span
              className="inline-flex items-center gap-1 -rotate-2 rounded-[8px] px-3 py-1 text-xs font-bold tracking-widest uppercase"
              style={{
                background: 'var(--paid-tint)',
                color: 'var(--paid)',
                border: '2px solid var(--paid)',
              }}
            >
              ✓ LUNAS
            </span>
          </div>
        ) : null}

        <footer className="pt-1 text-center text-[11px]" style={{ color: 'var(--text-secondary)' }}>
          Terima kasih telah berbelanja
        </footer>
      </article>
    </AppShell>
  );
}
