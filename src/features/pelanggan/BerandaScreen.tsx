import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowUpDown,
  ArrowUpRight,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import {
  AppShell,
  ConnectionBadge,
  FixedBottomBar,
  FloatingActionButton,
  TopBar,
} from '../../components/layout';
import {
  AppLogo,
  AvatarSquircle,
  Badge,
  BottomSheet,
  ClayButton,
  ClayCard,
  ClayInput,
  ConfirmDialog,
  EmptyState,
  IconButton,
  KasboninMascot,
  pickAvatarTone,
  QuickChip,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { triggerHaptic, useOnlineStatus, useToast } from '../../hooks';
import { hapusPelangganMassal } from '../../services/kasbonService';
import { defaultNotaPrinter } from '../../services/notaPrinter';
import { formatRupiah, hitungStatusTenggatDenda, isValidNomorWa, splitRupiah } from '../../services/saldo';
import type { Pelanggan, WarungSession } from '../../types/domain';
import { PelangganRow } from './PelangganRow';
import {
  computeBulkDeleteSummary,
  computeWarungSummary,
  filterAndSortPelanggan,
  type PelangganFilter,
  type PelangganSort,
} from './pelangganUtils';

const HIDE_NOMINAL_KEY = 'kasbonin:hide-nominal';

/** Penanda signal pengingat terakhir yang sudah dibuka, agar sheet tidak
 * terbuka ulang saat Beranda di-remount tanpa klik notifikasi baru. */
let lastDibukaPengingatSignal = 0;

export interface BerandaScreenProps {
  session: WarungSession;
  bottomNav?: ReactNode;
  onOpenCatatKasbon: () => void;
  onSelectPelanggan: (pelanggan: Pelanggan) => void;
  onManualSync: () => Promise<void>;
  openPengingatSignal?: number;
}

export function BerandaScreen({
  session,
  bottomNav,
  onOpenCatatKasbon,
  onSelectPelanggan,
  onManualSync,
  openPengingatSignal = 0,
}: BerandaScreenProps) {
  const { isOnline, isSyncing, pendingCount, failedCount } = useOnlineStatus();
  const { showToast } = useToast();

  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<PelangganFilter>('semua');
  const [sort, setSort] = useState<PelangganSort>('terbaru');
  const [showLunas, setShowLunas] = useState(false);
  const [isFabCompact, setIsFabCompact] = useState(false);
  const [hideNominal, setHideNominal] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.localStorage.getItem(HIDE_NOMINAL_KEY) === '1';
    } catch {
      return false;
    }
  });

  const toggleHideNominal = () => {
    triggerHaptic(8);
    setHideNominal((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(HIDE_NOMINAL_KEY, next ? '1' : '0');
      } catch {
        // abaikan jika storage diblokir
      }
      return next;
    });
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const frame = document.querySelector<HTMLElement>('[data-app-scroll-frame="true"]');

    const handleScroll = () => {
      const frameScroll = frame ? frame.scrollTop : 0;
      const windowScroll = window.scrollY || document.documentElement.scrollTop || 0;
      setIsFabCompact(Math.max(frameScroll, windowScroll) > 48);
    };

    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    frame?.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      frame?.removeEventListener('scroll', handleScroll);
    };
  }, []);

  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [reminderSheetOpen, setReminderSheetOpen] = useState(false);

  useEffect(() => {
    if (openPengingatSignal > lastDibukaPengingatSignal) {
      lastDibukaPengingatSignal = openPengingatSignal;
      setReminderSheetOpen(true);
    }
  }, [openPengingatSignal]);

  const rawPelangganList = useLiveQuery(
    () => localDb.pelanggan.where('idWarung').equals(session.idWarung).toArray(),
    [session.idWarung],
    undefined,
  );
  const isLoadingPelanggan = rawPelangganList === undefined;
  const pelangganList = useMemo(() => rawPelangganList ?? [], [rawPelangganList]);

  const summary = useMemo(() => computeWarungSummary(pelangganList), [pelangganList]);

  const pelangganPerluPengingat = useMemo(() => {
    return pelangganList
      .filter((p) => p.sisaUtang > 0 && p.jatuhTempo)
      .map((pelanggan) => ({
        pelanggan,
        tenggat: hitungStatusTenggatDenda(pelanggan),
      }))
      .filter((entry) => entry.tenggat.perluPengingat)
      .sort((a, b) => a.tenggat.selisihHari - b.tenggat.selisihHari);
  }, [pelangganList]);

  const handleOpenWaReminder = (pelanggan: Pelanggan) => {
    const text = defaultNotaPrinter.buatTeksPengingatWa(session.namaWarung, pelanggan);
    const url = defaultNotaPrinter.buatTautanWaPengingat(pelanggan.nomorWa, text);
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    showToast({
      message: `Membuka WhatsApp untuk ${pelanggan.nama}`,
      tone: 'info',
    });
  };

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

  const enterSelectionWith = useCallback(
    (initialId?: string) => {
      if (pelangganList.length === 0) return;
      if (initialId) {
        triggerHaptic(15);
      }
      setSelectionMode(true);
      setSelectedIds(initialId ? new Set([initialId]) : new Set());
    },
    [pelangganList.length],
  );

  const toggleSelectId = useCallback((idPelanggan: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(idPelanggan)) {
        next.delete(idPelanggan);
      } else {
        next.add(idPelanggan);
      }
      return next;
    });
  }, []);

  const handleRowSelect = useCallback(
    (selectedItem: Pelanggan) => {
      if (selectionMode) {
        toggleSelectId(selectedItem.idPelanggan);
      } else {
        onSelectPelanggan(selectedItem);
      }
    },
    [onSelectPelanggan, selectionMode, toggleSelectId],
  );

  const handleRowLongPress = useCallback(
    (selectedItem: Pelanggan) => {
      enterSelectionWith(selectedItem.idPelanggan);
    },
    [enterSelectionWith],
  );

  const showBelumLunasSection =
    (filter === 'semua' || filter === 'belum_lunas') && filtered.belumLunas.length > 0;
  const showBelumAdaKasbonSection = filter === 'semua' && filtered.belumAdaKasbon.length > 0;
  const showLunasSection =
    (filter === 'semua' || filter === 'lunas') && filtered.lunas.length > 0;
  const isLunasExpanded =
    filter === 'lunas' ||
    showLunas ||
    query.trim().length > 0 ||
    (filter === 'semua' && filtered.belumLunas.length === 0);

  const matchesInAllCount = useMemo(() => {
    if (!query.trim() || filter === 'semua' || filtered.allVisible.length > 0) {
      return 0;
    }
    return filterAndSortPelanggan(pelangganList, { query, filter: 'semua', sort }).allVisible.length;
  }, [filter, filtered.allVisible.length, pelangganList, query, sort]);

  const totalKasbonParts = useMemo(
    () => splitRupiah(summary.totalKasbon),
    [summary.totalKasbon],
  );

  const visibleSelectableIds = useMemo(() => {
    if (filter === 'semua' && !isLunasExpanded) {
      return [...filtered.belumLunas, ...filtered.belumAdaKasbon].map((p) => p.idPelanggan);
    }
    return filtered.allVisible.map((p) => p.idPelanggan);
  }, [filter, filtered.allVisible, filtered.belumAdaKasbon, filtered.belumLunas, isLunasExpanded]);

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

  const canTapSyncBadge = !isSyncing && (!isOnline || pendingCount > 0 || failedCount > 0);

  const handleSyncBadgeClick = async () => {
    if (isSyncing) return;
    if (!isOnline) {
      showToast({
        message: 'Perangkat sedang offline. Catatan tetap tersimpan aman di HP.',
        tone: 'info',
      });
      return;
    }
    if (pendingCount > 0 || failedCount > 0) {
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
      floatingAction={
        !selectionMode ? (
          <FloatingActionButton
            label="Kasbon"
            icon={<Plus className="w-5 h-5" />}
            compact={isFabCompact}
            onClick={onOpenCatatKasbon}
            ariaLabel="Catat Kasbon"
          />
        ) : undefined
      }
      floatingNav={!selectionMode}
      bottomBar={
        selectionMode ? (
          <FixedBottomBar>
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
          </FixedBottomBar>
        ) : (
          bottomNav
        )
      }
      overlay={
        <>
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

          <BottomSheet
            open={reminderSheetOpen}
            onClose={() => setReminderSheetOpen(false)}
            title="Pengingat Jatuh Tempo"
            subtitle={`${pelangganPerluPengingat.length} pelanggan mendekati atau melewati tenggat`}
          >
            <div className="flex flex-col gap-2.5">
              {pelangganPerluPengingat.map(({ pelanggan, tenggat }) => {
                const statusText =
                  tenggat.status === 'lewat'
                    ? `Lewat ${tenggat.hariTerlambat} hari`
                    : tenggat.status === 'jatuh_tempo'
                      ? 'Jatuh tempo hari ini'
                      : `Tenggat ${tenggat.hariMenujuTenggat} hari lagi`;
                const punyaNomorWa = isValidNomorWa(pelanggan.nomorWa ?? '');
                return (
                  <div
                    key={pelanggan.idPelanggan}
                    className="rounded-[14px] p-3 flex items-center justify-between gap-2.5"
                    style={{
                      background: 'var(--bg-subtle)',
                      border: '1px solid var(--border-input)',
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setReminderSheetOpen(false);
                        onSelectPelanggan(pelanggan);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left bg-transparent border-0 p-0 cursor-pointer"
                    >
                      <AvatarSquircle
                        name={pelanggan.nama}
                        tone={pickAvatarTone(pelanggan.idPelanggan)}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1">
                        <div
                          className="text-sm font-semibold truncate"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {pelanggan.nama}
                        </div>
                        <div
                          className="text-xs font-semibold tabular truncate"
                          style={{
                            color:
                              tenggat.status === 'lewat' || tenggat.status === 'jatuh_tempo'
                                ? 'var(--debt)'
                                : 'var(--warning, var(--text-secondary))',
                          }}
                        >
                          {statusText}
                        </div>
                        {!punyaNomorWa ? (
                          <div
                            className="text-[11px] font-medium truncate"
                            style={{ color: 'var(--warning, var(--text-secondary))' }}
                          >
                            Belum ada nomor WA
                          </div>
                        ) : null}
                        <div
                          className="text-xs font-bold tabular truncate mt-0.5"
                          style={{ color: 'var(--text-primary)' }}
                        >
                          {formatRupiah(tenggat.totalTagihan)}
                          {tenggat.dendaAktif > 0 ? (
                            <span
                              className="font-normal ml-1"
                              style={{ color: 'var(--text-secondary)' }}
                            >
                              {`(termasuk denda ${formatRupiah(tenggat.dendaAktif)})`}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </button>

                    <ClayButton
                      variant="paid"
                      size="sm"
                      leftIcon={<MessageCircle className="w-3.5 h-3.5" />}
                      onClick={() => handleOpenWaReminder(pelanggan)}
                    >
                      Ingatkan WA
                    </ClayButton>
                  </div>
                );
              })}
            </div>
          </BottomSheet>
        </>
      }
      flushMain
      contentClassName="gap-3.5"
    >
      {!selectionMode ? (
        <div className="flex flex-col">
          <header
            className="px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2.5"
            style={{ background: 'var(--bg-app)' }}
          >
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              <AppLogo size="sm" className="!w-9 !h-9 !rounded-[11px]" />
              <div className="min-w-0">
                <h1
                  className="m-0 text-base font-semibold tracking-tight truncate"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {session.namaWarung}
                </h1>
                <p
                  className="m-0 text-[11px] font-medium leading-tight truncate"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Catatan Kasbon
                </p>
              </div>
            </div>

            <ConnectionBadge
              isOnline={isOnline}
              isSyncing={isSyncing}
              pendingCount={pendingCount}
              failedCount={failedCount}
              onClick={canTapSyncBadge ? handleSyncBadgeClick : undefined}
            />
          </header>

          <div className="px-4 pt-1">
            {isLoadingPelanggan ? (
              <div className="clay-skeleton h-[144px] rounded-[22px]" />
            ) : (
              <div
                className="relative rounded-[18px] p-4 flex flex-col gap-3 overflow-hidden"
                style={{
                  background: 'var(--hero-bg)',
                  boxShadow: 'var(--clay-hero-shadow)',
                  color: 'var(--hero-text)',
                }}
              >
                <div className="relative flex items-center justify-between gap-2">
                  <span
                    className="inline-flex items-center gap-1.5 text-xs font-semibold"
                    style={{ color: 'var(--hero-text-soft)' }}
                  >
                    <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                    <span>Total Kasbon Aktif</span>
                  </span>

                  <div className="flex items-center gap-1.5">
                    <KasboninMascot
                      mood={
                        !isOnline
                          ? 'offline'
                          : summary.countBelumLunas === 0 && pelangganList.length > 0
                            ? 'celebrate'
                            : 'peek'
                      }
                      size="xs"
                    />
                    <button
                      type="button"
                      onClick={toggleHideNominal}
                      aria-label={hideNominal ? 'Tampilkan nominal kasbon' : 'Sembunyikan nominal kasbon'}
                      className="clay-press w-8 h-8 rounded-full inline-flex items-center justify-center cursor-pointer transition"
                      style={{
                        background: 'var(--hero-pill-bg)',
                        color: 'var(--hero-text)',
                        border: '1.5px solid var(--hero-pill-border)',
                      }}
                    >
                      {hideNominal ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="relative flex flex-col gap-1">
                  <div className="flex items-baseline gap-1.5 tabular">
                    <span
                      className="text-sm font-bold"
                      style={{ color: 'var(--hero-text-soft)' }}
                    >
                      {totalKasbonParts.prefix}
                    </span>
                    <span className="text-[28px] font-bold tracking-tight leading-none">
                      {hideNominal ? '••••••' : totalKasbonParts.angka}
                    </span>
                  </div>
                  <span
                    className="text-xs font-semibold tabular"
                    style={{ color: 'var(--hero-text-soft)' }}
                  >
                    {summary.countBelumLunas > 0
                      ? `${summary.countBelumLunas} pelanggan belum lunas`
                      : pelangganList.length > 0
                        ? 'Semua kasbon sudah lunas'
                        : 'Belum ada kasbon aktif'}
                  </span>
                </div>

                <div
                  className="relative pt-2.5 flex items-center justify-between gap-2"
                  style={{ borderTop: '1px dashed var(--hero-divider)' }}
                >
                  <div
                    className="inline-flex items-center gap-1.5 text-xs min-w-0"
                    style={{ color: 'var(--hero-text-soft)' }}
                  >
                    <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--paid)' }} />
                    <span className="truncate">Uang Masuk</span>
                    <strong
                      className="font-bold tabular whitespace-nowrap"
                      style={{ color: 'var(--hero-text)' }}
                    >
                      {hideNominal ? 'Rp ••••••' : formatRupiah(summary.uangMasuk)}
                    </strong>
                  </div>

                  {pelangganList.length > 0 ? (
                    <span
                      className="text-xs font-bold tabular whitespace-nowrap shrink-0 px-2 py-0.5 rounded-full"
                      style={{
                        background: 'var(--hero-pill-bg)',
                        color: 'var(--hero-text)',
                        border: '1px solid var(--hero-pill-border)',
                      }}
                    >
                      {`${summary.countLunas} lunas`}
                    </span>
                  ) : null}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : null}

      <div
        className={`px-4 flex flex-col gap-3.5 pt-1 ${!isLoadingPelanggan && pelangganList.length === 0
            ? 'flex-1 justify-center'
            : ''
          }`.trim()}
      >
        {isLoadingPelanggan ? (
          <div className="flex flex-col gap-3">
            <div className="clay-skeleton h-12 rounded-[14px]" />
            <div className="clay-skeleton h-[72px] rounded-[20px]" />
            <div className="clay-skeleton h-[72px] rounded-[20px]" />
            <div className="clay-skeleton h-[72px] rounded-[20px]" />
          </div>
        ) : pelangganList.length === 0 ? (
          <EmptyState
            icon={<KasboninMascot mood="default" size="md" />}
            title="Belum ada catatan kasbon"
            description="Ketuk tombol + Kasbon di bawah untuk mencatat kasbon pertama pelanggan."
            className="my-auto"
          />
        ) : (
          <>
            {!selectionMode && pelangganPerluPengingat.length > 0 ? (
              <div
                className="rounded-[14px] px-3.5 py-2.5 flex items-center justify-between gap-2.5"
                style={{
                  background: 'var(--debt-tint)',
                  border: '1px solid var(--debt-border)',
                }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CalendarClock className="w-4 h-4 shrink-0" style={{ color: 'var(--debt)' }} />
                  <div className="min-w-0">
                    <div
                      className="text-xs font-bold truncate"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {pelangganPerluPengingat.length === 1
                        ? `${pelangganPerluPengingat[0].pelanggan.nama} mendekati/lewat tenggat`
                        : `${pelangganPerluPengingat.length} pelanggan mendekati/lewat tenggat`}
                    </div>
                    <div
                      className="text-[11px] font-medium truncate"
                      style={{ color: 'var(--text-secondary)' }}
                    >
                      Kirim pengingat tagihan via WhatsApp
                    </div>
                  </div>
                </div>
                <ClayButton
                  variant="secondary"
                  size="sm"
                  leftIcon={<MessageCircle className="w-3.5 h-3.5" />}
                  onClick={() => setReminderSheetOpen(true)}
                >
                  Ingatkan WA
                </ClayButton>
              </div>
            ) : null}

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
                icon={<KasboninMascot mood="default" size="md" />}
                title="Pelanggan tidak ditemukan"
                description={
                  matchesInAllCount > 0
                    ? `Tidak ada hasil di filter ini, namun ditemukan ${matchesInAllCount} pelanggan di status lain.`
                    : query.trim()
                      ? `Tidak ada pelanggan yang cocok dengan "${query.trim()}".`
                      : 'Belum ada pelanggan pada status ini.'
                }
                actionLabel={
                  matchesInAllCount > 0
                    ? 'Cari di Semua Pelanggan'
                    : query.trim()
                      ? 'Reset Pencarian'
                      : undefined
                }
                onAction={
                  matchesInAllCount > 0
                    ? () => setFilter('semua')
                    : query.trim()
                      ? () => setQuery('')
                      : undefined
                }
              />
            ) : (
              <div className="flex flex-col gap-4">
                {showBelumLunasSection ? (
                  <section className="flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <h2
                        className="tabular m-0 text-xs font-semibold tracking-tight"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {`Belum Lunas (${filtered.belumLunas.length})`}
                      </h2>

                      {filtered.belumLunas.length >= 2 ? (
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
                      ) : null}
                    </div>

                    <ClayCard padding="none" className="overflow-hidden">
                      {filtered.belumLunas.map((item, idx) => (
                        <PelangganRow
                          key={item.idPelanggan}
                          pelanggan={item}
                          latestNote={item.lastNote}
                          selectionMode={selectionMode}
                          selected={selectedIds.has(item.idPelanggan)}
                          hasDivider={idx > 0}
                          hideStatusLabel
                          onSelect={handleRowSelect}
                          onLongPress={handleRowLongPress}
                        />
                      ))}
                    </ClayCard>
                  </section>
                ) : null}

                {showBelumAdaKasbonSection ? (
                  <section className="flex flex-col gap-2.5">
                    <h2
                      className="tabular m-0 text-xs font-semibold tracking-tight"
                      style={{ color: 'var(--text-primary)' }}
                    >
                      {`Belum Ada Kasbon (${filtered.belumAdaKasbon.length})`}
                    </h2>

                    <ClayCard padding="none" className="overflow-hidden">
                      {filtered.belumAdaKasbon.map((item, idx) => (
                        <PelangganRow
                          key={item.idPelanggan}
                          pelanggan={item}
                          latestNote={item.lastNote}
                          selectionMode={selectionMode}
                          selected={selectedIds.has(item.idPelanggan)}
                          hasDivider={idx > 0}
                          onSelect={handleRowSelect}
                          onLongPress={handleRowLongPress}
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
                            className="tabular m-0 text-xs font-semibold tracking-tight"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {`Lunas (${filtered.lunas.length})`}
                          </h2>

                          {filter === 'semua' && !query.trim() && filtered.belumLunas.length > 0 ? (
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
                              latestNote={item.lastNote}
                              selectionMode={selectionMode}
                              selected={selectedIds.has(item.idPelanggan)}
                              hasDivider={idx > 0}
                              onSelect={handleRowSelect}
                              onLongPress={handleRowLongPress}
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
