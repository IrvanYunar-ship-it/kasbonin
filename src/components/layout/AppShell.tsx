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
  const mainBottomPad = floatingNav ? 'pb-24' : 'pb-6';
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
            <div className="sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] sm:bottom-3 z-30 h-0 overflow-visible pointer-events-none px-3">
              <div className="-translate-y-full flex items-center gap-2.5">
                {bottomBar ? <div className="flex-1 min-w-0 pointer-events-auto">{bottomBar}</div> : null}
                {floatingAction ? <div className="shrink-0 pointer-events-auto">{floatingAction}</div> : null}
              </div>
            </div>
          ) : null
        ) : (
          <>
            {floatingAction ? (
              <div className="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:bottom-[4.75rem] z-30 h-0 overflow-visible pointer-events-none flex justify-end px-4">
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
