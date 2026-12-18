import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, TriangleAlert } from 'lucide-react';

export interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  isChunkError: boolean;
}

function detectChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = `${error.name} ${error.message}`.toLowerCase();
  return (
    msg.includes('chunkloaderror') ||
    msg.includes('loading chunk') ||
    msg.includes('failed to fetch dynamically imported module') ||
    msg.includes('importing a module script failed')
  );
}

/**
 * ErrorBoundary global untuk mencegah layar putih (*white screen*) bila terjadi error render
 * atau kegagalan memuat chunk lazy pasca pembaruan versi di Vercel.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    isChunkError: false,
  };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      isChunkError: detectChunkLoadError(error),
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[kasbonin-ui] Uncaught render error:', error, info.componentStack);
  }

  private handleReload = () => {
    if (typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div
        className="min-h-dvh w-full flex items-center justify-center p-5"
        style={{ background: 'var(--bg-app)', color: 'var(--text-primary)' }}
      >
        <div
          className="w-full max-w-[360px] rounded-[20px] p-6 flex flex-col items-center text-center gap-3.5"
          style={{
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            boxShadow: 'var(--clay-card-shadow)',
          }}
        >
          <span
            className="w-12 h-12 rounded-[14px] inline-flex items-center justify-center"
            style={{
              background: 'var(--debt-tint)',
              color: 'var(--debt)',
              border: '1px solid var(--debt-border)',
            }}
          >
            <TriangleAlert className="w-5 h-5" />
          </span>

          <div className="flex flex-col gap-1">
            <h1 className="m-0 text-base font-extrabold tracking-tight">
              {this.state.isChunkError
                ? 'Pembaruan Aplikasi Tersedia'
                : 'Terjadi Gangguan Tampilan'}
            </h1>
            <p
              className="m-0 text-xs leading-relaxed"
              style={{ color: 'var(--text-secondary)' }}
            >
              {this.state.isChunkError
                ? 'Versi baru Kasbonin baru saja dirilis atau file halaman gagal dimuat. Muat ulang untuk melanjutkan — data offline di HP tetap aman.'
                : 'Halaman mengalami kendala tak terduga. Data catatan kasbon di HP Anda tetap aman.'}
            </p>
          </div>

          <button
            type="button"
            onClick={this.handleReload}
            className="clay-press mt-1 w-full min-h-[46px] px-4 py-2.5 rounded-[12px] text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer border-0"
            style={{
              background: 'var(--brand-grad)',
              color: 'var(--text-on-brand)',
              boxShadow: 'var(--clay-btn-shadow)',
            }}
          >
            <RefreshCw className="w-4 h-4 shrink-0" />
            <span>Muat Ulang Aplikasi</span>
          </button>
        </div>
      </div>
    );
  }
}
