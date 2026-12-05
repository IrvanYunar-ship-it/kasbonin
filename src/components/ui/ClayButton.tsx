import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { Loader2 } from 'lucide-react';

export type ClayButtonVariant = 'primary' | 'secondary' | 'danger' | 'paid' | 'debt' | 'ghost';
export type ClayButtonSize = 'sm' | 'md' | 'lg';

export interface ClayButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ClayButtonVariant;
  size?: ClayButtonSize;
  fullWidth?: boolean;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  children: ReactNode;
}

const SIZE_CLASS: Record<ClayButtonSize, string> = {
  sm: 'min-h-[38px] px-3.5 py-2 text-xs rounded-[14px]',
  md: 'min-h-[46px] px-4 py-2.5 text-sm rounded-[16px]',
  lg: 'min-h-[50px] px-5 py-3 text-sm rounded-[18px]',
};

const VARIANT_STYLE: Record<ClayButtonVariant, CSSProperties> = {
  primary: {
    background: 'var(--brand-grad)',
    color: 'var(--text-on-brand)',
    border: '1.5px solid transparent',
    boxShadow: 'var(--clay-btn-shadow)',
  },
  secondary: {
    background: 'var(--clay-btn-secondary-bg)',
    color: 'var(--text-primary)',
    border: '1.5px solid var(--border-input)',
    boxShadow: 'var(--clay-btn-secondary-shadow)',
  },
  danger: {
    background: 'var(--debt-grad)',
    color: 'var(--text-on-brand)',
    border: '1.5px solid transparent',
    boxShadow: 'var(--clay-btn-danger-shadow)',
  },
  debt: {
    background: 'var(--debt-tint)',
    color: 'var(--debt)',
    border: '1.5px solid var(--debt-border)',
    boxShadow: 'var(--clay-btn-secondary-shadow)',
  },
  paid: {
    background: 'var(--paid-grad)',
    color: 'var(--text-on-brand)',
    border: '1.5px solid transparent',
    boxShadow: 'var(--clay-btn-paid-shadow)',
  },
  ghost: {
    background: 'transparent',
    color: 'var(--text-secondary)',
    border: '1.5px solid transparent',
    boxShadow: 'none',
  },
};

export function ClayButton({
  variant = 'primary',
  size = 'lg',
  fullWidth = false,
  loading = false,
  disabled = false,
  leftIcon,
  rightIcon,
  className = '',
  style,
  type = 'button',
  children,
  ...rest
}: ClayButtonProps) {
  const isDisabled = disabled || loading;

  return (
    <button
      type={type}
      disabled={isDisabled}
      className={`clay-press inline-flex items-center justify-center gap-2 font-bold select-none transition ${SIZE_CLASS[size]} ${
        fullWidth ? 'w-full' : ''
      } ${isDisabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'} ${className}`.trim()}
      style={{
        ...VARIANT_STYLE[variant],
        ...style,
      }}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin shrink-0" /> : leftIcon}
      <span>{children}</span>
      {!loading ? rightIcon : null}
    </button>
  );
}
