import type { ReactNode } from 'react';
import { BarChart3, Home, User } from 'lucide-react';
import { triggerHaptic } from '../../hooks';

export type MainTabId = 'beranda' | 'rekap' | 'akun';

export interface BottomNavBarProps {
  activeTab: MainTabId;
  onSelectTab: (tab: MainTabId) => void;
  hasAccountAlert?: boolean;
  onActiveTabReselect?: (tab: MainTabId) => void;
}

interface NavTabItem {
  id: MainTabId;
  label: string;
  renderIcon: (active: boolean) => ReactNode;
}

export function scrollAppToTop(): void {
  if (typeof window === 'undefined') return;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  const frame = document.querySelector<HTMLElement>('[data-app-scroll-frame="true"]');
  if (frame && frame.scrollTop > 0) {
    frame.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

const NAV_TABS: NavTabItem[] = [
  {
    id: 'beranda',
    label: 'Beranda',
    renderIcon: (active) => (
      <Home className="w-[19px] h-[19px]" strokeWidth={active ? 2.4 : 2} />
    ),
  },
  {
    id: 'rekap',
    label: 'Rekap',
    renderIcon: (active) => (
      <BarChart3 className="w-[19px] h-[19px]" strokeWidth={active ? 2.4 : 2} />
    ),
  },
  {
    id: 'akun',
    label: 'Akun',
    renderIcon: (active) => (
      <User className="w-[19px] h-[19px]" strokeWidth={active ? 2.4 : 2} />
    ),
  },
];

export function BottomNavBar({
  activeTab,
  onSelectTab,
  hasAccountAlert = false,
  onActiveTabReselect,
}: BottomNavBarProps) {
  const handleTabClick = (tab: MainTabId) => {
    triggerHaptic(8);
    if (tab === activeTab) {
      scrollAppToTop();
      onActiveTabReselect?.(tab);
      return;
    }
    onSelectTab(tab);
  };

  return (
    <nav
      aria-label="Navigasi utama"
      className="sticky bottom-0 z-30 mt-auto grid grid-cols-3 px-2 pt-1.5 pb-[calc(0.5rem+env(safe-area-inset-bottom))] sm:pb-2.5 backdrop-blur-md"
      style={{
        background: 'var(--clay-bottom-bar-bg)',
        borderTop: '1px solid var(--border)',
      }}
    >
      {NAV_TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        const showAlertDot = tab.id === 'akun' && hasAccountAlert;

        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => handleTabClick(tab.id)}
            aria-current={isActive ? 'page' : undefined}
            aria-label={
              showAlertDot ? `${tab.label} (ada sinkronisasi perlu dicek)` : tab.label
            }
            className="clay-press flex flex-col items-center justify-center gap-0.5 py-1 rounded-[12px] border-0 bg-transparent cursor-pointer transition-colors"
            style={{
              color: isActive ? 'var(--primary)' : 'var(--text-muted)',
            }}
          >
            <span
              className="relative px-4 py-1 rounded-full inline-flex items-center justify-center transition-colors"
              style={{
                background: isActive ? 'var(--primary-tint)' : 'transparent',
              }}
            >
              {tab.renderIcon(isActive)}
              {showAlertDot ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0.5 right-2.5 w-2 h-2 rounded-full"
                  style={{
                    background: 'var(--debt)',
                    boxShadow: '0 0 0 2px var(--bg-card)',
                  }}
                />
              ) : null}
            </span>
            <span className={`text-[11px] leading-tight ${isActive ? 'font-extrabold' : 'font-semibold'}`}>
              {tab.label}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
