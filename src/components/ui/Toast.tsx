import { AlertCircle, CheckCircle2, Info, RotateCcw, X } from 'lucide-react';

export type ToastTone = 'info' | 'success' | 'danger';

export interface ToastItem {
  id: string;
  message: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
  durationMs?: number;
}

export interface ToastProps {
  toast: ToastItem;
  onDismiss: (id: string) => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  const tone = toast.tone ?? 'info';

  const toneIcon =
    tone === 'success' ? (
      <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--toast-success)' }} />
    ) : tone === 'danger' ? (
      <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--toast-danger)' }} />
    ) : (
      <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--toast-info)' }} />
    );

  return (
    <div
      role="status"
      aria-live="polite"
      className="toast animate-toast-in w-full rounded-[12px] px-3.5 py-2.5 flex items-center justify-between gap-2.5"
      style={{
        background: 'var(--toast-bg)',
        color: 'var(--toast-text)',
        boxShadow: 'var(--toast-shadow)',
      }}
    >
      <div className="flex items-center gap-2 min-w-0">
        {toneIcon}
        <span className="text-xs font-semibold leading-snug break-words">{toast.message}</span>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        {toast.actionLabel && toast.onAction ? (
          <button
            type="button"
            onClick={() => {
              const action = toast.onAction;
              onDismiss(toast.id);
              void action?.();
            }}
            className="clay-press inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[34px] rounded-full text-xs font-extrabold cursor-pointer"
            style={{
              background: 'var(--brand-grad)',
              color: 'var(--text-on-brand)',
            }}
          >
            <RotateCcw className="w-3 h-3" />
            <span>{toast.actionLabel}</span>
          </button>
        ) : null}

        <button
          type="button"
          aria-label="Tutup notifikasi"
          onClick={() => onDismiss(toast.id)}
          className="w-8 h-8 rounded-lg inline-flex items-center justify-center opacity-75 hover:opacity-100 cursor-pointer"
          style={{ color: 'var(--toast-text)' }}
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

export interface ToastViewportProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="toast fixed bottom-[calc(4.75rem+max(0.75rem,env(safe-area-inset-bottom)))] sm:bottom-[5.25rem] left-1/2 -translate-x-1/2 z-[60] w-full max-w-[366px] px-3 flex flex-col gap-2 pointer-events-none">
      {toasts.map((item) => (
        <div key={item.id} className="pointer-events-auto">
          <Toast toast={item} onDismiss={onDismiss} />
        </div>
      ))}
    </div>
  );
}
