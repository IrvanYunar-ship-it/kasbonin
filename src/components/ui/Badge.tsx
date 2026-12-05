import type { CSSProperties, ReactNode } from 'react';
import { ArrowDownLeft, ArrowUpRight, Check, Clock } from 'lucide-react';

export type BadgeVariant = 'belum_lunas' | 'lunas' | 'kasbon' | 'bayar' | 'brand' | 'neutral';

export interface BadgeProps {
  variant?: BadgeVariant;
  label?: string;
  icon?: ReactNode;
  className?: string;
}

interface BadgePreset {
  defaultLabel: string;
  defaultIcon: ReactNode;
  style: CSSProperties;
}

const BADGE_PRESETS: Record<BadgeVariant, BadgePreset> = {
  belum_lunas: {
    defaultLabel: 'Belum Lunas',
    defaultIcon: <Clock className="w-3 h-3 shrink-0" />,
    style: {
      background: 'var(--debt-tint)',
      color: 'var(--debt)',
      border: '1px solid var(--debt-border)',
    },
  },
  lunas: {
    defaultLabel: 'Lunas',
    defaultIcon: <Check className="w-3 h-3 shrink-0" />,
    style: {
      background: 'var(--paid-tint)',
      color: 'var(--paid)',
      border: '1px solid var(--paid-border)',
    },
  },
  kasbon: {
    defaultLabel: '+ Kasbon',
    defaultIcon: <ArrowUpRight className="w-3 h-3 shrink-0" />,
    style: {
      background: 'var(--debt-tint)',
      color: 'var(--debt)',
      border: '1px solid var(--debt-border)',
    },
  },
  bayar: {
    defaultLabel: '- Bayar',
    defaultIcon: <ArrowDownLeft className="w-3 h-3 shrink-0" />,
    style: {
      background: 'var(--paid-tint)',
      color: 'var(--paid)',
      border: '1px solid var(--paid-border)',
    },
  },
  brand: {
    defaultLabel: 'Kasbonin',
    defaultIcon: null,
    style: {
      background: 'var(--primary-tint)',
      color: 'var(--primary)',
      border: '1px solid var(--border-input)',
    },
  },
  neutral: {
    defaultLabel: 'Info',
    defaultIcon: null,
    style: {
      background: 'var(--bg-subtle)',
      color: 'var(--text-secondary)',
      border: '1px solid var(--border-input)',
    },
  },
};

export function Badge({ variant = 'neutral', label, icon, className = '' }: BadgeProps) {
  const preset = BADGE_PRESETS[variant];
  const resolvedIcon = icon !== undefined ? icon : preset.defaultIcon;
  const resolvedLabel = label ?? preset.defaultLabel;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold leading-tight whitespace-nowrap ${className}`.trim()}
      style={preset.style}
    >
      {resolvedIcon}
      <span>{resolvedLabel}</span>
    </span>
  );
}
