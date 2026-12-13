import type { MealKey } from '../../types';
import type { MealType, Recipe } from '../../data/recipes';
import type { SuggestedDay } from '../nutritionPlan';
import { MEALS, sumMacros, type Macros, type NewEntry } from './diary';

// Your own meal plan: a week (Mon–Sun) of meals you build yourself, from the
// cookbook, your recipes or any food — or have filled for you from your goal
// (lib/nutritionPlan.suggestDay). Each item keeps its own macros, so the plan
// still adds up after a recipe changes, and logging a planned meal is one tap.

export interface PlanItem {
  id: string;
  name: string;
  /** "1.5 portions", "150 g" */
  amount: string;
  macros: Macros;
  recipeId?: string;
  /** The weight, for weight-based foods (so it can be logged exactly). */
  grams?: number;
}

/** Day 0 = Monday … 6 = Sunday. */
export type PlanDay = Partial<Record<MealKey, PlanItem[]>>;
export type MealPlanWeek = Partial<Record<number, PlanDay>>;

export const weekdayIndex = (d: Date): number => (d.getDay() + 6) % 7;

const SLOT_TO_MEAL: Record<MealType, MealKey> = { Breakfast: 'breakfast', Lunch: 'lunch', Dinner: 'dinner', Snack: 'snack', Shake: 'snack' };

export function dayItems(day: PlanDay | undefined): PlanItem[] {
  return MEALS.flatMap((m) => day?.[m] ?? []);
}

export function planDayTotals(day: PlanDay | undefined): Macros {
  return sumMacros(dayItems(day).map((i) => i.macros));
}

export function addItem(plan: MealPlanWeek, dayIdx: number, meal: MealKey, item: PlanItem): MealPlanWeek {
  const day = plan[dayIdx] ?? {};
  return { ...plan, [dayIdx]: { ...day, [meal]: [...(day[meal] ?? []), item] } };
}

export function removeItem(plan: MealPlanWeek, dayIdx: number, meal: MealKey, itemId: string): MealPlanWeek {
  const day = plan[dayIdx] ?? {};
  return { ...plan, [dayIdx]: { ...day, [meal]: (day[meal] ?? []).filter((i) => i.id !== itemId) } };
}

export function copyDay(plan: MealPlanWeek, from: number, to: number, newId: () => string): MealPlanWeek {
  const src = plan[from] ?? {};
  const copy: PlanDay = {};
  for (const m of MEALS) if (src[m]?.length) copy[m] = src[m]!.map((i) => ({ ...i, id: newId() }));
  return { ...plan, [to]: copy };
}

export function clearDay(plan: MealPlanWeek, dayIdx: number): MealPlanWeek {
  const rest: MealPlanWeek = { ...plan };
  delete rest[dayIdx];
  return rest;
}

const portionText = (n: number) => (n === 1 ? '1 portion' : `${n} portions`);

/** A suggested day (goal-driven) as plan meals. Shakes and snacks share the snack slot. */
export function dayFromSuggestion(s: SuggestedDay, newId: () => string): PlanDay {
  const day: PlanDay = {};
  for (const m of s.meals) {
    if (!m.recipe) continue;
    const meal = SLOT_TO_MEAL[m.slot];
    const item: PlanItem = {
      id: newId(),
      name: m.recipe.name,
      amount: portionText(m.portions),
      recipeId: m.recipe.id,
      macros: { calories: m.macros.kcal, proteinG: m.macros.protein, carbsG: m.macros.carbs, fatG: m.macros.fat, sugarG: 0 },
    };
    day[meal] = [...(day[meal] ?? []), item];
  }
  return day;
}

/** Diary entries for a planned meal (or the whole day when `meal` is omitted). */
export function planToEntries(day: PlanDay | undefined, dateISO: string, meal?: MealKey): NewEntry[] {
  const meals = meal ? [meal] : MEALS;
  return meals.flatMap((m) => (day?.[m] ?? []).map((i) => ({
    name: i.name,
    ...i.macros,
    date: dateISO,
    meal: m,
    source: 'plan' as const,
    portion: i.amount,
    grams: i.grams,
  })));
}

/** One shopping list for the planned week: every cookbook dish's ingredients, counted. */
export function planShopping(plan: MealPlanWeek, recipeById: (id: string) => Recipe | undefined): { text: string; count: number }[] {
  const tally = new Map<string, { text: string; count: number }>();
  const extras = new Map<string, { text: string; count: number }>();
  for (let d = 0; d < 7; d++) {
    for (const item of dayItems(plan[d])) {
      const r = item.recipeId ? recipeById(item.recipeId) : undefined;
      const lines = r ? r.ingredients : [item.name];
      const target = r ? tally : extras;
      for (const raw of lines) {
        const k = raw.trim().toLowerCase();
        const cur = target.get(k);
        target.set(k, cur ? { ...cur, count: cur.count + 1 } : { text: raw.trim(), count: 1 });
      }
    }
  }
  return [...tally.values(), ...extras.values()].sort((a, b) => a.text.localeCompare(b.text));
}

/** How far each planned day lands from the calorie target (for the coloured dot). */
export function planVsTarget(plan: MealPlanWeek, targetKcal: number): { day: number; kcal: number; offPct: number | null }[] {
  return Array.from({ length: 7 }, (_, day) => {
    const kcal = Math.round(planDayTotals(plan[day]).calories);
    return { day, kcal, offPct: kcal > 0 && targetKcal > 0 ? Math.round(((kcal - targetKcal) / targetKcal) * 100) : null };
  });
}
