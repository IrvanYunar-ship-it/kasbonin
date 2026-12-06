import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';

export type ClayCardVariant = 'default' | 'hero' | 'subtle' | 'debt' | 'paid';
export type ClayCardPadding = 'none' | 'sm' | 'md' | 'lg';

export interface ClayCardProps extends HTMLAttributes<HTMLDivElement> {
  variant?: ClayCardVariant;
  padding?: ClayCardPadding;
  interactive?: boolean;
  children: ReactNode;
}

const PADDING_CLASS: Record<ClayCardPadding, string> = {
  none: 'p-0',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-5',
};

const VARIANT_STYLE: Record<ClayCardVariant, CSSProperties> = {
  default: {
    background: 'var(--clay-card-bg)',
    border: '1.5px solid var(--border-clay)',
    boxShadow: 'var(--clay-card-shadow)',
    color: 'var(--text-primary)',
  },
  hero: {
    background: 'var(--brand-grad)',
    border: '1.5px solid var(--on-dark-pill-border)',
    boxShadow: 'var(--clay-hero-shadow)',
    color: 'var(--text-on-brand)',
  },
  subtle: {
    background: 'var(--bg-subtle)',
    border: '1.5px solid var(--border-input)',
    boxShadow: 'var(--clay-input-shadow)',
    color: 'var(--text-primary)',
  },
  debt: {
    background: 'var(--debt-tint)',
    border: '1.5px solid var(--debt-border)',
    boxShadow: 'var(--clay-card-shadow)',
    color: 'var(--text-primary)',
  },
  paid: {
    background: 'var(--paid-tint)',
    border: '1.5px solid var(--paid-border)',
    boxShadow: 'var(--clay-card-shadow)',
    color: 'var(--text-primary)',
  },
};

export function ClayCard({
  variant = 'default',
  padding = 'md',
  interactive = false,
  className = '',
  style,
  children,
  ...rest
}: ClayCardProps) {
  const radiusClass = variant === 'hero' ? 'rounded-[22px]' : 'rounded-[20px]';
  const interactiveClass = interactive ? 'clay-press cursor-pointer' : '';

  return (
    <div
      className={`${radiusClass} ${PADDING_CLASS[padding]} ${interactiveClass} ${className}`.trim()}
      style={{
        ...VARIANT_STYLE[variant],
        ...style,
      }}
      {...rest}
    >
      {children}
    </div>
  );
}
