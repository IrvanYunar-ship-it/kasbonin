import { useEffect, useId, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  MessageCircle,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { ClayButton, ClayInput, Modal, useBodyScrollLock } from '../../components/ui';
import { useToast } from '../../hooks';
import { copyTextToClipboard } from '../../services/browserExport';
import {
  buatTautanWa,
  buatTeksWaPersetujuanAkun,
  buatTeksWaResetPassword,
} from '../../services/notaPrinter';
import { isDummyPhoneNumber, isValidNomorWa, isValidWarungPhone, normalisasiNomorWa } from '../../services/saldo';
import type {
  AdminCreateWarungRequest,
  AdminUpdateWarungRequest,
  AdminWarungSummary,
  WarungQuotaOverride,
} from '../../types/api';
import { formatStorageBytes } from './adminApi';

/* ============================================================================
 * 1. MODAL TAMBAH AKUN WARUNG BARU
 * ============================================================================ */

export interface AdminCreateAccountModalProps {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: AdminCreateWarungRequest) => Promise<void>;
}

export function AdminCreateAccountModal({
  open,
  onClose,
  onSubmit,
}: AdminCreateAccountModalProps) {
  const [namaWarung, setNamaWarung] = useState('');
  const [nomorWa, setNomorWa] = useState('');
  const [password, setPassword] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setNamaWarung('');
    setNomorWa('');
    setPassword('');
    setIsActive(true);
    setError(null);
    setIsSubmitting(false);
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    const trimmedNama = namaWarung.trim();
    const trimmedWa = nomorWa.trim();
    const normalizedWa = normalisasiNomorWa(trimmedWa);

    if (trimmedNama.length < 2) {
      setError('Nama warung minimal 2 karakter.');
      return;
    }
    if (!trimmedWa || !/^628\d{7,12}$/.test(normalizedWa)) {
      setError('Format nomor HP tidak valid (10–15 digit, diawali 08 atau 628).');
      return;
    }
    if (isDummyPhoneNumber(normalizedWa) || !isValidWarungPhone(trimmedWa)) {
      setError('Nomor HP tidak valid atau terdeteksi sebagai nomor contoh/palsu.');
      return;
    }
    if (password.length < 6) {
      setError('Kata sandi awal minimal 6 karakter.');
      return;
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit({
        namaWarung: trimmedNama,
        nomorWa: normalizedWa,
        password,
        isActive,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat akun warung.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={() => {
        if (!isSubmitting) onClose();
      }}
      title="Tambah Akun Warung"
      subtitle="Buat akun warung baru langsung aktif tanpa menunggu antrean."
      closeOnBackdrop={!isSubmitting}
      footer={
        <>
          <ClayButton
            variant="secondary"
            size="md"
            fullWidth
            disabled={isSubmitting}
            onClick={onClose}
          >
            Batal
          </ClayButton>
          <ClayButton
            type="submit"
            form="admin-create-warung-form"
            variant="primary"
            size="md"
            fullWidth
            loading={isSubmitting}
          >
            Buat Akun
          </ClayButton>
        </>
      }
    >
      <form
        id="admin-create-warung-form"
        onSubmit={(e) => void handleSubmit(e)}
        noValidate
        className="flex flex-col gap-3"
      >
        <ClayInput
          label="Nama Warung"
          placeholder="Masukkan nama warung"
          value={namaWarung}
          onChange={(e) => {
            setNamaWarung(e.target.value);
            if (error) setError(null);
          }}
          disabled={isSubmitting}
        />

        <ClayInput
          label="Nomor HP / WhatsApp"
          type="tel"
          inputMode="tel"
          placeholder="0812xxxxxxxx"
          value={nomorWa}
          onChange={(e) => {
            setNomorWa(e.target.value);
            if (error) setError(null);
          }}
          disabled={isSubmitting}
        />

        <ClayInput
          label="Kata Sandi Awal"
          type="password"
          placeholder="Minimal 6 karakter"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            if (error) setError(null);
          }}
          disabled={isSubmitting}
        />

        <label
          className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-[10px] cursor-pointer"
          style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
        >
          <span className="text-xs font-bold" style={{ color: 'var(--text-primary)' }}>
            Langsung Aktifkan Akun
          </span>
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
            disabled={isSubmitting}
            className="w-4 h-4 accent-[var(--primary)] cursor-pointer"
          />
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
      </form>
    </Modal>
  );
}

/* ============================================================================
 * 2. RIGHT SHEET (DESKTOP) / BOTTOM SHEET (HP) INSPECTOR AKUN WARUNG
 * ============================================================================ */

export interface AdminAccountInspectorProps {
  account: AdminWarungSummary | null;
  onClose: () => void;
  onUpdate: (payload: AdminUpdateWarungRequest) => Promise<AdminWarungSummary>;
  onDelete: (idWarung: string) => Promise<void>;
}

export function AdminAccountInspector({
  account,
  onClose,
  onUpdate,
  onDelete,
}: AdminAccountInspectorProps) {
  const { showToast } = useToast();
  const deleteCheckId = useId();
  useBodyScrollLock(account !== null);

  const [namaWarung, setNamaWarung] = useState('');
  const [nomorWa, setNomorWa] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [disabledReason, setDisabledReason] = useState('');
  const [showQuota, setShowQuota] = useState(false);
  const [maxPelanggan, setMaxPelanggan] = useState('');
  const [maxTransaksi, setMaxTransaksi] = useState('');
  const [maxBuktiBayar, setMaxBuktiBayar] = useState('');
  const [maxStorageMb, setMaxStorageMb] = useState('');

  const [passwordBaru, setPasswordBaru] = useState('');
  const [waHandover, setWaHandover] = useState<
    | { kind: 'approved'; account: AdminWarungSummary }
    | { kind: 'reset_password'; account: AdminWarungSummary; plainPassword: string }
    | null
  >(null);

  const [deleteAgreed, setDeleteAgreed] = useState(false);
  const [busyAction, setBusyAction] = useState<
    'save' | 'approve' | 'reset' | 'delete' | null
  >(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    setNamaWarung(account.namaWarung);
    setNomorWa(account.nomorWa ?? '');
    setIsActive(account.isActive);
    setDisabledReason(account.disabledReason ?? '');
    setShowQuota(Boolean(account.quotaOverride));
    setMaxPelanggan(
      account.quotaOverride?.maxPelanggan !== undefined
        ? String(account.quotaOverride.maxPelanggan)
        : '',
    );
    setMaxTransaksi(
      account.quotaOverride?.maxTransaksi !== undefined
        ? String(account.quotaOverride.maxTransaksi)
        : '',
    );
    setMaxBuktiBayar(
      account.quotaOverride?.maxBuktiBayar !== undefined
        ? String(account.quotaOverride.maxBuktiBayar)
        : '',
    );
    setMaxStorageMb(
      account.quotaOverride?.maxStorageBytes !== undefined
        ? String(Math.round((account.quotaOverride.maxStorageBytes / (1024 * 1024)) * 10) / 10)
        : '',
    );
    setPasswordBaru('');
    setDeleteAgreed(false);
    setError(null);
    setWaHandover((prev) => (prev && prev.account.idWarung === account.idWarung ? prev : null));
  }, [account]);

  useEffect(() => {
    if (!account) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyAction) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [account, busyAction, onClose]);

  if (!account) return null;

  const isPending = account.accountStatus === 'pending';

  const handleApprove = async () => {
    if (busyAction) return;
    setBusyAction('approve');
    setError(null);
    try {
      const updated = await onUpdate({ idWarung: account.idWarung, action: 'approve' });
      setWaHandover({ kind: 'approved', account: updated });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyetujui akun.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    if (busyAction) return;

    const trimmedNama = namaWarung.trim();
    const trimmedWa = nomorWa.trim();
    const normalizedWa = normalisasiNomorWa(trimmedWa);

    if (trimmedNama.length < 2) {
      setError('Nama warung minimal 2 karakter.');
      return;
    }
    if (trimmedWa) {
      if (!/^628\d{7,12}$/.test(normalizedWa)) {
        setError('Format nomor HP tidak valid (10–15 digit, diawali 08 atau 628).');
        return;
      }
      if (isDummyPhoneNumber(normalizedWa) || !isValidWarungPhone(trimmedWa)) {
        setError('Nomor HP tidak valid atau terdeteksi sebagai nomor contoh/palsu.');
        return;
      }
    }

    const override: WarungQuotaOverride = {};
    if (maxPelanggan.trim()) {
      const n = Number.parseInt(maxPelanggan, 10);
      if (!Number.isFinite(n) || n < 1) {
        setError('Override maks. pelanggan harus angka ≥ 1.');
        return;
      }
      override.maxPelanggan = n;
    }
    if (maxTransaksi.trim()) {
      const n = Number.parseInt(maxTransaksi, 10);
      if (!Number.isFinite(n) || n < 1) {
        setError('Override maks. transaksi harus angka ≥ 1.');
        return;
      }
      override.maxTransaksi = n;
    }
    if (maxBuktiBayar.trim()) {
      const n = Number.parseInt(maxBuktiBayar, 10);
      if (!Number.isFinite(n) || n < 0) {
        setError('Override maks. foto bukti harus angka ≥ 0.');
        return;
      }
      override.maxBuktiBayar = n;
    }
    if (maxStorageMb.trim()) {
      const mb = Number.parseFloat(maxStorageMb);
      if (!Number.isFinite(mb) || mb < 0.5) {
        setError('Override maks. penyimpanan minimal 0,5 MB.');
        return;
      }
      override.maxStorageBytes = Math.round(mb * 1024 * 1024);
    }

    const payload: AdminUpdateWarungRequest = {
      idWarung: account.idWarung,
      namaWarung: trimmedNama,
      ...(trimmedWa ? { nomorWa: normalizedWa } : {}),
      ...(!isPending ? { isActive } : {}),
      ...(!isPending && !isActive ? { disabledReason: disabledReason.trim() || null } : {}),
      quotaOverride: Object.keys(override).length > 0 ? override : null,
    };

    setBusyAction('save');
    setError(null);
    try {
      await onUpdate(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal memperbarui akun warung.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (busyAction) return;
    if (passwordBaru.length < 6) {
      setError('Kata sandi baru minimal 6 karakter.');
      return;
    }

    const plainToSend = passwordBaru;
    setBusyAction('reset');
    setError(null);
    try {
      const updated = await onUpdate({
        idWarung: account.idWarung,
        passwordBaru: plainToSend,
      });
      setPasswordBaru('');
      setWaHandover({
        kind: 'reset_password',
        account: updated,
        plainPassword: plainToSend,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengatur ulang kata sandi.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleDelete = async () => {
    if (busyAction || !deleteAgreed) return;
    setBusyAction('delete');
    setError(null);
    try {
      await onDelete(account.idWarung);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghapus akun warung.');
    } finally {
      setBusyAction(null);
    }
  };

  const waMessage = waHandover
    ? waHandover.kind === 'approved'
      ? buatTeksWaPersetujuanAkun({
          namaWarung: waHandover.account.namaWarung,
          nomorWa: waHandover.account.nomorWa,
          appUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
        })
      : buatTeksWaResetPassword({
          namaWarung: waHandover.account.namaWarung,
          nomorWa: waHandover.account.nomorWa,
          passwordBaru: waHandover.plainPassword,
        })
    : null;

  const waTargetPhone =
    waHandover?.account.nomorWa && isValidNomorWa(waHandover.account.nomorWa)
      ? waHandover.account.nomorWa
      : undefined;

  const waUrl = waMessage && waTargetPhone ? buatTautanWa(waTargetPhone, waMessage) : null;

  return (
    <div
      className="modal-backdrop animate-fade-in fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
      style={{ background: 'var(--backdrop)' }}
      onClick={(e) => {
        if (!busyAction && e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Detail ${account.namaWarung}`}
        className="animate-sheet-up w-full md:w-[408px] max-h-[90dvh] md:max-h-none md:h-full rounded-t-[20px] md:rounded-none flex flex-col overflow-hidden md:border-l"
        style={{
          background: 'var(--bg-card)',
          borderColor: 'var(--border)',
          boxShadow: 'var(--clay-popover-shadow)',
          color: 'var(--text-primary)',
        }}
      >
        {/* Header */}
        <div
          className="shrink-0 px-5 pt-3.5 pb-3.5 border-b flex items-start justify-between gap-3"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="min-w-0">
            <div className="md:hidden w-10 h-1 rounded-full mx-auto mb-3" style={{ background: 'var(--border-strong)' }} />
            <h2 className="m-0 text-base font-semibold tracking-tight truncate">
              {account.namaWarung}
            </h2>
            <p className="tabular m-0 mt-0.5 text-xs truncate" style={{ color: 'var(--text-muted)' }}>
              {account.nomorWa || account.email || 'Belum ada nomor HP'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup panel detail"
            disabled={busyAction !== null}
            onClick={onClose}
            className="clay-press w-8 h-8 rounded-[9px] inline-flex items-center justify-center shrink-0 cursor-pointer"
            style={{
              background: 'var(--bg-subtle)',
              border: '1px solid var(--border)',
              color: 'var(--text-secondary)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5">
          {/* Statistik Pemakaian Akun */}
          <div
            className="grid grid-cols-2 gap-2 p-3 rounded-[12px]"
            style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
          >
            <div>
              <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Pelanggan
              </div>
              <div className="tabular text-xs font-semibold mt-0.5">
                {`${account.pelangganCount} / ${account.effectiveQuota.maxPelanggan}`}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Transaksi
              </div>
              <div className="tabular text-xs font-semibold mt-0.5">
                {`${account.transaksiCount} / ${account.effectiveQuota.maxTransaksi}`}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Foto Bukti
              </div>
              <div className="tabular text-xs font-semibold mt-0.5">
                {`${account.buktiBayarCount} / ${account.effectiveQuota.maxBuktiBayar}`}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Pemakaian
              </div>
              <div className="tabular text-xs font-semibold mt-0.5">
                {`${formatStorageBytes(account.estimatedBytes)} / ${formatStorageBytes(account.effectiveQuota.maxStorageBytes)}`}
              </div>
            </div>
          </div>

          {/* Aksi Cepat Pending */}
          {isPending ? (
            <div
              className="rounded-[12px] p-3.5 space-y-2.5"
              style={{
                background: 'var(--warn-tint)',
                border: '1px solid var(--warn-border)',
              }}
            >
              <div className="text-xs font-semibold" style={{ color: 'var(--warn)' }}>
                Menunggu Konfirmasi Admin
              </div>
              <p className="m-0 text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Akun ini baru mendaftar mandiri dan belum dapat masuk sebelum disetujui.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <ClayButton
                  variant="paid"
                  size="sm"
                  fullWidth
                  loading={busyAction === 'approve'}
                  disabled={busyAction !== null}
                  leftIcon={<Check className="w-3.5 h-3.5" />}
                  onClick={() => void handleApprove()}
                >
                  Setujui Akun
                </ClayButton>
                <ClayButton
                  variant="debt"
                  size="sm"
                  fullWidth
                  disabled={busyAction !== null}
                  onClick={() => setDeleteAgreed(true)}
                >
                  Tolak &amp; Hapus
                </ClayButton>
              </div>
            </div>
          ) : null}

          {/* Panel 1-Tap WA Handover setelah Setujui / Reset Password */}
          {waHandover && waMessage ? (
            <div
              role="status"
              className="rounded-[12px] p-3.5 space-y-2.5"
              style={{
                background: 'var(--paid-tint)',
                border: '1px solid var(--paid-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold" style={{ color: 'var(--paid)' }}>
                  {waHandover.kind === 'approved'
                    ? 'Akun Disetujui · Siap Dikabari'
                    : 'Kata Sandi Diatur Ulang · Kirim ke Warung'}
                </span>
                <button
                  type="button"
                  onClick={() => setWaHandover(null)}
                  className="bg-transparent border-0 p-1 cursor-pointer"
                  style={{ color: 'var(--text-secondary)' }}
                  aria-label="Tutup pesan WhatsApp"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <p className="m-0 text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                {waHandover.kind === 'reset_password'
                  ? 'Kata sandi baru hanya tampil sekali di sini dan tidak disimpan dalam bentuk asli.'
                  : 'Kirim kabar persetujuan agar pemilik warung dapat langsung masuk.'}
              </p>

              <div className="flex flex-wrap items-center gap-2">
                {waUrl ? (
                  <a
                    href={waUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="clay-press h-9 px-3 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 no-underline flex-1 justify-center"
                    style={{
                      background: 'var(--paid)',
                      color: 'var(--text-on-brand)',
                    }}
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>
                      {waHandover.kind === 'approved'
                        ? 'Kabari via WA'
                        : 'Kirim Kata Sandi Baru ke WA'}
                    </span>
                    <ExternalLink className="w-3 h-3 opacity-85" />
                  </a>
                ) : null}

                <ClayButton
                  variant="secondary"
                  size="sm"
                  leftIcon={<Copy className="w-3.5 h-3.5" />}
                  onClick={async () => {
                    const ok = await copyTextToClipboard(waMessage);
                    showToast({
                      message: ok ? 'Pesan WhatsApp disalin' : 'Gagal menyalin pesan',
                      tone: ok ? 'success' : 'danger',
                    });
                  }}
                >
                  Salin Pesan
                </ClayButton>
              </div>
            </div>
          ) : null}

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

          {/* Form Edit Profil & Kuota */}
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
            <div
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Profil &amp; Akses
            </div>

            <ClayInput
              label="Nama Warung"
              value={namaWarung}
              onChange={(e) => setNamaWarung(e.target.value)}
              disabled={busyAction !== null}
            />

            <ClayInput
              label="Nomor HP / WhatsApp"
              type="tel"
              inputMode="tel"
              placeholder="0812xxxxxxxx"
              value={nomorWa}
              onChange={(e) => setNomorWa(e.target.value)}
              disabled={busyAction !== null}
            />

            {!isPending ? (
              <div
                className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-[10px]"
                style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
              >
                <div>
                  <div className="text-xs font-bold">Status Akun Aktif</div>
                  <div className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    Nonaktifkan untuk memutus sesi &amp; menolak sync
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isActive}
                  disabled={busyAction !== null}
                  onClick={() => setIsActive((prev) => !prev)}
                  className="relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors"
                  style={{
                    background: isActive ? 'var(--paid)' : 'var(--border-strong)',
                  }}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full bg-white transition-transform ${
                      isActive ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            ) : null}

            {!isPending && !isActive ? (
              <ClayInput
                label="Alasan Nonaktif (Opsional)"
                placeholder="Misal: Permintaan pemilik atau melebihi kuota"
                helperText="Ditampilkan ke pemilik warung saat mencoba masuk."
                maxLength={240}
                value={disabledReason}
                onChange={(e) => setDisabledReason(e.target.value)}
                disabled={busyAction !== null}
              />
            ) : null}

            {/* Override Kuota Opsional */}
            <div
              className="rounded-[10px] p-3 space-y-2.5"
              style={{ background: 'var(--bg-subtle)', border: '1px solid var(--border)' }}
            >
              <button
                type="button"
                onClick={() => setShowQuota((prev) => !prev)}
                className="w-full flex items-center justify-between text-xs font-bold bg-transparent border-0 p-0 cursor-pointer"
                style={{ color: 'var(--text-primary)' }}
              >
                <span>Override Kuota Khusus (Opsional)</span>
                <span className="text-[11px]" style={{ color: 'var(--primary)' }}>
                  {showQuota ? 'Tutup' : 'Atur'}
                </span>
              </button>

              {showQuota ? (
                <div className="grid grid-cols-2 gap-2 pt-1">
                  <ClayInput
                    label="Maks Pelanggan"
                    type="number"
                    min={1}
                    placeholder={String(account.effectiveQuota.maxPelanggan)}
                    value={maxPelanggan}
                    onChange={(e) => setMaxPelanggan(e.target.value)}
                    disabled={busyAction !== null}
                  />
                  <ClayInput
                    label="Maks Transaksi"
                    type="number"
                    min={1}
                    placeholder={String(account.effectiveQuota.maxTransaksi)}
                    value={maxTransaksi}
                    onChange={(e) => setMaxTransaksi(e.target.value)}
                    disabled={busyAction !== null}
                  />
                  <ClayInput
                    label="Maks Foto Bukti"
                    type="number"
                    min={0}
                    placeholder={String(account.effectiveQuota.maxBuktiBayar)}
                    value={maxBuktiBayar}
                    onChange={(e) => setMaxBuktiBayar(e.target.value)}
                    disabled={busyAction !== null}
                  />
                  <ClayInput
                    label="Maks Penyimpanan (MB)"
                    type="number"
                    step="0.5"
                    min={0.5}
                    placeholder={String(
                      Math.round((account.effectiveQuota.maxStorageBytes / (1024 * 1024)) * 10) /
                        10,
                    )}
                    value={maxStorageMb}
                    onChange={(e) => setMaxStorageMb(e.target.value)}
                    disabled={busyAction !== null}
                  />
                </div>
              ) : null}
            </div>

            <ClayButton
              type="submit"
              variant="primary"
              size="md"
              fullWidth
              loading={busyAction === 'save'}
              disabled={busyAction !== null}
            >
              Simpan Perubahan
            </ClayButton>
          </form>

          {/* Reset Password */}
          <form
            onSubmit={(e) => void handleResetPassword(e)}
            className="pt-4 border-t space-y-3"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              <KeyRound className="w-3.5 h-3.5" />
              <span>Atur Ulang Kata Sandi Warung</span>
            </div>

            <ClayInput
              type="password"
              label="Kata Sandi Baru"
              placeholder="Minimal 6 karakter"
              helperText="Mengatur ulang kata sandi otomatis memutus sesi warung yang sedang masuk."
              value={passwordBaru}
              onChange={(e) => setPasswordBaru(e.target.value)}
              disabled={busyAction !== null}
            />

            <ClayButton
              type="submit"
              variant="secondary"
              size="md"
              fullWidth
              loading={busyAction === 'reset'}
              disabled={busyAction !== null || passwordBaru.length < 6}
            >
              Reset Password
            </ClayButton>
          </form>

          {/* Zona Berbahaya — Guarded Delete */}
          <div
            className="pt-4 border-t space-y-3 pb-4"
            style={{ borderColor: 'var(--border)' }}
          >
            <div
              className="rounded-[12px] p-3.5 space-y-2.5"
              style={{
                background: 'var(--debt-tint)',
                border: '1px solid var(--debt-border)',
              }}
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--debt)' }}>
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>Hapus Akun Permanen</span>
              </div>
              <p className="m-0 text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Tindakan ini menghapus akun warung beserta{' '}
                <strong className="tabular" style={{ color: 'var(--text-primary)' }}>
                  {`${account.pelangganCount} pelanggan & ${account.transaksiCount} transaksi`}
                </strong>{' '}
                ({formatStorageBytes(account.estimatedBytes)}) secara permanen dan tidak bisa dibatalkan.
              </p>

              <label
                htmlFor={deleteCheckId}
                className="flex items-start gap-2.5 p-2.5 rounded-[9px] cursor-pointer select-none"
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--debt-border)',
                }}
              >
                <input
                  id={deleteCheckId}
                  type="checkbox"
                  checked={deleteAgreed}
                  onChange={(e) => setDeleteAgreed(e.target.checked)}
                  disabled={busyAction !== null}
                  className="mt-0.5 w-4 h-4 accent-[var(--debt)] cursor-pointer shrink-0"
                />
                <span className="text-[11px] font-semibold leading-snug">
                  Saya paham seluruh data pelanggan &amp; transaksi warung ini akan terhapus permanen.
                </span>
              </label>

              <ClayButton
                variant="danger"
                size="sm"
                fullWidth
                loading={busyAction === 'delete'}
                disabled={busyAction !== null || !deleteAgreed}
                leftIcon={<Trash2 className="w-3.5 h-3.5" />}
                onClick={() => void handleDelete()}
              >
                Hapus Permanen
              </ClayButton>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
