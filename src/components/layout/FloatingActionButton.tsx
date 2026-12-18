import type { ReactNode } from 'react';
import { triggerHaptic } from '../../hooks';

export interface FloatingActionButtonProps {
  label: string;
  icon: ReactNode;
  onClick: () => void;
  compact?: boolean;
  ariaLabel?: string;
}

export function FloatingActionButton({
  label,
  icon,
  onClick,
  compact = false,
  ariaLabel,
}: FloatingActionButtonProps) {
  return (
    <button
      type="button"
      onClick={() => {
        triggerHaptic(10);
        onClick();
      }}
      aria-label={ariaLabel ?? label}
      className={`clay-press h-12 rounded-full inline-flex items-center justify-center font-bold text-sm border-0 cursor-pointer transition-all duration-200 ${
        compact ? 'w-12 px-0 gap-0' : 'px-4 gap-2'
      }`}
      style={{
        background: 'var(--brand-grad)',
        color: 'var(--text-on-brand)',
        boxShadow: 'var(--clay-hero-shadow)',
      }}
    >
      <span className="inline-flex items-center justify-center shrink-0">{icon}</span>
      {!compact ? <span className="whitespace-nowrap tracking-tight">{label}</span> : null}
    </button>
  );
}
