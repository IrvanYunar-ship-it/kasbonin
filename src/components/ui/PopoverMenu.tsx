import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MoreVertical } from 'lucide-react';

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

export function PopoverMenu({
  items,
  trigger,
  ariaLabel = 'Buka menu opsi',
  align = 'right',
}: PopoverMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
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
  }, [open]);

  return (
    <div ref={containerRef} className="relative inline-flex">
      <button
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="clay-press w-11 h-11 rounded-[14px] inline-flex items-center justify-center cursor-pointer"
        style={{
          background: 'var(--bg-subtle)',
          color: 'var(--text-primary)',
          border: '1px solid var(--border-input)',
        }}
      >
        {trigger ?? <MoreVertical className="w-4 h-4" />}
      </button>

      {open ? (
        <div
          role="menu"
          className={`absolute top-full mt-2 min-w-[196px] rounded-[18px] p-1.5 z-50 flex flex-col gap-0.5 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
          style={{
            background: 'var(--clay-card-bg)',
            border: '1.5px solid var(--border-clay)',
            boxShadow: 'var(--clay-popover-shadow)',
          }}
        >
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                setOpen(false);
                item.onSelect();
              }}
              className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-[12px] text-left text-xs font-bold transition bg-transparent hover:bg-[var(--bg-subtle)] ${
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
    </div>
  );
}
