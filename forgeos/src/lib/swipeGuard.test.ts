import { describe, expect, it } from 'vitest';
import { tabSwipeAllowed, type SwipeNode } from './swipeGuard';

interface Fake extends SwipeNode { sel?: string[]; ox?: string }
const node = (parent: Fake | null, o: Partial<Fake> = {}): Fake => ({
  parentElement: parent,
  scrollWidth: 100,
  clientWidth: 100,
  ...o,
  matches(selector: string) { return (o.sel ?? []).some((s) => selector.includes(s)); },
});
const overflow = (n: SwipeNode) => (n as Fake).ox ?? 'visible';

describe('tab swipe guard', () => {
  const body = node(null);
  const main = node(body);

  it('lets a plain swipe on the screen switch tabs', () => {
    const card = node(node(main));
    expect(tabSwipeAllowed(card, main, overflow)).toBe(true);
  });

  it('ignores swipes on a row that scrolls sideways (favourites rail)', () => {
    const rail = node(main, { ox: 'auto', scrollWidth: 600, clientWidth: 320 });
    const chip = node(rail);
    expect(tabSwipeAllowed(chip, main, overflow)).toBe(false);
  });

  it('still switches tabs over a sideways row that has nothing to scroll', () => {
    const rail = node(main, { ox: 'auto', scrollWidth: 320, clientWidth: 320 });
    expect(tabSwipeAllowed(node(rail), main, overflow)).toBe(true);
  });

  it('ignores swipes from a portal on top of <main> (the exercise picker sheet)', () => {
    const phoneRoot = node(body);
    const sheet = node(phoneRoot);
    const chip = node(sheet);
    expect(tabSwipeAllowed(chip, main, overflow)).toBe(false);
  });

  it('ignores swipes inside a dialog, inputs and opted-out areas', () => {
    expect(tabSwipeAllowed(node(node(main, { sel: ['[role="dialog"]'] })), main, overflow)).toBe(false);
    expect(tabSwipeAllowed(node(main, { sel: ['input'] }), main, overflow)).toBe(false);
    expect(tabSwipeAllowed(node(node(main, { sel: ['[data-noswipe]'] })), main, overflow)).toBe(false);
  });

  it('refuses a missing target', () => {
    expect(tabSwipeAllowed(null, main, overflow)).toBe(false);
  });
});
