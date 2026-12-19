import type { ReactNode } from 'react';

export interface AppShellProps {
  topBar?: ReactNode;
  bottomBar?: ReactNode;
  floatingAction?: ReactNode;
  floatingNav?: boolean;
  overlay?: ReactNode;
  children: ReactNode;
  flushMain?: boolean;
  contentClassName?: string;
}

export function AppShell({
  topBar,
  bottomBar,
  floatingAction,
  floatingNav = false,
  overlay,
  children,
  flushMain = false,
  contentClassName = '',
}: AppShellProps) {
  const mainBottomPad = floatingNav
    ? 'pb-[calc(6.25rem+env(safe-area-inset-bottom))] sm:pb-4'
    : bottomBar
      ? 'pb-[calc(5.75rem+env(safe-area-inset-bottom))] sm:pb-6'
      : 'pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:pb-6';
  const mainBaseClass = flushMain
    ? `flex-1 flex flex-col ${mainBottomPad}`
    : `flex-1 flex flex-col px-4 pt-3 ${mainBottomPad}`;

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

        {floatingNav ? (
          bottomBar || floatingAction ? (
            <div
              className="fixed bottom-0 inset-x-0 sm:sticky sm:bottom-0 sm:inset-x-auto sm:mt-auto z-30 pointer-events-none px-3 pt-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-3"
              style={{
                background: 'linear-gradient(to top, var(--bg-app) 58%, transparent 100%)',
              }}
            >
              <div className="flex items-center gap-2.5">
                {bottomBar ? <div className="flex-1 min-w-0 pointer-events-auto">{bottomBar}</div> : null}
                {floatingAction ? <div className="shrink-0 pointer-events-auto">{floatingAction}</div> : null}
              </div>
            </div>
          ) : null
        ) : (
          <>
            {floatingAction ? (
              <div className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] right-4 sm:sticky sm:bottom-[4.75rem] sm:right-auto z-30 h-0 overflow-visible pointer-events-none flex justify-end sm:px-4">
                <div className="-translate-y-full pointer-events-auto">{floatingAction}</div>
              </div>
            ) : null}

            {bottomBar}
          </>
        )}
        {overlay}
      </div>
    </div>
  );
}
