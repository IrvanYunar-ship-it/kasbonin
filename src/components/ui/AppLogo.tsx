import { useId } from 'react';

export type AppLogoSize = 'sm' | 'md' | 'lg';

export interface AppLogoProps {
  size?: AppLogoSize;
  className?: string;
}

const SIZE_CLASS: Record<AppLogoSize, string> = {
  sm: 'w-11 h-11',
  md: 'w-12 h-12',
  lg: 'w-14 h-14',
};

export function AppLogo({ size = 'md', className = '' }: AppLogoProps) {
  const uid = useId().replace(/:/g, '');
  const bgGradId = `kasbonin-logo-bg-${uid}`;
  const pageGradId = `kasbonin-logo-page-${uid}`;

  return (
    <div
      aria-hidden="true"
      className={`${SIZE_CLASS[size]} rounded-[16px] shrink-0 select-none ${className}`.trim()}
      style={{
        boxShadow: 'var(--clay-hero-shadow)',
      }}
    >
      <svg viewBox="0 0 512 512" fill="none" className="w-full h-full block">
        <defs>
          <linearGradient id={bgGradId} x1="48" y1="32" x2="464" y2="480" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--paid)" />
            <stop offset="52%" stopColor="var(--primary)" />
            <stop offset="100%" stopColor="var(--primary-pink)" />
          </linearGradient>
          <linearGradient id={pageGradId} x1="140" y1="120" x2="372" y2="392" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="var(--surface-white)" />
            <stop offset="100%" stopColor="var(--primary-tint)" />
          </linearGradient>
        </defs>
        <rect x="0" y="0" width="512" height="512" rx="132" fill={`url(#${bgGradId})`} />
        <rect
          x="12"
          y="12"
          width="488"
          height="488"
          rx="122"
          stroke="rgba(255,255,255,0.45)"
          strokeWidth="8"
        />
        <rect x="128" y="100" width="256" height="312" rx="40" fill={`url(#${pageGradId})`} />
        <rect x="110" y="148" width="34" height="30" rx="15" fill="var(--paid-border)" />
        <rect x="110" y="212" width="34" height="30" rx="15" fill="var(--paid-border)" />
        <rect x="110" y="276" width="34" height="30" rx="15" fill="var(--paid-border)" />
        <rect x="110" y="340" width="34" height="30" rx="15" fill="var(--paid-border)" />
        <rect x="178" y="164" width="156" height="24" rx="12" fill="var(--primary)" opacity="0.9" />
        <rect x="178" y="218" width="122" height="20" rx="10" fill="var(--debt)" opacity="0.86" />
        <rect x="178" y="266" width="138" height="20" rx="10" fill="var(--paid)" opacity="0.8" />
        <rect x="178" y="314" width="96" height="20" rx="10" fill="var(--text-muted)" opacity="0.58" />
      </svg>
    </div>
  );
}
