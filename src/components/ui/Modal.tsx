import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

let activeBodyLockCount = 0;
let savedBodyOverflow: string | null = null;

export function useBodyScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked || typeof document === 'undefined') return;
    if (activeBodyLockCount === 0) {
      savedBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    activeBodyLockCount += 1;

    return () => {
      activeBodyLockCount = Math.max(0, activeBodyLockCount - 1);
      if (activeBodyLockCount === 0) {
        document.body.style.overflow = savedBodyOverflow ?? '';
        savedBodyOverflow = null;
      }
    };
  }, [locked]);
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  hideCloseButton?: boolean;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  hideCloseButton = false,
  closeOnBackdrop = true,
  closeOnEscape = closeOnBackdrop,
  children,
  footer,
}: ModalProps) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open || !closeOnEscape) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, closeOnEscape, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop animate-fade-in fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ background: 'var(--backdrop)' }}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-sheet-up w-full max-w-[390px] sm:max-w-[360px] rounded-t-[24px] sm:rounded-[22px] flex flex-col max-h-[88dvh] overflow-hidden"
        style={{
          background: 'var(--clay-card-bg)',
          border: '1.5px solid var(--border-clay)',
          boxShadow: 'var(--clay-popover-shadow)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="shrink-0 px-5 pt-3.5 pb-3 flex flex-col gap-3"
          style={
            title || !hideCloseButton
              ? { borderBottom: '1px solid var(--border-input)' }
              : undefined
          }
        >
          <div
            aria-hidden="true"
            className="sm:hidden w-10 h-1 rounded-full mx-auto shrink-0"
            style={{ background: 'var(--border-input)' }}
          />
          {title || !hideCloseButton ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                {title ? (
                  <h2
                    className="m-0 text-base font-extrabold tracking-tight"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    {title}
                  </h2>
                ) : null}
                {subtitle ? (
                  <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {subtitle}
                  </p>
                ) : null}
              </div>
              {!hideCloseButton ? (
                <button
                  type="button"
                  aria-label="Tutup"
                  onClick={onClose}
                  className="clay-press w-10 h-10 rounded-[12px] inline-flex items-center justify-center shrink-0 cursor-pointer"
                  style={{
                    background: 'var(--bg-subtle)',
                    color: 'var(--text-secondary)',
                    border: '1px solid var(--border-input)',
                  }}
                >
                  <X className="w-4 h-4" />
                </button>
              ) : null}
            </div>
          ) : null}
        </div>

        <div
          className={`flex-1 min-h-0 overflow-y-auto px-5 py-3.5 ${
            !footer ? 'pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5' : ''
          }`.trim()}
        >
          {children}
        </div>

        {footer ? (
          <div
            className="shrink-0 px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-4 flex items-center gap-2.5"
            style={{
              background: 'var(--clay-card-bg)',
              borderTop: '1px solid var(--border-input)',
            }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  closeOnBackdrop?: boolean;
  children: ReactNode;
  footer?: ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  closeOnBackdrop = true,
  children,
  footer,
}: BottomSheetProps) {
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop animate-fade-in fixed inset-0 z-50 flex items-end justify-center"
      style={{ background: 'var(--backdrop)' }}
      onClick={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-sheet-up w-full max-w-[390px] rounded-t-[24px] flex flex-col max-h-[88dvh] overflow-hidden"
        style={{
          background: 'var(--clay-card-bg)',
          borderTop: '1.5px solid var(--border-clay)',
          boxShadow: 'var(--clay-sheet-shadow)',
          color: 'var(--text-primary)',
        }}
      >
        <div
          className="shrink-0 px-5 pt-3 pb-3 flex flex-col gap-3"
          style={title ? { borderBottom: '1px solid var(--border-input)' } : undefined}
        >
          <div
            aria-hidden="true"
            className="w-10 h-1 rounded-full mx-auto shrink-0"
            style={{ background: 'var(--border-input)' }}
          />

          {title ? (
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2
                  className="m-0 text-base font-extrabold tracking-tight"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {title}
                </h2>
                {subtitle ? (
                  <p className="m-0 mt-1 text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    {subtitle}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={onClose}
                className="clay-press w-10 h-10 rounded-[12px] inline-flex items-center justify-center shrink-0 cursor-pointer"
                style={{
                  background: 'var(--bg-subtle)',
                  color: 'var(--text-secondary)',
                  border: '1px solid var(--border-input)',
                }}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : null}
        </div>

        <div
          className={`flex-1 min-h-0 overflow-y-auto px-5 py-3.5 ${
            !footer ? 'pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6' : ''
          }`.trim()}
        >
          {children}
        </div>

        {footer ? (
          <div
            className="shrink-0 px-5 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-5 flex items-center gap-2.5"
            style={{
              background: 'var(--clay-card-bg)',
              borderTop: '1px solid var(--border-input)',
            }}
          >
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
