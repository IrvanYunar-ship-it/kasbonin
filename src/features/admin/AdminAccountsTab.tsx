import { useMemo, useState } from 'react';
import {
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  FileSpreadsheet,
  MessageCircle,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ClayButton, ClayCard, ConfirmDialog } from '../../components/ui';
import { useToast } from '../../hooks';
import { buatTautanWa, buatTeksWaPersetujuanAkun } from '../../services/notaPrinter';
import { isValidNomorWa } from '../../services/saldo';
import type {
  AdminAccountsCounts,
  AdminStorageOverview,
  AdminWarungSummary,
} from '../../types/api';
import { formatStorageBytes } from './adminApi';
import {
  sortAdminAccounts,
  unduhCsvLaporanWarung,
  unduhPdfLaporanWarung,
  type AccountSortKey,
} from './adminReport';

export type AccountFilterKey = 'all' | 'pending' | 'active' | 'disabled';

export interface AdminAccountsTabProps {
  accounts: AdminWarungSummary[];
  counts: AdminAccountsCounts;
  maxWarungAccounts: number;
  storageOverview?: AdminStorageOverview | null;
  isLoading: boolean;
  approvedWaBanner: AdminWarungSummary | null;
  onDismissApprovedBanner: () => void;
  onSelectAccount: (account: AdminWarungSummary) => void;
  onQuickApprove: (account: AdminWarungSummary) => Promise<void>;
  onQuickReject: (account: AdminWarungSummary) => Promise<void>;
  onPurgeAllPending: () => Promise<void>;
}

function StatusOutlineBadge({ account }: { account: AdminWarungSummary }) {
  if (account.accountStatus === 'pending') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[7px] text-[11px] font-bold whitespace-nowrap"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--warn-border)',
          color: 'var(--warn)',
        }}
      >
        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--warn)' }} />
        <span>Menunggu</span>
      </span>
    );
  }
  if (account.accountStatus === 'disabled' || !account.isActive) {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[7px] text-[11px] font-bold whitespace-nowrap"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--debt-border)',
          color: 'var(--debt)',
        }}
      >
        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--debt)' }} />
        <span>Nonaktif</span>
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[7px] text-[11px] font-bold whitespace-nowrap"
      style={{
        background: 'var(--bg-card)',
        border: '1px solid var(--border)',
        color: 'var(--text-primary)',
      }}
    >
      <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--paid)' }} />
      <span>Aktif</span>
    </span>
  );
}

export function AdminAccountsTab({
  accounts,
  counts,
  maxWarungAccounts,
  storageOverview,
  isLoading,
  approvedWaBanner,
  onDismissApprovedBanner,
  onSelectAccount,
  onQuickApprove,
  onQuickReject,
  onPurgeAllPending,
}: AdminAccountsTabProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AccountFilterKey>('all');
  const [sortBy, setSortBy] = useState<AccountSortKey>('newest');
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdminWarungSummary | null>(null);
  const [purgePendingOpen, setPurgePendingOpen] = useState(false);
  const [isPurgingPending, setIsPurgingPending] = useState(false);

  const totals = useMemo(() => {
    let pelanggan = 0;
    let transaksi = 0;
    let buktiBayar = 0;
    for (const acc of accounts) {
      pelanggan += acc.pelangganCount;
      transaksi += acc.transaksiCount;
      buktiBayar += acc.buktiBayarCount;
    }
    return { pelanggan, transaksi, buktiBayar };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = accounts.filter((acc) => {
      if (filter === 'pending' && acc.accountStatus !== 'pending') return false;
      if (filter === 'active' && acc.accountStatus !== 'active') return false;
      if (filter === 'disabled' && acc.accountStatus !== 'disabled') return false;

      if (!q) return true;
      return (
        acc.namaWarung.toLowerCase().includes(q) ||
        (acc.nomorWa ?? '').toLowerCase().includes(q)
      );
    });
    return sortAdminAccounts(matched, sortBy);
  }, [accounts, filter, search, sortBy]);

  const filterPills: Array<{ key: AccountFilterKey; label: string; count: number }> = [
    { key: 'all', label: 'Semua', count: counts.total },
    ...(counts.pending > 0
      ? [{ key: 'pending' as const, label: 'Menunggu', count: counts.pending }]
      : []),
    { key: 'active', label: 'Aktif', count: counts.active },
    { key: 'disabled', label: 'Nonaktif', count: counts.disabled },
  ];

  const handleConfirmReject = async () => {
    if (!rejectTarget) return;
    setBusyId(rejectTarget.idWarung);
    try {
      await onQuickReject(rejectTarget);
      setRejectTarget(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmPurgePending = async () => {
    if (isPurgingPending) return;
    setIsPurgingPending(true);
    try {
      await onPurgeAllPending();
      setPurgePendingOpen(false);
    } finally {
      setIsPurgingPending(false);
    }
  };

  const approvedWaUrl =
    approvedWaBanner && approvedWaBanner.nomorWa && isValidNomorWa(approvedWaBanner.nomorWa)
      ? buatTautanWa(
          approvedWaBanner.nomorWa,
          buatTeksWaPersetujuanAkun({
            namaWarung: approvedWaBanner.namaWarung,
            nomorWa: approvedWaBanner.nomorWa,
            appUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
          }),
        )
      : null;

  const handleExportCsv = () => {
    if (filteredAccounts.length === 0) return;
    const ok = unduhCsvLaporanWarung(filteredAccounts);
    showToast({
      message: ok ? 'Laporan CSV daftar warung diunduh' : 'Gagal mengunduh laporan CSV',
      tone: ok ? 'success' : 'danger',
    });
  };

  const handleExportPdf = async () => {
    if (filteredAccounts.length === 0 || isExportingPdf) return;
    setIsExportingPdf(true);
    try {
      const ok = await unduhPdfLaporanWarung(filteredAccounts, storageOverview);
      showToast({
        message: ok ? 'Laporan PDF daftar warung diunduh' : 'Gagal mengunduh laporan PDF',
        tone: ok ? 'success' : 'danger',
      });
    } finally {
      setIsExportingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* 1 Baris Metric Strip Ringkas (Quiet Chrome) */}
      <ClayCard padding="none" className="overflow-hidden">
        <div
          className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x"
          style={{ borderColor: 'var(--border)' }}
        >
          <div className="px-3.5 py-2.5" style={{ borderColor: 'var(--border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Slot Warung
            </div>
            <div className="tabular text-base font-semibold mt-0.5">
              {counts.total}{' '}
              <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                / {maxWarungAccounts}
              </span>
            </div>
          </div>

          <div className="px-3.5 py-2.5" style={{ borderColor: 'var(--border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Aktif
            </div>
            <div className="tabular text-base font-semibold mt-0.5" style={{ color: 'var(--paid)' }}>
              {counts.active}
            </div>
          </div>

          <div className="px-3.5 py-2.5" style={{ borderColor: 'var(--border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Pelanggan
            </div>
            <div className="tabular text-base font-semibold mt-0.5">{totals.pelanggan}</div>
          </div>

          <div className="px-3.5 py-2.5" style={{ borderColor: 'var(--border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Transaksi
            </div>
            <div className="tabular text-base font-semibold mt-0.5">{totals.transaksi}</div>
          </div>

          <div className="px-3.5 py-2.5 col-span-2 sm:col-span-1" style={{ borderColor: 'var(--border)' }}>
            <div className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
              Foto Bukti
            </div>
            <div className="tabular text-base font-semibold mt-0.5">{totals.buktiBayar}</div>
          </div>
        </div>
      </ClayCard>

      {/* Banner 1-Tap Kabari via WA sesaat setelah Setujui Akun */}
      {approvedWaBanner ? (
        <div
          role="status"
          className="rounded-[12px] p-3 flex flex-wrap items-center justify-between gap-2.5"
          style={{
            background: 'var(--paid-tint)',
            border: '1px solid var(--paid-border)',
          }}
        >
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold" style={{ color: 'var(--paid)' }}>
              {`Akun "${approvedWaBanner.namaWarung}" sudah disetujui aktif`}
            </div>
            <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              {approvedWaUrl
                ? 'Kabari pemilik warung lewat WhatsApp agar langsung bisa masuk.'
                : 'Pemilik warung belum mencantumkan nomor WhatsApp.'}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {approvedWaUrl ? (
              <a
                href={approvedWaUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="clay-press h-8 px-3 rounded-[9px] text-xs font-bold inline-flex items-center gap-1.5 no-underline"
                style={{
                  background: 'var(--paid)',
                  color: 'var(--text-on-brand)',
                }}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                <span>Kabari via WA</span>
                <ExternalLink className="w-3 h-3 opacity-85" />
              </a>
            ) : null}

            <button
              type="button"
              aria-label="Tutup banner persetujuan"
              onClick={onDismissApprovedBanner}
              className="w-7 h-7 rounded-[8px] inline-flex items-center justify-center cursor-pointer bg-transparent"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Search, Sort & 1-Click Filter Pills */}
      <div className="flex flex-col gap-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2 flex-1">
            <div className="relative w-full sm:max-w-xs">
              <Search
                className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                style={{ color: 'var(--text-muted)' }}
              />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama warung atau nomor HP..."
                className="clay-input w-full !min-h-[38px] pl-9 pr-3 text-xs font-medium"
              />
            </div>

            <select
              aria-label="Urutkan daftar warung"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as AccountSortKey)}
              className="clay-input !min-h-[38px] px-3 text-xs font-semibold cursor-pointer sm:w-44"
            >
              <option value="newest">Urutkan: Terbaru</option>
              <option value="storage_desc">Storage Terbesar</option>
              <option value="pelanggan_desc">Pelanggan Terbanyak</option>
              <option value="name_asc">Nama Warung A–Z</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <ClayButton
              variant="secondary"
              size="sm"
              disabled={filteredAccounts.length === 0}
              leftIcon={<FileSpreadsheet className="w-3.5 h-3.5" />}
              onClick={handleExportCsv}
            >
              CSV
            </ClayButton>
            <ClayButton
              variant="secondary"
              size="sm"
              loading={isExportingPdf}
              disabled={filteredAccounts.length === 0}
              leftIcon={<Download className="w-3.5 h-3.5" />}
              onClick={() => void handleExportPdf()}
            >
              PDF
            </ClayButton>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {filterPills.map((pill) => {
              const active = filter === pill.key;
              return (
                <button
                  key={pill.key}
                  type="button"
                  onClick={() => setFilter(pill.key)}
                  className="clay-press px-2.5 py-1 rounded-[9px] text-xs font-semibold cursor-pointer transition"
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
                  <span>{pill.label}</span>
                  <span className="tabular opacity-80 ml-1">{pill.count}</span>
                </button>
              );
            })}
          </div>

          {filter === 'pending' && counts.pending >= 2 ? (
            <ClayButton
              variant="debt"
              size="sm"
              leftIcon={<Trash2 className="w-3.5 h-3.5" />}
              onClick={() => setPurgePendingOpen(true)}
            >
              Tolak Semua Pending
            </ClayButton>
          ) : null}
        </div>
      </div>

      {/* Data Table */}
      <ClayCard padding="none" className="overflow-hidden">
        <div
          className="hidden sm:grid grid-cols-[1.5fr_0.85fr_0.85fr_auto] gap-3 px-4 py-2.5 text-[11px] font-bold border-b"
          style={{
            borderColor: 'var(--border)',
            color: 'var(--text-muted)',
            background: 'var(--bg-subtle)',
          }}
        >
          <div>Warung &amp; Nomor HP</div>
          <div>Status</div>
          <div className="text-right">Pemakaian</div>
          <div className="w-24 text-right">Aksi</div>
        </div>

        {isLoading && accounts.length === 0 ? (
          <div className="p-4 space-y-2.5">
            <div className="clay-skeleton h-12 rounded-[10px]" />
            <div className="clay-skeleton h-12 rounded-[10px]" />
            <div className="clay-skeleton h-12 rounded-[10px]" />
          </div>
        ) : filteredAccounts.length === 0 ? (
          <div className="p-8 text-center">
            <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Tidak ada akun ditemukan
            </div>
            <p className="m-0 mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              {search.trim()
                ? 'Coba kata kunci pencarian lain atau ubah filter status.'
                : 'Belum ada akun warung pada kategori ini.'}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {filteredAccounts.map((acc) => {
              const isPending = acc.accountStatus === 'pending';
              const isBusy = busyId === acc.idWarung;

              return (
                <div
                  key={acc.idWarung}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelectAccount(acc)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectAccount(acc);
                    }
                  }}
                  className="px-3.5 sm:px-4 py-3 flex sm:grid sm:grid-cols-[1.5fr_0.85fr_0.85fr_auto] items-center justify-between gap-3 cursor-pointer hover:bg-[var(--bg-hover)] transition"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs sm:text-[13px] font-bold truncate">
                        {acc.namaWarung}
                      </span>
                      <span className="sm:hidden shrink-0">
                        <StatusOutlineBadge account={acc} />
                      </span>
                    </div>
                    <div
                      className="tabular text-[11px] truncate mt-0.5"
                      style={{ color: 'var(--text-muted)' }}
                    >
                      {acc.nomorWa || acc.email || 'Belum ada nomor HP'}
                      <span className="sm:hidden">
                        {` · ${formatStorageBytes(acc.estimatedBytes)} · ${acc.pelangganCount} plg`}
                      </span>
                    </div>
                    {acc.accountStatus === 'disabled' && acc.disabledReason ? (
                      <div
                        className="text-[11px] truncate mt-0.5"
                        style={{ color: 'var(--debt)' }}
                      >
                        {`Alasan: ${acc.disabledReason}`}
                      </div>
                    ) : null}
                  </div>

                  <div className="hidden sm:flex items-center">
                    <StatusOutlineBadge account={acc} />
                  </div>

                  <div className="hidden sm:block text-right">
                    <div className="tabular text-xs font-bold">
                      {formatStorageBytes(acc.estimatedBytes)}
                    </div>
                    <div className="tabular text-[11px]" style={{ color: 'var(--text-muted)' }}>
                      {`${acc.pelangganCount} pelanggan · ${acc.transaksiCount} transaksi`}
                    </div>
                  </div>

                  <div
                    className="flex items-center justify-end gap-1.5 sm:w-24 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {isPending ? (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          title="Setujui Akun"
                          onClick={async () => {
                            setBusyId(acc.idWarung);
                            try {
                              await onQuickApprove(acc);
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="clay-press h-7 px-2 rounded-[8px] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          style={{
                            background: 'var(--paid-tint)',
                            color: 'var(--paid)',
                            border: '1px solid var(--paid-border)',
                          }}
                        >
                          <Check className="w-3 h-3" />
                          <span>Setujui</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          title="Tolak & Hapus"
                          aria-label={`Tolak akun ${acc.namaWarung}`}
                          onClick={() => setRejectTarget(acc)}
                          className="clay-press w-7 h-7 rounded-[8px] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                          style={{
                            background: 'var(--debt-tint)',
                            color: 'var(--debt)',
                            border: '1px solid var(--debt-border)',
                          }}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </>
                    ) : (
                      <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ClayCard>

      {/* Dialog Konfirmasi Tolak 1 Akun Pending */}
      <ConfirmDialog
        open={rejectTarget !== null}
        title="Tolak & Hapus Pendaftaran?"
        description={
          rejectTarget
            ? `Pendaftaran "${rejectTarget.namaWarung}" (${rejectTarget.nomorWa ?? '-'}) akan ditolak dan dihapus permanen.`
            : ''
        }
        confirmLabel="Tolak & Hapus"
        tone="danger"
        loading={busyId !== null}
        onConfirm={handleConfirmReject}
        onCancel={() => {
          if (!busyId) setRejectTarget(null);
        }}
      />

      {/* Dialog Konfirmasi Tolak Semua Pending */}
      <ConfirmDialog
        open={purgePendingOpen}
        title={`Tolak Semua ${counts.pending} Akun Menunggu?`}
        description={`Seluruh ${counts.pending} akun berstatus Menunggu akan dihapus permanen. Akun warung yang sudah aktif tidak akan terpengaruh.`}
        confirmLabel={`Hapus ${counts.pending} Pending`}
        tone="danger"
        loading={isPurgingPending}
        onConfirm={handleConfirmPurgePending}
        onCancel={() => {
          if (!isPurgingPending) setPurgePendingOpen(false);
        }}
      />
    </div>
  );
}
