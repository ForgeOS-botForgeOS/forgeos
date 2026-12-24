import { describe, expect, it } from 'vitest';
import type { ScanItem } from '../../types';
import { useNutrition } from '../../state/nutritionStore';
import { hasRange, sureness, toEntry, toReview, withGrams, withMacro } from './scanReview';

const rice: ScanItem = {
  name: 'white rice (200g)', food: 'white rice', label: 'biela ryža', grams: 200, gramsLow: 150, gramsHigh: 260, confidence: 0.9,
  per100: [130, 2.7, 28, 0.3, 0.1], calories: 260, proteinG: 5, carbsG: 56, fatG: 1, sugarG: 0, why: 'white grains',
};

describe('reviewing a scanned food', () => {
  it('shows the name in the app language and scales every number with the weight', () => {
    const r = toReview(rice);
    expect(r.name).toBe('biela ryža');
    expect(withGrams(r, 100)).toMatchObject({ grams: 100, calories: 130, carbsG: 28 });
    expect(withGrams(r, -5)).toMatchObject({ grams: 0, calories: 0 });
  });
  it('keeps a hand-corrected number when the weight changes afterwards', () => {
    const fixed = withMacro(toReview(rice), 'calories', 300);
    expect(withGrams(fixed, 100).calories).toBe(150);
  });
  it('logs a clean entry, without the review-only fields', () => {
    const e = toEntry(toReview(rice), 'lunch', '2026-12-24T12:00:00.000Z');
    expect(e).toMatchObject({ name: 'biela ryža', grams: 200, portion: '200 g', source: 'scan', meal: 'lunch' });
    expect(e).not.toHaveProperty('why');
    expect(e).not.toHaveProperty('original');
  });
  it('is honest about how sure it is', () => {
    expect([0.9, 0.6, 0.3, undefined].map(sureness)).toEqual(['sure', 'likely', 'unsure', null]);
    expect(hasRange(rice)).toBe(true);
    expect(hasRange({ ...rice, gramsLow: 195, gramsHigh: 203 })).toBe(false);
  });
});

describe('remembering corrections', () => {
  it('keeps the newest version of each fix, eight at most, and ignores non-fixes', () => {
    const { addScanFix } = useNutrition.getState();
    addScanFix({ from: 'chicken', to: 'Chicken ' });
    addScanFix({ from: 'chicken', to: 'turkey' });
    addScanFix({ from: 'Chicken', to: 'pork' });
    expect(useNutrition.getState().scanFixes).toEqual([{ from: 'Chicken', to: 'pork' }]);
    for (let i = 0; i < 12; i++) addScanFix({ from: `a${i}`, to: `b${i}` });
    expect(useNutrition.getState().scanFixes).toHaveLength(8);
  });
  it('never applies milk to buttermilk', () => {
    useNutrition.getState().learn({ name: 'Milk', calories: 120, proteinG: 6, carbsG: 9, fatG: 6, sugarG: 9 });
    expect(useNutrition.getState().getLearned('buttermilk (100g)')).toBeNull();
    expect(useNutrition.getState().getLearned('milk')?.calories).toBe(120);
  });
});
