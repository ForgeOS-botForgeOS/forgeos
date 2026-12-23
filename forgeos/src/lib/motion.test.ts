import { describe, expect, it } from 'vitest';
import { sheetCloses } from './motion';

describe('letting go of a sheet', () => {
  it('closes on a flick or a long pull', () => {
    expect(sheetCloses(90, 700)).toBe(true);
    expect(sheetCloses(150, 0)).toBe(true);
  });
  it('stays for a small slow pull, or when pushed back up', () => {
    expect(sheetCloses(100, 0)).toBe(false);
    expect(sheetCloses(180, -600)).toBe(false);
    expect(sheetCloses(-20, 2000)).toBe(false);
  });
});
