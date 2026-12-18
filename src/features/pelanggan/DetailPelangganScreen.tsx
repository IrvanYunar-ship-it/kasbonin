import { useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  CalendarClock,
  Check,
  CheckSquare,
  ChevronRight,
  Clock,
  Image as ImageIcon,
  MessageCircle,
  Pencil,
  ReceiptText,
  Trash2,
  X,
} from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import {
  ClayButton,
  ClayCard,
  ClayInput,
  ConfirmDialog,
  EmptyState,
  IconButton,
  KasboninMascot,
  Modal,
  PopoverMenu,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { triggerHaptic, useToast } from '../../hooks';
import {
  aturTenggatPelanggan,
  bebaskanDendaPelanggan,
  editPelanggan,
  hapusPelanggan,
  hapusTransaksiMassal,
} from '../../services/kasbonService';
import { defaultNotaPrinter, formatTanggalCetak } from '../../services/notaPrinter';
import {
  formatRupiah,
  hitungStatusTenggatDenda,
  hitungUlangSaldo,
  isValidNomorWa,
  normalisasiNomorWa,
  splitRupiah,
} from '../../services/saldo';
import type { DendaSkema, Pelanggan, Transaksi } from '../../types/domain';
import { TenggatDendaFields } from '../transaksi';
import { formatFullDate } from './pelangganUtils';
import { useLongPress } from './useLongPress';

export interface DetailPelangganScreenProps {
  warungName?: string;
  idPelanggan: string;
  onBack: () => void;
  onCatatKasbon: (pelanggan: Pelanggan) => void;
  onBayarCicil: (pelanggan: Pelanggan) => void;
  onLihatNota: (pelanggan: Pelanggan) => void;
  onEditTransaksi: (transaksi: Transaksi, pelanggan: Pelanggan) => void;
}

interface TransaksiRowProps {
  tx: Transaksi;
  selectionMode: boolean;
  selected: boolean;
  hasDivider: boolean;
  onClick: () => void;
  onLongPress: () => void;
  onPreviewBukti?: (tx: Transaksi) => void;
}

function TransaksiRow({
  tx,
  selectionMode,
  selected,
  hasDivider,
  onClick,
  onLongPress,
  onPreviewBukti,
}: TransaksiRowProps) {
  const longPressHandlers = useLongPress({
    disabled: selectionMode,
    onLongPress,
  });

  const isUtang = tx.tipe === 'utang';
  const itemCount = isUtang && tx.items && tx.items.length > 0 ? tx.items.length : 0;
  const noteLabel = tx.catatanBarang.trim() || (isUtang ? 'Catatan kasbon' : 'Pembayaran / cicilan');

  return (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selectionMode ? selected : undefined}
      onClick={(event) => {
        if (longPressHandlers.consumeLongPressClick(event)) {
          return;
        }
        onClick();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
      onPointerDown={longPressHandlers.onPointerDown}
      onPointerMove={longPressHandlers.onPointerMove}
      onPointerUp={longPressHandlers.onPointerUp}
      onPointerCancel={longPressHandlers.onPointerCancel}
      onPointerLeave={longPressHandlers.onPointerLeave}
      className="clay-press w-full px-3.5 py-3 flex items-center gap-3 select-none cursor-pointer transition hover:bg-[var(--bg-subtle)]"
      style={{
        borderTop: hasDivider ? '1px solid var(--border-input)' : 'none',
        background: selectionMode && selected ? 'var(--primary-tint)' : 'transparent',
      }}
    >
      {selectionMode ? (
        <span
          aria-hidden="true"
          className="w-6 h-6 rounded-[8px] inline-flex items-center justify-center shrink-0 transition"
          style={
            selected
              ? {
                  background: 'var(--brand-grad)',
                  color: 'var(--text-on-brand)',
                  border: '1.5px solid transparent',
                  boxShadow: 'var(--clay-btn-shadow)',
                }
              : {
                  background: 'var(--surface-white)',
                  color: 'transparent',
                  border: '1.5px solid var(--border-input)',
                  boxShadow: 'var(--clay-input-shadow)',
                }
          }
        >
          <Check className="w-3.5 h-3.5" />
        </span>
      ) : (
        <span
          aria-hidden="true"
          className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
          style={{
            background: isUtang ? 'var(--debt-tint)' : 'var(--paid-tint)',
            color: isUtang ? 'var(--debt)' : 'var(--paid)',
            border: isUtang ? '1px solid var(--debt-border)' : '1px solid var(--paid-border)',
          }}
        >
          {isUtang ? (
            <ArrowUpRight className="w-4 h-4" />
          ) : (
            <ArrowDownLeft className="w-4 h-4" />
          )}
        </span>
      )}

      <div className="min-w-0 flex-1 flex flex-col gap-1">
        <div className="flex items-start justify-between gap-2">
          <div
            className="text-sm font-semibold leading-snug line-clamp-2 flex-1 min-w-0"
            style={{ color: 'var(--text-primary)' }}
          >
            {noteLabel}
          </div>
          <span
            className="text-sm font-bold tabular whitespace-nowrap shrink-0"
            style={{ color: isUtang ? 'var(--debt)' : 'var(--paid)' }}
          >
            {`${isUtang ? '+' : '-'}${formatRupiah(tx.nominal)}`}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <span
              className="text-xs font-normal tabular truncate"
              style={{ color: 'var(--text-secondary)' }}
            >
              {`${formatFullDate(tx.tanggal)} · ${isUtang ? (tx.isDenda ? 'Denda' : 'Kasbon') : 'Bayar'}${
                itemCount > 0 ? ` · ${itemCount} barang` : ''
              }`}
            </span>
            {!selectionMode && tx.buktiBayarDataUrl && onPreviewBukti ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  onPreviewBukti(tx);
                }}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold shrink-0 cursor-pointer"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                  border: '1px solid var(--border-input)',
                }}
              >
                <ImageIcon className="w-3 h-3" />
                <span>Bukti</span>
              </button>
            ) : null}
          </div>
          {!selectionMode ? (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function DetailPelangganScreen({
  warungName = 'Warung',
  idPelanggan,
  onBack,
  onCatatKasbon,
  onBayarCicil,
  onLihatNota,
  onEditTransaksi,
}: DetailPelangganScreenProps) {
  const { showToast } = useToast();

  const pelanggan = useLiveQuery(
    async () => (await localDb.pelanggan.get(idPelanggan)) ?? null,
    [idPelanggan],
    undefined,
  );

  const rawTransaksi = useLiveQuery(
    () => localDb.transaksi.where('idPelanggan').equals(idPelanggan).toArray(),
    [idPelanggan],
    undefined,
  );
  const isLoadingTransaksi = rawTransaksi === undefined;

  const transaksiList = useMemo(
    () =>
      [...(rawTransaksi ?? [])].sort((a, b) => {
        const dateDiff = b.tanggal.localeCompare(a.tanggal);
        if (dateDiff !== 0) return dateDiff;
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [rawTransaksi],
  );

  const saldoSummary = useMemo(() => hitungUlangSaldo(transaksiList), [transaksiList]);
  const tenggat = useMemo(
    () => (pelanggan ? hitungStatusTenggatDenda(pelanggan) : null),
    [pelanggan],
  );

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editNama, setEditNama] = useState('');
  const [editNomorWa, setEditNomorWa] = useState('');
  const [editCatatan, setEditCatatan] = useState('');
  const [editNamaError, setEditNamaError] = useState<string | undefined>(undefined);
  const [editNomorWaError, setEditNomorWaError] = useState<string | undefined>(undefined);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [tenggatModalOpen, setTenggatModalOpen] = useState(false);
  const [formJatuhTempo, setFormJatuhTempo] = useState('');
  const [formDendaNominal, setFormDendaNominal] = useState(0);
  const [formDendaSkema, setFormDendaSkema] = useState<DendaSkema>('sekali');
  const [formDendaKeterangan, setFormDendaKeterangan] = useState('');
  const [isSavingTenggat, setIsSavingTenggat] = useState(false);

  const [previewBuktiTx, setPreviewBuktiTx] = useState<Transaksi | null>(null);

  const [confirmDeletePelanggan, setConfirmDeletePelanggan] = useState(false);
  const [isDeletingPelanggan, setIsDeletingPelanggan] = useState(false);

  const [txSelectionMode, setTxSelectionMode] = useState(false);
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteTx, setConfirmDeleteTx] = useState(false);
  const [isDeletingTx, setIsDeletingTx] = useState(false);

  const openEditModal = () => {
    if (!pelanggan) return;
    setEditNama(pelanggan.nama);
    setEditNomorWa(pelanggan.nomorWa ?? '');
    setEditCatatan(pelanggan.catatan);
    setEditNamaError(undefined);
    setEditNomorWaError(undefined);
    setEditModalOpen(true);
  };

  const openTenggatModal = () => {
    if (!pelanggan) return;
    setFormJatuhTempo(pelanggan.jatuhTempo ? pelanggan.jatuhTempo.slice(0, 10) : '');
    setFormDendaNominal(pelanggan.dendaNominal ?? 0);
    setFormDendaSkema(pelanggan.dendaSkema ?? 'sekali');
    setFormDendaKeterangan(pelanggan.dendaKeterangan ?? '');
    setTenggatModalOpen(true);
  };

  const handleSaveTenggat = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pelanggan || isSavingTenggat) return;
    setIsSavingTenggat(true);
    try {
      await aturTenggatPelanggan(pelanggan.idPelanggan, {
        jatuhTempo: formJatuhTempo ? formJatuhTempo : null,
        dendaNominal: formJatuhTempo && formDendaNominal > 0 ? formDendaNominal : null,
        dendaSkema: formJatuhTempo && formDendaNominal > 0 ? formDendaSkema : null,
        dendaKeterangan:
          formJatuhTempo && formDendaNominal > 0 && formDendaKeterangan.trim()
            ? formDendaKeterangan.trim()
            : null,
      });
      setTenggatModalOpen(false);
      showToast({
        message: formJatuhTempo ? 'Tenggat & denda diperbarui' : 'Tenggat dihapus',
        tone: 'success',
      });
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menyimpan tenggat.',
        tone: 'danger',
      });
    } finally {
      setIsSavingTenggat(false);
    }
  };

  const handleToggleBebaskanDenda = async () => {
    if (!pelanggan || isSavingTenggat) return;
    setIsSavingTenggat(true);
    try {
      const nextValue = !pelanggan.dendaDibebaskan;
      await bebaskanDendaPelanggan(pelanggan.idPelanggan, nextValue);
      setTenggatModalOpen(false);
      showToast({
        message: nextValue ? 'Denda keterlambatan dibebaskan' : 'Denda diaktifkan kembali',
        tone: 'success',
      });
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal mengubah status denda.',
        tone: 'danger',
      });
    } finally {
      setIsSavingTenggat(false);
    }
  };

  const handleSendWaReminder = () => {
    if (!pelanggan) return;
    const text = defaultNotaPrinter.buatTeksPengingatWa(warungName, pelanggan);
    const url = defaultNotaPrinter.buatTautanWaPengingat(pelanggan.nomorWa, text);
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    showToast({
      message: `Membuka WhatsApp untuk ${pelanggan.nama}`,
      tone: 'info',
    });
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pelanggan || isSavingEdit) return;

    const trimmedNama = editNama.trim();
    if (!trimmedNama) {
      setEditNamaError('Nama pelanggan wajib diisi.');
      return;
    }

    const trimmedWa = editNomorWa.trim();
    if (trimmedWa && !isValidNomorWa(trimmedWa)) {
      setEditNomorWaError('Format nomor WhatsApp tidak valid (9–15 digit, contoh: 081234567890).');
      return;
    }

    setEditNamaError(undefined);
    setEditNomorWaError(undefined);
    setIsSavingEdit(true);
    try {
      await editPelanggan(pelanggan.idPelanggan, {
        nama: trimmedNama,
        catatan: editCatatan,
        nomorWa: trimmedWa ? normalisasiNomorWa(trimmedWa) : null,
      });
      setEditModalOpen(false);
      showToast({
        message: 'Data pelanggan diperbarui',
        tone: 'success',
      });
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal memperbarui pelanggan.',
        tone: 'danger',
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDeletePelanggan = async () => {
    if (!pelanggan || isDeletingPelanggan) return;
    setIsDeletingPelanggan(true);
    try {
      await hapusPelanggan(pelanggan.idPelanggan);
      setConfirmDeletePelanggan(false);
      showToast({
        message: 'Pelanggan berhasil dihapus',
        tone: 'success',
      });
      onBack();
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menghapus pelanggan.',
        tone: 'danger',
      });
      setIsDeletingPelanggan(false);
    }
  };

  const enterTxSelectionMode = (initialTxId?: string) => {
    if (transaksiList.length === 0) return;
    if (initialTxId) {
      triggerHaptic(15);
    }
    setTxSelectionMode(true);
    setSelectedTxIds(initialTxId ? new Set([initialTxId]) : new Set());
  };

  const exitTxSelectionMode = () => {
    setTxSelectionMode(false);
    setSelectedTxIds(new Set());
    setConfirmDeleteTx(false);
  };

  const toggleTxSelection = (idTransaksi: string) => {
    setSelectedTxIds((prev) => {
      const next = new Set(prev);
      if (next.has(idTransaksi)) {
        next.delete(idTransaksi);
      } else {
        next.add(idTransaksi);
      }
      return next;
    });
  };

  const allTxSelected =
    transaksiList.length > 0 && transaksiList.every((tx) => selectedTxIds.has(tx.idTransaksi));

  const handleToggleSelectAllTx = () => {
    if (allTxSelected) {
      setSelectedTxIds(new Set());
    } else {
      setSelectedTxIds(new Set(transaksiList.map((tx) => tx.idTransaksi)));
    }
  };

  const handleConfirmDeleteTx = async () => {
    if (!pelanggan || isDeletingTx || selectedTxIds.size === 0) return;
    setIsDeletingTx(true);
    try {
      const count = selectedTxIds.size;
      await hapusTransaksiMassal(pelanggan.idPelanggan, Array.from(selectedTxIds));
      showToast({
        message: `${count} transaksi berhasil dihapus`,
        tone: 'success',
      });
      exitTxSelectionMode();
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menghapus transaksi.',
        tone: 'danger',
      });
    } finally {
      setIsDeletingTx(false);
    }
  };

  if (pelanggan === undefined || (pelanggan !== null && isLoadingTransaksi)) {
    return (
      <AppShell
        topBar={
          <TopBar
            title={pelanggan?.nama ?? 'Detail Pelanggan'}
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
          />
        }
        contentClassName="gap-4 pt-4"
      >
        <div className="clay-skeleton h-36 rounded-[22px]" />
        <div className="grid grid-cols-2 gap-2.5">
          <div className="clay-skeleton h-[50px] rounded-[15px]" />
          <div className="clay-skeleton h-[50px] rounded-[15px]" />
        </div>
        <div className="clay-skeleton h-20 rounded-[20px]" />
      </AppShell>
    );
  }

  if (pelanggan === null) {
    return (
      <AppShell
        topBar={
          <TopBar
            title="Detail Pelanggan"
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
          />
        }
      >
        <EmptyState
          icon={<KasboninMascot mood="alert" size="md" />}
          title="Pelanggan tidak ditemukan"
          description="Data pelanggan ini mungkin sudah dihapus."
          actionLabel="Kembali ke Beranda"
          onAction={onBack}
        />
      </AppShell>
    );
  }

  const isLunas = pelanggan.status === 'lunas';
  const hasTransactions = transaksiList.length > 0;
  const sisaParts = splitRupiah(pelanggan.sisaUtang);

  return (
    <AppShell
      topBar={
        txSelectionMode ? (
          <TopBar
            variant="selection"
            title={`${selectedTxIds.size} Terpilih`}
            className="tabular"
            leftAction={
              <IconButton
                variant="surface"
                aria-label="Batal pilih transaksi"
                onClick={exitTxSelectionMode}
              >
                <X className="w-4 h-4" />
              </IconButton>
            }
            rightAction={
              <button
                type="button"
                onClick={handleToggleSelectAllTx}
                className="clay-press px-3 py-2 min-h-[38px] rounded-[12px] text-xs font-bold cursor-pointer border-0"
                style={{
                  background: 'var(--surface-white)',
                  color: 'var(--primary)',
                }}
              >
                {allTxSelected ? 'Batal Pilih' : 'Pilih Semua'}
              </button>
            }
          />
        ) : (
          <TopBar
            title={pelanggan.nama}
            leftAction={
              <IconButton aria-label="Kembali" onClick={onBack}>
                <ArrowLeft className="w-4 h-4" />
              </IconButton>
            }
            rightAction={
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onLihatNota(pelanggan)}
                  aria-label="Lihat nota pelanggan"
                  className="clay-press inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-[12px] text-xs font-bold cursor-pointer whitespace-nowrap"
                  style={{
                    background: 'var(--surface-white)',
                    color: 'var(--text-primary)',
                    border: '1px solid var(--border-input)',
                    boxShadow: 'var(--clay-input-shadow)',
                  }}
                >
                  <ReceiptText className="w-4 h-4 shrink-0" />
                  <span>Nota</span>
                </button>
                <PopoverMenu
                  ariaLabel="Menu aksi pelanggan"
                  items={[
                    {
                      id: 'edit-pelanggan',
                      label: 'Edit Pelanggan',
                      icon: <Pencil className="w-4 h-4" />,
                      onSelect: openEditModal,
                    },
                    {
                      id: 'pilih-transaksi',
                      label: 'Pilih Transaksi',
                      icon: <CheckSquare className="w-4 h-4" />,
                      disabled: transaksiList.length === 0,
                      onSelect: () => enterTxSelectionMode(),
                    },
                    {
                      id: 'hapus-pelanggan',
                      label: 'Hapus Pelanggan',
                      icon: <Trash2 className="w-4 h-4" />,
                      danger: true,
                      onSelect: () => setConfirmDeletePelanggan(true),
                    },
                  ]}
                />
              </div>
            }
          />
        )
      }
      bottomBar={
        <FixedBottomBar>
          {txSelectionMode ? (
            <ClayButton
              variant="danger"
              size="lg"
              fullWidth
              disabled={selectedTxIds.size === 0}
              leftIcon={<Trash2 className="w-4 h-4" />}
              onClick={() => setConfirmDeleteTx(true)}
            >
              {`Hapus Transaksi (${selectedTxIds.size})`}
            </ClayButton>
          ) : !hasTransactions || isLunas ? (
            <ClayButton
              variant="primary"
              size="lg"
              fullWidth
              leftIcon={<ArrowUpRight className="w-4 h-4" />}
              onClick={() => onCatatKasbon(pelanggan)}
            >
              + Kasbon
            </ClayButton>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <ClayButton
                variant="debt"
                size="lg"
                fullWidth
                leftIcon={<ArrowUpRight className="w-4 h-4" />}
                onClick={() => onCatatKasbon(pelanggan)}
              >
                + Kasbon
              </ClayButton>
              <ClayButton
                variant="paid"
                size="lg"
                fullWidth
                leftIcon={<ArrowDownLeft className="w-4 h-4" />}
                onClick={() => onBayarCicil(pelanggan)}
              >
                Bayar / Cicil
              </ClayButton>
            </div>
          )}
        </FixedBottomBar>
      }
      overlay={
        <>
          <Modal
            open={editModalOpen}
            onClose={() => {
              if (!isSavingEdit) setEditModalOpen(false);
            }}
            title="Edit Pelanggan"
            footer={
              <>
                <ClayButton
                  variant="secondary"
                  size="md"
                  fullWidth
                  disabled={isSavingEdit}
                  onClick={() => setEditModalOpen(false)}
                >
                  Batal
                </ClayButton>
                <ClayButton
                  type="submit"
                  form="edit-pelanggan-form"
                  variant="primary"
                  size="md"
                  fullWidth
                  loading={isSavingEdit}
                >
                  Simpan
                </ClayButton>
              </>
            }
          >
            <form
              id="edit-pelanggan-form"
              onSubmit={handleSaveEdit}
              noValidate
              className="flex flex-col gap-3.5"
            >
              <ClayInput
                label="Nama Pelanggan *"
                placeholder="Masukkan nama pelanggan"
                value={editNama}
                onChange={(event) => {
                  setEditNama(event.target.value);
                  if (editNamaError) setEditNamaError(undefined);
                }}
                error={editNamaError}
                disabled={isSavingEdit}
              />
              <ClayInput
                type="tel"
                inputMode="tel"
                label="Nomor WhatsApp (Opsional)"
                placeholder="081234567890"
                value={editNomorWa}
                onChange={(event) => {
                  setEditNomorWa(event.target.value);
                  if (editNomorWaError) setEditNomorWaError(undefined);
                }}
                error={editNomorWaError}
                disabled={isSavingEdit}
              />
              <ClayInput
                multiline
                rows={3}
                label="Catatan (Opsional)"
                placeholder="Alamat atau keterangan tambahan"
                value={editCatatan}
                onChange={(event) => setEditCatatan(event.target.value)}
                disabled={isSavingEdit}
              />
            </form>
          </Modal>

          <Modal
            open={tenggatModalOpen}
            onClose={() => {
              if (!isSavingTenggat) setTenggatModalOpen(false);
            }}
            title="Atur Tenggat & Denda"
            subtitle={pelanggan.nama}
            footer={
              <>
                <ClayButton
                  variant="secondary"
                  size="md"
                  fullWidth
                  disabled={isSavingTenggat}
                  onClick={() => setTenggatModalOpen(false)}
                >
                  Batal
                </ClayButton>
                <ClayButton
                  type="submit"
                  form="atur-tenggat-form"
                  variant="primary"
                  size="md"
                  fullWidth
                  loading={isSavingTenggat}
                >
                  Simpan
                </ClayButton>
              </>
            }
          >
            <form
              id="atur-tenggat-form"
              onSubmit={handleSaveTenggat}
              noValidate
              className="flex flex-col gap-3.5"
            >
              <TenggatDendaFields
                jatuhTempo={formJatuhTempo}
                onChangeJatuhTempo={setFormJatuhTempo}
                dendaNominal={formDendaNominal}
                onChangeDendaNominal={setFormDendaNominal}
                dendaSkema={formDendaSkema}
                onChangeDendaSkema={setFormDendaSkema}
                dendaKeterangan={formDendaKeterangan}
                onChangeDendaKeterangan={setFormDendaKeterangan}
                disabled={isSavingTenggat}
              />

              {(pelanggan.dendaNominal ?? 0) > 0 && tenggat?.status === 'lewat' ? (
                <div className="pt-2" style={{ borderTop: '1px solid var(--border-input)' }}>
                  <ClayButton
                    type="button"
                    variant={pelanggan.dendaDibebaskan ? 'secondary' : 'paid'}
                    size="sm"
                    fullWidth
                    disabled={isSavingTenggat}
                    onClick={handleToggleBebaskanDenda}
                  >
                    {pelanggan.dendaDibebaskan ? 'Aktifkan Denda Kembali' : 'Bebaskan Denda'}
                  </ClayButton>
                </div>
              ) : null}
            </form>
          </Modal>

          <Modal
            open={previewBuktiTx !== null}
            onClose={() => setPreviewBuktiTx(null)}
            title="Bukti Pembayaran"
            subtitle={
              previewBuktiTx
                ? `${formatFullDate(previewBuktiTx.tanggal)} · ${formatRupiah(previewBuktiTx.nominal)}`
                : undefined
            }
            footer={
              <ClayButton variant="secondary" size="md" fullWidth onClick={() => setPreviewBuktiTx(null)}>
                Tutup
              </ClayButton>
            }
          >
            {previewBuktiTx?.buktiBayarDataUrl ? (
              <div className="flex flex-col gap-2.5">
                <div
                  className="rounded-[12px] overflow-hidden flex items-center justify-center"
                  style={{
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-input)',
                  }}
                >
                  <img
                    src={previewBuktiTx.buktiBayarDataUrl}
                    alt="Foto bukti pembayaran"
                    className="max-h-[60vh] w-auto max-w-full object-contain"
                  />
                </div>
                {previewBuktiTx.buktiBayarSizeBytes ? (
                  <p className="m-0 text-xs text-center tabular" style={{ color: 'var(--text-muted)' }}>
                    {`Ukuran tersimpan: ${Math.max(1, Math.round(previewBuktiTx.buktiBayarSizeBytes / 1024))} KB`}
                  </p>
                ) : null}
              </div>
            ) : null}
          </Modal>

          <ConfirmDialog
            open={confirmDeletePelanggan}
            title={`Hapus ${pelanggan.nama}?`}
            description={
              pelanggan.sisaUtang > 0
                ? 'Pelanggan ini masih memiliki sisa kasbon yang belum dilunasi. Semua riwayat transaksi akan ikut terhapus permanen.'
                : 'Data pelanggan dan seluruh riwayat transaksinya akan dihapus permanen.'
            }
            confirmLabel="Hapus Permanen"
            tone="danger"
            loading={isDeletingPelanggan}
            guarded={
              pelanggan.sisaUtang > 0
                ? {
                    warningTitle: 'Kasbon Belum Lunas',
                    totalSisaKasbon: pelanggan.sisaUtang,
                    checkboxLabel: `Saya paham sisa kasbon ${formatRupiah(
                      pelanggan.sisaUtang,
                    )} ikut terhapus`,
                  }
                : undefined
            }
            onConfirm={handleDeletePelanggan}
            onCancel={() => {
              if (!isDeletingPelanggan) setConfirmDeletePelanggan(false);
            }}
          />

          <ConfirmDialog
            open={confirmDeleteTx}
            title={`Hapus ${selectedTxIds.size} Transaksi?`}
            description="Saldo pelanggan akan langsung diperbarui."
            confirmLabel="Hapus Permanen"
            tone="danger"
            loading={isDeletingTx}
            onConfirm={handleConfirmDeleteTx}
            onCancel={() => {
              if (!isDeletingTx) setConfirmDeleteTx(false);
            }}
          />
        </>
      }
      contentClassName="gap-4 pt-4"
    >
      <ClayCard
        variant="hero"
        padding="lg"
        className="flex flex-col gap-3"
        style={
          hasTransactions && isLunas
            ? {
                background: 'var(--paid-grad)',
                boxShadow: 'var(--paid-hero-shadow)',
                color: 'var(--text-on-brand)',
                border: '2px solid var(--border-craft)',
              }
            : undefined
        }
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="text-xs font-extrabold"
            style={{
              color: hasTransactions && isLunas ? 'var(--text-on-brand-soft)' : 'var(--hero-text-soft)',
            }}
          >
            Sisa Kasbon
          </span>
          <div className="flex items-center gap-1.5">
            {hasTransactions && isLunas ? <KasboninMascot mood="celebrate" size="xs" /> : null}
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
              style={
                hasTransactions && isLunas
                  ? {
                      background: 'var(--on-dark-pill-bg)',
                      border: '1px solid var(--on-dark-pill-border)',
                      color: 'var(--text-on-brand)',
                    }
                  : {
                      background: 'var(--hero-pill-bg)',
                      border: '1.5px solid var(--hero-pill-border)',
                      color: 'var(--hero-text)',
                    }
              }
            >
              {!hasTransactions ? (
                <>
                  <ReceiptText className="w-3 h-3" />
                  <span>Belum ada kasbon</span>
                </>
              ) : isLunas ? (
                <>
                  <Check className="w-3 h-3" />
                  <span>Lunas</span>
                </>
              ) : (
                <>
                  <Clock className="w-3 h-3" />
                  <span>Belum Lunas</span>
                </>
              )}
            </span>
          </div>
        </div>

        <div>
          <div className="flex items-baseline gap-1.5 tabular">
            <span
              className="text-base font-bold"
              style={{
                color: hasTransactions && isLunas ? 'var(--text-on-brand-soft)' : 'var(--hero-text-soft)',
              }}
            >
              {sisaParts.prefix}
            </span>
            <span className="text-[32px] font-extrabold tracking-tight leading-none">
              {sisaParts.angka}
            </span>
          </div>
          {pelanggan.catatan ? (
            <p
              className="m-0 mt-1.5 text-xs leading-relaxed"
              style={{
                color: hasTransactions && isLunas ? 'var(--text-on-brand-soft)' : 'var(--hero-text-soft)',
              }}
            >
              {pelanggan.catatan}
            </p>
          ) : null}
        </div>

        {hasTransactions ? (
          <div className="flex flex-col gap-2 pt-0.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span
                style={{
                  color: hasTransactions && isLunas ? 'var(--text-on-brand-soft)' : 'var(--hero-text-soft)',
                }}
              >
                Terbayar
              </span>
              <span className="tabular">{`${saldoSummary.progressPct}%`}</span>
            </div>
            <div
              className="w-full h-2.5 rounded-full overflow-hidden"
              style={{
                background: hasTransactions && isLunas ? 'var(--on-dark-pill-bg)' : 'var(--hero-pill-bg)',
                border: hasTransactions && isLunas ? 'none' : '1px solid var(--hero-pill-border)',
              }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${saldoSummary.progressPct}%`,
                  background: hasTransactions && isLunas ? 'var(--text-on-brand)' : 'var(--paid)',
                }}
              />
            </div>

            <div
              className="grid grid-cols-2 gap-2 pt-1.5 text-xs tabular"
              style={{
                borderTop:
                  hasTransactions && isLunas
                    ? '1px solid var(--on-dark-pill-border)'
                    : '1px dashed var(--hero-divider)',
                color: hasTransactions && isLunas ? 'var(--text-on-brand-soft)' : 'var(--hero-text-soft)',
              }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold">Total Kasbon</div>
                <div
                  className="font-extrabold truncate"
                  style={{ color: hasTransactions && isLunas ? 'var(--text-on-brand)' : 'var(--hero-text)' }}
                >
                  {formatRupiah(saldoSummary.totalUtang)}
                </div>
              </div>
              <div className="min-w-0 text-right">
                <div className="text-[11px] font-semibold">Total Bayar</div>
                <div
                  className="font-extrabold truncate"
                  style={{ color: hasTransactions && isLunas ? 'var(--text-on-brand)' : 'var(--hero-text)' }}
                >
                  {formatRupiah(saldoSummary.totalBayar)}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </ClayCard>

      {!isLunas || tenggat?.hasJatuhTempo ? (
        <ClayCard padding="sm" className="flex flex-col gap-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2 min-w-0">
              <CalendarClock
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{
                  color:
                    tenggat?.status === 'lewat' || tenggat?.status === 'jatuh_tempo'
                      ? 'var(--debt)'
                      : 'var(--primary)',
                }}
              />
              <div className="min-w-0">
                <div
                  className="text-xs font-bold"
                  style={{
                    color:
                      tenggat?.status === 'lewat' || tenggat?.status === 'jatuh_tempo'
                        ? 'var(--debt)'
                        : 'var(--text-primary)',
                  }}
                >
                  {!tenggat?.hasJatuhTempo
                    ? 'Belum ada tenggat jatuh tempo'
                    : tenggat.status === 'lewat'
                      ? `Lewat ${tenggat.hariTerlambat} hari (${formatTanggalCetak(
                          tenggat.jatuhTempoDateKey ?? '',
                        )})`
                      : tenggat.status === 'jatuh_tempo'
                        ? `Jatuh tempo hari ini (${formatTanggalCetak(
                            tenggat.jatuhTempoDateKey ?? '',
                          )})`
                        : `Jatuh tempo ${formatTanggalCetak(tenggat.jatuhTempoDateKey ?? '')}`}
                </div>
                {tenggat && tenggat.dendaAktif > 0 ? (
                  <div className="text-[11px] font-medium tabular mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                    {`Pokok ${formatRupiah(pelanggan.sisaUtang)} + Denda ${formatRupiah(
                      tenggat.dendaAktif,
                    )} = `}
                    <strong style={{ color: 'var(--debt)' }}>
                      {formatRupiah(tenggat.totalTagihan)}
                    </strong>
                  </div>
                ) : tenggat?.dendaDibebaskan && tenggat.dendaNominal > 0 ? (
                  <div className="text-[11px] font-medium mt-0.5" style={{ color: 'var(--paid)' }}>
                    Denda keterlambatan dibebaskan
                  </div>
                ) : null}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <ClayButton
              variant="secondary"
              size="sm"
              fullWidth
              leftIcon={<CalendarClock className="w-3.5 h-3.5" />}
              onClick={openTenggatModal}
            >
              {tenggat?.hasJatuhTempo ? 'Atur / Denda' : 'Atur Tenggat'}
            </ClayButton>
            {!isLunas ? (
              <ClayButton
                variant="paid"
                size="sm"
                fullWidth
                leftIcon={<MessageCircle className="w-3.5 h-3.5" />}
                onClick={handleSendWaReminder}
              >
                Ingatkan WA
              </ClayButton>
            ) : null}
          </div>
        </ClayCard>
      ) : null}

      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2
            className="tabular m-0 text-sm font-extrabold tracking-tight"
            style={{ color: 'var(--text-primary)' }}
          >
            {`Riwayat Transaksi (${transaksiList.length})`}
          </h2>
          {transaksiList.length > 0 ? (
            <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              {txSelectionMode ? 'Ketuk untuk memilih' : 'Ketuk baris untuk edit'}
            </span>
          ) : null}
        </div>

        {transaksiList.length === 0 ? (
          <EmptyState
            icon={<KasboninMascot mood="default" size="md" />}
            title="Belum ada transaksi"
            description="Ketuk tombol + Kasbon di bawah untuk mulai mencatat transaksi pelanggan ini."
          />
        ) : (
          <ClayCard padding="none" className="overflow-hidden">
            {transaksiList.map((tx, index) => (
              <TransaksiRow
                key={tx.idTransaksi}
                tx={tx}
                selectionMode={txSelectionMode}
                selected={selectedTxIds.has(tx.idTransaksi)}
                hasDivider={index > 0}
                onClick={() => {
                  if (txSelectionMode) {
                    toggleTxSelection(tx.idTransaksi);
                  } else {
                    onEditTransaksi(tx, pelanggan);
                  }
                }}
                onLongPress={() => enterTxSelectionMode(tx.idTransaksi)}
                onPreviewBukti={(targetTx) => setPreviewBuktiTx(targetTx)}
              />
            ))}
          </ClayCard>
        )}
      </section>
    </AppShell>
  );
}
