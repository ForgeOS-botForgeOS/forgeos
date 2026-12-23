import { describe, expect, it } from 'vitest';
import { commitsTab, followOffset, neighbour, tabIntent, travelDirection } from './tabMotion';

const TABS = ['/home', '/train', '/nutrition'];

describe('moving between tabs', () => {
  it('leaves scrolling alone until the finger is clearly going sideways', () => {
    expect(tabIntent(5, 5)).toBe('pending');
    expect(tabIntent(30, 25)).toBe('scroll');
    expect(tabIntent(-40, 10)).toBe('swipe');
  });

  it('turns pages like a book', () => {
    expect(neighbour(TABS, '/home', -50)).toBe('/train');
    expect(neighbour(TABS, '/train', 50)).toBe('/home');
    expect(neighbour(TABS, '/home', 50)).toBeNull();
    expect(neighbour(TABS, '/exercise/1', -50)).toBeNull();
  });

  it('gives way less where there is no next tab', () => {
    expect(Math.abs(followOffset(100, false))).toBeLessThan(Math.abs(followOffset(100, true)));
  });

  it('commits on distance or on a flick, not on a wobble', () => {
    expect(commitsTab(-90, 900)).toBe(true);
    expect(commitsTab(45, 60)).toBe(true);
    expect(commitsTab(45, 600)).toBe(false);
    expect(commitsTab(15, 10)).toBe(false);
  });

  it('knows which side a screen comes from', () => {
    expect(travelDirection(TABS, '/home', '/nutrition', false)).toBe(1);
    expect(travelDirection(TABS, '/nutrition', '/home', false)).toBe(-1);
    expect(travelDirection(TABS, '/train', '/exercise/1', false)).toBe(1);
    expect(travelDirection(TABS, '/exercise/1', '/train', true)).toBe(-1);
  });
});
