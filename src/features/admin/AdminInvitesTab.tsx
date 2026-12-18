import { useMemo, useState, type FormEvent } from 'react';
import { Check, Copy, KeyRound, MessageCircle, Plus, Trash2, X } from 'lucide-react';
import { ClayButton, ClayCard, ClayInput, ConfirmDialog } from '../../components/ui';
import { useToast } from '../../hooks';
import { copyTextToClipboard } from '../../services/browserExport';
import { buatTeksWaKodeUndangan } from '../../services/notaPrinter';
import type { AdminInviteCode, AdminInvitesCounts } from '../../types/api';

export type InviteFilterKey = 'active' | 'used' | 'revoked' | 'all';

export interface AdminInvitesTabProps {
  invites: AdminInviteCode[];
  counts: AdminInvitesCounts;
  isLoading: boolean;
  onCreateInvite: (label?: string) => Promise<AdminInviteCode>;
  onRevokeInvite: (code: string) => Promise<void>;
  onPurgeHistory: () => Promise<void>;
}

function formatExpiryCountdown(expiresAtIso: string): string {
  const targetMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(targetMs)) return 'Berlaku 24 jam';
  const diffMs = targetMs - Date.now();
  if (diffMs <= 0) return 'Kedaluwarsa';
  const totalMinutes = Math.ceil(diffMs / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0) {
    return `Sisa ${hours}j ${mins}m`;
  }
  return `Sisa ${mins}m`;
}

function formatShortDateTime(iso?: string): string {
  if (!iso) return '-';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

function InviteStatusBadge({ status }: { status: AdminInviteCode['status'] }) {
  if (status === 'active') {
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
  if (status === 'used') {
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[7px] text-[11px] font-bold whitespace-nowrap"
        style={{
          background: 'var(--bg-card)',
          border: '1px solid var(--border)',
          color: 'var(--primary)',
        }}
      >
        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--primary)' }} />
        <span>Terpakai</span>
      </span>
    );
  }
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
      <span>Dicabut</span>
    </span>
  );
}

export function AdminInvitesTab({
  invites,
  counts,
  isLoading,
  onCreateInvite,
  onRevokeInvite,
  onPurgeHistory,
}: AdminInvitesTabProps) {
  const { showToast } = useToast();

  const [label, setLabel] = useState('');
  const [filter, setFilter] = useState<InviteFilterKey>('active');
  const [isCreating, setIsCreating] = useState(false);
  const [latestInvite, setLatestInvite] = useState<AdminInviteCode | null>(null);
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<AdminInviteCode | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [isPurging, setIsPurging] = useState(false);

  const historyCount = counts.used + counts.revoked;

  const filteredInvites = useMemo(() => {
    if (filter === 'all') return invites;
    return invites.filter((item) => item.status === filter);
  }, [invites, filter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (isCreating) return;
    setIsCreating(true);
    try {
      const created = await onCreateInvite(label.trim() || undefined);
      setLatestInvite(created);
      setLabel('');
      setFilter('active');
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Gagal membuat kode undangan.',
        tone: 'danger',
      });
    } finally {
      setIsCreating(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    const ok = await copyTextToClipboard(code);
    showToast({
      message: ok ? `Kode ${code} disalin` : 'Gagal menyalin kode',
      tone: ok ? 'success' : 'danger',
    });
  };

  const handleCopyWaMessage = async (invite: AdminInviteCode) => {
    const message = buatTeksWaKodeUndangan({
      code: invite.code,
      label: invite.label,
      appUrl: typeof window !== 'undefined' ? window.location.origin : undefined,
    });
    const ok = await copyTextToClipboard(message);
    showToast({
      message: ok ? 'Pesan undangan WA disalin' : 'Gagal menyalin pesan WA',
      tone: ok ? 'success' : 'danger',
    });
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setBusyCode(revokeTarget.code);
    try {
      await onRevokeInvite(revokeTarget.code);
      if (latestInvite?.code === revokeTarget.code) {
        setLatestInvite(null);
      }
      setRevokeTarget(null);
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Gagal mencabut kode undangan.',
        tone: 'danger',
      });
    } finally {
      setBusyCode(null);
    }
  };

  const handleConfirmPurge = async () => {
    if (isPurging) return;
    setIsPurging(true);
    try {
      await onPurgeHistory();
      setPurgeOpen(false);
    } catch (err) {
      showToast({
        message: err instanceof Error ? err.message : 'Gagal membersihkan riwayat kode.',
        tone: 'danger',
      });
    } finally {
      setIsPurging(false);
    }
  };

  const filterPills: Array<{ key: InviteFilterKey; label: string; count: number }> = [
    { key: 'active', label: 'Aktif', count: counts.active },
    { key: 'used', label: 'Terpakai', count: counts.used },
    { key: 'revoked', label: 'Dicabut', count: counts.revoked },
    { key: 'all', label: 'Semua', count: counts.total },
  ];

  return (
    <div className="space-y-4">
      {/* Generator Kode Undangan 4 Angka */}
      <ClayCard padding="md" className="space-y-3">
        <div>
          <h2 className="m-0 text-sm font-extrabold tracking-tight">
            Buat Kode Undangan 4 Angka
          </h2>
          <p className="m-0 mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            Kode berlaku 24 jam, sekali pakai, dan terhapus otomatis bila kedaluwarsa.
          </p>
        </div>

        <form onSubmit={(e) => void handleCreate(e)} className="flex flex-col sm:flex-row gap-2.5 sm:items-end">
          <div className="flex-1">
            <ClayInput
              label="Catatan / Label (Opsional)"
              placeholder="Misal: Warung Pak Budi"
              maxLength={60}
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              disabled={isCreating}
            />
          </div>
          <ClayButton
            type="submit"
            variant="primary"
            size="md"
            loading={isCreating}
            leftIcon={<Plus className="w-4 h-4" />}
            className="w-full sm:w-auto shrink-0"
          >
            Buat Kode 4 Angka
          </ClayButton>
        </form>
      </ClayCard>

      {/* Banner Highlight Kode Baru */}
      {latestInvite ? (
        <div
          role="status"
          className="rounded-[12px] p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
          style={{
            background: 'var(--primary-tint)',
            border: '1px solid var(--border-strong)',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="tabular px-3 py-1.5 rounded-[10px] text-xl font-extrabold tracking-[0.22em] shrink-0"
              style={{
                fontFamily: 'var(--font-mono)',
                background: 'var(--bg-card)',
                color: 'var(--primary)',
                border: '1px solid var(--border)',
              }}
            >
              {latestInvite.code}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-extrabold truncate">
                {latestInvite.label ? `Kode untuk ${latestInvite.label}` : 'Kode undangan siap dikirim'}
              </div>
              <div className="text-[11px] mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                {formatExpiryCountdown(latestInvite.expiresAt)} · 1 kali pakai
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <ClayButton
              type="button"
              variant="secondary"
              size="sm"
              leftIcon={<Copy className="w-3.5 h-3.5" />}
              onClick={() => void handleCopyCode(latestInvite.code)}
            >
              Salin Kode
            </ClayButton>
            <ClayButton
              type="button"
              variant="primary"
              size="sm"
              leftIcon={<MessageCircle className="w-3.5 h-3.5" />}
              onClick={() => void handleCopyWaMessage(latestInvite)}
            >
              Salin Pesan WA
            </ClayButton>
            <button
              type="button"
              aria-label="Tutup highlight kode"
              onClick={() => setLatestInvite(null)}
              className="w-8 h-8 rounded-[8px] inline-flex items-center justify-center cursor-pointer bg-transparent"
              style={{ color: 'var(--text-secondary)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : null}

      {/* Filter Pills + Bersihkan Riwayat */}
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

        {historyCount > 0 ? (
          <ClayButton
            type="button"
            variant="secondary"
            size="sm"
            leftIcon={<Trash2 className="w-3.5 h-3.5" />}
            onClick={() => setPurgeOpen(true)}
          >
            {`Bersihkan Riwayat (${historyCount})`}
          </ClayButton>
        ) : null}
      </div>

      {/* Daftar Kode Undangan */}
      <ClayCard padding="none" className="overflow-hidden">
        {isLoading && invites.length === 0 ? (
          <div className="p-4 space-y-2.5">
            <div className="clay-skeleton h-12 rounded-[10px]" />
            <div className="clay-skeleton h-12 rounded-[10px]" />
          </div>
        ) : filteredInvites.length === 0 ? (
          <div className="p-8 text-center">
            <KeyRound className="w-6 h-6 mx-auto mb-2" style={{ color: 'var(--text-muted)' }} />
            <div className="text-sm font-bold">Belum ada kode undangan</div>
            <p className="m-0 mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              {filter === 'active'
                ? 'Buat kode undangan 4 angka di atas untuk dibagikan ke pemilik warung.'
                : 'Belum ada kode pada kategori ini.'}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {filteredInvites.map((invite) => {
              const isBusy = busyCode === invite.code;
              return (
                <div
                  key={invite.code}
                  className="px-3.5 sm:px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0">
                    <div
                      className="tabular px-2.5 py-1 rounded-[8px] text-sm font-extrabold tracking-[0.18em] shrink-0"
                      style={{
                        fontFamily: 'var(--font-mono)',
                        background: 'var(--bg-subtle)',
                        border: '1px solid var(--border)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      {invite.code}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <InviteStatusBadge status={invite.status} />
                        {invite.label ? (
                          <span className="text-xs font-bold truncate">{invite.label}</span>
                        ) : null}
                      </div>

                      <div className="text-[11px] mt-1" style={{ color: 'var(--text-muted)' }}>
                        {invite.status === 'active' ? (
                          <span className="tabular">
                            {`${formatExpiryCountdown(invite.expiresAt)} · Dibuat ${formatShortDateTime(invite.createdAt)}`}
                          </span>
                        ) : invite.status === 'used' ? (
                          <span>
                            Dipakai oleh{' '}
                            <strong style={{ color: 'var(--text-primary)' }}>
                              {invite.usedByNamaWarung || 'Warung'}
                            </strong>
                            {invite.usedByNomorWa ? ` (${invite.usedByNomorWa})` : ''}
                            {` · ${formatShortDateTime(invite.usedAt)}`}
                          </span>
                        ) : (
                          <span>{`Dicabut · ${formatShortDateTime(invite.revokedAt)}`}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {invite.status === 'active' ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleCopyWaMessage(invite)}
                        className="clay-press h-8 px-2.5 rounded-[8px] text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        style={{
                          background: 'var(--primary-tint)',
                          color: 'var(--primary)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        <Check className="w-3 h-3 hidden" />
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Salin Pesan WA</span>
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setRevokeTarget(invite)}
                        className="clay-press h-8 px-2.5 rounded-[8px] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        style={{
                          background: 'var(--debt-tint)',
                          color: 'var(--debt)',
                          border: '1px solid var(--debt-border)',
                        }}
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Cabut</span>
                      </button>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </ClayCard>

      <ConfirmDialog
        open={revokeTarget !== null}
        title={`Cabut Kode ${revokeTarget?.code ?? ''}?`}
        description="Kode undangan yang dicabut tidak lagi bisa dipakai untuk mendaftar."
        confirmLabel="Cabut Kode"
        tone="danger"
        loading={busyCode !== null}
        onConfirm={handleConfirmRevoke}
        onCancel={() => {
          if (!busyCode) setRevokeTarget(null);
        }}
      />

      <ConfirmDialog
        open={purgeOpen}
        title="Bersihkan Riwayat Kode Undangan?"
        description={`Seluruh ${historyCount} kode berstatus Terpakai/Dicabut akan dihapus permanen. Kode yang masih Aktif tidak akan terpengaruh.`}
        confirmLabel="Bersihkan Riwayat"
        tone="danger"
        loading={isPurging}
        onConfirm={handleConfirmPurge}
        onCancel={() => {
          if (!isPurging) setPurgeOpen(false);
        }}
      />
    </div>
  );
}
