import type { ReactNode } from 'react';

export interface AppShellProps {
  topBar?: ReactNode;
  bottomBar?: ReactNode;
  overlay?: ReactNode;
  children: ReactNode;
  contentClassName?: string;
}

export function AppShell({
  topBar,
  bottomBar,
  overlay,
  children,
  contentClassName = '',
}: AppShellProps) {
  return (
    <div className="min-h-dvh w-full flex justify-center sm:py-6 sm:px-4">
      <div
        className="relative w-full sm:max-w-[390px] min-h-dvh sm:min-h-[780px] sm:rounded-[34px] flex flex-col overflow-x-clip"
        style={{
          background: 'var(--bg-app)',
          border: '1.5px solid var(--border-clay)',
          boxShadow: 'var(--clay-shell-shadow)',
          color: 'var(--text-primary)',
        }}
      >
        {topBar}

        <main className={`flex-1 flex flex-col px-4 pt-3 pb-6 ${contentClassName}`.trim()}>
          {children}
        </main>

        {bottomBar}
        {overlay}
      </div>
    </div>
  );
}
