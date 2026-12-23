import { useCallback, useEffect, useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import { haptic } from './haptics';

const HOLD_MS = 380;
const FIRST_GAP_MS = 130;
const FASTEST_GAP_MS = 45;
const MOVE_CANCEL_PX = 9;

/**
 * Tap for one step, hold to keep stepping (and speed up). `step` is read through
 * a ref so each repeat works from the newest value, not the one at press time.
 */
export function useHoldRepeat(step: () => void) {
  const latest = useRef(step);
  useEffect(() => { latest.current = step; });
  const timer = useRef<number | null>(null);
  const origin = useRef<{ x: number; y: number } | null>(null);
  const repeated = useRef(false);

  const stop = useCallback(() => {
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = null;
    origin.current = null;
  }, []);
  useEffect(() => stop, [stop]);

  return {
    onPointerDown: (e: PointerEvent) => {
      stop();
      repeated.current = false;
      if (!e.isPrimary || e.button !== 0) return;
      origin.current = { x: e.clientX, y: e.clientY };
      let gap = FIRST_GAP_MS;
      const tick = () => {
        repeated.current = true;
        latest.current();
        haptic('tick');
        gap = Math.max(FASTEST_GAP_MS, gap * 0.9);
        timer.current = window.setTimeout(tick, gap);
      };
      timer.current = window.setTimeout(tick, HOLD_MS);
    },
    onPointerMove: (e: PointerEvent) => {
      const o = origin.current;
      if (o && Math.hypot(e.clientX - o.x, e.clientY - o.y) > MOVE_CANCEL_PX) stop();
    },
    onPointerUp: stop,
    onPointerCancel: stop,
    onPointerLeave: stop,
    onContextMenu: (e: MouseEvent) => e.preventDefault(),
    onClick: () => {
      // The click that ends a hold is not one more step.
      if (repeated.current) { repeated.current = false; return; }
      latest.current();
      haptic('tap');
    },
  };
}
