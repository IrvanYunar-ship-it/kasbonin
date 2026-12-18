import { useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import { ClayButton, ClayCard, ClayInput, Modal } from '../../components/ui';
import { isValidNomorWa, normalisasiNomorWa } from '../../services/saldo';
import type {
  AdminPurgeProofsRequest,
  AdminStorageOverview,
  AdminStoragePatchRequest,
  AdminWarungSummary,
} from '../../types/api';
import { formatStorageBytes, formatUsagePercent } from './adminApi';

export interface AdminStorageTabProps {
  overview: AdminStorageOverview | null;
  isLoading: boolean;
  onSaveConfig: (payload: AdminStoragePatchRequest) => Promise<void>;
}

export function AdminStorageTab({
  overview,
  isLoading,
  onSaveConfig,
}: AdminStorageTabProps) {
  const [allowSelfRegister, setAllowSelfRegister] = useState(true);
  const [maxPendingAccounts, setMaxPendingAccounts] = useState('15');
  const [adminWhatsapp, setAdminWhatsapp] = useState('');

  const [maxWarungAccounts, setMaxWarungAccounts] = useState('25');
  const [maxPelangganPerWarung, setMaxPelangganPerWarung] = useState('200');
  const [maxTransaksiPerWarung, setMaxTransaksiPerWarung] = useState('1500');
  const [maxBuktiBayarPerWarung, setMaxBuktiBayarPerWarung] = useState('100');
  const [maxStorageMbPerWarung, setMaxStorageMbPerWarung] = useState('15');
  const [warningThresholdPercent, setWarningThresholdPercent] = useState('80');

  const [regError, setRegError] = useState<string | null>(null);
  const [quotaError, setQuotaError] = useState<string | null>(null);
  const [isSavingReg, setIsSavingReg] = useState(false);
  const [isSavingQuota, setIsSavingQuota] = useState(false);

  useEffect(() => {
    if (!overview) return;
    const cfg = overview.config;
    setAllowSelfRegister(cfg.allowSelfRegister);
    setMaxPendingAccounts(String(cfg.maxPendingAccounts));
    setAdminWhatsapp(cfg.adminWhatsapp ?? '');
    setMaxWarungAccounts(String(cfg.maxWarungAccounts));
    setMaxPelangganPerWarung(String(cfg.maxPelangganPerWarung));
    setMaxTransaksiPerWarung(String(cfg.maxTransaksiPerWarung));
    setMaxBuktiBayarPerWarung(String(cfg.maxBuktiBayarPerWarung));
    setMaxStorageMbPerWarung(
      String(Math.round((cfg.maxStorageBytesPerWarung / (1024 * 1024)) * 10) / 10),
    );
    setWarningThresholdPercent(String(cfg.warningThresholdPercent));
  }, [overview]);

  if (isLoading && !overview) {
    return (
      <div className="space-y-4">
        <div className="clay-skeleton h-44 rounded-[14px]" />
        <div className="clay-skeleton h-40 rounded-[14px]" />
        <div className="clay-skeleton h-52 rounded-[14px]" />
      </div>
    );
  }

  if (!overview) {
    return (
      <ClayCard padding="md" className="text-center">
        <p className="m-0 text-xs font-semibold" style={{ color: 'var(--text-secondary)' }}>
          Data penyimpanan belum tersedia. Tekan tombol muat ulang di kanan atas.
        </p>
      </ClayCard>
    );
  }

  const statusColor =
    overview.status === 'critical'
      ? 'var(--debt)'
      : overview.status === 'warning'
        ? 'var(--warn)'
        : 'var(--paid)';

  const statusLabel =
    overview.status === 'critical'
      ? 'Kritis'
      : overview.status === 'warning'
        ? 'Peringatan'
        : 'Normal';

  const globalBarWidth = Math.min(
    100,
    Math.max(overview.totalEstimatedBytes > 0 ? 2 : 0, overview.usagePercent),
  );

  const handleSaveRegAndWa = async (e: FormEvent) => {
    e.preventDefault();
    if (isSavingReg) return;

    const pendingLimit = Number.parseInt(maxPendingAccounts, 10);
    if (!Number.isFinite(pendingLimit) || pendingLimit < 1 || pendingLimit > 500) {
      setRegError('Maks. antrean menunggu harus antara 1 sampai 500.');
      return;
    }

    const trimmedWa = adminWhatsapp.trim();
    if (trimmedWa && !isValidNomorWa(trimmedWa)) {
      setRegError('Format nomor WhatsApp Admin tidak valid (9–15 digit, contoh: 081234567890).');
      return;
    }

    setRegError(null);
    setIsSavingReg(true);
    try {
      await onSaveConfig({
        allowSelfRegister,
        maxPendingAccounts: pendingLimit,
        adminWhatsapp: trimmedWa ? normalisasiNomorWa(trimmedWa) : '',
      });
    } catch (err) {
      setRegError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan pendaftaran.');
    } finally {
      setIsSavingReg(false);
    }
  };

  const handleSaveQuota = async (e: FormEvent) => {
    e.preventDefault();
    if (isSavingQuota) return;

    const maxW = Number.parseInt(maxWarungAccounts, 10);
    const maxP = Number.parseInt(maxPelangganPerWarung, 10);
    const maxT = Number.parseInt(maxTransaksiPerWarung, 10);
    const maxB = Number.parseInt(maxBuktiBayarPerWarung, 10);
    const maxStorageMb = Number.parseFloat(maxStorageMbPerWarung);
    const warnPct = Number.parseInt(warningThresholdPercent, 10);

    if (!Number.isFinite(maxW) || maxW < 1) {
      setQuotaError('Maks. akun warung harus angka ≥ 1.');
      return;
    }
    if (!Number.isFinite(maxP) || maxP < 1) {
      setQuotaError('Maks. pelanggan per warung harus angka ≥ 1.');
      return;
    }
    if (!Number.isFinite(maxT) || maxT < 1) {
      setQuotaError('Maks. transaksi per warung harus angka ≥ 1.');
      return;
    }
    if (!Number.isFinite(maxB) || maxB < 0) {
      setQuotaError('Maks. foto bukti per warung harus angka ≥ 0.');
      return;
    }
    if (!Number.isFinite(maxStorageMb) || maxStorageMb < 0.5) {
      setQuotaError('Maks. storage per warung minimal 0,5 MB.');
      return;
    }
    if (!Number.isFinite(warnPct) || warnPct < 50 || warnPct > 95) {
      setQuotaError('Ambang peringatan harus antara 50% sampai 95%.');
      return;
    }

    setQuotaError(null);
    setIsSavingQuota(true);
    try {
      await onSaveConfig({
        maxWarungAccounts: maxW,
        maxPelangganPerWarung: maxP,
        maxTransaksiPerWarung: maxT,
        maxBuktiBayarPerWarung: maxB,
        maxStorageBytesPerWarung: Math.round(maxStorageMb * 1024 * 1024),
        warningThresholdPercent: warnPct,
      });
    } catch (err) {
      setQuotaError(err instanceof Error ? err.message : 'Gagal menyimpan batas kuota.');
    } finally {
      setIsSavingQuota(false);
    }
  };

  const sortedWarungs = [...overview.perWarung].sort((a, b) => b.estimatedBytes - a.estimatedBytes);

  return (
    <div className="space-y-4">
      {/* 1. Monitoring Pemakaian Cloud Firestore */}
      <ClayCard padding="md" className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Total Pemakaian Cloud Firestore (Spark Plan 1 GiB)
            </div>
            <div className="tabular text-2xl font-extrabold mt-0.5">
              {formatStorageBytes(overview.totalEstimatedBytes)}{' '}
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                / {formatStorageBytes(overview.sparkPlanLimitBytes)}
              </span>
            </div>
          </div>

          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[9px] text-xs font-bold tabular"
            style={{
              background: 'var(--bg-card)',
              border: '1px solid var(--border)',
              color: 'var(--text-primary)',
            }}
          >
            <span className="w-2 h-2 rounded-full" style={{ background: statusColor }} />
            <span>{`${statusLabel} · ${formatUsagePercent(overview.usagePercent)}`}</span>
          </span>
        </div>

        <div
          className="w-full h-2.5 rounded-full overflow-hidden"
          style={{ background: 'var(--bg-subtle)' }}
        >
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${globalBarWidth}%`, background: statusColor }}
          />
        </div>

        <div
          className="grid grid-cols-3 gap-2 pt-1 text-xs"
          style={{ color: 'var(--text-secondary)' }}
        >
          <div className="tabular">
            <strong style={{ color: 'var(--text-primary)' }}>{overview.totalWarung}</strong> warung ({overview.activeWarung} aktif)
          </div>
          <div className="tabular text-center">
            <strong style={{ color: 'var(--text-primary)' }}>{overview.totalTransaksi}</strong> transaksi
          </div>
          <div className="tabular text-right">
            <strong style={{ color: 'var(--text-primary)' }}>{overview.totalBuktiBayar}</strong> foto bukti
          </div>
        </div>

        {sortedWarungs.length > 0 ? (
          <div className="space-y-2.5 pt-3 border-t" style={{ borderColor: 'var(--border)' }}>
            <div className="text-[11px] font-bold" style={{ color: 'var(--text-muted)' }}>
              Rincian Pemakaian per Warung
            </div>
            {sortedWarungs.slice(0, 10).map((item) => {
              const ratio =
                item.effectiveQuota.maxStorageBytes > 0
                  ? (item.estimatedBytes / item.effectiveQuota.maxStorageBytes) * 100
                  : 0;
              const pct = Math.min(100, Math.max(item.estimatedBytes > 0 ? 2 : 0, ratio));
              const barColor =
                ratio >= 95
                  ? 'var(--debt)'
                  : ratio >= overview.config.warningThresholdPercent
                    ? 'var(--warn)'
                    : 'var(--paid)';

              return (
                <div key={item.idWarung} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold truncate">{item.namaWarung}</span>
                    <span className="tabular shrink-0" style={{ color: 'var(--text-secondary)' }}>
                      {`${formatStorageBytes(item.estimatedBytes)} · ${item.buktiBayarCount} foto`}
                    </span>
                  </div>
                  <div
                    className="w-full h-1.5 rounded-full overflow-hidden"
                    style={{ background: 'var(--bg-subtle)' }}
                  >
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${pct}%`, background: barColor }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}
      </ClayCard>

      {/* 2 & 3. Kontrol Pendaftaran & Bantuan + Batas Kuota Global (2 kolom sejajar di Desktop) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
      <ClayCard padding="md" className="h-full flex flex-col">
        <form onSubmit={(e) => void handleSaveRegAndWa(e)} className="flex-1 flex flex-col gap-3.5">
          <div>
            <h3 className="m-0 text-sm font-extrabold tracking-tight">
              Kontrol Pendaftaran &amp; Bantuan
            </h3>
            <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              Atur pendaftaran warung via Kode Undangan 4 angka serta kontak WhatsApp bantuan.
            </p>
          </div>

          <div
            className="flex items-center justify-between gap-3 px-3.5 py-3 rounded-[11px]"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
          >
            <div className="min-w-0">
              <div className="text-xs font-bold">Izinkan Pendaftaran Mandiri</div>
              <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Pemilik warung mendaftar dengan Kode Undangan 4 angka &amp; langsung aktif
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={allowSelfRegister}
              aria-label="Izinkan Pendaftaran Mandiri"
              onClick={() => setAllowSelfRegister((prev) => !prev)}
              disabled={isSavingReg}
              className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors"
              style={{
                background: allowSelfRegister ? 'var(--primary)' : 'var(--border-strong)',
              }}
            >
              <span
                className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${
                  allowSelfRegister ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <ClayInput
              label="Maks. Antrean Menunggu"
              type="number"
              min={1}
              max={500}
              value={maxPendingAccounts}
              onChange={(e) => {
                setMaxPendingAccounts(e.target.value);
                if (regError) setRegError(null);
              }}
              disabled={isSavingReg}
            />

            <ClayInput
              label="Nomor WhatsApp Admin (Opsional)"
              type="tel"
              inputMode="tel"
              placeholder="0812xxxxxxxx"
              helperText="Hanya tampil di Pengaturan Akun warung aktif. Kosongkan untuk menyembunyikan."
              value={adminWhatsapp}
              onChange={(e) => {
                setAdminWhatsapp(e.target.value);
                if (regError) setRegError(null);
              }}
              disabled={isSavingReg}
            />
          </div>

          {regError ? (
            <div
              role="alert"
              className="rounded-[10px] px-3 py-2 flex items-start gap-2 text-xs font-semibold"
              style={{
                background: 'var(--debt-tint)',
                border: '1px solid var(--debt-border)',
                color: 'var(--debt)',
              }}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{regError}</span>
            </div>
          ) : null}

          <div className="mt-auto pt-1 flex justify-end">
            <ClayButton
              type="submit"
              variant="primary"
              size="sm"
              loading={isSavingReg}
              className="w-full sm:w-auto"
            >
              Simpan Pengaturan
            </ClayButton>
          </div>
        </form>
      </ClayCard>

      {/* 3. Batas Kuota Global per Warung */}
      <ClayCard padding="md" className="h-full flex flex-col">
        <form onSubmit={(e) => void handleSaveQuota(e)} className="flex-1 flex flex-col gap-3.5">
          <div>
            <h3 className="m-0 text-sm font-extrabold tracking-tight">
              Batas Kuota Global per Warung
            </h3>
            <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              Menjaga pemakaian tetap aman dalam batas gratis Firebase Spark Plan (1 GiB).
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2.5">
            <ClayInput
              label="Maks Akun Warung"
              type="number"
              min={1}
              value={maxWarungAccounts}
              onChange={(e) => {
                setMaxWarungAccounts(e.target.value);
                if (quotaError) setQuotaError(null);
              }}
              disabled={isSavingQuota}
            />
            <ClayInput
              label="Maks Pelanggan"
              type="number"
              min={1}
              value={maxPelangganPerWarung}
              onChange={(e) => {
                setMaxPelangganPerWarung(e.target.value);
                if (quotaError) setQuotaError(null);
              }}
              disabled={isSavingQuota}
            />
            <ClayInput
              label="Maks Transaksi"
              type="number"
              min={1}
              value={maxTransaksiPerWarung}
              onChange={(e) => {
                setMaxTransaksiPerWarung(e.target.value);
                if (quotaError) setQuotaError(null);
              }}
              disabled={isSavingQuota}
            />
            <ClayInput
              label="Maks Foto Bukti"
              type="number"
              min={0}
              value={maxBuktiBayarPerWarung}
              onChange={(e) => {
                setMaxBuktiBayarPerWarung(e.target.value);
                if (quotaError) setQuotaError(null);
              }}
              disabled={isSavingQuota}
            />
            <ClayInput
              label="Maks Storage (MB)"
              type="number"
              step="0.5"
              min={0.5}
              value={maxStorageMbPerWarung}
              onChange={(e) => {
                setMaxStorageMbPerWarung(e.target.value);
                if (quotaError) setQuotaError(null);
              }}
              disabled={isSavingQuota}
            />
            <ClayInput
              label="Ambang Peringatan (%)"
              type="number"
              min={50}
              max={95}
              value={warningThresholdPercent}
              onChange={(e) => {
                setWarningThresholdPercent(e.target.value);
                if (quotaError) setQuotaError(null);
              }}
              disabled={isSavingQuota}
            />
          </div>

          {quotaError ? (
            <div
              role="alert"
              className="rounded-[10px] px-3 py-2 flex items-start gap-2 text-xs font-semibold"
              style={{
                background: 'var(--debt-tint)',
                border: '1px solid var(--debt-border)',
                color: 'var(--debt)',
              }}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{quotaError}</span>
            </div>
          ) : null}

          <div className="mt-auto pt-1 flex justify-end">
            <ClayButton
              type="submit"
              variant="primary"
              size="sm"
              loading={isSavingQuota}
              className="w-full sm:w-auto"
            >
              Simpan Kuota
            </ClayButton>
          </div>
        </form>
      </ClayCard>
      </div>
    </div>
  );
}

/* ============================================================================
 * MODAL BERSIHKAN FOTO BUKTI LAMA
 * ============================================================================ */

export interface AdminPurgeProofsModalProps {
  open: boolean;
  accounts: AdminWarungSummary[];
  onClose: () => void;
  onPurge: (payload: AdminPurgeProofsRequest) => Promise<void>;
}

const AGE_PRESETS = [30, 60, 90, 180] as const;

export function AdminPurgeProofsModal({
  open,
  accounts,
  onClose,
  onPurge,
}: AdminPurgeProofsModalProps) {
  const [olderThanDays, setOlderThanDays] = useState(90);
  const [targetWarungId, setTargetWarungId] = useState('');
  const [isPurging, setIsPurging] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setOlderThanDays(90);
    setTargetWarungId('');
    setError(null);
    setIsPurging(false);
  }, [open]);

  const handleConfirm = async () => {
    if (isPurging) return;
    setIsPurging(true);
    setError(null);
    try {
      await onPurge({
        action: 'purge_old_proofs',
        olderThanDays,
        ...(targetWarungId ? { idWarung: targetWarungId } : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membersihkan foto bukti lama.');
    } finally {
      setIsPurging(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isPurging) onClose();
      }}
      title="Bersihkan Foto Bukti Lama"
      subtitle="Hapus lampiran gambar bukti pembayaran lama untuk menghemat ruang Firestore."
      closeOnBackdrop={!isPurging}
      footer={
        <>
          <ClayButton
            variant="secondary"
            size="md"
            fullWidth
            disabled={isPurging}
            onClick={onClose}
          >
            Batal
          </ClayButton>
          <ClayButton
            variant="danger"
            size="md"
            fullWidth
            loading={isPurging}
            leftIcon={<Trash2 className="w-4 h-4" />}
            onClick={() => void handleConfirm()}
          >
            Bersihkan Foto
          </ClayButton>
        </>
      }
    >
      <div className="space-y-3.5">
        <div
          className="rounded-[10px] p-3 text-xs leading-relaxed"
          style={{
            background: 'var(--bg-subtle)',
            border: '1px solid var(--border)',
            color: 'var(--text-secondary)',
          }}
        >
          Nominal, catatan barang, dan saldo pelanggan <strong>tidak akan dihapus</strong>. Hanya lampiran foto bukti yang lebih lama dari batas umur pilihan yang dibersihkan.
        </div>

        <div className="space-y-1.5">
          <div className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
            Hapus foto lebih lama dari
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {AGE_PRESETS.map((days) => {
              const active = olderThanDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  onClick={() => setOlderThanDays(days)}
                  disabled={isPurging}
                  className="clay-press tabular py-2 rounded-[9px] text-xs font-bold cursor-pointer"
                  style={
                    active
                      ? {
                          background: 'var(--chip-active-bg)',
                          color: 'var(--chip-active-text)',
                          border: '1px solid transparent',
                        }
                      : {
                          background: 'var(--bg-card)',
                          color: 'var(--text-secondary)',
                          border: '1px solid var(--border)',
                        }
                  }
                >
                  {`${days} hr`}
                </button>
              );
            })}
          </div>
        </div>

        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-bold" style={{ color: 'var(--text-secondary)' }}>
            Cakupan Warung
          </span>
          <select
            value={targetWarungId}
            onChange={(e) => setTargetWarungId(e.target.value)}
            disabled={isPurging}
            className="clay-input px-3 text-xs font-semibold"
          >
            <option value="">Semua Akun Warung</option>
            {accounts.map((acc) => (
              <option key={acc.idWarung} value={acc.idWarung}>
                {`${acc.namaWarung} (${acc.buktiBayarCount} foto)`}
              </option>
            ))}
          </select>
        </label>

        {error ? (
          <div
            role="alert"
            className="rounded-[10px] px-3 py-2 flex items-start gap-2 text-xs font-semibold"
            style={{
              background: 'var(--debt-tint)',
              border: '1px solid var(--debt-border)',
              color: 'var(--debt)',
            }}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
