import type { ReactNode } from 'react';

export interface FixedBottomBarProps {
  children: ReactNode;
  className?: string;
}

export function FixedBottomBar({ children, className = '' }: FixedBottomBarProps) {
  return (
    <div
      className={`bottom-bar sticky bottom-0 z-30 mt-auto px-4 pt-3 pb-[calc(4.25rem+env(safe-area-inset-bottom))] sm:pb-4 backdrop-blur-md ${className}`.trim()}
      style={{
        background: 'var(--clay-bottom-bar-bg)',
        borderTop: '1px solid var(--border-input)',
      }}
    >
      {children}
    </div>
  );
}
