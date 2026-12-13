import { describe, expect, it } from 'vitest';
import type { FoodEntry } from '../../types';
import { FOOD_TABLE } from '../../data/foodTable';
import { FOOD_ALIASES, PORTIONS } from '../../data/foodPortions';
import { RECIPES } from '../../data/recipes';
import { buildNutritionPlan, suggestDay } from '../nutritionPlan';
import {
  byMeal, copyEntries, dayEntries, dayState, frequentInMeal, loggingStreak, macrosForGrams, mealAt, recentFoods,
  remainingOf, scaleMacros, shiftDay, stampFor, sumMacros, weekStrip,
} from './diary';
import { amountLabel, amountMacros, amountText, fold, myRecipePerServing, searchFoods, tableOption, type CustomFood } from './foodSearch';
import { addItem, clearDay, copyDay, dayFromSuggestion, planDayTotals, planShopping, planToEntries, planVsTarget, removeItem, weekdayIndex, type PlanItem } from './mealPlan';

let n = 0;
const entry = (date: string, kcal: number, over: Partial<FoodEntry> = {}): FoodEntry => ({
  id: `f${++n}`, name: `Food ${n}`, calories: kcal, proteinG: 10, carbsG: 20, fatG: 5, sugarG: 2, date, source: 'manual', ...over,
});
const local = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).toISOString();

describe('the food diary', () => {
  it('places entries without a meal by the clock, and keeps an explicit meal', () => {
    expect(mealAt(new Date(2026, 0, 1, 7))).toBe('breakfast');
    expect(mealAt(new Date(2026, 0, 1, 12))).toBe('lunch');
    expect(mealAt(new Date(2026, 0, 1, 16))).toBe('snack');
    expect(mealAt(new Date(2026, 0, 1, 19))).toBe('dinner');
    expect(mealAt(new Date(2026, 0, 1, 23))).toBe('snack');
    const groups = byMeal([entry(local(2026, 1, 1, 8), 300), entry(local(2026, 1, 1, 8), 200, { meal: 'snack' })]);
    expect(groups.breakfast).toHaveLength(1);
    expect(groups.snack).toHaveLength(1);
  });

  it('counts a 00:30 snack on the local day it was eaten', () => {
    const late = entry(local(2026, 3, 2, 0, 30), 150);
    expect(dayEntries([late], '2026-03-02')).toHaveLength(1);
    expect(dayEntries([late], '2026-03-01')).toHaveLength(0);
  });

  it('adds up a day and says what is left', () => {
    const tot = sumMacros([entry(local(2026, 1, 1), 500), entry(local(2026, 1, 1), 700)]);
    expect(tot.calories).toBe(1200);
    expect(remainingOf(tot, { calories: 2000, proteinG: 150, carbsG: 200, fatG: 60 })).toEqual({ calories: 800, proteinG: 130, carbsG: 160, fatG: 50 });
  });

  it('scales weighed food exactly and rounds macros to one decimal', () => {
    expect(macrosForGrams([165, 31, 0, 3.6, 0], 150)).toEqual({ calories: 248, proteinG: 46.5, carbsG: 0, fatG: 5.4, sugarG: 0 });
    expect(scaleMacros({ calories: 300, proteinG: 25, carbsG: 30, fatG: 9, sugarG: 3 }, 1.5)).toEqual({ calories: 450, proteinG: 37.5, carbsG: 45, fatG: 13.5, sugarG: 4.5 });
  });

  it('steps days across months and stamps past days at midday', () => {
    expect(shiftDay('2026-03-01', -1)).toBe('2026-02-28');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
    expect(new Date(stampFor('2026-03-01', new Date(2026, 2, 5))).getHours()).toBe(12);
    const now = new Date(2026, 2, 5, 9, 41);
    expect(stampFor('2026-03-05', now)).toBe(now.toISOString());
  });

  it('copies a meal onto another day with new ids and the right meal', () => {
    const src = [entry(local(2026, 1, 1, 8), 400, { meal: 'breakfast', grams: 80 })];
    const out = copyEntries(src, '2026-01-02', undefined, new Date(2026, 0, 2, 9));
    expect(out).toHaveLength(1);
    expect(out[0]).not.toHaveProperty('id');
    expect(out[0]).toMatchObject({ meal: 'breakfast', grams: 80, calories: 400 });
    expect(copyEntries(src, '2026-01-02', 'snack')[0].meal).toBe('snack');
  });

  it('lists recent foods once each, newest first, and the usual breakfast by frequency', () => {
    const log = [
      entry(local(2026, 1, 1, 8), 300, { name: 'Oats', meal: 'breakfast' }),
      entry(local(2026, 1, 2, 8), 300, { name: 'oats ', meal: 'breakfast' }),
      entry(local(2026, 1, 3, 8), 200, { name: 'Banana', meal: 'breakfast' }),
      entry(local(2026, 1, 3, 13), 600, { name: 'Pasta', meal: 'lunch' }),
    ];
    expect(recentFoods(log).map((r) => r.name)).toEqual(['Pasta', 'Banana', 'oats']);
    expect(recentFoods(log).find((r) => r.name === 'oats')?.times).toBe(2);
    expect(frequentInMeal(log, 'breakfast').map((r) => r.name)).toEqual(['oats', 'Banana']);
  });

  it('colours days by the ±10 % band and builds a Monday-first week strip', () => {
    expect(dayState(0, 2000)).toBe('empty');
    expect(dayState(1900, 2000)).toBe('on');
    expect(dayState(2300, 2000)).toBe('over');
    expect(dayState(1500, 2000)).toBe('under');
    const strip = weekStrip([entry(local(2026, 12, 9), 2000)], 2000, '2026-12-13');
    expect(strip.map((d) => d.key)).toEqual(['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13']);
    expect(strip[2]).toEqual({ key: '2026-12-09', kcal: 2000, state: 'on' });
  });

  it('counts a logging streak that survives the morning', () => {
    const log = [entry(local(2026, 1, 1), 1), entry(local(2026, 1, 2), 1), entry(local(2026, 1, 3), 1)];
    expect(loggingStreak(log, '2026-01-03')).toBe(3);
    expect(loggingStreak(log, '2026-01-04')).toBe(3);
    expect(loggingStreak(log, '2026-01-05')).toBe(0);
  });
});

describe('food search', () => {
  it('keeps every portion and alias pointed at a real food', () => {
    for (const k of Object.keys(PORTIONS)) expect(FOOD_TABLE[k], k).toBeDefined();
    for (const [a, k] of Object.entries(FOOD_ALIASES)) expect(FOOD_TABLE[k], `${a} → ${k}`).toBeDefined();
  });

  it('finds foods in English and Slovak, diacritics ignored', () => {
    expect(fold('Kuracie Prsia')).toBe('kuracie prsia');
    expect(searchFoods('chicken breast')[0].name).toBe('Chicken breast');
    expect(searchFoods('kuracie prsia')[0].name).toBe('Chicken breast');
    expect(searchFoods('ryža')[0].name).toMatch(/rice/i);
    expect(searchFoods('vajce')[0].name).toMatch(/^Egg/);
  });

  it('shows synonyms once and puts the short name first', () => {
    const names = searchFoods('egg').map((f) => f.name);
    expect(names.filter((x) => x === 'Egg' || x === 'Eggs')).toHaveLength(1);
    expect(searchFoods('rice')[0].name).toBe('Rice');
  });

  it('ranks your own foods above the table on a tie, and finds recipes', () => {
    const mine: CustomFood = { id: 'x', name: 'Protein bar', brand: 'Brand', per100: [380, 33, 35, 12, 4], servingLabel: '1 bar', servingG: 45 };
    expect(searchFoods('protein bar', { custom: [mine] })[0].kind).toBe('custom');
    expect(searchFoods('oats', { recipes: RECIPES }).some((f) => f.kind === 'recipe')).toBe(true);
    expect(searchFoods('')).toEqual([]);
  });

  it('logs weighed foods by portion and portioned foods by factor', () => {
    const egg = tableOption('egg')!;
    expect(egg.portions[0]).toEqual({ label: '1 egg', grams: 50 });
    expect(amountMacros(egg, egg.portions[0], 2).calories).toBe(143);
    expect(amountMacros(egg, { label: 'g', grams: 1 }, 50).calories).toBe(72);
    const dish = searchFoods('oats', { recipes: RECIPES }).find((f) => f.kind === 'recipe')!;
    expect(amountMacros(dish, dish.portions[0], 1.5).calories).toBe(Math.round(dish.base!.calories * 1.5));
    expect(amountLabel({ label: '1 egg', grams: 50 }, 2)).toBe('2 × 1 egg (100 g)');
    expect(amountLabel({ label: 'g', grams: 1 }, 150)).toBe('150 g');
    expect(amountLabel({ label: 'portion', factor: 1 }, 1)).toBe('portion');
  });

  it('works out your own recipe per serving', () => {
    const per = myRecipePerServing({ servings: 2, items: [{ name: 'chicken', grams: 200, per100: [165, 31, 0, 3.6, 0] }, { name: 'rice', grams: 300, per100: [130, 2.7, 28, 0.3, 0.1] }] });
    expect(per.calories).toBe(Math.round((330 + 390) / 2));
    expect(per.proteinG).toBeCloseTo(35.1, 1);
  });
});

describe('meal plan', () => {
  let id = 0;
  const newId = () => `p${++id}`;
  const item = (name: string, kcal: number, recipeId?: string): PlanItem => ({ id: newId(), name, amount: '1 portion', recipeId, macros: { calories: kcal, proteinG: 30, carbsG: 40, fatG: 10, sugarG: 0 } });

  it('adds, removes, copies and clears planned meals without touching other days', () => {
    let plan = addItem({}, 0, 'breakfast', item('Oats', 400));
    plan = addItem(plan, 0, 'lunch', item('Bowl', 700));
    expect(planDayTotals(plan[0]).calories).toBe(1100);
    const copied = copyDay(plan, 0, 3, newId);
    expect(planDayTotals(copied[3]).calories).toBe(1100);
    expect(copied[3]!.breakfast![0].id).not.toBe(plan[0]!.breakfast![0].id);
    const removed = removeItem(copied, 0, 'lunch', plan[0]!.lunch![0].id);
    expect(planDayTotals(removed[0]).calories).toBe(400);
    expect(planDayTotals(removed[3]).calories).toBe(1100);
    expect(clearDay(removed, 3)[3]).toBeUndefined();
  });

  it('turns a goal-based suggestion into a planned day that hits the target', () => {
    const goal = buildNutritionPlan({ goal: 'recomp', weightKg: 75, tdee: 2600, trainingDay: true });
    const day = dayFromSuggestion(suggestDay(goal), newId);
    const total = planDayTotals(day).calories;
    expect(total).toBeGreaterThan(goal.kcal * 0.75);
    expect(total).toBeLessThan(goal.kcal * 1.25);
    expect(day.breakfast?.length).toBeGreaterThan(0);
  });

  it('logs planned meals as diary entries in their meal', () => {
    const plan = addItem(addItem({}, 2, 'dinner', item('Salmon', 600)), 2, 'snack', item('Skyr', 150));
    const all = planToEntries(plan[2], '2026-12-09T12:00:00.000Z');
    expect(all.map((e) => [e.name, e.meal, e.source])).toEqual([['Salmon', 'dinner', 'plan'], ['Skyr', 'snack', 'plan']]);
    expect(planToEntries(plan[2], 'x', 'snack')).toHaveLength(1);
  });

  it('builds one shopping list for the week and flags days far from target', () => {
    const r = RECIPES[0];
    let plan = addItem({}, 0, 'lunch', item(r.name, 600, r.id));
    plan = addItem(plan, 1, 'lunch', item(r.name, 600, r.id));
    plan = addItem(plan, 1, 'snack', item('Apple', 95));
    const list = planShopping(plan, (x) => RECIPES.find((y) => y.id === x));
    expect(list.find((l) => l.text === r.ingredients[0].trim())?.count).toBe(2);
    expect(list.some((l) => l.text === 'Apple')).toBe(true);
    expect(planVsTarget(plan, 600)[0]).toEqual({ day: 0, kcal: 600, offPct: 0 });
    expect(planVsTarget(plan, 600)[6].offPct).toBeNull();
    expect(weekdayIndex(new Date(2026, 11, 13))).toBe(6);
  });
});

describe('amount text', () => {
  const sk: Record<string, string> = { '1 egg': '1 vajce', '{n} portions': '{n} porcie', '1 portion': '1 porcia', portion: 'porcia', '1 slice': '1 krajec' };
  const t = (k: string, p?: Record<string, string | number>) => Object.entries(p ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), sk[k] ?? k);
  it('translates the words and keeps the numbers', () => {
    expect(amountText('2 portions', t)).toBe('2 porcie');
    expect(amountText('1 portion', t)).toBe('1 porcia');
    expect(amountText('2 × 1 egg (100 g)', t)).toBe('2 × 1 vajce (100 g)');
    expect(amountText('1 slice (35 g)', t)).toBe('1 krajec (35 g)');
    expect(amountText('150 g', t)).toBe('150 g');
    expect(amountText('portion', t)).toBe('porcia');
    expect(amountText(undefined, t)).toBe('');
  });
});
