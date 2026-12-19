import type { ReactNode } from 'react';
import { ClayButton } from './ClayButton';
import { ClayCard } from './ClayCard';

export interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  actionIcon?: ReactNode;
  onAction?: () => void;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel,
  actionIcon,
  onAction,
  className = '',
}: EmptyStateProps) {
  return (
    <ClayCard padding="lg" className={`text-center flex flex-col items-center gap-3 ${className}`.trim()}>
      <div
        className="w-16 h-16 rounded-[16px] inline-flex items-center justify-center"
        style={{
          background: 'var(--brand-butter)',
          color: 'var(--on-butter)',
          border: '2px solid var(--border-craft)',
          boxShadow: '0 2px 0 var(--border-craft)',
        }}
      >
        {icon}
      </div>

      <div className="flex flex-col gap-1 max-w-[260px]">
        <h3 className="m-0 text-sm font-extrabold" style={{ color: 'var(--text-primary)' }}>
          {title}
        </h3>
        <p
          className="m-0 text-xs leading-relaxed text-balance"
          style={{ color: 'var(--text-secondary)' }}
        >
          {description}
        </p>
      </div>

      {actionLabel && onAction ? (
        <ClayButton
          variant="primary"
          size="md"
          leftIcon={actionIcon}
          onClick={onAction}
          className="mt-1"
        >
          {actionLabel}
        </ClayButton>
      ) : null}
    </ClayCard>
  );
}
