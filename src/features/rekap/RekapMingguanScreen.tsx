import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Minus,
  Share2,
  X,
} from 'lucide-react';
import { AppShell, TopBar } from '../../components/layout';
import {
  AvatarSquircle,
  Badge,
  BottomSheet,
  ClayButton,
  ClayCard,
  EmptyState,
  IconButton,
  KasboninMascot,
  pickAvatarTone,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { triggerHaptic, useToast } from '../../hooks';
import {
  buatTeksRekapMingguan,
  hitungRekapMingguan,
  salinTeksRekap,
  unduhPdfRekap,
} from '../../services/rekapMingguan';
import { formatRupiah, splitRupiah } from '../../services/saldo';
import type { WarungSession } from '../../types/domain';
import { WeeklyBarChart } from './WeeklyBarChart';

export interface RekapMingguanScreenProps {
  session: WarungSession;
  bottomNav?: ReactNode;
  onSelectPelanggan: (idPelanggan: string) => void;
}

const INITIAL_ACTIVITY_LIMIT = 8;

function formatDeltaPekanLalu(current: number, previous: number): string {
  const diff = current - previous;
  if (diff === 0) return 'Sama';
  return `${diff > 0 ? '+' : '-'}${formatRupiah(Math.abs(diff))}`;
}

export function RekapMingguanScreen({
  session,
  bottomNav,
  onSelectPelanggan,
}: RekapMingguanScreenProps) {
  const { showToast } = useToast();

  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [filteredDayKey, setFilteredDayKey] = useState<string | null>(null);
  const [showAllActivities, setShowAllActivities] = useState(false);
  const [shareSheetOpen, setShareSheetOpen] = useState(false);
  const [isSavingPdf, setIsSavingPdf] = useState(false);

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

  const rekap = useMemo(
    () => hitungRekapMingguan(transaksiList, pelangganList, { weekOffset }),
    [transaksiList, pelangganList, weekOffset],
  );

  // Reset pilihan & filter hanya ketika rentang pekan berubah (bukan saat useLiveQuery refresh)
  useEffect(() => {
    setShowAllActivities(false);
    setFilteredDayKey(null);
    setSelectedDayKey(null);
  }, [rekap.range.startDateKey]);

  const activeDayKey = useMemo(() => {
    if (selectedDayKey && rekap.days.some((day) => day.dateKey === selectedDayKey)) {
      return selectedDayKey;
    }
    const todaySlot = rekap.days.find((day) => day.isToday);
    if (todaySlot && todaySlot.jumlahTransaksi > 0) {
      return todaySlot.dateKey;
    }
    const lastActiveSlot = [...rekap.days]
      .reverse()
      .find((day) => day.jumlahTransaksi > 0);
    if (lastActiveSlot) {
      return lastActiveSlot.dateKey;
    }
    return todaySlot?.dateKey ?? rekap.days[0]?.dateKey ?? null;
  }, [rekap.days, selectedDayKey]);

  const filteredDay = useMemo(
    () => (filteredDayKey ? rekap.days.find((day) => day.dateKey === filteredDayKey) ?? null : null),
    [rekap.days, filteredDayKey],
  );

  const matchingActivities = useMemo(() => {
    if (!filteredDayKey) return rekap.aktivitas;
    return rekap.aktivitas.filter((item) => item.dateKey === filteredDayKey);
  }, [rekap.aktivitas, filteredDayKey]);

  const visibleActivities = showAllActivities
    ? matchingActivities
    : matchingActivities.slice(0, INITIAL_ACTIVITY_LIMIT);

  const rasioTertagih = useMemo(() => {
    if (rekap.totalUtang <= 0) return null;
    return Math.round((rekap.totalBayar / rekap.totalUtang) * 100);
  }, [rekap.totalUtang, rekap.totalBayar]);

  const hasPrevWeekComparison = rekap.prevTotalUtang > 0 || rekap.prevTotalBayar > 0;
  const totalUtangParts = splitRupiah(rekap.totalUtang);
  const totalBayarParts = splitRupiah(rekap.totalBayar);

  const handleSelectChartDay = (dateKey: string) => {
    triggerHaptic(8);
    setSelectedDayKey(dateKey);
    setFilteredDayKey((prev) => (prev === dateKey ? null : dateKey));
    setShowAllActivities(false);
  };

  const handleCopySummary = async () => {
    if (rekap.jumlahTransaksi === 0) return;
    const text = buatTeksRekapMingguan(session.namaWarung, rekap);
    const ok = await salinTeksRekap(text);
    setShareSheetOpen(false);
    if (ok) {
      showToast({
        message: 'Ringkasan mingguan berhasil disalin',
        tone: 'success',
      });
    } else {
      showToast({
        message: 'Gagal menyalin ringkasan. Periksa izin clipboard.',
        tone: 'danger',
      });
    }
  };

  const handleSavePdf = async () => {
    if (rekap.jumlahTransaksi === 0 || isSavingPdf) return;
    setIsSavingPdf(true);
    try {
      const ok = await unduhPdfRekap(session.namaWarung, rekap);
      setShareSheetOpen(false);
      if (ok) {
        showToast({
          message: 'Rekap PDF berhasil disimpan',
          tone: 'success',
        });
      } else {
        showToast({
          message: 'Gagal membuat PDF rekap mingguan.',
          tone: 'danger',
        });
      }
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menyimpan PDF rekap.',
        tone: 'danger',
      });
    } finally {
      setIsSavingPdf(false);
    }
  };

  return (
    <AppShell
      topBar={
        <TopBar
          title="Rekap Mingguan"
          subtitle={session.namaWarung}
          rightAction={
            rekap.jumlahTransaksi > 0 ? (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setShareSheetOpen(true);
                }}
                aria-label="Bagikan rekap mingguan"
                className="clay-press inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 min-h-[38px] text-xs font-bold cursor-pointer border-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Bagikan</span>
              </button>
            ) : null
          }
        />
      }
      floatingNav
      bottomBar={bottomNav}
      overlay={
        <BottomSheet
          open={shareSheetOpen}
          onClose={() => setShareSheetOpen(false)}
          title="Bagikan Rekap Mingguan"
        >
          <div className="flex flex-col gap-2.5 pb-1">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="clay-press w-full p-3.5 rounded-[14px] flex items-center gap-3 text-left cursor-pointer"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                <Copy className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold">Salin Ringkasan Teks</div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Siap tempel ke WhatsApp
                </div>
              </div>
            </button>

            <button
              type="button"
              disabled={isSavingPdf}
              onClick={() => void handleSavePdf()}
              className="clay-press w-full p-3.5 rounded-[14px] flex items-center gap-3 text-left cursor-pointer disabled:opacity-60"
              style={{
                background: 'var(--bg-subtle)',
                border: '1px solid var(--border)',
                color: 'var(--text-primary)',
              }}
            >
              <span
                className="w-9 h-9 rounded-[10px] inline-flex items-center justify-center shrink-0"
                style={{
                  background: 'var(--primary-tint)',
                  color: 'var(--primary)',
                }}
              >
                <Download className="w-4 h-4" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold">
                  {isSavingPdf ? 'Menyiapkan PDF...' : 'Unduh PDF'}
                </div>
                <div className="text-xs" style={{ color: 'var(--text-secondary)' }}>
                  Simpan laporan mingguan rapi
                </div>
              </div>
            </button>
          </div>
        </BottomSheet>
      }
      contentClassName="gap-4 pb-6"
    >
      {/* Pemilih Pekan */}
      <ClayCard padding="sm" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <IconButton
            aria-label="Minggu sebelumnya"
            onClick={() => setWeekOffset((prev) => prev - 1)}
          >
            <ChevronLeft className="w-5 h-5" />
          </IconButton>

          <div className="min-w-0 flex-1 text-center">
            <div
              className="text-sm font-extrabold tracking-tight truncate"
              style={{ color: 'var(--text-primary)' }}
            >
              {rekap.range.labelUtama}
            </div>
            <div
              className="text-xs font-semibold tabular mt-0.5 truncate"
              style={{ color: 'var(--text-secondary)' }}
            >
              {rekap.range.labelRentang}
            </div>
          </div>

          <IconButton
            aria-label="Minggu berikutnya"
            disabled={rekap.range.isCurrentWeek}
            onClick={() => setWeekOffset((prev) => Math.min(0, prev + 1))}
          >
            <ChevronRight className="w-5 h-5" />
          </IconButton>
        </div>

        {weekOffset < 0 && rekap.jumlahTransaksi > 0 ? (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setWeekOffset(0)}
              className="clay-press rounded-full px-3.5 py-1.5 min-h-[36px] text-xs font-bold cursor-pointer"
              style={{
                background: 'var(--primary-tint)',
                color: 'var(--primary)',
                border: '1px solid var(--border-input)',
              }}
            >
              Kembali ke Minggu Ini
            </button>
          </div>
        ) : null}
      </ClayCard>

      {rekap.jumlahTransaksi === 0 ? (
        <EmptyState
          icon={<KasboninMascot mood="default" size="md" />}
          title={
            weekOffset === 0
              ? 'Belum ada transaksi minggu ini'
              : weekOffset === -1
                ? 'Belum ada transaksi minggu lalu'
                : 'Tidak ada transaksi di minggu ini'
          }
          description="Catat kasbon atau pembayaran untuk melihat ringkasan."
          actionLabel={weekOffset < 0 ? 'Kembali ke Minggu Ini' : 'Lihat Minggu Lalu'}
          onAction={() => setWeekOffset((prev) => (prev < 0 ? 0 : -1))}
        />
      ) : (
        <>
          {/* 2 Kartu Ringkasan Mingguan (selaras Beranda) */}
          <div className="grid grid-cols-2 gap-3">
            <ClayCard padding="sm" className="flex flex-col gap-1">
              <div
                className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap"
                style={{ color: 'var(--debt)' }}
              >
                <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                <span>Kasbon Baru</span>
              </div>
              <div className="flex items-baseline gap-1 tabular truncate" style={{ color: 'var(--text-primary)' }}>
                <span className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  {totalUtangParts.prefix}
                </span>
                <span className="text-[22px] font-extrabold tracking-tight leading-none truncate">
                  {totalUtangParts.angka}
                </span>
              </div>
              <div
                className="text-xs font-normal tabular truncate"
                style={{ color: 'var(--text-secondary)' }}
              >
                {`${rekap.jumlahKasbon} catatan`}
              </div>
            </ClayCard>

            <ClayCard padding="sm" className="flex flex-col gap-1">
              <div
                className="flex items-center gap-1.5 text-xs font-bold whitespace-nowrap"
                style={{ color: 'var(--paid)' }}
              >
                <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                <span>Uang Masuk</span>
              </div>
              <div className="flex items-baseline gap-1 tabular truncate" style={{ color: 'var(--text-primary)' }}>
                <span className="text-xs font-bold" style={{ color: 'var(--text-muted)' }}>
                  {totalBayarParts.prefix}
                </span>
                <span className="text-[22px] font-extrabold tracking-tight leading-none truncate">
                  {totalBayarParts.angka}
                </span>
              </div>
              <div
                className="text-xs font-normal tabular truncate"
                style={{ color: 'var(--text-secondary)' }}
              >
                {`${rekap.jumlahBayar} pembayaran`}
              </div>
            </ClayCard>
          </div>

          {/* Insight Arus Kas & Perbandingan Pekan Lalu */}
          <ClayCard padding="sm" className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-8 h-8 rounded-[10px] inline-flex items-center justify-center shrink-0"
                  style={
                    rekap.statusArusKas === 'surplus'
                      ? {
                          background: 'var(--paid-tint)',
                          color: 'var(--paid)',
                          border: '1px solid var(--paid-border)',
                        }
                      : rekap.statusArusKas === 'defisit'
                        ? {
                            background: 'var(--debt-tint)',
                            color: 'var(--debt)',
                            border: '1px solid var(--debt-border)',
                          }
                        : {
                            background: 'var(--bg-subtle)',
                            color: 'var(--primary)',
                            border: '1px solid var(--border-input)',
                          }
                  }
                >
                  {rekap.statusArusKas === 'surplus' ? (
                    <ArrowDownLeft className="w-4 h-4" />
                  ) : rekap.statusArusKas === 'defisit' ? (
                    <ArrowUpRight className="w-4 h-4" />
                  ) : (
                    <Minus className="w-4 h-4" />
                  )}
                </span>

                <div className="min-w-0">
                  <div
                    className="text-xs font-extrabold truncate"
                    style={{
                      color:
                        rekap.statusArusKas === 'surplus'
                          ? 'var(--paid)'
                          : rekap.statusArusKas === 'defisit'
                            ? 'var(--debt)'
                            : 'var(--text-primary)',
                    }}
                  >
                    {rekap.statusArusKas === 'surplus'
                      ? 'Arus kas surplus'
                      : rekap.statusArusKas === 'defisit'
                        ? 'Kasbon baru lebih tinggi'
                        : 'Arus kas seimbang'}
                  </div>
                  <div
                    className="text-xs font-semibold tabular truncate"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    {rekap.statusArusKas === 'surplus'
                      ? `Selisih masuk +${formatRupiah(rekap.selisihMasuk)}`
                      : rekap.statusArusKas === 'defisit'
                        ? `Belum tertagih ${formatRupiah(Math.abs(rekap.selisihMasuk))}`
                        : 'Kasbon baru & uang masuk sama besar'}
                  </div>
                </div>
              </div>

              {rasioTertagih !== null ? (
                <Badge
                  variant={rasioTertagih >= 100 ? 'lunas' : 'neutral'}
                  icon={null}
                  label={`Tertagih ${rasioTertagih}%`}
                />
              ) : null}
            </div>

            {hasPrevWeekComparison ? (
              <div
                className="pt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular"
                style={{
                  borderTop: '1px solid var(--border-input)',
                  color: 'var(--text-secondary)',
                }}
              >
                <span className="font-semibold">Vs minggu lalu:</span>
                <span>
                  {`Kasbon `}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {formatDeltaPekanLalu(rekap.totalUtang, rekap.prevTotalUtang)}
                  </strong>
                </span>
                <span>
                  {`Masuk `}
                  <strong style={{ color: 'var(--text-primary)' }}>
                    {formatDeltaPekanLalu(rekap.totalBayar, rekap.prevTotalBayar)}
                  </strong>
                </span>
              </div>
            ) : null}
          </ClayCard>

          {/* Grafik Batang 7 Hari */}
          <ClayCard padding="md">
            <WeeklyBarChart
              days={rekap.days}
              maxNominal={rekap.maxNominalHarian}
              selectedDayKey={activeDayKey}
              filteredDayKey={filteredDayKey}
              onSelectDay={handleSelectChartDay}
            />
          </ClayCard>

          {/* Daftar Aktivitas Minggu Ini */}
          <section aria-label="Aktivitas minggu ini" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2
                className="m-0 text-sm font-extrabold tracking-tight truncate"
                style={{ color: 'var(--text-primary)' }}
              >
                {filteredDay
                  ? `Aktivitas · ${filteredDay.labelHari}, ${filteredDay.labelTanggal}`
                  : 'Aktivitas Minggu Ini'}
              </h2>

              {filteredDay ? (
                <button
                  type="button"
                  onClick={() => setFilteredDayKey(null)}
                  className="clay-press inline-flex items-center gap-1 rounded-full px-3 py-1.5 min-h-[36px] text-xs font-bold cursor-pointer shrink-0"
                  style={{
                    background: 'var(--primary-tint)',
                    color: 'var(--primary)',
                    border: '1px solid var(--border-input)',
                  }}
                >
                  <span>Semua Hari</span>
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : (
                <Badge variant="neutral" label={`${rekap.jumlahTransaksi} catatan`} />
              )}
            </div>

            {matchingActivities.length === 0 ? (
              <ClayCard padding="md" className="flex flex-col items-center text-center gap-2.5">
                <p className="m-0 text-xs font-medium" style={{ color: 'var(--text-secondary)' }}>
                  {`Tidak ada aktivitas pada ${filteredDay?.labelHariLengkap ?? 'hari ini'}.`}
                </p>
                <ClayButton
                  variant="secondary"
                  size="sm"
                  onClick={() => setFilteredDayKey(null)}
                >
                  Tampilkan semua minggu ini
                </ClayButton>
              </ClayCard>
            ) : (
              <ClayCard padding="none" className="overflow-hidden">
                {visibleActivities.map((item, index) => {
                  const isBayar = item.transaksi.tipe === 'bayar';
                  const noteText =
                    item.transaksi.catatanBarang.trim() ||
                    (isBayar ? 'Pembayaran / cicilan' : 'Catatan kasbon');

                  const rowContent = (
                    <>
                      <AvatarSquircle
                        name={item.namaPelanggan}
                        tone={pickAvatarTone(item.transaksi.idPelanggan)}
                        size="sm"
                      />

                      <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-sm font-semibold truncate flex-1 min-w-0"
                            style={{ color: 'var(--text-primary)' }}
                          >
                            {item.namaPelanggan}
                          </span>
                          <span
                            className="text-xs font-normal tabular whitespace-nowrap shrink-0"
                            style={{ color: 'var(--text-muted)' }}
                          >
                            {item.labelTanggal}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2">
                          <span
                            className="text-xs font-normal truncate flex-1 min-w-0"
                            style={{ color: 'var(--text-secondary)' }}
                          >
                            {noteText}
                          </span>
                          <span
                            className="inline-flex items-center gap-0.5 text-sm font-bold tabular whitespace-nowrap shrink-0"
                            style={{ color: isBayar ? 'var(--paid)' : 'var(--debt)' }}
                          >
                            {isBayar ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>
                              {isBayar
                                ? formatRupiah(item.transaksi.nominal)
                                : `+${formatRupiah(item.transaksi.nominal)}`}
                            </span>
                          </span>
                        </div>
                      </div>
                    </>
                  );

                  const rowDividerStyle = {
                    borderTop: index > 0 ? '1px solid var(--border-input)' : 'none',
                  };

                  if (item.pelangganAda) {
                    return (
                      <button
                        key={item.transaksi.idTransaksi}
                        type="button"
                        onClick={() => onSelectPelanggan(item.transaksi.idPelanggan)}
                        className="clay-press w-full px-3.5 py-3 flex items-center gap-3 text-left cursor-pointer bg-transparent hover:bg-[var(--bg-subtle)] transition select-none"
                        style={rowDividerStyle}
                      >
                        {rowContent}
                      </button>
                    );
                  }

                  return (
                    <div
                      key={item.transaksi.idTransaksi}
                      className="w-full px-3.5 py-3 flex items-center gap-3 opacity-80"
                      style={rowDividerStyle}
                    >
                      {rowContent}
                    </div>
                  );
                })}
              </ClayCard>
            )}

            {matchingActivities.length > INITIAL_ACTIVITY_LIMIT ? (
              <ClayButton
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => setShowAllActivities((prev) => !prev)}
              >
                {showAllActivities
                  ? 'Tampilkan lebih sedikit'
                  : `Tampilkan semua (${matchingActivities.length})`}
              </ClayButton>
            ) : null}
          </section>
        </>
      )}
    </AppShell>
  );
}
