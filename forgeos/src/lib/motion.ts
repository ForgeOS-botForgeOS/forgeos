// The app's motion vocabulary. Springs for anything a finger can grab, one
// strong ease-out for anything that just appears. Screens pick from here so the
// whole app moves with the same hand.

/** Fast start, soft landing: entrances, reveals, anything under 300 ms. */
export const EASE_OUT = [0.23, 1, 0.32, 1] as [number, number, number, number];

/** Returning to place after a drag: no wobble, keeps the finger's speed. */
export const SPRING_SETTLE = { type: 'spring' as const, stiffness: 520, damping: 42 };

/** Sheets and panels: quick, no overshoot. */
export const SPRING_SHEET = { type: 'spring' as const, stiffness: 380, damping: 38 };

/** Small things that pop into place. */
export const SPRING_POP = { type: 'spring' as const, stiffness: 480, damping: 30 };

const GLIDE_S = 0.16;
const SHEET_CLOSE_PX = 140;

/**
 * Whether letting go of a sheet closes it, judged by where it was heading
 * rather than where it was: a short flick closes, a long slow pull closes, and
 * pushing back up at the last moment keeps it open.
 */
export function sheetCloses(offsetY: number, velocityY: number): boolean {
  return offsetY > 0 && offsetY + velocityY * GLIDE_S > SHEET_CLOSE_PX;
}
