import { describe, expect, it } from 'vitest';
import { ARM_PX, SETTLE_MS, isArmed, landedOnMovingList, swipeIntent, swipeOutcome, swipeTravel } from './setSwipe';

const let_go = (dx: number, velocity = 0, completed = false, cancelled = false) => swipeOutcome({ dx, velocity, completed, cancelled });

describe('swiping a set', () => {
  it('waits for real movement, then tells a swipe from a scroll', () => {
    expect(swipeIntent(6, 4)).toBe('pending');
    expect(swipeIntent(20, 5)).toBe('swipe');
    expect(swipeIntent(-20, 5)).toBe('swipe');
    expect(swipeIntent(4, 30)).toBe('scroll');
  });

  it('treats a diagonal fast scroll as a scroll', () => {
    expect(swipeIntent(25, 22)).toBe('scroll');
  });

  it('follows the finger exactly until armed, then resists', () => {
    expect(swipeTravel(50, 340)).toBe(50);
    expect(swipeTravel(-50, 340)).toBe(-50);
    const far = swipeTravel(200, 340);
    expect(far).toBeGreaterThan(ARM_PX);
    expect(far).toBeLessThan(200);
    expect(swipeTravel(-200, 340)).toBeCloseTo(-far);
  });

  it('completes right, deletes left, and does nothing in between', () => {
    expect(let_go(ARM_PX)).toBe('complete');
    expect(let_go(-ARM_PX)).toBe('delete');
    expect(let_go(40)).toBe('none');
    expect(isArmed(ARM_PX - 1)).toBe(false);
  });

  it('reopens a completed set, so a mistake is never a dead end', () => {
    expect(let_go(ARM_PX, 0, true)).toBe('reopen');
  });

  it('lets a flick complete but never delete', () => {
    expect(let_go(50, 900)).toBe('complete');
    expect(let_go(-50, -900)).toBe('none');
    expect(let_go(15, 2000)).toBe('none');
  });

  it('decides nothing when the browser takes the touch away', () => {
    expect(let_go(200, 900, false, true)).toBe('none');
    expect(let_go(-200, -900, false, true)).toBe('none');
  });

  it('respects a finger pulling back at the end', () => {
    expect(let_go(ARM_PX + 10, -900)).toBe('none');
  });

  it('knows a finger that lands on a moving list is only stopping it', () => {
    expect(landedOnMovingList(1000, 1000 - SETTLE_MS + 1)).toBe(true);
    expect(landedOnMovingList(1000, 1000 - SETTLE_MS)).toBe(false);
  });
});
