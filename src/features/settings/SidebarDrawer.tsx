import { useEffect, type ReactNode } from 'react';
import { ChevronRight, Info, LogOut, Palette, RefreshCw, Settings, X } from 'lucide-react';
import { ConnectionBadge } from '../../components/layout';
import { ClayButton, ClayCard, IconButton, useBodyScrollLock } from '../../components/ui';
import { APP_VERSION } from './settingsUtils';

export interface SidebarDrawerProps {
  open: boolean;
  namaWarung: string;
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  onClose: () => void;
  onOpenSettings: () => void;
  onOpenTheme: () => void;
  onSyncNow: () => void;
  onOpenAbout: () => void;
  onRequestLogout: () => void;
}

interface SidebarMenuRowProps {
  icon: ReactNode;
  label: string;
  subtitle?: string;
  badgeCount?: number;
  hasDivider?: boolean;
  onClick: () => void;
}

function SidebarMenuRow({
  icon,
  label,
  subtitle,
  badgeCount = 0,
  hasDivider = false,
  onClick,
}: SidebarMenuRowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="clay-press w-full px-3.5 py-3 flex items-center justify-between gap-3 text-left cursor-pointer bg-transparent hover:bg-[var(--bg-subtle)] transition"
      style={{
        color: 'var(--text-primary)',
        borderTop: hasDivider ? '1px solid var(--border-input)' : 'none',
      }}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span
          className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
          style={{
            background: 'var(--primary-tint)',
            color: 'var(--primary)',
          }}
        >
          {icon}
        </span>

        <div className="min-w-0">
          <div className="text-sm font-bold tracking-tight truncate">{label}</div>
          {subtitle ? (
            <div
              className="text-[11px] font-medium truncate mt-0.5"
              style={{ color: 'var(--text-secondary)' }}
            >
              {subtitle}
            </div>
          ) : null}
        </div>
      </div>

      {badgeCount > 0 ? (
        <span
          className="tabular min-w-[24px] h-6 px-2 rounded-full inline-flex items-center justify-center text-[11px] font-extrabold shrink-0"
          style={{
            background: 'var(--brand-grad)',
            color: 'var(--text-on-brand)',
          }}
        >
          {badgeCount}
        </span>
      ) : (
        <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
      )}
    </button>
  );
}

export function SidebarDrawer({
  open,
  namaWarung,
  isOnline,
  isSyncing,
  pendingCount,
  onClose,
  onOpenSettings,
  onOpenTheme,
  onSyncNow,
  onOpenAbout,
  onRequestLogout,
}: SidebarDrawerProps) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="drawer-backdrop animate-fade-in fixed inset-0 z-50 flex justify-center sm:py-6 sm:px-4"
      style={{ background: 'var(--backdrop)' }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="w-full sm:max-w-[390px] h-full flex sm:rounded-[34px] overflow-hidden"
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            onClose();
          }
        }}
      >
        <aside
          role="dialog"
          aria-modal="true"
          aria-label="Menu navigasi warung"
          className="animate-drawer-in w-[285px] max-w-[84%] h-full flex flex-col justify-between overflow-y-auto"
          style={{
            background: 'var(--bg-app)',
            borderRight: '1.5px solid var(--border-clay)',
            boxShadow: 'var(--clay-popover-shadow)',
            color: 'var(--text-primary)',
          }}
        >
          <div className="flex-1 flex flex-col">
            <div
              className="px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-4 rounded-br-[26px]"
              style={{
                background: 'var(--brand-grad)',
                color: 'var(--text-on-brand)',
                boxShadow: 'var(--clay-hero-shadow)',
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-base font-extrabold tracking-tight truncate">
                    {namaWarung}
                  </div>
                  <div
                    className="text-xs font-semibold mt-0.5"
                    style={{ color: 'var(--text-on-brand)', opacity: 0.85 }}
                  >
                    Kasbonin
                  </div>
                </div>

                <IconButton variant="onDark" aria-label="Tutup menu" onClick={onClose}>
                  <X className="w-4 h-4" />
                </IconButton>
              </div>

              <div className="mt-3">
                <ConnectionBadge
                  isOnline={isOnline}
                  pendingCount={pendingCount}
                  isSyncing={isSyncing}
                  onDark
                />
              </div>
            </div>

            <nav aria-label="Menu utama" className="p-4 flex-1 flex flex-col justify-end">
              <ClayCard padding="none" className="overflow-hidden">
                <SidebarMenuRow
                  icon={<Settings className="w-4 h-4" />}
                  label="Pengaturan Akun"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                />

                <SidebarMenuRow
                  icon={<Palette className="w-4 h-4" />}
                  label="Tampilan & Tema"
                  hasDivider
                  onClick={() => {
                    onClose();
                    onOpenTheme();
                  }}
                />

                <SidebarMenuRow
                  icon={<RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />}
                  label="Sinkronisasi Data"
                  badgeCount={pendingCount}
                  hasDivider
                  onClick={() => {
                    onClose();
                    onSyncNow();
                  }}
                />

                <SidebarMenuRow
                  icon={<Info className="w-4 h-4" />}
                  label="Tentang Aplikasi"
                  subtitle={`Kelompok 2 RPL · ${APP_VERSION}`}
                  hasDivider
                  onClick={() => {
                    onClose();
                    onOpenAbout();
                  }}
                />
              </ClayCard>
            </nav>
          </div>

          <div
            className="px-4 pt-3 pb-[calc(4.25rem+env(safe-area-inset-bottom))] sm:p-4"
            style={{
              borderTop: '1px solid var(--border-input)',
            }}
          >
            <ClayButton
              variant="debt"
              size="md"
              fullWidth
              leftIcon={<LogOut className="w-4 h-4" />}
              onClick={() => {
                onClose();
                onRequestLogout();
              }}
            >
              Keluar dari Akun
            </ClayButton>
          </div>
        </aside>
      </div>
    </div>
  );
}
