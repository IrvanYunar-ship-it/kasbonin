import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ToastItem, ToastTone } from '../components/ui/Toast';

export interface ShowToastOptions {
  message: string;
  tone?: ToastTone;
  durationMs?: number;
  actionLabel?: string;
  onAction?: () => void | Promise<void>;
}

export interface ToastContextValue {
  toasts: ToastItem[];
  showToast: (options: ShowToastOptions) => string;
  showUndoToast: (
    message: string,
    onUndo: () => void | Promise<void>,
    durationMs?: number,
  ) => string;
  dismissToast: (id: string) => void;
  clearToasts: () => void;
}

const DEFAULT_TOAST_DURATION_MS = 3200;
const DEFAULT_UNDO_DURATION_MS = 5000;

const ToastContext = createContext<ToastContextValue | null>(null);

function createToastId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `toast-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer !== undefined) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const dismissToast = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((item) => item.id !== id));
    },
    [clearTimer],
  );

  const clearToasts = useCallback(() => {
    for (const timer of timersRef.current.values()) {
      clearTimeout(timer);
    }
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const showToast = useCallback(
    (options: ShowToastOptions): string => {
      const id = createToastId();
      const durationMs = options.durationMs ?? DEFAULT_TOAST_DURATION_MS;

      const entry: ToastItem = {
        id,
        message: options.message,
        tone: options.tone ?? 'info',
        actionLabel: options.actionLabel,
        onAction: options.onAction,
        durationMs,
      };

      setToasts((prev) => {
        if (prev.length >= 3) {
          const evicted = prev.slice(0, prev.length - 2);
          for (const oldItem of evicted) {
            clearTimer(oldItem.id);
          }
          return [...prev.slice(-2), entry];
        }
        return [...prev, entry];
      });

      if (durationMs > 0) {
        const timer = setTimeout(() => {
          dismissToast(id);
        }, durationMs);
        timersRef.current.set(id, timer);
      }

      return id;
    },
    [dismissToast],
  );

  const showUndoToast = useCallback(
    (
      message: string,
      onUndo: () => void | Promise<void>,
      durationMs = DEFAULT_UNDO_DURATION_MS,
    ): string => {
      return showToast({
        message,
        tone: 'info',
        actionLabel: 'Urungkan',
        onAction: onUndo,
        durationMs,
      });
    },
    [showToast],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(
    () => ({
      toasts,
      showToast,
      showUndoToast,
      dismissToast,
      clearToasts,
    }),
    [toasts, showToast, showUndoToast, dismissToast, clearToasts],
  );

  return createElement(ToastContext.Provider, { value }, children);
}

export function useToast(): ToastContextValue {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast harus digunakan di dalam ToastProvider.');
  }
  return context;
}
