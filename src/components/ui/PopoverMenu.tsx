import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';
import { ClayButton } from './ClayButton';
import { useBodyScrollLock } from './Modal';

export interface PopoverMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

export interface PopoverMenuProps {
  items: PopoverMenuItem[];
  trigger?: ReactNode;
  ariaLabel?: string;
  align?: 'left' | 'right';
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(max-width: 639px)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }

    const mediaQuery = window.matchMedia('(max-width: 639px)');
    const handleChange = () => setIsMobile(mediaQuery.matches);
    handleChange();

    if (typeof mediaQuery.addEventListener === 'function') {
      mediaQuery.addEventListener('change', handleChange);
      return () => mediaQuery.removeEventListener('change', handleChange);
    }

    mediaQuery.addListener(handleChange);
    return () => mediaQuery.removeListener(handleChange);
  }, []);

  return isMobile;
}

export function PopoverMenu({
  items,
  trigger,
  ariaLabel = 'Buka menu opsi',
  align = 'right',
}: PopoverMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isMobile = useIsMobileViewport();

  useBodyScrollLock(open && isMobile);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (isMobile) return;
      const target = event.target as Node | null;
      if (containerRef.current && target && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, isMobile]);

  const handleSelectItem = (item: PopoverMenuItem) => {
    if (item.disabled) return;
    setOpen(false);
    item.onSelect();
  };

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="clay-press w-10 h-10 rounded-[10px] inline-flex items-center justify-center cursor-pointer"
        style={{
          background: 'var(--bg-card)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border)',
          boxShadow: 'var(--shadow-sm)',
        }}
      >
        {trigger ?? <MoreVertical className="w-4 h-4" />}
      </button>

      {open && !isMobile ? (
        <div
          role="menu"
          className={`absolute top-full mt-2 min-w-[196px] rounded-[14px] p-1.5 z-50 flex flex-col gap-0.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            boxShadow: 'var(--clay-popover-shadow)',
          }}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => handleSelectItem(item)}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] text-left text-xs font-semibold transition bg-transparent hover:bg-[var(--bg-subtle)] ${
                item.disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
              }`}
              style={{
                color: item.danger ? 'var(--debt)' : 'var(--text-primary)',
              }}
            >
              {item.icon ? <span className="shrink-0">{item.icon}</span> : null}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
      ) : null}

      {open && isMobile && typeof document !== 'undefined'
        ? createPortal(
            <div
              className="modal-backdrop animate-fade-in fixed inset-0 z-[55] flex items-end justify-center"
              style={{ background: 'var(--backdrop)' }}
              onClick={(event) => {
                if (event.target === event.currentTarget) {
                  setOpen(false);
                }
              }}
            >
              <div
                role="menu"
                aria-label={ariaLabel}
                className="animate-sheet-up w-full max-w-[390px] rounded-t-[20px] px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] flex flex-col gap-3"
                style={{
                  background: 'var(--bg-card)',
                  borderTop: '1px solid var(--border)',
                  boxShadow: 'var(--clay-sheet-shadow)',
                  color: 'var(--text-primary)',
                }}
              >
                <div
                  aria-hidden="true"
                  className="w-10 h-1 rounded-full mx-auto"
                  style={{ background: 'var(--border-input)' }}
                />

                <div className="flex flex-col gap-1">
                  {items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      disabled={item.disabled}
                      onClick={() => handleSelectItem(item)}
                      className={`clay-press w-full flex items-center gap-3 px-3.5 py-3 min-h-[48px] rounded-[14px] text-left text-sm font-semibold transition bg-transparent hover:bg-[var(--bg-subtle)] ${
                        item.disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
                      }`}
                      style={{
                        color: item.danger ? 'var(--debt)' : 'var(--text-primary)',
                      }}
                    >
                      {item.icon ? <span className="shrink-0">{item.icon}</span> : null}
                      <span className="truncate">{item.label}</span>
                    </button>
                  ))}
                </div>

                <ClayButton
                  variant="secondary"
                  size="md"
                  fullWidth
                  onClick={() => setOpen(false)}
                >
                  Tutup
                </ClayButton>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
