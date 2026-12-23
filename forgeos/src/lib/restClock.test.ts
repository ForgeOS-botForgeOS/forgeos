import { describe, expect, it } from 'vitest';
import { bumpRest, isRestOver, pauseRest, restSeconds, resumeRest, startRest } from './restClock';

const T = 1_000_000;

describe('rest clock', () => {
  it('counts real time, however long the phone was asleep', () => {
    const c = startRest(90, T);
    expect(restSeconds(c, T)).toBe(90);
    expect(restSeconds(c, T + 1000)).toBe(89);
    expect(restSeconds(c, T + 60_000)).toBe(30);
    expect(isRestOver(c, T + 89_999)).toBe(false);
    expect(isRestOver(c, T + 500_000)).toBe(true);
  });

  it('holds its place while paused', () => {
    const paused = pauseRest(startRest(90, T), T + 30_000);
    expect(restSeconds(paused, T + 999_000)).toBe(60);
    const back = resumeRest(paused, T + 999_000);
    expect(restSeconds(back, T + 1_009_000)).toBe(50);
  });

  it('bumps up and down and stops at zero', () => {
    const c = startRest(20, T);
    expect(restSeconds(bumpRest(c, 15, T), T)).toBe(35);
    expect(bumpRest(c, 15, T).totalMs).toBe(35_000);
    expect(isRestOver(bumpRest(c, -30, T), T)).toBe(true);
  });

  it('starts again when time is added after it ended', () => {
    const more = bumpRest(startRest(10, T), 15, T + 60_000);
    expect(restSeconds(more, T + 60_000)).toBe(15);
    expect(restSeconds(more, T + 65_000)).toBe(10);
    expect(more.totalMs).toBe(15_000);
  });

  it('stays paused when bumped while paused', () => {
    const c = bumpRest(pauseRest(startRest(60, T), T), 15, T);
    expect(c.endsAt).toBeNull();
    expect(restSeconds(c, T + 5000)).toBe(75);
  });
});
