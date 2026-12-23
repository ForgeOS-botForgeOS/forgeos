// The rest countdown, measured against the real clock.
//
// It used to subtract one every time an interval fired. Phones slow or stop
// intervals when the screen locks, so a 90-second rest could take minutes. An
// end time cannot drift: whenever anyone looks, the answer is right.

export interface RestClock {
  /** What the countdown is out of, for the progress fill. */
  totalMs: number;
  /** When it ends (epoch ms) while running, null while paused. */
  endsAt: number | null;
  /** What is left while paused. */
  leftMs: number;
}

export function startRest(seconds: number, now: number): RestClock {
  const ms = Math.max(0, Math.round(seconds * 1000));
  return { totalMs: ms, endsAt: ms > 0 ? now + ms : null, leftMs: ms };
}

export function restLeftMs(c: RestClock, now: number): number {
  return Math.max(0, c.endsAt == null ? c.leftMs : c.endsAt - now);
}

/** Whole seconds to show: 90 for the whole first second, 0 only when over. */
export function restSeconds(c: RestClock, now: number): number {
  return Math.ceil(restLeftMs(c, now) / 1000);
}

export function isRestOver(c: RestClock, now: number): boolean {
  return c.totalMs > 0 && restLeftMs(c, now) === 0;
}

export function pauseRest(c: RestClock, now: number): RestClock {
  return { ...c, endsAt: null, leftMs: restLeftMs(c, now) };
}

export function resumeRest(c: RestClock, now: number): RestClock {
  return c.endsAt != null || c.leftMs <= 0 ? c : { ...c, endsAt: now + c.leftMs };
}

/** Add or take off seconds. Going past the original length stretches the fill. */
export function bumpRest(c: RestClock, seconds: number, now: number): RestClock {
  const left = Math.max(0, restLeftMs(c, now) + seconds * 1000);
  const wasOver = isRestOver(c, now);
  const running = c.endsAt != null || wasOver;
  return {
    totalMs: Math.max(wasOver ? 0 : c.totalMs, left),
    endsAt: running && left > 0 ? now + left : null,
    leftMs: left,
  };
}
