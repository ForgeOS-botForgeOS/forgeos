import type { FoodItem, ScanItem } from '../../types';
import type { NewEntry } from './diary';

// What happens to a scanned food between the AI and the diary.

/** A row in the review sheet: the scanned food plus what it was called at first. */
export interface ReviewItem extends ScanItem {
  /** The AI's own name, kept to notice when the person renames it. */
  original: string;
}

const MAX_GRAMS = 5000;

export function toReview(it: ScanItem): ReviewItem {
  const name = it.label || it.name;
  return { ...it, name, original: name };
}

/** Change the weight; every number follows. */
export function withGrams(it: ReviewItem, grams: number): ReviewItem {
  const g = Math.min(MAX_GRAMS, Math.max(0, Math.round(grams) || 0));
  if (!it.per100) return { ...it, grams: g };
  const [kcal, p, c, f, s] = it.per100;
  const r = (v: number) => Math.round((v * g) / 100);
  return { ...it, grams: g, calories: r(kcal), proteinG: r(p), carbsG: r(c), fatG: r(f), sugarG: r(s) };
}

/** Correct one number by hand; the per-100g values follow so the weight still scales. */
export function withMacro(it: ReviewItem, key: Exclude<keyof FoodItem, 'name'>, value: number): ReviewItem {
  const next = { ...it, [key]: Math.max(0, value) };
  if (!it.per100 || !it.grams) return next;
  const per = (v: number) => (v / it.grams!) * 100;
  return { ...next, per100: [per(next.calories), per(next.proteinG), per(next.carbsG), per(next.fatG), per(next.sugarG)] };
}

export type Sureness = 'sure' | 'likely' | 'unsure';

export function sureness(confidence: number | undefined): Sureness | null {
  if (confidence === undefined) return null;
  if (confidence >= 0.8) return 'sure';
  return confidence >= 0.55 ? 'likely' : 'unsure';
}

/** Is the weight range wide enough to be worth showing? */
export function hasRange(it: ScanItem): boolean {
  return !!it.grams && !!it.gramsLow && !!it.gramsHigh && it.gramsHigh - it.gramsLow >= Math.max(10, it.grams * 0.1);
}

/** The diary entry for a reviewed food: no review-only fields leak into the log. */
export function toEntry(it: ReviewItem, meal: NewEntry['meal'], date: string): NewEntry {
  const { name, calories, proteinG, carbsG, fatG, sugarG, grams, per100, confidence } = it;
  return {
    name: name.trim() || it.original,
    calories, proteinG, carbsG, fatG, sugarG, meal, date, source: 'scan',
    ...(grams && per100 ? { grams, per100, portion: `${grams} g` } : {}),
    ...(confidence !== undefined ? { confidence } : {}),
  };
}
