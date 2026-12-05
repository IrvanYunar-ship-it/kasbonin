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
        background: 'var(--paid-grad)',
        color: 'var(--text-on-brand)',
        border: '1.5px solid transparent',
        boxShadow: 'var(--clay-btn-paid-shadow)',
      };
    }
    if (variant === 'debt') {
      return {
        background: 'var(--debt-grad)',
        color: 'var(--text-on-brand)',
        border: '1.5px solid transparent',
        boxShadow: 'var(--clay-btn-danger-shadow)',
      };
    }
    return {
      background: 'var(--brand-grad)',
      color: 'var(--text-on-brand)',
      border: '1.5px solid transparent',
      boxShadow: 'var(--clay-btn-shadow)',
    };
  }

  if (variant === 'paid') {
    return {
      background: 'var(--paid-tint)',
      color: 'var(--paid)',
      border: '1.5px solid var(--paid-border)',
      boxShadow: 'var(--clay-input-shadow)',
    };
  }

  if (variant === 'debt') {
    return {
      background: 'var(--debt-tint)',
      color: 'var(--debt)',
      border: '1.5px solid var(--debt-border)',
      boxShadow: 'var(--clay-input-shadow)',
    };
  }

  return {
    background: 'var(--bg-subtle)',
    color: 'var(--text-secondary)',
    border: '1.5px solid var(--border-input)',
    boxShadow: 'var(--clay-input-shadow)',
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
      className={`clay-press tabular whitespace-nowrap shrink-0 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold select-none transition ${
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
