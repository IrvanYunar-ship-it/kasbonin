import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Menu,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { AppShell, ConnectionBadge, FixedBottomBar, TopBar } from '../../components/layout';
import {
  Badge,
  ClayButton,
  ClayCard,
  ClayInput,
  ConfirmDialog,
  EmptyState,
  IconButton,
  QuickChip,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { triggerHaptic, useOnlineStatus, useToast } from '../../hooks';
import { hapusPelangganMassal } from '../../services/kasbonService';
import { formatRupiah } from '../../services/saldo';
import type { Pelanggan, WarungSession } from '../../types/domain';
import { PelangganRow } from './PelangganRow';
import {
  computeBulkDeleteSummary,
  computeWarungSummary,
  filterAndSortPelanggan,
  type PelangganFilter,
  type PelangganSort,
} from './pelangganUtils';

export interface BerandaScreenProps {
  session: WarungSession;
  onOpenSidebar: () => void;
  onAddPelanggan: () => void;
  onSelectPelanggan: (pelanggan: Pelanggan) => void;
  onManualSync: () => Promise<void>;
}

export function BerandaScreen({
  session,
  onOpenSidebar,
  onAddPelanggan,
  onSelectPelanggan,
  onManualSync,
}: BerandaScreenProps) {
  const { isOnline, isSyncing, pendingCount } = useOnlineStatus();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PelangganFilter>('semua');
  const [sort, setSort] = useState<PelangganSort>('terbaru');
  const [showLunas, setShowLunas] = useState(false);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const listSectionRef = useRef<HTMLDivElement>(null);

  const pelangganList = useLiveQuery(
    () => localDb.pelanggan.where('idWarung').equals(session.idWarung).toArray(),
    [session.idWarung],
    [],
  );

  const transaksiList = useLiveQuery(
    () => localDb.transaksi.where('idWarung').equals(session.idWarung).toArray(),
    [session.idWarung],
    [],
  );

  const latestNoteByPelanggan = useMemo(() => {
    const map = new Map<
      string,
      { note: string; tipe: 'utang' | 'bayar'; nominal: number; tanggal: string; createdAt: string }
    >();
    for (const tx of transaksiList) {
      const existing = map.get(tx.idPelanggan);
      if (
        !existing ||
        tx.tanggal > existing.tanggal ||
        (tx.tanggal === existing.tanggal && tx.createdAt > existing.createdAt)
      ) {
        map.set(tx.idPelanggan, {
          note: tx.catatanBarang,
          tipe: tx.tipe,
          nominal: tx.nominal,
          tanggal: tx.tanggal,
          createdAt: tx.createdAt,
        });
      }
    }
    const result = new Map<string, string>();
    for (const [id, entry] of map.entries()) {
      const trimmed = entry.note.trim();
      if (entry.tipe === 'bayar') {
        result.set(id, trimmed ? `Bayar · ${trimmed}` : `Bayar ${formatRupiah(entry.nominal)}`);
      } else {
        result.set(id, trimmed || 'Kasbon');
      }
    }
    return result;
  }, [transaksiList]);

  const summary = useMemo(() => computeWarungSummary(pelangganList), [pelangganList]);

  const filtered = useMemo(
    () => filterAndSortPelanggan(pelangganList, { query, filter, sort }),
    [pelangganList, query, filter, sort],
  );

  const deleteSummary = useMemo(
    () => computeBulkDeleteSummary(pelangganList, selectedIds),
    [pelangganList, selectedIds],
  );

  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setConfirmDeleteOpen(false);
  };

  const enterSelectionWith = (initialId?: string) => {
    if (pelangganList.length === 0) return;
    if (initialId) {
      triggerHaptic(15);
    }
    setSelectionMode(true);
    setSelectedIds(initialId ? new Set([initialId]) : new Set());
  };

  const handleTotalKasbonCardClick = () => {
    if (pelangganList.length === 0) return;
    triggerHaptic(10);
    setFilter('belum_lunas');
    setSort('terbesar');
    listSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const toggleSelectId = (idPelanggan: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(idPelanggan)) {
        next.delete(idPelanggan);
      } else {
        next.add(idPelanggan);
      }
      return next;
    });
  };

  const showBelumLunasSection =
    (filter === 'semua' || filter === 'belum_lunas') && filtered.belumLunas.length > 0;
  const showLunasSection =
    (filter === 'semua' || filter === 'lunas') && filtered.lunas.length > 0;
  const isLunasExpanded = filter === 'lunas' || showLunas || query.trim().length > 0;

  const visibleSelectableIds = useMemo(() => {
    if (filter === 'semua' && !isLunasExpanded) {
      return filtered.belumLunas.map((p) => p.idPelanggan);
    }
    return filtered.allVisible.map((p) => p.idPelanggan);
  }, [filter, filtered.allVisible, filtered.belumLunas, isLunasExpanded]);

  useEffect(() => {
    if (!selectionMode) return;
    const allowedSet = new Set(visibleSelectableIds);
    setSelectedIds((prev) => {
      let changed = false;
      for (const id of prev) {
        if (!allowedSet.has(id)) {
          changed = true;
          break;
        }
      }
      if (!changed) return prev;
      return new Set(Array.from(prev).filter((id) => allowedSet.has(id)));
    });
  }, [selectionMode, visibleSelectableIds]);

  const allVisibleSelected =
    visibleSelectableIds.length > 0 &&
    visibleSelectableIds.every((id) => selectedIds.has(id));

  const handleToggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(visibleSelectableIds));
    }
  };

  const isTopDebtFilter =
    filter === 'belum_lunas' && sort === 'terbesar' && summary.countBelumLunas > 0;
  const canTapSyncBadge = !isSyncing && (!isOnline || pendingCount > 0);

  const handleSyncBadgeClick = async () => {
    if (isSyncing) return;
    if (!isOnline) {
      showToast({
        message: 'Perangkat sedang offline. Catatan tetap tersimpan aman di HP.',
        tone: 'info',
      });
      return;
    }
    if (pendingCount > 0) {
      await onManualSync();
    }
  };

  const handleConfirmBulkDelete = async () => {
    if (isDeleting || selectedIds.size === 0) return;
    setIsDeleting(true);
    try {
      const existingIds = new Set(pelangganList.map((p) => p.idPelanggan));
      const targetIds = Array.from(selectedIds).filter((id) => existingIds.has(id));
      await hapusPelangganMassal(targetIds);
      showToast({
        message: `${targetIds.length} pelanggan berhasil dihapus`,
        tone: 'success',
      });
      exitSelectionMode();
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menghapus pelanggan.',
        tone: 'danger',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AppShell
      topBar={
        selectionMode ? (
          <TopBar
            variant="selection"
            title={`${selectedIds.size} Terpilih`}
            className="tabular"
            leftAction={
              <IconButton
                variant="surface"
                aria-label="Keluar mode pilih"
                onClick={exitSelectionMode}
              >
                <X className="w-4 h-4" />
              </IconButton>
            }
            rightAction={
              <button
                type="button"
                onClick={handleToggleSelectAll}
                className="clay-press px-3 py-2 min-h-[38px] rounded-[12px] text-xs font-bold cursor-pointer border-0"
                style={{
                  background: 'var(--surface-white)',
                  color: 'var(--primary)',
                }}
              >
                {allVisibleSelected ? 'Batal Pilih' : 'Pilih Semua'}
              </button>
            }
          />
        ) : undefined
      }
      bottomBar={
        selectionMode || pelangganList.length > 0 ? (
          <FixedBottomBar>
            {selectionMode ? (
              <ClayButton
                variant="danger"
                size="lg"
                fullWidth
                disabled={selectedIds.size === 0}
                leftIcon={<Trash2 className="w-4 h-4" />}
                onClick={() => setConfirmDeleteOpen(true)}
              >
                {`Hapus Terpilih (${selectedIds.size})`}
              </ClayButton>
            ) : (
              <ClayButton
                variant="primary"
                size="lg"
                fullWidth
                leftIcon={<Plus className="w-4 h-4" />}
                onClick={onAddPelanggan}
              >
                Tambah Pelanggan
              </ClayButton>
            )}
          </FixedBottomBar>
        ) : undefined
      }
      overlay={
        <ConfirmDialog
          open={confirmDeleteOpen}
          title={`Hapus ${deleteSummary.count} Pelanggan?`}
          description={
            deleteSummary.requiresGuard
              ? `${deleteSummary.belumLunasCount} pelanggan terpilih masih memiliki sisa kasbon yang belum dilunasi. Catatan kasbon dan riwayat transaksinya akan hilang permanen.`
              : 'Data pelanggan dan riwayat transaksi yang dipilih akan dihapus permanen dari HP dan cloud.'
          }
          confirmLabel="Hapus Permanen"
          tone="danger"
          loading={isDeleting}
          guarded={
            deleteSummary.requiresGuard
              ? {
                  warningTitle: 'Kasbon Belum Lunas',
                  totalSisaKasbon: deleteSummary.totalSisaKasbon,
                  checkboxLabel: `Saya paham sisa kasbon ${formatRupiah(
                    deleteSummary.totalSisaKasbon,
                  )} ikut terhapus`,
                }
              : undefined
          }
          onConfirm={handleConfirmBulkDelete}
          onCancel={() => {
            if (!isDeleting) setConfirmDeleteOpen(false);
          }}
        />
      }
      flushMain
      contentClassName="gap-3.5"
    >
      {!selectionMode ? (
        <div className="flex flex-col">
          <header
            className="px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2"
            style={{ background: 'var(--bg-app)' }}
          >
            <IconButton
              variant="surface"
              aria-label="Buka menu navigasi"
              onClick={onOpenSidebar}
            >
              <Menu className="w-4 h-4" />
            </IconButton>

            <div className="flex-1 min-w-0 flex flex-col items-center gap-1">
              <h1
                className="m-0 text-base font-extrabold tracking-tight truncate max-w-full"
                style={{ color: 'var(--text-primary)' }}
              >
                {session.namaWarung}
              </h1>
              <ConnectionBadge
                isOnline={isOnline}
                isSyncing={isSyncing}
                pendingCount={pendingCount}
                onClick={canTapSyncBadge ? handleSyncBadgeClick : undefined}
              />
            </div>

            {pelangganList.length > 0 ? (
              <IconButton
                variant="surface"
                aria-label="Mode pilih pelanggan"
                onClick={() => enterSelectionWith()}
              >
                <CheckSquare className="w-4 h-4" />
              </IconButton>
            ) : (
              <div className="w-11 h-11 shrink-0" aria-hidden="true" />
            )}
          </header>

          <div className="px-4 pt-1">
            <div
              className="rounded-[24px] p-3.5 grid grid-cols-2 gap-2.5"
              style={{
                background: 'var(--brand-grad)',
                boxShadow: 'var(--clay-hero-shadow)',
              }}
            >
              <div
                role={pelangganList.length > 0 ? 'button' : undefined}
                tabIndex={pelangganList.length > 0 ? 0 : undefined}
                aria-label={pelangganList.length > 0 ? 'Filter kasbon belum lunas terbesar' : undefined}
                onClick={pelangganList.length > 0 ? handleTotalKasbonCardClick : undefined}
                onKeyDown={
                  pelangganList.length > 0
                    ? (event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          handleTotalKasbonCardClick();
                        }
                      }
                    : undefined
                }
                className={`rounded-[16px] p-2.5 flex flex-col gap-1 transition-colors ${
                  pelangganList.length > 0 ? 'clay-press cursor-pointer' : ''
                }`.trim()}
                style={
                  isTopDebtFilter
                    ? {
                        background: 'var(--surface-white)',
                        border: '1.5px solid var(--debt)',
                      }
                    : {
                        background: 'var(--on-dark-pill-bg)',
                        border: '1px solid var(--on-dark-pill-border)',
                      }
                }
              >
                <div
                  className="flex items-center justify-between gap-1 text-xs font-bold whitespace-nowrap"
                  style={{ color: isTopDebtFilter ? 'var(--debt)' : 'var(--text-on-brand-soft)' }}
                >
                  <span className="inline-flex items-center gap-1 min-w-0">
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">Total Kasbon</span>
                  </span>
                  {pelangganList.length > 0 ? (
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : null}
                </div>
                <div
                  className="text-lg font-extrabold tabular tracking-tight truncate"
                  style={{ color: isTopDebtFilter ? 'var(--text-primary)' : 'var(--text-on-brand)' }}
                >
                  {formatRupiah(summary.totalKasbon)}
                </div>
                <div
                  className="text-xs font-medium tabular truncate"
                  style={{ color: isTopDebtFilter ? 'var(--debt)' : 'var(--text-on-brand-soft)' }}
                >
                  {isTopDebtFilter
                    ? 'Urut kasbon terbesar'
                    : `${summary.countBelumLunas} belum lunas`}
                </div>
              </div>

              <div
                className="rounded-[16px] p-2.5 flex flex-col gap-1"
                style={{
                  background: 'var(--on-dark-pill-bg)',
                  border: '1px solid var(--on-dark-pill-border)',
                }}
              >
                <div
                  className="flex items-center gap-1 text-xs font-bold whitespace-nowrap"
                  style={{ color: 'var(--text-on-brand-soft)' }}
                >
                  <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Uang Masuk</span>
                </div>
                <div
                  className="text-lg font-extrabold tabular tracking-tight truncate"
                  style={{ color: 'var(--text-on-brand)' }}
                >
                  {formatRupiah(summary.uangMasuk)}
                </div>
                <div
                  className="text-xs font-medium tabular truncate"
                  style={{ color: 'var(--text-on-brand-soft)' }}
                >
                  {`${summary.countLunas} pelanggan lunas`}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <div
        ref={listSectionRef}
        className={`px-4 flex flex-col gap-3.5 pt-1 ${
          pelangganList.length === 0 ? 'flex-1 justify-center' : ''
        }`.trim()}
      >
        {pelangganList.length === 0 ? (
          <EmptyState
            icon={<Users className="w-6 h-6" />}
            title="Belum ada pelanggan"
            description="Tambahkan pelanggan pertama untuk mulai mencatat kasbon."
            actionLabel="Tambah Pelanggan"
            actionIcon={<Plus className="w-4 h-4" />}
            onAction={onAddPelanggan}
            className="my-auto"
          />
        ) : (
          <>
            <ClayInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari pelanggan..."
              aria-label="Cari pelanggan"
              leftIcon={<Search className="w-4 h-4" />}
              rightSlot={
                query ? (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    onClick={() => setQuery('')}
                    className="w-10 h-10 rounded-xl border-0 bg-transparent cursor-pointer inline-flex items-center justify-center"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : undefined
              }
            />

            <div className="-mx-4 px-4 py-1.5 flex items-center gap-2 overflow-x-auto no-scrollbar">
              <QuickChip active={filter === 'semua'} onClick={() => setFilter('semua')}>
                {`Semua (${summary.countSemua})`}
              </QuickChip>
              <QuickChip
                active={filter === 'belum_lunas'}
                variant="debt"
                onClick={() => setFilter('belum_lunas')}
              >
                {`Belum Lunas (${summary.countBelumLunas})`}
              </QuickChip>
              <QuickChip
                active={filter === 'lunas'}
                variant="paid"
                onClick={() => setFilter('lunas')}
              >
                {`Lunas (${summary.countLunas})`}
              </QuickChip>
            </div>

            {filtered.allVisible.length === 0 ? (
              <EmptyState
                icon={<Search className="w-6 h-6" />}
                title="Pelanggan tidak ditemukan"
                description={
                  query.trim()
                    ? `Tidak ada pelanggan yang cocok dengan "${query.trim()}".`
                    : 'Belum ada pelanggan pada status ini.'
                }
                actionLabel={query.trim() ? 'Reset Pencarian' : undefined}
                onAction={query.trim() ? () => setQuery('') : undefined}
              />
            ) : (
              <div className="flex flex-col gap-4">
                {showBelumLunasSection ? (
                  <section className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2
                        className="tabular m-0 text-xs font-extrabold tracking-tight"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {`Belum Lunas (${filtered.belumLunas.length})`}
                      </h2>

                      <button
                        type="button"
                        onClick={() =>
                          setSort((prev) => (prev === 'terbaru' ? 'terbesar' : 'terbaru'))
                        }
                        className="clay-press inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 min-h-[40px] text-xs font-bold cursor-pointer"
                        style={{
                          background: 'var(--bg-subtle)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border-input)',
                        }}
                      >
                        <span>{sort === 'terbaru' ? 'Terbaru' : 'Kasbon Terbesar'}</span>
                        <ArrowUpDown className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <ClayCard padding="none" className="overflow-hidden">
                      {filtered.belumLunas.map((item, idx) => (
                        <PelangganRow
                          key={item.idPelanggan}
                          pelanggan={item}
                          latestNote={latestNoteByPelanggan.get(item.idPelanggan)}
                          selectionMode={selectionMode}
                          selected={selectedIds.has(item.idPelanggan)}
                          grouped
                          hasDivider={idx > 0}
                          hideStatusLabel
                          onSelect={(selectedItem) => {
                            if (selectionMode) {
                              toggleSelectId(selectedItem.idPelanggan);
                            } else {
                              onSelectPelanggan(selectedItem);
                            }
                          }}
                          onLongPress={(selectedItem) =>
                            enterSelectionWith(selectedItem.idPelanggan)
                          }
                        />
                      ))}
                    </ClayCard>
                  </section>
                ) : null}

                {showLunasSection ? (
                  <section className="flex flex-col gap-2.5">
                    {isLunasExpanded ? (
                      <>
                        <div className="flex items-center justify-between gap-2">
                          <h2
                            className="tabular m-0 text-xs font-extrabold tracking-tight"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {`Lunas (${filtered.lunas.length})`}
                          </h2>

                          {filter === 'semua' && !query.trim() ? (
                            <button
                              type="button"
                              onClick={() => setShowLunas(false)}
                              className="clay-press inline-flex items-center gap-1 rounded-full px-3.5 py-2 min-h-[40px] text-xs font-bold cursor-pointer"
                              style={{
                                background: 'var(--bg-subtle)',
                                color: 'var(--text-secondary)',
                                border: '1px solid var(--border-input)',
                              }}
                            >
                              <span>Sembunyikan</span>
                              <ChevronUp className="w-3.5 h-3.5" />
                            </button>
                          ) : null}
                        </div>

                        <ClayCard padding="none" className="overflow-hidden">
                          {filtered.lunas.map((item, idx) => (
                            <PelangganRow
                              key={item.idPelanggan}
                              pelanggan={item}
                              latestNote={latestNoteByPelanggan.get(item.idPelanggan)}
                              selectionMode={selectionMode}
                              selected={selectedIds.has(item.idPelanggan)}
                              grouped
                              hasDivider={idx > 0}
                              onSelect={(selectedItem) => {
                                if (selectionMode) {
                                  toggleSelectId(selectedItem.idPelanggan);
                                } else {
                                  onSelectPelanggan(selectedItem);
                                }
                              }}
                              onLongPress={(selectedItem) =>
                                enterSelectionWith(selectedItem.idPelanggan)
                              }
                            />
                          ))}
                        </ClayCard>
                      </>
                    ) : (
                      <ClayCard
                        padding="sm"
                        interactive
                        role="button"
                        tabIndex={0}
                        onClick={() => setShowLunas(true)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            setShowLunas(true);
                          }
                        }}
                        className="min-h-[52px] flex items-center justify-between gap-3"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Badge variant="lunas" />
                          <span
                            className="tabular text-xs font-bold truncate"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {`${filtered.lunas.length} pelanggan lunas`}
                          </span>
                        </div>

                        <span
                          className="inline-flex items-center gap-1 text-xs font-bold shrink-0"
                          style={{ color: 'var(--primary)' }}
                        >
                          <span>Tampilkan</span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </span>
                      </ClayCard>
                    )}
                  </section>
                ) : null}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
