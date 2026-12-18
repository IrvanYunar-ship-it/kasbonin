import type { ReactNode } from 'react';

export interface AppShellProps {
  topBar?: ReactNode;
  bottomBar?: ReactNode;
  floatingAction?: ReactNode;
  overlay?: ReactNode;
  children: ReactNode;
  flushMain?: boolean;
  contentClassName?: string;
}

export function AppShell({
  topBar,
  bottomBar,
  floatingAction,
  overlay,
  children,
  flushMain = false,
  contentClassName = '',
}: AppShellProps) {
  const mainBaseClass = flushMain
    ? 'flex-1 flex flex-col pb-6'
    : 'flex-1 flex flex-col px-4 pt-3 pb-6';

  return (
    <div className="min-h-dvh w-full flex justify-center sm:items-center sm:py-6 sm:px-4">
      <div
        data-app-scroll-frame="true"
        className="app-shell-frame relative w-full sm:max-w-[390px] min-h-dvh sm:min-h-0 sm:h-[min(844px,calc(100dvh-3rem))] sm:rounded-[24px] flex flex-col overflow-x-clip sm:overflow-y-auto sm:overflow-x-hidden"
      >
        {topBar}

        <main className={`animate-screen-enter ${mainBaseClass} ${contentClassName}`.trim()}>
          {children}
        </main>

        {floatingAction ? (
          <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:bottom-[4.75rem] z-30 h-0 overflow-visible pointer-events-none flex justify-end px-4">
            <div className="-translate-y-full pointer-events-auto">{floatingAction}</div>
          </div>
        ) : null}

        {bottomBar}
        {overlay}
      </div>
    </div>
  );
}
