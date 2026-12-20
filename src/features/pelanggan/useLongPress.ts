import { useCallback, useEffect, useRef, type MouseEvent, type PointerEvent } from 'react';

export interface UseLongPressOptions {
  onLongPress: () => void;
  delayMs?: number;
  disabled?: boolean;
}

export function useLongPress({
  onLongPress,
  delayMs = 450,
  disabled = false,
}: UseLongPressOptions) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPointRef = useRef<{ x: number; y: number } | null>(null);
  const triggeredRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    startPointRef.current = null;
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  useEffect(() => {
    if (disabled) {
      clearTimer();
    }
  }, [clearTimer, disabled]);

  const onPointerDown = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      if (disabled || event.button !== 0) return;
      clearTimer();
      triggeredRef.current = false;
      startPointRef.current = { x: event.clientX, y: event.clientY };

      timerRef.current = setTimeout(() => {
        triggeredRef.current = true;
        timerRef.current = null;
        startPointRef.current = null;
        onLongPress();
      }, delayMs);
    },
    [clearTimer, delayMs, disabled, onLongPress],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent<HTMLElement>) => {
      const start = startPointRef.current;
      if (!start) return;
      const dx = Math.abs(event.clientX - start.x);
      const dy = Math.abs(event.clientY - start.y);
      if (dx > 10 || dy > 10) {
        clearTimer();
      }
    },
    [clearTimer],
  );

  const onPointerUp = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const onPointerCancel = useCallback(() => {
    clearTimer();
  }, [clearTimer]);

  const consumeLongPressClick = useCallback((event: MouseEvent<HTMLElement>): boolean => {
    if (triggeredRef.current) {
      triggeredRef.current = false;
      event.preventDefault();
      event.stopPropagation();
      return true;
    }
    return false;
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel,
    onPointerLeave: onPointerCancel,
    consumeLongPressClick,
  };
}
