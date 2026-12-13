import type { FoodEntry, MealKey, MacroTargets, Per100 } from '../../types';
import { localDateKey } from '../dateKey';

// The food diary as days and meals. Pure, so "why is my snack in lunch?" and
// "why does yesterday show today's food?" are answered by tests. Days are LOCAL
// calendar days: a 00:30 snack belongs to the day it was eaten in Slovakia,
// not to the UTC day before.

export const MEALS: readonly MealKey[] = ['breakfast', 'lunch', 'dinner', 'snack'];

export interface Macros {
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sugarG: number;
}

export const ZERO: Macros = { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, sugarG: 0 };

/** The meal a clock time most likely is: what an entry without a meal falls into. */
export function mealAt(d: Date): MealKey {
  const h = d.getHours();
  if (h >= 5 && h < 11) return 'breakfast';
  if (h >= 11 && h < 15) return 'lunch';
  if (h >= 17 && h < 22) return 'dinner';
  return 'snack';
}

export const mealOf = (e: Pick<FoodEntry, 'meal' | 'date'>): MealKey => e.meal ?? mealAt(new Date(e.date));
export const entryDay = (e: Pick<FoodEntry, 'date'>): string => localDateKey(new Date(e.date));

export function dayEntries(log: readonly FoodEntry[], dayKey: string): FoodEntry[] {
  return log.filter((e) => entryDay(e) === dayKey).sort((a, b) => a.date.localeCompare(b.date));
}

export function sumMacros(entries: readonly Pick<FoodEntry, keyof Macros>[]): Macros {
  return entries.reduce<Macros>(
    (a, e) => ({
      calories: a.calories + (e.calories || 0),
      proteinG: a.proteinG + (e.proteinG || 0),
      carbsG: a.carbsG + (e.carbsG || 0),
      fatG: a.fatG + (e.fatG || 0),
      sugarG: a.sugarG + (e.sugarG || 0),
    }),
    ZERO,
  );
}

export function byMeal(entries: readonly FoodEntry[]): Record<MealKey, FoodEntry[]> {
  const out: Record<MealKey, FoodEntry[]> = { breakfast: [], lunch: [], dinner: [], snack: [] };
  for (const e of entries) out[mealOf(e)].push(e);
  return out;
}

/** "Goal − food = remaining", per macro (negative = over). */
export function remainingOf(eaten: Macros, target: MacroTargets) {
  return {
    calories: Math.round(target.calories - eaten.calories),
    proteinG: Math.round(target.proteinG - eaten.proteinG),
    carbsG: Math.round(target.carbsG - eaten.carbsG),
    fatG: Math.round(target.fatG - eaten.fatG),
  };
}

const parseKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

export function shiftDay(dayKey: string, n: number): string {
  const d = parseKey(dayKey);
  d.setDate(d.getDate() + n);
  return localDateKey(d);
}

/**
 * The timestamp for something logged onto `dayKey`: now if that is today,
 * otherwise midday of that day (the meal field, not the time, places it).
 */
export function stampFor(dayKey: string, now: Date = new Date()): string {
  if (dayKey === localDateKey(now)) return now.toISOString();
  const d = parseKey(dayKey);
  d.setHours(12, 0, 0, 0);
  return d.toISOString();
}

/** Macros for `grams` of a food given per 100 g, rounded the way labels are (1 decimal for macros). */
export function macrosForGrams(per100: Per100, grams: number): Macros {
  const k = Math.max(0, grams) / 100;
  const r1 = (x: number) => Math.round(x * k * 10) / 10;
  return { calories: Math.round(per100[0] * k), proteinG: r1(per100[1]), carbsG: r1(per100[2]), fatG: r1(per100[3]), sugarG: r1(per100[4]) };
}

/** Multiply every macro (a "½ portion" / "2× portion" edit). */
export function scaleMacros(m: Macros, factor: number): Macros {
  const f = Math.max(0, factor);
  const r1 = (x: number) => Math.round(x * f * 10) / 10;
  return { calories: Math.round(m.calories * f), proteinG: r1(m.proteinG), carbsG: r1(m.carbsG), fatG: r1(m.fatG), sugarG: r1(m.sugarG) };
}

export type NewEntry = Omit<FoodEntry, 'id'>;

/** Entries copied onto another day (and optionally into another meal): "same breakfast as yesterday". */
export function copyEntries(entries: readonly FoodEntry[], toDay: string, meal?: MealKey, now: Date = new Date()): NewEntry[] {
  const date = stampFor(toDay, now);
  return entries.map((e) => {
    const copy: Partial<FoodEntry> = { ...e };
    delete copy.id;
    return { ...(copy as NewEntry), meal: meal ?? mealOf(e), date };
  });
}

export interface RecentFood {
  name: string;
  macros: Macros;
  grams?: number;
  portion?: string;
  per100?: FoodEntry['per100'];
  meal: MealKey;
  times: number;
  lastDate: string;
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/** Distinct foods you have logged, newest first, with how often: the one-tap re-log list. */
export function recentFoods(log: readonly FoodEntry[], limit = 25): RecentFood[] {
  const map = new Map<string, RecentFood>();
  for (const e of [...log].sort((a, b) => b.date.localeCompare(a.date))) {
    const k = norm(e.name);
    if (!k) continue;
    const hit = map.get(k);
    if (hit) { map.set(k, { ...hit, times: hit.times + 1 }); continue; }
    map.set(k, {
      name: e.name.trim(),
      macros: { calories: e.calories, proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG, sugarG: e.sugarG },
      grams: e.grams,
      portion: e.portion,
      per100: e.per100,
      meal: mealOf(e),
      times: 1,
      lastDate: e.date,
    });
  }
  return [...map.values()].slice(0, limit);
}

/** The foods you eat most often in one meal: what "Breakfast" should suggest first. */
export function frequentInMeal(log: readonly FoodEntry[], meal: MealKey, limit = 6): RecentFood[] {
  return recentFoods(log.filter((e) => mealOf(e) === meal), 200)
    .sort((a, b) => b.times - a.times || b.lastDate.localeCompare(a.lastDate))
    .slice(0, limit);
}

export type DayState = 'empty' | 'under' | 'on' | 'over';
/** Within ±10 % of the calorie target counts as on target (the same band as the Trends tab). */
export const ON_TARGET = 0.1;

export function dayState(kcal: number, target: number): DayState {
  if (kcal <= 0) return 'empty';
  if (target <= 0) return 'on';
  const off = (kcal - target) / target;
  if (off > ON_TARGET) return 'over';
  if (off < -ON_TARGET) return 'under';
  return 'on';
}

/** Mon–Sun around `dayKey`, each with its calories and state: the strip above the diary. */
export function weekStrip(log: readonly FoodEntry[], targetKcal: number, dayKey: string) {
  const d = parseKey(dayKey);
  const monday = shiftDay(dayKey, -((d.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => {
    const key = shiftDay(monday, i);
    const kcal = Math.round(sumMacros(dayEntries(log, key)).calories);
    return { key, kcal, state: dayState(kcal, targetKcal) };
  });
}

/** Consecutive days with something logged, ending today (or yesterday, so the morning doesn't break it). */
export function loggingStreak(log: readonly FoodEntry[], todayKey: string): number {
  const days = new Set(log.map(entryDay));
  let day = days.has(todayKey) ? todayKey : shiftDay(todayKey, -1);
  let n = 0;
  while (days.has(day)) { n += 1; day = shiftDay(day, -1); }
  return n;
}
