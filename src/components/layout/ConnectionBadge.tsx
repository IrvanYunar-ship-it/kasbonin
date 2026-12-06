import type { CSSProperties } from 'react';
import { AlertTriangle, Cloud, CloudOff, RefreshCw } from 'lucide-react';

export interface ConnectionBadgeProps {
  isOnline: boolean;
  pendingCount?: number;
  failedCount?: number;
  isSyncing?: boolean;
  onDark?: boolean;
  onClick?: () => void;
  className?: string;
}

export function ConnectionBadge({
  isOnline,
  pendingCount = 0,
  failedCount = 0,
  isSyncing = false,
  onDark = false,
  onClick,
  className = '',
}: ConnectionBadgeProps) {
  const label = (() => {
    if (isSyncing) return 'Menyinkronkan...';
    if (!isOnline) {
      return pendingCount > 0 ? `Offline · ${pendingCount} belum sinkron` : 'Offline';
    }
    if (failedCount > 0) {
      const retryableCount = Math.max(0, pendingCount - failedCount);
      return retryableCount > 0
        ? `${pendingCount} perlu sync`
        : `${failedCount} gagal sinkron`;
    }
    if (pendingCount > 0) {
      return `Online · ${pendingCount} belum sinkron`;
    }
    return 'Tersinkron';
  })();

  const isCalmSynced = isOnline && !isSyncing && pendingCount === 0 && failedCount === 0;

  if (isCalmSynced) {
    const calmClass = `tabular inline-flex max-w-full items-center gap-1.5 text-[11px] font-medium whitespace-nowrap ${
      onClick ? 'clay-press cursor-pointer bg-transparent border-0 p-0' : ''
    } ${className}`.trim();

    const calmContent = (
      <>
        <span
          aria-hidden="true"
          className="w-2 h-2 rounded-full shrink-0"
          style={{ background: onDark ? 'var(--toast-success)' : 'var(--paid)' }}
        />
        <span className="truncate" style={{ color: onDark ? 'var(--text-on-brand-soft)' : 'var(--text-muted)' }}>
          {label}
        </span>
      </>
    );

    if (onClick) {
      return (
        <button type="button" onClick={onClick} className={calmClass}>
          {calmContent}
        </button>
      );
    }

    return <span className={calmClass}>{calmContent}</span>;
  }

  const icon = isSyncing ? (
    <RefreshCw className="w-3.5 h-3.5 animate-spin shrink-0" />
  ) : !isOnline ? (
    <CloudOff className="w-3.5 h-3.5 shrink-0" />
  ) : failedCount > 0 ? (
    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
  ) : (
    <Cloud className="w-3.5 h-3.5 shrink-0" />
  );

  const style: CSSProperties = onDark
    ? {
        background: 'var(--on-dark-pill-bg)',
        color: 'var(--text-on-brand)',
        border: '1px solid var(--on-dark-pill-border)',
      }
    : !isOnline || failedCount > 0
      ? {
          background: 'var(--debt-tint)',
          color: 'var(--debt)',
          border: '1px solid var(--debt-border)',
        }
      : pendingCount > 0
        ? {
            background: 'var(--primary-tint)',
            color: 'var(--primary)',
            border: '1px solid var(--border-input)',
          }
        : {
            background: 'var(--paid-tint)',
            color: 'var(--paid)',
            border: '1px solid var(--paid-border)',
          };

  const baseClass = `tabular inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-bold whitespace-nowrap ${
    onClick ? 'clay-press cursor-pointer' : ''
  } ${className}`.trim();

  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={baseClass} style={style}>
        {icon}
        <span className="truncate">{label}</span>
      </button>
    );
  }

  return (
    <span className={baseClass} style={style}>
      {icon}
      <span className="truncate">{label}</span>
    </span>
  );
}
