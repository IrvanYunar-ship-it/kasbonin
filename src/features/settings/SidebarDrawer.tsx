import { useEffect, useRef, useState, type ReactNode, type TouchEvent } from 'react';
import { BarChart3, ChevronRight, Info, LogOut, Palette, Settings } from 'lucide-react';
import { ConnectionBadge } from '../../components/layout';
import { AppLogo, ClayButton, ClayCard, useBodyScrollLock } from '../../components/ui';
import { useOnlineStatus, useTheme, useToast } from '../../hooks';

export interface SidebarDrawerProps {
  open: boolean;
  namaWarung: string;
  onClose: () => void;
  onManualSync?: () => void | Promise<void>;
  onOpenRekap: () => void;
  onOpenSettings: () => void;
  onOpenTheme: () => void;
  onOpenAbout: () => void;
  onRequestLogout: () => void;
}

interface SidebarMenuRowProps {
  icon: ReactNode;
  label: string;
  subtitle: ReactNode;
  hasDivider?: boolean;
  onClick: () => void;
}

function SidebarMenuRow({
  icon,
  label,
  subtitle,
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
      <div className="flex items-center gap-3 min-w-0 flex-1">
        <span
          className="w-9 h-9 rounded-[12px] inline-flex items-center justify-center shrink-0"
          style={{
            background: 'var(--primary-tint)',
            color: 'var(--primary)',
          }}
        >
          {icon}
        </span>

        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold tracking-tight truncate">{label}</div>
          <div
            className="text-[11px] font-normal mt-0.5 flex items-center gap-1.5 min-w-0"
            style={{ color: 'var(--text-secondary)' }}
          >
            {typeof subtitle === 'string' ? <span className="truncate">{subtitle}</span> : subtitle}
          </div>
        </div>
      </div>

      <ChevronRight className="w-4 h-4 shrink-0" style={{ color: 'var(--text-muted)' }} />
    </button>
  );
}

export function SidebarDrawer({
  open,
  namaWarung,
  onClose,
  onManualSync,
  onOpenRekap,
  onOpenSettings,
  onOpenTheme,
  onOpenAbout,
  onRequestLogout,
}: SidebarDrawerProps) {
  useBodyScrollLock(open);
  const { theme, themes } = useTheme();
  const { isOnline, isSyncing, pendingCount, failedCount } = useOnlineStatus();
  const { showToast } = useToast();
  const activeTheme = themes.find((item) => item.id === theme) ?? themes[0];

  const canTapSyncBadge = !isSyncing && (!isOnline || pendingCount > 0 || failedCount > 0);
  const handleSyncBadgeClick = () => {
    if (isSyncing) return;
    if (!isOnline) {
      showToast({
        message: 'Perangkat sedang offline. Catatan tetap tersimpan aman di HP.',
        tone: 'info',
      });
      return;
    }
    if ((pendingCount > 0 || failedCount > 0) && onManualSync) {
      void onManualSync();
    }
  };

  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [hasDragged, setHasDragged] = useState(false);
  const dragOffsetRef = useRef(0);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    time: number;
    axis: 'x' | 'y' | null;
  } | null>(null);

  const resetSwipeState = () => {
    dragOffsetRef.current = 0;
    touchStartRef.current = null;
    setDragOffset(0);
    setIsDragging(false);
    setHasDragged(false);
  };

  useEffect(() => {
    if (!open) {
      resetSwipeState();
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleTouchStart = (event: TouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) return;
    const touch = event.touches[0];
    touchStartRef.current = {
      x: touch.clientX,
      y: touch.clientY,
      time: Date.now(),
      axis: null,
    };
  };

  const handleTouchMove = (event: TouchEvent<HTMLElement>) => {
    const start = touchStartRef.current;
    if (!start || event.touches.length !== 1) return;

    const touch = event.touches[0];
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;

    if (start.axis === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx) || dx >= 0) {
        start.axis = 'y';
        return;
      }
      start.axis = 'x';
      setHasDragged(true);
      setIsDragging(true);
    }

    if (start.axis !== 'x') return;
    const nextOffset = Math.min(0, dx);
    dragOffsetRef.current = nextOffset;
    setDragOffset(nextOffset);
  };

  const handleTouchEnd = () => {
    const start = touchStartRef.current;
    if (!start || start.axis !== 'x') {
      touchStartRef.current = null;
      return;
    }

    const finalOffset = dragOffsetRef.current;
    const elapsed = Date.now() - start.time;
    touchStartRef.current = null;
    dragOffsetRef.current = 0;
    setIsDragging(false);
    setDragOffset(0);

    if (finalOffset <= -64 || (finalOffset <= -36 && elapsed < 250)) {
      onClose();
    }
  };

  const handleTouchCancel = () => {
    resetSwipeState();
  };

  if (!open) return null;

  return (
    <div
      className="drawer-backdrop animate-fade-in fixed inset-0 z-50 flex justify-center sm:items-center sm:py-6 sm:px-4"
      style={{ background: 'var(--backdrop)' }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="w-full sm:max-w-[390px] h-full sm:h-[min(844px,calc(100dvh-3rem))] flex sm:rounded-[34px] overflow-hidden"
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
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
          className={`${
            hasDragged ? '' : 'animate-drawer-in '
          }w-[300px] max-w-[85%] h-full flex flex-col justify-between overflow-y-auto`}
          style={{
            background: 'var(--bg-app)',
            borderRight: '1.5px solid var(--border-clay)',
            boxShadow: 'var(--clay-popover-shadow)',
            color: 'var(--text-primary)',
            touchAction: 'pan-y',
            transform: hasDragged ? `translateX(${dragOffset}px)` : undefined,
            transition: hasDragged
              ? isDragging
                ? 'none'
                : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)'
              : undefined,
          }}
        >
          <div>
            <div
              className="px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-4 rounded-br-[24px]"
              style={{
                background: 'var(--brand-grad)',
                color: 'var(--text-on-brand)',
                boxShadow: 'var(--clay-hero-shadow)',
              }}
            >
              <div className="flex items-center gap-3 min-w-0">
                <AppLogo size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="text-base font-extrabold tracking-tight truncate">
                    {namaWarung}
                  </div>
                  <div
                    className="text-[11px] font-medium truncate"
                    style={{ color: 'var(--text-on-brand-soft)' }}
                  >
                    Kasbonin
                  </div>
                </div>
              </div>

              <div className="mt-2.5">
                <ConnectionBadge
                  isOnline={isOnline}
                  isSyncing={isSyncing}
                  pendingCount={pendingCount}
                  failedCount={failedCount}
                  onDark
                  onClick={canTapSyncBadge ? handleSyncBadgeClick : undefined}
                />
              </div>
            </div>

            <nav aria-label="Menu navigasi" className="p-4 flex flex-col gap-4">
              <section className="flex flex-col gap-1.5">
                <h2
                  className="m-0 px-1 text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Menu Utama
                </h2>
                <ClayCard padding="none" className="overflow-hidden">
                  <SidebarMenuRow
                    icon={<BarChart3 className="w-4 h-4" />}
                    label="Rekap Mingguan"
                    subtitle="Arus kas & grafik 7 hari"
                    onClick={() => {
                      onClose();
                      onOpenRekap();
                    }}
                  />

                  <SidebarMenuRow
                    icon={<Settings className="w-4 h-4" />}
                    label="Pengaturan Akun"
                    subtitle="Profil, sync & keamanan"
                    hasDivider
                    onClick={() => {
                      onClose();
                      onOpenSettings();
                    }}
                  />
                </ClayCard>
              </section>

              <section className="flex flex-col gap-1.5">
                <h2
                  className="m-0 px-1 text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: 'var(--text-muted)' }}
                >
                  Preferensi
                </h2>
                <ClayCard padding="none" className="overflow-hidden">
                  <SidebarMenuRow
                    icon={<Palette className="w-4 h-4" />}
                    label="Tampilan & Tema"
                    subtitle={
                      <>
                        <span
                          aria-hidden="true"
                          data-theme={theme}
                          className="w-2.5 h-2.5 rounded-full inline-block shrink-0"
                          style={{ background: 'var(--brand-grad)' }}
                        />
                        <span className="truncate">{activeTheme?.label ?? 'Violet Pink'}</span>
                      </>
                    }
                    onClick={() => {
                      onClose();
                      onOpenTheme();
                    }}
                  />

                  <SidebarMenuRow
                    icon={<Info className="w-4 h-4" />}
                    label="Tentang Aplikasi"
                    subtitle="Versi 1.0 · Kelompok 2 RPL"
                    hasDivider
                    onClick={() => {
                      onClose();
                      onOpenAbout();
                    }}
                  />
                </ClayCard>
              </section>
            </nav>
          </div>

          <div
            className="px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-4"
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
