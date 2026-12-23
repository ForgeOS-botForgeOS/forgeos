// Moving between screens: which way the new one comes from, how far a swipe
// drags the page, and where each page was scrolled to. Pure, so it is tested;
// components/AppMain.tsx does the DOM work.

/** Letting go past this (or flicking) changes tab. */
const COMMIT_PX = 80;
const FLICK_MIN_PX = 36;
const FLICK_SPEED = 0.55; // px per ms
/** The page follows the finger at this rate; at the last tab it barely gives. */
const FOLLOW = 0.55;
const EDGE_FOLLOW = 0.16;
/** Sideways has to clearly beat up-and-down before the page lets go of scroll. */
const SIDEWAYS_RATIO = 1.8;
const INTENT_PX = 12;

export type TabIntent = 'pending' | 'swipe' | 'scroll';

export function tabIntent(dx: number, dy: number): TabIntent {
  if (Math.max(Math.abs(dx), Math.abs(dy)) < INTENT_PX) return 'pending';
  return Math.abs(dx) >= Math.abs(dy) * SIDEWAYS_RATIO ? 'swipe' : 'scroll';
}

/** Swipe left goes to the tab on the right, like turning a page. */
export function neighbour(tabs: readonly string[], path: string, dx: number): string | null {
  const i = tabs.indexOf(path);
  if (i === -1 || dx === 0) return null;
  return tabs[dx < 0 ? i + 1 : i - 1] ?? null;
}

export function followOffset(dx: number, hasNeighbour: boolean): number {
  return dx * (hasNeighbour ? FOLLOW : EDGE_FOLLOW);
}

export function commitsTab(dx: number, elapsedMs: number): boolean {
  const ax = Math.abs(dx);
  return ax >= COMMIT_PX || (ax >= FLICK_MIN_PX && ax / Math.max(1, elapsedMs) >= FLICK_SPEED);
}

/**
 * 1 when the new screen should arrive from the right, -1 from the left. Tabs go
 * by their order on the bar; anything else is deeper (right) or back (left).
 */
export function travelDirection(tabs: readonly string[], from: string, to: string, back: boolean): 1 | -1 {
  const a = tabs.indexOf(from);
  const b = tabs.indexOf(to);
  if (a !== -1 && b !== -1) return b >= a ? 1 : -1;
  return back ? -1 : 1;
}
