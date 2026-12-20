import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';

export type IconButtonVariant = 'subtle' | 'onDark' | 'surface';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: IconButtonVariant;
  children: ReactNode;
}

const VARIANT_STYLES: Record<IconButtonVariant, CSSProperties> = {
  subtle: {
    background: 'var(--bg-card)',
    color: 'var(--text-primary)',
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-sm)',
  },
  onDark: {
    background: 'var(--on-dark-pill-bg)',
    color: 'var(--text-on-brand)',
    border: '1px solid var(--on-dark-pill-border)',
  },
  surface: {
    background: 'var(--bg-card)',
    color: 'var(--text-primary)',
    border: '1px solid var(--border)',
    boxShadow: 'var(--shadow-sm)',
  },
};

export function IconButton({
  variant = 'subtle',
  children,
  className = '',
  style,
  type = 'button',
  disabled = false,
  ...rest
}: IconButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled}
      className={`clay-press w-10 h-10 rounded-[10px] inline-flex items-center justify-center shrink-0 transition ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
      } ${className}`.trim()}
      style={{
        ...VARIANT_STYLES[variant],
        ...style,
      }}
      {...rest}
    >
      {children}
    </button>
  );
}
