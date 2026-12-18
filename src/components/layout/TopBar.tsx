import type { CSSProperties, ReactNode } from 'react';

export type TopBarVariant = 'default' | 'brand' | 'selection';

export interface TopBarProps {
  title: string;
  subtitle?: string;
  leftAction?: ReactNode;
  rightAction?: ReactNode;
  variant?: TopBarVariant;
  className?: string;
}

const VARIANT_STYLE: Record<TopBarVariant, CSSProperties> = {
  default: {
    background: 'var(--top-bar-bg)',
    color: 'var(--text-primary)',
    borderBottom: '1px solid var(--border)',
  },
  brand: {
    background: 'var(--brand-grad)',
    color: 'var(--text-on-brand)',
    borderBottom: '1px solid transparent',
  },
  selection: {
    background: 'var(--primary-tint)',
    color: 'var(--text-primary)',
    borderBottom: '1px solid var(--border)',
  },
};

export function TopBar({
  title,
  subtitle,
  leftAction,
  rightAction,
  variant = 'default',
  className = '',
}: TopBarProps) {
  const isBrand = variant === 'brand';

  return (
    <header
      className={`top-bar sticky top-0 z-30 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2.5 backdrop-blur-md ${className}`.trim()}
      style={VARIANT_STYLE[variant]}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        {leftAction ? <div className="shrink-0 flex items-center">{leftAction}</div> : null}
        <div className="min-w-0">
          <h1 className="m-0 text-base font-extrabold tracking-tight truncate">{title}</h1>
          {subtitle ? (
            <p
              className="m-0 text-xs font-medium truncate"
              style={{
                color: isBrand ? 'var(--text-on-brand-soft)' : 'var(--text-secondary)',
              }}
            >
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>

      {rightAction ? <div className="shrink-0 flex items-center gap-1.5">{rightAction}</div> : null}
    </header>
  );
}
