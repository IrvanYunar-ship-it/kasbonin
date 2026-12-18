import type { ReactNode } from 'react';
import { Database, LogOut, Moon, RefreshCw, Sun, Users } from 'lucide-react';
import { useTheme } from '../../hooks';
import { formatStorageBytes, formatUsagePercent } from './adminApi';

export type AdminTabKey = 'accounts' | 'storage';

export interface AdminShellProps {
  adminEmail: string;
  activeTab: AdminTabKey;
  pendingCount: number;
  storageUsage?: {
    usedBytes: number;
    limitBytes: number;
    usagePercent: number;
    status: 'normal' | 'warning' | 'critical';
  } | null;
  isRefreshing?: boolean;
  onSelectTab: (tab: AdminTabKey) => void;
  onRefresh: () => void;
  onRequestLogout: () => void;
  topbarAction?: ReactNode;
  children: ReactNode;
}

export function AdminShell({
  adminEmail,
  activeTab,
  pendingCount,
  storageUsage,
  isRefreshing = false,
  onSelectTab,
  onRefresh,
  onRequestLogout,
  topbarAction,
  children,
}: AdminShellProps) {
  const { isDark, toggleTheme } = useTheme();

  const quotaColor =
    storageUsage?.status === 'critical'
      ? 'var(--debt)'
      : storageUsage?.status === 'warning'
        ? 'var(--warn)'
        : 'var(--paid)';

  const barWidth = storageUsage
    ? Math.min(100, Math.max(storageUsage.usedBytes > 0 ? 3 : 0, storageUsage.usagePercent))
    : 0;

  return (
    <div
      className="min-h-dvh w-full sm:py-6 sm:px-4 md:px-6"
      style={{ background: 'var(--bg-outer)', color: 'var(--text-primary)' }}
    >
      <div
        className="mx-auto w-full max-w-[1040px] min-h-dvh sm:min-h-[calc(100dvh-3rem)] sm:rounded-[18px] overflow-hidden grid grid-cols-1 md:grid-cols-[220px_1fr]"
        style={{
          background: 'var(--bg-app)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--clay-card-shadow)',
        }}
      >
        {/* SIDEBAR (Mobile top bar + Desktop left sidebar) */}
        <aside
          className="border-b md:border-b-0 md:border-r flex flex-col justify-between p-3.5 md:p-4"
          style={{
            background: 'var(--bg-sidebar)',
            borderColor: 'var(--border)',
          }}
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 px-0.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  aria-hidden="true"
                  className="w-8 h-8 rounded-[10px] flex items-center justify-center text-white font-extrabold text-sm shrink-0"
                  style={{
                    background: 'var(--brand-grad)',
                    boxShadow: 'var(--clay-btn-shadow)',
                  }}
                >
                  K
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-extrabold leading-tight truncate">Kasbonin</div>
                  <div className="text-[11px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                    Panel Admin
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 md:hidden">
                <button
                  type="button"
                  onClick={toggleTheme}
                  aria-label={isDark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
                  className="clay-press w-8 h-8 rounded-[8px] inline-flex items-center justify-center cursor-pointer"
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    color: 'var(--text-secondary)',
                  }}
                >
                  {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={onRequestLogout}
                  className="clay-press h-8 px-2.5 rounded-[8px] text-xs font-bold cursor-pointer"
                  style={{
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border)',
                    color: 'var(--debt)',
                  }}
                >
                  Keluar
                </button>
              </div>
            </div>

            <div className="space-y-1">
              <div
                className="hidden md:block px-2 pb-1 text-[10px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Manajemen
              </div>
              <nav aria-label="Menu Panel Admin" className="grid grid-cols-2 md:grid-cols-1 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectTab('accounts')}
                  aria-current={activeTab === 'accounts' ? 'page' : undefined}
                  className="clay-press flex items-center justify-center md:justify-between gap-2 px-2.5 py-2 rounded-[10px] text-xs font-bold cursor-pointer transition"
                  style={
                    activeTab === 'accounts'
                      ? {
                          background: 'var(--primary-tint)',
                          color: 'var(--primary)',
                          border: '1px solid var(--border)',
                        }
                      : {
                          background: 'transparent',
                          color: 'var(--text-secondary)',
                          border: '1px solid transparent',
                        }
                  }
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Users className="w-4 h-4 shrink-0" />
                    <span className="truncate">Akun Warung</span>
                  </span>
                  {pendingCount > 0 ? (
                    <span
                      className="tabular px-1.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0"
                      style={{
                        background: 'var(--warn-tint)',
                        color: 'var(--warn)',
                        border: '1px solid var(--warn-border)',
                      }}
                    >
                      {pendingCount}
                    </span>
                  ) : null}
                </button>

                <button
                  type="button"
                  onClick={() => onSelectTab('storage')}
                  aria-current={activeTab === 'storage' ? 'page' : undefined}
                  className="clay-press flex items-center justify-center md:justify-start gap-2 px-2.5 py-2 rounded-[10px] text-xs font-bold cursor-pointer transition"
                  style={
                    activeTab === 'storage'
                      ? {
                          background: 'var(--primary-tint)',
                          color: 'var(--primary)',
                          border: '1px solid var(--border)',
                        }
                      : {
                          background: 'transparent',
                          color: 'var(--text-secondary)',
                          border: '1px solid transparent',
                        }
                  }
                >
                  <Database className="w-4 h-4 shrink-0" />
                  <span className="truncate">Penyimpanan DB</span>
                </button>
              </nav>
            </div>
          </div>

          {/* Desktop Footer */}
          <div
            className="hidden md:flex flex-col gap-3 pt-3 border-t"
            style={{ borderColor: 'var(--border)' }}
          >
            {storageUsage ? (
              <div
                className="p-2.5 rounded-[12px] space-y-1.5"
                style={{
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border)',
                }}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold" style={{ color: 'var(--text-secondary)' }}>
                    Kuota Spark
                  </span>
                  <span className="tabular font-extrabold" style={{ color: quotaColor }}>
                    {formatUsagePercent(storageUsage.usagePercent)}
                  </span>
                </div>
                <div
                  className="w-full h-1.5 rounded-full overflow-hidden"
                  style={{ background: 'var(--border)' }}
                >
                  <div
                    className="h-full rounded-full transition-all"
                    style={{ width: `${barWidth}%`, background: quotaColor }}
                  />
                </div>
                <div className="tabular text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  {`${formatStorageBytes(storageUsage.usedBytes)} / ${formatStorageBytes(storageUsage.limitBytes)}`}
                </div>
              </div>
            ) : null}

            <div className="px-2">
              <div className="text-[10px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                Masuk sebagai
              </div>
              <div
                className="text-[11px] font-bold truncate mt-0.5"
                style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}
              >
                {adminEmail}
              </div>
            </div>

            <button
              type="button"
              onClick={onRequestLogout}
              className="clay-press w-full flex items-center justify-between px-2.5 py-2 rounded-[10px] text-xs font-bold cursor-pointer bg-transparent hover:bg-[var(--bg-hover)] transition"
              style={{ color: 'var(--debt)' }}
            >
              <span>Keluar</span>
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </aside>

        {/* MAIN AREA */}
        <div className="flex flex-col min-w-0">
          <header
            className="h-13 px-4 sm:px-5 border-b flex items-center justify-between gap-3 shrink-0"
            style={{
              background: 'var(--bg-card)',
              borderColor: 'var(--border)',
            }}
          >
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span style={{ color: 'var(--text-muted)' }}>Admin</span>
              <span style={{ color: 'var(--border-strong)' }}>/</span>
              <span className="font-extrabold truncate">
                {activeTab === 'accounts' ? 'Akun Warung' : 'Penyimpanan DB'}
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing}
                aria-label="Muat ulang data admin"
                className="clay-press w-8 h-8 rounded-[9px] inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-secondary)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`.trim()} />
              </button>

              <button
                type="button"
                onClick={toggleTheme}
                aria-label={isDark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
                title={isDark ? 'Mode Terang' : 'Mode Gelap'}
                className="hidden md:inline-flex clay-press w-8 h-8 rounded-[9px] items-center justify-center cursor-pointer"
                style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  color: 'var(--text-secondary)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
              </button>

              {topbarAction}
            </div>
          </header>

          <main className="p-4 sm:p-5 flex-1 min-w-0">{children}</main>
        </div>
      </div>
    </div>
  );
}
