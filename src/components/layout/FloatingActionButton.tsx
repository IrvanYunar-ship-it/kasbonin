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
      className={`clay-press h-[52px] rounded-[16px] inline-flex items-center justify-center font-extrabold text-sm cursor-pointer transition-all duration-200 ${
        compact ? 'w-[52px] px-0 gap-0' : 'px-4 gap-1.5'
      }`}
      style={{
        background: 'var(--brand-butter)',
        color: 'var(--on-butter)',
        border: '2px solid var(--border-craft)',
        boxShadow: 'var(--craft-fab-shadow)',
      }}
    >
      <span className="inline-flex items-center justify-center shrink-0">{icon}</span>
      {!compact ? <span className="whitespace-nowrap tracking-tight">{label}</span> : null}
    </button>
  );
}
