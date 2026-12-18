import type { ReactNode } from 'react';
import { Database, KeyRound, LogOut, Moon, RefreshCw, Sun, Users } from 'lucide-react';
import { useTheme } from '../../hooks';
import { formatStorageBytes, formatUsagePercent } from './adminApi';

export type AdminTabKey = 'accounts' | 'invites' | 'storage';

export interface AdminShellProps {
  adminUsername: string;
  activeTab: AdminTabKey;
  pendingCount: number;
  activeInvitesCount: number;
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

const TAB_TITLES: Record<AdminTabKey, string> = {
  accounts: 'Akun Warung',
  invites: 'Kode Undangan',
  storage: 'Penyimpanan DB',
};

export function AdminShell({
  adminUsername,
  activeTab,
  pendingCount,
  activeInvitesCount,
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
      className="min-h-dvh w-full grid grid-cols-1 md:grid-cols-[220px_1fr]"
      style={{ background: 'var(--bg-app)', color: 'var(--text-primary)' }}
    >
      {/* DESKTOP SIDEBAR (ramping, Quiet Chrome; disembunyikan di HP) */}
      <aside
        className="hidden md:flex md:sticky md:top-0 md:h-dvh md:overflow-y-auto flex-col justify-between p-4 border-r"
        style={{
          background: 'var(--bg-sidebar)',
          borderColor: 'var(--border)',
        }}
      >
        <div className="space-y-5">
          <div className="flex items-center gap-2.5 px-1">
            <div
              aria-hidden="true"
              className="w-7 h-7 rounded-[9px] flex items-center justify-center text-white font-extrabold text-xs shrink-0"
              style={{
                background: 'var(--brand-grad)',
              }}
            >
              K
            </div>
            <div className="min-w-0">
              <div className="text-[13px] font-extrabold leading-tight truncate">Kasbonin</div>
              <div className="text-[11px] font-medium truncate" style={{ color: 'var(--text-muted)' }}>
                Panel Admin
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div
              className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Navigasi
            </div>
            <nav aria-label="Menu Panel Admin" className="flex flex-col gap-1">
              <button
                type="button"
                onClick={() => onSelectTab('accounts')}
                aria-current={activeTab === 'accounts' ? 'page' : undefined}
                className="clay-press flex items-center justify-between gap-2 px-2.5 py-2 rounded-[9px] text-xs font-bold cursor-pointer transition"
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
                  <Users className="w-3.5 h-3.5 shrink-0" />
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
                onClick={() => onSelectTab('invites')}
                aria-current={activeTab === 'invites' ? 'page' : undefined}
                className="clay-press flex items-center justify-between gap-2 px-2.5 py-2 rounded-[9px] text-xs font-bold cursor-pointer transition"
                style={
                  activeTab === 'invites'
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
                  <KeyRound className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Kode Undangan</span>
                </span>
                {activeInvitesCount > 0 ? (
                  <span
                    className="tabular px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0"
                    style={{
                      background: 'var(--bg-subtle)',
                      color: 'var(--text-secondary)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {activeInvitesCount}
                  </span>
                ) : null}
              </button>

              <button
                type="button"
                onClick={() => onSelectTab('storage')}
                aria-current={activeTab === 'storage' ? 'page' : undefined}
                className="clay-press flex items-center gap-2 px-2.5 py-2 rounded-[9px] text-xs font-bold cursor-pointer transition"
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
                <Database className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">Penyimpanan DB</span>
              </button>
            </nav>
          </div>
        </div>

        {/* Desktop Footer */}
        <div
          className="flex flex-col gap-3 pt-3 border-t"
          style={{ borderColor: 'var(--border)' }}
        >
          {storageUsage ? (
            <div
              className="p-2.5 rounded-[10px] space-y-1.5"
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
              Admin
            </div>
            <div
              className="text-[11px] font-bold truncate mt-0.5"
              style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}
            >
              {adminUsername}
            </div>
          </div>

          <button
            type="button"
            onClick={onRequestLogout}
            className="clay-press w-full flex items-center justify-between px-2.5 py-2 rounded-[9px] text-xs font-bold cursor-pointer bg-transparent hover:bg-[var(--bg-hover)] transition"
            style={{ color: 'var(--debt)' }}
          >
            <span>Keluar</span>
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </aside>

      {/* MAIN AREA */}
      <div className="flex flex-col min-w-0 min-h-0">
        {/* 1 TopBar Ringkas (Desktop: breadcrumb + aksi; HP: judul aktif + refresh/tema/keluar + aksi) */}
        <header
          className="sticky top-0 z-20 h-14 px-3.5 sm:px-6 lg:px-8 border-b flex items-center justify-between gap-2.5 shrink-0 backdrop-blur-md"
          style={{
            background: 'var(--clay-bottom-bar-bg)',
            borderColor: 'var(--border)',
          }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <div
              aria-hidden="true"
              className="md:hidden w-7 h-7 rounded-[8px] flex items-center justify-center text-white font-extrabold text-xs shrink-0"
              style={{ background: 'var(--brand-grad)' }}
            >
              K
            </div>
            <span className="hidden md:inline text-xs" style={{ color: 'var(--text-muted)' }}>
              Admin
            </span>
            <span className="hidden md:inline text-xs" style={{ color: 'var(--border-strong)' }}>
              /
            </span>
            <span className="font-extrabold text-sm truncate">{TAB_TITLES[activeTab]}</span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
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
              }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`.trim()} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Aktifkan Mode Terang' : 'Aktifkan Mode Gelap'}
              title={isDark ? 'Mode Terang' : 'Mode Gelap'}
              className="clay-press w-8 h-8 rounded-[9px] inline-flex items-center justify-center cursor-pointer"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
              }}
            >
              {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>

            {topbarAction}

            <button
              type="button"
              onClick={onRequestLogout}
              aria-label="Keluar dari Panel Admin"
              title="Keluar"
              className="md:hidden clay-press w-8 h-8 rounded-[9px] inline-flex items-center justify-center cursor-pointer"
              style={{
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                color: 'var(--debt)',
              }}
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </header>

        <main className="p-3.5 sm:p-6 lg:px-8 lg:py-6 pb-24 md:pb-8 flex-1 min-w-0">
          <div className="mx-auto w-full max-w-[1040px]">{children}</div>
        </main>
      </div>

      {/* MOBILE BOTTOM NAV (3 Tab: Akun · Kode · Storage) */}
      <nav
        aria-label="Navigasi Panel Admin Mobile"
        className="md:hidden fixed bottom-0 inset-x-0 z-30 border-t grid grid-cols-3 h-16 px-2 backdrop-blur-md"
        style={{
          background: 'var(--clay-bottom-bar-bg)',
          borderColor: 'var(--border)',
        }}
      >
        {(
          [
            { key: 'accounts', label: 'Akun', Icon: Users, badge: pendingCount },
            { key: 'invites', label: 'Kode', Icon: KeyRound, badge: activeInvitesCount },
            { key: 'storage', label: 'Storage', Icon: Database, badge: 0 },
          ] as const
        ).map(({ key, label, Icon, badge }) => {
          const active = activeTab === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectTab(key)}
              aria-current={active ? 'page' : undefined}
              className="flex flex-col items-center justify-center gap-0.5 text-[11px] font-bold cursor-pointer bg-transparent border-0 relative"
              style={{
                color: active ? 'var(--primary)' : 'var(--text-muted)',
              }}
            >
              <span className="relative inline-flex items-center justify-center">
                <Icon className="w-4 h-4" />
                {badge > 0 ? (
                  <span
                    className="tabular absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-extrabold inline-flex items-center justify-center"
                    style={{
                      background: key === 'accounts' ? 'var(--warn-tint)' : 'var(--primary-tint)',
                      color: key === 'accounts' ? 'var(--warn)' : 'var(--primary)',
                      border: `1px solid ${key === 'accounts' ? 'var(--warn-border)' : 'var(--border)'}`,
                    }}
                  >
                    {badge}
                  </span>
                ) : null}
              </span>
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
