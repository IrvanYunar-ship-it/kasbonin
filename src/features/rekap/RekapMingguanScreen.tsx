import { useEffect, useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Scale,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import { AppShell, FixedBottomBar, TopBar } from '../../components/layout';
import {
  AvatarSquircle,
  Badge,
  ClayButton,
  ClayCard,
  EmptyState,
  IconButton,
  pickAvatarTone,
} from '../../components/ui';
import { localDb } from '../../db/localDb';
import { useToast } from '../../hooks';
import {
  buatTeksRekapMingguan,
  hitungRekapMingguan,
  salinTeksRekap,
  unduhGambarRekap,
} from '../../services/rekapMingguan';
import { formatRupiah } from '../../services/saldo';
import type { WarungSession } from '../../types/domain';
import { WeeklyBarChart } from './WeeklyBarChart';

export interface RekapMingguanScreenProps {
  session: WarungSession;
  onBack: () => void;
  onSelectPelanggan: (idPelanggan: string) => void;
}

const INITIAL_ACTIVITY_LIMIT = 8;

export function RekapMingguanScreen({
  session,
  onBack,
  onSelectPelanggan,
}: RekapMingguanScreenProps) {
  const { showToast } = useToast();

  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDayKey, setSelectedDayKey] = useState<string | null>(null);
  const [showAllActivities, setShowAllActivities] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isSavingImage, setIsSavingImage] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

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

  // Pilih hari default yang paling relevan setiap kali pekan berubah
  useEffect(() => {
    setShowAllActivities(false);
    const todaySlot = rekap.days.find((day) => day.isToday);
    if (todaySlot && todaySlot.jumlahTransaksi > 0) {
      setSelectedDayKey(todaySlot.dateKey);
      return;
    }
    const lastActiveSlot = [...rekap.days]
      .reverse()
      .find((day) => day.jumlahTransaksi > 0);
    if (lastActiveSlot) {
      setSelectedDayKey(lastActiveSlot.dateKey);
      return;
    }
    setSelectedDayKey(todaySlot?.dateKey ?? rekap.days[0]?.dateKey ?? null);
  }, [rekap.range.startDateKey, rekap.days]);

  const activeDayKey = useMemo(() => {
    if (selectedDayKey && rekap.days.some((day) => day.dateKey === selectedDayKey)) {
      return selectedDayKey;
    }
    return rekap.days[0]?.dateKey ?? null;
  }, [rekap.days, selectedDayKey]);

  const visibleActivities = showAllActivities
    ? rekap.aktivitas
    : rekap.aktivitas.slice(0, INITIAL_ACTIVITY_LIMIT);

  const handleCopySummary = async () => {
    if (rekap.jumlahTransaksi === 0) return;
    const text = buatTeksRekapMingguan(session.namaWarung, rekap);
    const ok = await salinTeksRekap(text);
    if (ok) {
      setCopied(true);
      if (copyTimerRef.current !== null) {
        clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = setTimeout(() => setCopied(false), 2000);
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

  const handleSaveImage = async () => {
    if (rekap.jumlahTransaksi === 0 || isSavingImage) return;
    setIsSavingImage(true);
    try {
      const ok = await unduhGambarRekap(session.namaWarung, rekap);
      if (ok) {
        showToast({
          message: 'Gambar rekap PNG berhasil disimpan',
          tone: 'success',
        });
      } else {
        showToast({
          message: 'Gagal membuat gambar rekap mingguan.',
          tone: 'danger',
        });
      }
    } catch (error) {
      showToast({
        message: error instanceof Error ? error.message : 'Gagal menyimpan gambar rekap.',
        tone: 'danger',
      });
    } finally {
      setIsSavingImage(false);
    }
  };

  const hasPrevWeekData = rekap.prevTotalUtang > 0 || rekap.prevTotalBayar > 0;

  return (
    <AppShell
      topBar={
        <TopBar
          title="Rekap Mingguan"
          subtitle={session.namaWarung}
          leftAction={
            <IconButton aria-label="Kembali" onClick={onBack}>
              <ArrowLeft className="w-4 h-4" />
            </IconButton>
          }
          rightAction={
            rekap.jumlahTransaksi > 0 ? (
              <button
                type="button"
                onClick={handleCopySummary}
                aria-label="Salin ringkasan mingguan"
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
            ) : null
          }
        />
      }
      bottomBar={
        rekap.jumlahTransaksi > 0 ? (
          <FixedBottomBar>
            <ClayButton
              variant="primary"
              size="lg"
              fullWidth
              loading={isSavingImage}
              leftIcon={<Download className="w-4 h-4" />}
              onClick={handleSaveImage}
            >
              Simpan Gambar
            </ClayButton>
          </FixedBottomBar>
        ) : null
      }
      contentClassName="gap-4 pb-6"
    >
      {/* Pemilih Pekan */}
      <ClayCard padding="sm" className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <IconButton
            aria-label="Pekan sebelumnya"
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
            aria-label="Pekan berikutnya"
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
              className="clay-press rounded-full px-3 py-1 text-[11px] font-bold cursor-pointer"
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
          icon={<BarChart3 className="w-7 h-7" />}
          title={
            weekOffset === 0
              ? 'Belum ada transaksi minggu ini'
              : weekOffset === -1
                ? 'Belum ada transaksi minggu lalu'
                : 'Tidak ada transaksi di pekan ini'
          }
          description="Catatan kasbon dan pembayaran pada rentang tanggal ini akan muncul otomatis di sini."
          actionLabel={weekOffset < 0 ? 'Kembali ke Minggu Ini' : 'Lihat Minggu Lalu'}
          onAction={() => setWeekOffset((prev) => (prev < 0 ? 0 : -1))}
        />
      ) : (
        <>
          {/* 2 Kartu Ringkasan Mingguan */}
          <div className="grid grid-cols-2 gap-3">
            <ClayCard padding="sm" className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className="text-[11px] font-bold uppercase tracking-wide"
                  style={{ color: 'var(--debt)' }}
                >
                  Kasbon Baru
                </span>
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-[8px] inline-flex items-center justify-center shrink-0"
                  style={{
                    background: 'var(--debt-tint)',
                    color: 'var(--debt)',
                    border: '1px solid var(--debt-border)',
                  }}
                >
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </span>
              </div>
              <div
                className="text-base font-extrabold tabular tracking-tight truncate"
                style={{ color: 'var(--debt)' }}
              >
                {formatRupiah(rekap.totalUtang)}
              </div>
              <div
                className="text-[11px] font-medium tabular"
                style={{ color: 'var(--text-secondary)' }}
              >
                {`${rekap.jumlahKasbon} catatan`}
              </div>
            </ClayCard>

            <ClayCard padding="sm" className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-1.5">
                <span
                  className="text-[11px] font-bold uppercase tracking-wide"
                  style={{ color: 'var(--paid)' }}
                >
                  Uang Masuk
                </span>
                <span
                  aria-hidden="true"
                  className="w-6 h-6 rounded-[8px] inline-flex items-center justify-center shrink-0"
                  style={{
                    background: 'var(--paid-tint)',
                    color: 'var(--paid)',
                    border: '1px solid var(--paid-border)',
                  }}
                >
                  <ArrowDownLeft className="w-3.5 h-3.5" />
                </span>
              </div>
              <div
                className="text-base font-extrabold tabular tracking-tight truncate"
                style={{ color: 'var(--paid)' }}
              >
                {formatRupiah(rekap.totalBayar)}
              </div>
              <div
                className="text-[11px] font-medium tabular"
                style={{ color: 'var(--text-secondary)' }}
              >
                {`${rekap.jumlahBayar} pembayaran`}
              </div>
            </ClayCard>
          </div>

          {/* Kartu Insight Arus Kas */}
          <ClayCard padding="sm" className="flex flex-col gap-2">
            <div className="flex items-start gap-3">
              <span
                aria-hidden="true"
                className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
                style={
                  rekap.statusArusKas === 'defisit'
                    ? {
                        background: 'var(--debt-tint)',
                        color: 'var(--debt)',
                        border: '1px solid var(--debt-border)',
                      }
                    : {
                        background: 'var(--paid-tint)',
                        color: 'var(--paid)',
                        border: '1px solid var(--paid-border)',
                      }
                }
              >
                {rekap.statusArusKas === 'surplus' ? (
                  <TrendingUp className="w-4 h-4" />
                ) : rekap.statusArusKas === 'defisit' ? (
                  <TrendingDown className="w-4 h-4" />
                ) : (
                  <Scale className="w-4 h-4" />
                )}
              </span>

              <div className="min-w-0 flex-1">
                <div
                  className="text-xs font-extrabold"
                  style={{
                    color:
                      rekap.statusArusKas === 'defisit'
                        ? 'var(--debt)'
                        : 'var(--paid)',
                  }}
                >
                  {rekap.statusArusKas === 'surplus'
                    ? 'Uang masuk lebih besar'
                    : rekap.statusArusKas === 'defisit'
                      ? 'Kasbon baru lebih besar'
                      : 'Arus kas seimbang'}
                </div>
                <p
                  className="m-0 text-xs leading-snug mt-0.5 tabular"
                  style={{ color: 'var(--text-secondary)' }}
                >
                  {rekap.statusArusKas === 'surplus'
                    ? `Lebih banyak ${formatRupiah(rekap.selisihMasuk)} dari kasbon baru pekan ini.`
                    : rekap.statusArusKas === 'defisit'
                      ? `Selisih ${formatRupiah(Math.abs(rekap.selisihMasuk))} belum tertutupi pekan ini.`
                      : 'Total kasbon baru dan uang masuk pekan ini sama besar.'}
                </p>
              </div>
            </div>

            {hasPrevWeekData ? (
              <div
                className="pt-2 text-[11px] font-medium tabular"
                style={{
                  color: 'var(--text-secondary)',
                  borderTop: '1px solid var(--border-input)',
                }}
              >
                {`Pekan sebelumnya: Kasbon ${formatRupiah(rekap.prevTotalUtang)} · Masuk ${formatRupiah(rekap.prevTotalBayar)}`}
              </div>
            ) : null}
          </ClayCard>

          {/* Grafik Batang 7 Hari */}
          <ClayCard padding="md">
            <WeeklyBarChart
              days={rekap.days}
              maxNominal={rekap.maxNominalHarian}
              selectedDayKey={activeDayKey}
              onSelectDay={setSelectedDayKey}
            />
          </ClayCard>

          {/* Daftar Aktivitas Pekan Ini */}
          <section aria-label="Aktivitas pekan ini" className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <h2
                className="m-0 text-sm font-extrabold tracking-tight"
                style={{ color: 'var(--text-primary)' }}
              >
                Aktivitas Pekan Ini
              </h2>
              <Badge variant="neutral" label={`${rekap.jumlahTransaksi} catatan`} />
            </div>

            <ClayCard padding="none" className="overflow-hidden">
              {visibleActivities.map((item, index) => {
                const isBayar = item.transaksi.tipe === 'bayar';
                const rowContent = (
                  <>
                    <AvatarSquircle
                      name={item.namaPelanggan}
                      tone={pickAvatarTone(item.transaksi.idPelanggan)}
                      size="sm"
                    />

                    <div className="min-w-0 flex-1">
                      <div
                        className="text-sm font-extrabold truncate"
                        style={{ color: 'var(--text-primary)' }}
                      >
                        {item.namaPelanggan}
                      </div>
                      <div
                        className="text-xs truncate mt-0.5"
                        style={{ color: 'var(--text-secondary)' }}
                      >
                        {item.transaksi.catatanBarang ||
                          (isBayar ? 'Pembayaran / cicilan' : 'Catatan kasbon')}
                      </div>
                    </div>

                    <div className="shrink-0 text-right flex flex-col items-end gap-0.5">
                      <span
                        className="inline-flex items-center gap-0.5 text-sm font-extrabold tabular whitespace-nowrap"
                        style={{ color: isBayar ? 'var(--paid)' : 'var(--debt)' }}
                      >
                        {isBayar ? (
                          <ArrowDownLeft className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ArrowUpRight className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>
                          {`${isBayar ? '-' : '+'}${formatRupiah(item.transaksi.nominal)}`}
                        </span>
                      </span>
                      <span
                        className="text-[11px] font-medium tabular"
                        style={{ color: 'var(--text-muted)' }}
                      >
                        {item.labelTanggal}
                      </span>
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

            {rekap.aktivitas.length > INITIAL_ACTIVITY_LIMIT ? (
              <ClayButton
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => setShowAllActivities((prev) => !prev)}
              >
                {showAllActivities
                  ? 'Tampilkan lebih sedikit'
                  : `Tampilkan semua (${rekap.aktivitas.length})`}
              </ClayButton>
            ) : null}
          </section>
        </>
      )}
    </AppShell>
  );
}
