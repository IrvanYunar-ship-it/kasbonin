import type { ReactNode } from 'react';

export interface FixedBottomBarProps {
  children: ReactNode;
  className?: string;
}

export function FixedBottomBar({ children, className = '' }: FixedBottomBarProps) {
  return (
    <div
      className={`bottom-bar sticky bottom-0 z-30 mt-auto px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-4 pointer-events-none ${className}`.trim()}
      style={{
        background: 'linear-gradient(to top, var(--bg-app) 45%, transparent 100%)',
      }}
    >
      <div className="pointer-events-auto">{children}</div>
    </div>
  );
}
