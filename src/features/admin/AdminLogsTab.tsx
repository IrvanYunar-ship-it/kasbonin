import { useMemo, useState } from 'react';
import { History, Search } from 'lucide-react';
import { ClayCard } from '../../components/ui';
import type { AdminAuditAction, AdminAuditLogItem } from '../../types/api';

export interface AdminLogsTabProps {
  logs: AdminAuditLogItem[];
  isLoading: boolean;
}

type LogCategoryFilter = 'all' | 'accounts' | 'security' | 'storage';

const ACTION_META: Record<
  AdminAuditAction,
  {
    label: string;
    category: Exclude<LogCategoryFilter, 'all'>;
    tone: 'paid' | 'debt' | 'warn' | 'primary';
  }
> = {
  approve_warung: { label: 'Setujui Akun', category: 'accounts', tone: 'paid' },
  create_warung: { label: 'Tambah Akun', category: 'accounts', tone: 'paid' },
  enable_warung: { label: 'Aktifkan Akun', category: 'accounts', tone: 'paid' },
  update_warung: { label: 'Ubah Profil/Kuota', category: 'accounts', tone: 'primary' },
  disable_warung: { label: 'Nonaktifkan Akun', category: 'security', tone: 'warn' },
  reset_password: { label: 'Reset Password', category: 'security', tone: 'warn' },
  reject_warung: { label: 'Tolak Pendaftaran', category: 'accounts', tone: 'debt' },
  delete_warung: { label: 'Hapus Akun', category: 'accounts', tone: 'debt' },
  purge_pending: { label: 'Bersihkan Pending', category: 'accounts', tone: 'debt' },
  update_storage_config: { label: 'Ubah Kuota Sistem', category: 'storage', tone: 'primary' },
  purge_old_proofs: { label: 'Bersihkan Foto Lama', category: 'storage', tone: 'warn' },
};

function getToneStyle(tone: 'paid' | 'debt' | 'warn' | 'primary') {
  if (tone === 'paid') {
    return {
      background: 'var(--paid-tint)',
      color: 'var(--paid)',
      border: '1px solid var(--paid-border)',
    };
  }
  if (tone === 'debt') {
    return {
      background: 'var(--debt-tint)',
      color: 'var(--debt)',
      border: '1px solid var(--debt-border)',
    };
  }
  if (tone === 'warn') {
    return {
      background: 'var(--warn-tint)',
      color: 'var(--warn)',
      border: '1px solid var(--warn-border)',
    };
  }
  return {
    background: 'var(--primary-tint)',
    color: 'var(--primary)',
    border: '1px solid var(--border)',
  };
}

function formatLogTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(parsed);
}

export function AdminLogsTab({ logs, isLoading }: AdminLogsTabProps) {
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<LogCategoryFilter>('all');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((log) => {
      const meta = ACTION_META[log.action] ?? ACTION_META.update_warung;
      if (category !== 'all' && meta.category !== category) return false;
      if (!q) return true;
      return (
        log.summary.toLowerCase().includes(q) ||
        (log.targetName ?? '').toLowerCase().includes(q) ||
        log.actor.toLowerCase().includes(q) ||
        meta.label.toLowerCase().includes(q)
      );
    });
  }, [category, logs, search]);

  const filterPills: Array<{ key: LogCategoryFilter; label: string }> = [
    { key: 'all', label: 'Semua' },
    { key: 'accounts', label: 'Akun' },
    { key: 'security', label: 'Keamanan' },
    { key: 'storage', label: 'Penyimpanan' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
        <div className="relative w-full sm:max-w-xs">
          <Search
            className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--text-muted)' }}
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari aktivitas atau nama warung..."
            className="clay-input w-full !min-h-[38px] pl-9 pr-3 text-xs font-medium"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {filterPills.map((pill) => {
            const active = category === pill.key;
            return (
              <button
                key={pill.key}
                type="button"
                onClick={() => setCategory(pill.key)}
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
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      <ClayCard padding="none" className="overflow-hidden">
        {isLoading && logs.length === 0 ? (
          <div className="p-4 space-y-2.5">
            <div className="clay-skeleton h-14 rounded-[10px]" />
            <div className="clay-skeleton h-14 rounded-[10px]" />
            <div className="clay-skeleton h-14 rounded-[10px]" />
          </div>
        ) : filteredLogs.length === 0 ? (
          <div className="p-8 text-center">
            <div
              className="w-10 h-10 rounded-full mx-auto mb-2.5 flex items-center justify-center"
              style={{ background: 'var(--bg-subtle)', color: 'var(--text-muted)' }}
            >
              <History className="w-5 h-5" />
            </div>
            <div className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>
              Belum ada riwayat aktivitas
            </div>
            <p className="m-0 mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              {search.trim() || category !== 'all'
                ? 'Coba ubah kata kunci pencarian atau filter kategori.'
                : 'Setiap persetujuan akun, reset sandi, dan perubahan kuota akan tercatat di sini.'}
            </p>
          </div>
        ) : (
          <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {filteredLogs.map((log) => {
              const meta = ACTION_META[log.action] ?? ACTION_META.update_warung;
              return (
                <div
                  key={log.id}
                  className="px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className="inline-flex items-center px-2 py-0.5 rounded-[7px] text-[10px] font-bold"
                        style={getToneStyle(meta.tone)}
                      >
                        {meta.label}
                      </span>
                      <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        oleh <strong style={{ color: 'var(--text-secondary)' }}>{log.actor}</strong>
                      </span>
                    </div>
                    <p className="m-0 text-xs font-medium leading-snug" style={{ color: 'var(--text-primary)' }}>
                      {log.summary}
                    </p>
                  </div>

                  <div
                    className="tabular text-[11px] shrink-0 sm:text-right"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {formatLogTimestamp(log.createdAt)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </ClayCard>
    </div>
  );
}
