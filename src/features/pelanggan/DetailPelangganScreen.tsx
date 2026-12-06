import { useMemo, useState, type FormEvent } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckSquare,
  ChevronRight,
  Clock,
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
  Modal,
  PopoverMenu,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { triggerHaptic, useToast } from '../../hooks';
import {
  editPelanggan,
  hapusPelanggan,
  hapusTransaksiMassal,
} from '../../services/kasbonService';
import { formatRupiah, hitungUlangSaldo, splitRupiah } from '../../services/saldo';
import type { Pelanggan, Transaksi } from '../../types/domain';
import { formatFullDate } from './pelangganUtils';
import { useLongPress } from './useLongPress';

export interface DetailPelangganScreenProps {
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
}

function TransaksiRow({
  tx,
  selectionMode,
  selected,
  hasDivider,
  onClick,
  onLongPress,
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
          <span
            className="text-xs font-normal tabular truncate flex-1 min-w-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            {`${formatFullDate(tx.tanggal)} · ${isUtang ? 'Kasbon' : 'Bayar'}${
              itemCount > 0 ? ` · ${itemCount} barang` : ''
            }`}
          </span>
          {!selectionMode ? (
            <ChevronRight className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--text-muted)' }} />
          ) : null}
        </div>
      </div>
    </div>
  );
}

export function DetailPelangganScreen({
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
    [],
  );

  const transaksiList = useMemo(
    () =>
      [...rawTransaksi].sort((a, b) => {
        const dateDiff = b.tanggal.localeCompare(a.tanggal);
        if (dateDiff !== 0) return dateDiff;
        return b.createdAt.localeCompare(a.createdAt);
      }),
    [rawTransaksi],
  );

  const saldoSummary = useMemo(() => hitungUlangSaldo(transaksiList), [transaksiList]);

  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editNama, setEditNama] = useState('');
  const [editCatatan, setEditCatatan] = useState('');
  const [editNamaError, setEditNamaError] = useState<string | undefined>(undefined);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [confirmDeletePelanggan, setConfirmDeletePelanggan] = useState(false);
  const [isDeletingPelanggan, setIsDeletingPelanggan] = useState(false);

  const [txSelectionMode, setTxSelectionMode] = useState(false);
  const [selectedTxIds, setSelectedTxIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteTx, setConfirmDeleteTx] = useState(false);
  const [isDeletingTx, setIsDeletingTx] = useState(false);

  const openEditModal = () => {
    if (!pelanggan) return;
    setEditNama(pelanggan.nama);
    setEditCatatan(pelanggan.catatan);
    setEditNamaError(undefined);
    setEditModalOpen(true);
  };

  const handleSaveEdit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pelanggan || isSavingEdit) return;

    const trimmedNama = editNama.trim();
    if (!trimmedNama) {
      setEditNamaError('Nama pelanggan wajib diisi.');
      return;
    }

    setEditNamaError(undefined);
    setIsSavingEdit(true);
    try {
      await editPelanggan(pelanggan.idPelanggan, {
        nama: trimmedNama,
        catatan: editCatatan,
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

  if (pelanggan === undefined) {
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
          icon={<ReceiptText className="w-6 h-6" />}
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
          ) : !hasTransactions ? (
            <ClayButton
              variant="primary"
              size="lg"
              fullWidth
              leftIcon={<ArrowUpRight className="w-4 h-4" />}
              onClick={() => onCatatKasbon(pelanggan)}
            >
              + Kasbon
            </ClayButton>
          ) : !isLunas ? (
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
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              <ClayButton
                variant="primary"
                size="lg"
                fullWidth
                leftIcon={<ArrowUpRight className="w-4 h-4" />}
                onClick={() => onCatatKasbon(pelanggan)}
              >
                + Kasbon
              </ClayButton>
              <ClayButton
                variant="secondary"
                size="lg"
                fullWidth
                disabled
                leftIcon={<Check className="w-4 h-4" />}
              >
                Sudah Lunas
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
              }
            : undefined
        }
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold" style={{ color: 'var(--text-on-brand-soft)' }}>
            Sisa Kasbon
          </span>
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold"
            style={{
              background: 'var(--on-dark-pill-bg)',
              border: '1px solid var(--on-dark-pill-border)',
              color: 'var(--text-on-brand)',
            }}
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

        <div>
          <div className="flex items-baseline gap-1.5 tabular">
            <span
              className="text-base font-bold"
              style={{ color: 'var(--text-on-brand-soft)' }}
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
              style={{ color: 'var(--text-on-brand-soft)' }}
            >
              {pelanggan.catatan}
            </p>
          ) : null}
        </div>

        {hasTransactions ? (
          <div className="flex flex-col gap-2 pt-0.5">
            <div className="flex items-center justify-between text-xs font-bold">
              <span style={{ color: 'var(--text-on-brand-soft)' }}>Terbayar</span>
              <span className="tabular">{`${saldoSummary.progressPct}%`}</span>
            </div>
            <div
              className="w-full h-2 rounded-full overflow-hidden"
              style={{ background: 'var(--on-dark-pill-bg)' }}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${saldoSummary.progressPct}%`,
                  background: 'var(--text-on-brand)',
                }}
              />
            </div>

            <div
              className="grid grid-cols-2 gap-2 pt-1.5 text-xs tabular"
              style={{
                borderTop: '1px solid var(--on-dark-pill-border)',
                color: 'var(--text-on-brand-soft)',
              }}
            >
              <div className="min-w-0">
                <div className="text-[11px] font-semibold">Total Kasbon</div>
                <div className="font-extrabold truncate" style={{ color: 'var(--text-on-brand)' }}>
                  {formatRupiah(saldoSummary.totalUtang)}
                </div>
              </div>
              <div className="min-w-0 text-right">
                <div className="text-[11px] font-semibold">Total Bayar</div>
                <div className="font-extrabold truncate" style={{ color: 'var(--text-on-brand)' }}>
                  {formatRupiah(saldoSummary.totalBayar)}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </ClayCard>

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
            icon={<ReceiptText className="w-6 h-6" />}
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
              />
            ))}
          </ClayCard>
        )}
      </section>
    </AppShell>
  );
}
