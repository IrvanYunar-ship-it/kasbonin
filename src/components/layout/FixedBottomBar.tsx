import type { ReactNode } from 'react';

export interface FixedBottomBarProps {
  children: ReactNode;
  className?: string;
}

export function FixedBottomBar({ children, className = '' }: FixedBottomBarProps) {
  return (
    <div
      className={`bottom-bar fixed bottom-0 inset-x-0 sm:sticky sm:bottom-0 sm:inset-x-auto z-30 mt-auto px-4 pt-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-4 pointer-events-none ${className}`.trim()}
      style={{
        background: 'linear-gradient(to top, var(--bg-app) 68%, transparent 100%)',
      }}
    >
      <div className="pointer-events-auto">{children}</div>
    </div>
  );
}
