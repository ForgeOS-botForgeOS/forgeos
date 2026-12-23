// The rules of swiping a set, kept free of React and the DOM so every one of
// them can be tested. components/train/SetRow.tsx owns the pointer events.

/** Finger travel before a touch is allowed to mean anything. */
export const INTENT_PX = 10;
/** Travel at which letting go commits the swipe. */
export const ARM_PX = 72;
/** A flick commits earlier than a drag, but never from a twitch. */
const FLICK_MIN_PX = 44;
const FLICK_SPEED = 650; // px/s
/** Sideways has to clearly beat up-and-down, or it was a scroll. */
const SIDEWAYS_RATIO = 1.5;
/** A finger that lands this soon after the list moved is catching the scroll. */
export const SETTLE_MS = 140;

export type Intent = 'pending' | 'swipe' | 'scroll';
export type SwipeOutcome = 'complete' | 'reopen' | 'delete' | 'none';

export function swipeIntent(dx: number, dy: number): Intent {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (Math.max(ax, ay) < INTENT_PX) return 'pending';
  return ax > ay * SIDEWAYS_RATIO ? 'swipe' : 'scroll';
}

/** Glued to the finger until the swipe is armed, then it starts to resist. */
export function swipeTravel(dx: number, width: number): number {
  const past = Math.abs(dx) - ARM_PX;
  if (past <= 0) return dx;
  const room = Math.max(1, width - ARM_PX);
  return Math.sign(dx) * (ARM_PX + (past * room * 0.55) / (room + 0.55 * past));
}

export function isArmed(dx: number): boolean {
  return Math.abs(dx) >= ARM_PX;
}

/**
 * What letting go means. Deleting takes the full distance, never a flick: it is
 * the one outcome that loses work.
 */
export function swipeOutcome({ dx, velocity, completed, cancelled }: {
  dx: number;
  velocity: number;
  completed: boolean;
  cancelled: boolean;
}): SwipeOutcome {
  // The browser took the touch away (a scroll, a call, the back gesture). The
  // finger never let go, so nothing was decided.
  if (cancelled) return 'none';
  if (dx <= -ARM_PX) return 'delete';
  const flicked = dx >= FLICK_MIN_PX && velocity >= FLICK_SPEED;
  // Dragged out and pulled back again: changed their mind.
  const pulledBack = velocity <= -FLICK_SPEED;
  if ((dx >= ARM_PX && !pulledBack) || flicked) return completed ? 'reopen' : 'complete';
  return 'none';
}

/** True when a finger came down on a list that was still moving. */
export function landedOnMovingList(pressedAt: number, lastScrollAt: number): boolean {
  return pressedAt - lastScrollAt < SETTLE_MS;
}
