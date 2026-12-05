import type { CSSProperties } from 'react';

export type AvatarTone = 'mauve' | 'rose' | 'orchid' | 'periwinkle' | 'peach';
export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg';

export interface AvatarSquircleProps {
  name: string;
  tone?: AvatarTone;
  size?: AvatarSize;
  className?: string;
}

const AVATAR_TONES: readonly AvatarTone[] = [
  'mauve',
  'rose',
  'orchid',
  'periwinkle',
  'peach',
];

const TONE_STYLE: Record<AvatarTone, CSSProperties> = {
  mauve: {
    background: 'var(--avatar-mauve-bg)',
    color: 'var(--avatar-mauve-text)',
  },
  rose: {
    background: 'var(--avatar-rose-bg)',
    color: 'var(--avatar-rose-text)',
  },
  orchid: {
    background: 'var(--avatar-orchid-bg)',
    color: 'var(--avatar-orchid-text)',
  },
  periwinkle: {
    background: 'var(--avatar-periwinkle-bg)',
    color: 'var(--avatar-periwinkle-text)',
  },
  peach: {
    background: 'var(--avatar-peach-bg)',
    color: 'var(--avatar-peach-text)',
  },
};

const SIZE_CLASS: Record<AvatarSize, string> = {
  xs: 'w-7 h-7 rounded-[10px] text-[11px]',
  sm: 'w-9 h-9 rounded-[12px] text-xs',
  md: 'w-11 h-11 rounded-[15px] text-sm',
  lg: 'w-14 h-14 rounded-[18px] text-lg',
};

export function pickAvatarTone(seed: string): AvatarTone {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function AvatarSquircle({
  name,
  tone,
  size = 'md',
  className = '',
}: AvatarSquircleProps) {
  const resolvedTone = tone ?? pickAvatarTone(name);

  return (
    <div
      aria-hidden="true"
      className={`inline-flex items-center justify-center font-extrabold shrink-0 select-none ${SIZE_CLASS[size]} ${className}`.trim()}
      style={{
        ...TONE_STYLE[resolvedTone],
        border: '1.5px solid var(--border-clay)',
        boxShadow: 'var(--clay-avatar-shadow)',
      }}
    >
      {getInitials(name)}
    </div>
  );
}
