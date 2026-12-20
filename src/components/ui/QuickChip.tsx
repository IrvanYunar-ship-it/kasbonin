import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

export type QuickChipVariant = 'neutral' | 'primary' | 'paid' | 'debt';

export interface QuickChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: QuickChipVariant;
  active?: boolean;
  icon?: ReactNode;
  children: ReactNode;
}

function resolveChipStyle(variant: QuickChipVariant, active: boolean): CSSProperties {
  if (active) {
    if (variant === 'paid') {
      return {
        background: 'var(--paid-tint)',
        color: 'var(--paid)',
        border: '1px solid var(--paid)',
        boxShadow: 'none',
      };
    }
    if (variant === 'debt') {
      return {
        background: 'var(--debt-tint)',
        color: 'var(--debt)',
        border: '1px solid var(--debt)',
        boxShadow: 'none',
      };
    }
    return {
      background: 'var(--chip-active-bg)',
      color: 'var(--chip-active-text)',
      border: '1px solid transparent',
      boxShadow: 'none',
    };
  }

  return {
    background: 'var(--bg-card)',
    color: 'var(--text-secondary)',
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-sm)',
  };
}

export function QuickChip({
  variant = 'neutral',
  active = false,
  icon,
  children,
  className = '',
  style,
  type = 'button',
  disabled = false,
  ...rest
}: QuickChipProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={`clay-press tabular whitespace-nowrap shrink-0 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-[10px] px-3 py-1.5 text-xs font-semibold select-none transition ${
        disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`.trim()}
      style={{
        ...resolveChipStyle(variant, active),
        ...style,
      }}
      {...rest}
    >
      {icon}
      <span>{children}</span>
    </button>
  );
}
