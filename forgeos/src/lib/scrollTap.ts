import { useRef } from 'react';
import type { MouseEvent, PointerEvent } from 'react';
import { landedOnMovingList } from './setSwipe';

// "Was the list still moving when that finger came down?"
//
// Fast scrolling a workout and tapping to stop it used to count as a tap on
// whatever was under the finger, so sets got ticked off by accident. One capture
// listener notes when anything last scrolled; presses are judged against it.

let lastScroll = -Infinity;
if (typeof window !== 'undefined') {
  window.addEventListener('scroll', () => { lastScroll = performance.now(); }, { capture: true, passive: true });
}

export function isCatchingScroll(): boolean {
  return landedOnMovingList(performance.now(), lastScroll);
}

/** Spread on a container: swallows taps whose only job was to stop a scroll. */
export function useScrollTapGuard() {
  const caught = useRef(false);
  return {
    onPointerDownCapture: () => { caught.current = isCatchingScroll(); },
    onClickCapture: (e: MouseEvent) => {
      // detail 0 is a keyboard or script click: there was no finger to misread.
      if (!caught.current || e.detail === 0) return;
      caught.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  } satisfies { onPointerDownCapture: (e: PointerEvent) => void; onClickCapture: (e: MouseEvent) => void };
}
