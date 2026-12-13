import type { Per100 } from '../../types';
import { FOOD_TABLE } from '../../data/foodTable';
import { FOOD_ALIASES, PORTIONS } from '../../data/foodPortions';
import type { Recipe } from '../../data/recipes';
import { macrosForGrams, scaleMacros, sumMacros, type Macros } from './diary';

// One search over everything you can eat in the app: the built-in food table
// (EN + Slovak names, diacritics ignored), your own foods, saved meals, the
// cookbook and your own recipes. Every hit carries the portions it can be
// logged in, so "2 eggs" or "1.5 portions" is one tap and the macros are exact.

export interface Portion {
  label: string;
  /** Weight of ONE of this portion: weight-based foods. */
  grams?: number;
  /** Multiplier of the food's base macros: portion-based foods (recipes, saved meals). */
  factor?: number;
}

export type FoodKind = 'table' | 'custom' | 'saved' | 'recipe' | 'myrecipe';

export interface FoodOption {
  key: string;
  kind: FoodKind;
  name: string;
  subtitle?: string;
  /** Weight-based foods. */
  per100?: Per100;
  /** Portion-based foods: macros of one base portion. */
  base?: Macros;
  portions: Portion[];
  recipeId?: string;
}

/** A food from a label (EU labels give values per 100 g). */
export interface CustomFood {
  id: string;
  name: string;
  brand?: string;
  per100: Per100;
  /** "1 bar", "1 pot" — optional serving from the packet. */
  servingLabel?: string;
  servingG?: number;
}

export interface MyRecipeItem { name: string; grams: number; per100: Per100 }
export interface MyRecipe {
  id: string;
  name: string;
  servings: number;
  items: MyRecipeItem[];
  notes?: string;
  createdAt: string;
}

export interface SavedMealLike { id: string; name: string; calories: number; proteinG: number; carbsG: number; fatG: number; sugarG: number }

export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

const titleCase = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const gramPortions = (extra: readonly (readonly [string, number])[] = []): Portion[] => [
  ...extra.map(([label, grams]) => ({ label, grams })),
  { label: '100 g', grams: 100 },
  { label: 'g', grams: 1 },
];

export function tableOption(key: string): FoodOption | null {
  const row = FOOD_TABLE[key];
  if (!row) return null;
  return { key: `t:${key}`, kind: 'table', name: titleCase(key), per100: [...row] as Per100, portions: gramPortions(PORTIONS[key] ?? []) };
}

export function customOption(f: CustomFood): FoodOption {
  return {
    key: `c:${f.id}`,
    kind: 'custom',
    name: f.name,
    subtitle: f.brand,
    per100: f.per100,
    portions: gramPortions(f.servingG ? [[f.servingLabel?.trim() || `1 serving`, f.servingG]] : []),
  };
}

export function savedOption(m: SavedMealLike): FoodOption {
  return {
    key: `s:${m.id}`,
    kind: 'saved',
    name: m.name,
    base: { calories: m.calories, proteinG: m.proteinG, carbsG: m.carbsG, fatG: m.fatG, sugarG: m.sugarG },
    portions: [{ label: 'serving', factor: 1 }, { label: '½ serving', factor: 0.5 }],
  };
}

/** A cookbook dish: its listed macros are one portion, as the recipe page and meal plan count it. */
export function recipeOption(r: Recipe): FoodOption {
  return {
    key: `r:${r.id}`,
    kind: 'recipe',
    name: r.name,
    subtitle: r.meal,
    recipeId: r.id,
    base: { calories: r.kcal, proteinG: r.protein, carbsG: r.carbs, fatG: r.fat, sugarG: 0 },
    portions: [{ label: 'portion', factor: 1 }, { label: '½ portion', factor: 0.5 }],
  };
}

export function myRecipeTotals(r: Pick<MyRecipe, 'items'>): Macros {
  return sumMacros(r.items.map((i) => macrosForGrams(i.per100, i.grams)));
}

export function myRecipePerServing(r: Pick<MyRecipe, 'items' | 'servings'>): Macros {
  return scaleMacros(myRecipeTotals(r), 1 / Math.max(1, r.servings));
}

export function myRecipeOption(r: MyRecipe): FoodOption {
  return {
    key: `m:${r.id}`,
    kind: 'myrecipe',
    name: r.name,
    base: myRecipePerServing(r),
    portions: [{ label: 'serving', factor: 1 }, { label: '½ serving', factor: 0.5 }],
  };
}

/** The macros for `qty` × `portion` of a food. */
export function amountMacros(food: FoodOption, portion: Portion, qty: number): Macros {
  const q = Number.isFinite(qty) ? Math.max(0, qty) : 0;
  if (food.per100 && portion.grams != null) return macrosForGrams(food.per100, portion.grams * q);
  if (food.base) return scaleMacros(food.base, (portion.factor ?? 1) * q);
  return { calories: 0, proteinG: 0, carbsG: 0, fatG: 0, sugarG: 0 };
}

/** "2 × 1 egg" → "2 eggs (100 g)"-style label stored on the diary entry. */
export function amountLabel(portion: Portion, qty: number): string {
  const q = Math.round(qty * 100) / 100;
  if (portion.label === 'g') return `${q} g`;
  const grams = portion.grams != null ? ` (${Math.round(portion.grams * q)} g)` : '';
  return q === 1 ? `${portion.label}${grams}` : `${q} × ${portion.label}${grams}`;
}

export interface SearchSources {
  custom?: readonly CustomFood[];
  saved?: readonly SavedMealLike[];
  recipes?: readonly Recipe[];
  myRecipes?: readonly MyRecipe[];
}

function scoreName(name: string, q: string): number {
  const n = fold(name);
  if (n === q) return 100;
  if (n.startsWith(q)) return 85;
  if (n.split(/[\s,&-]+/).some((w) => w.startsWith(q))) return 65;
  if (n.includes(q)) return 45;
  // every query word somewhere in the name ("chicken rice" → "Chicken & Rice Bowl")
  const words = q.split(' ');
  if (words.length > 1 && words.every((w) => n.includes(w))) return 40;
  return 0;
}

/** Ranked hits for a query: your own foods first on a tie, then the table, then dishes. */
export function searchFoods(query: string, src: SearchSources = {}, limit = 30): FoodOption[] {
  const q = fold(query);
  if (q.length < 1) return [];
  const hits: { food: FoodOption; score: number }[] = [];
  const push = (food: FoodOption | null, score: number) => { if (food && score > 0) hits.push({ food, score }); };

  for (const f of src.custom ?? []) push(customOption(f), Math.max(scoreName(f.name, q), scoreName(`${f.brand ?? ''} ${f.name}`, q)) + 8);
  for (const m of src.saved ?? []) push(savedOption(m), scoreName(m.name, q) + 6);
  for (const r of src.myRecipes ?? []) push(myRecipeOption(r), scoreName(r.name, q) + 6);

  const tableScore = new Map<string, number>();
  for (const key of Object.keys(FOOD_TABLE)) {
    const s = scoreName(key, q);
    if (s > 0) tableScore.set(key, Math.max(tableScore.get(key) ?? 0, s));
  }
  for (const [alias, key] of Object.entries(FOOD_ALIASES)) {
    const s = scoreName(alias, q);
    if (s > 0) tableScore.set(key, Math.max(tableScore.get(key) ?? 0, s - 2));
  }
  // Synonyms share a row ("egg"/"eggs", "rice"/"white rice"): show the best-scoring one.
  const bySig = new Map<string, { key: string; s: number }>();
  for (const [key, s] of tableScore) {
    const sig = FOOD_TABLE[key].join();
    const cur = bySig.get(sig);
    if (!cur || s > cur.s || (s === cur.s && key.length < cur.key.length)) bySig.set(sig, { key, s });
  }
  for (const { key, s } of bySig.values()) push(tableOption(key), s);

  for (const r of src.recipes ?? []) push(recipeOption(r), scoreName(r.name, q) - 10);

  // Shorter names win a tie: "Rice" before "Rice pudding" for "rice".
  hits.sort((a, b) => b.score - a.score || a.food.name.length - b.food.name.length || a.food.name.localeCompare(b.food.name));
  const seen = new Set<string>();
  const out: FoodOption[] = [];
  for (const h of hits) {
    if (seen.has(h.food.key)) continue;
    seen.add(h.food.key);
    out.push(h.food);
    if (out.length >= limit) break;
  }
  return out;
}

type Tr = (key: string, params?: Record<string, string | number>) => string;

/**
 * A stored amount ("2 portions", "2 × 1 egg (100 g)", "1 slice (35 g)") in the
 * reader's language. Amounts are stored in English so they stay stable; only
 * the words are translated on the way out, the numbers never change.
 */
export function amountText(a: string | undefined, t: Tr): string {
  if (!a) return '';
  let m = /^([\d.]+) portions?$/.exec(a);
  if (m) return m[1] === '1' ? t('1 portion') : t('{n} portions', { n: m[1] });
  m = /^([\d.]+) × (.+?)( \(\d+ g\))?$/.exec(a);
  if (m) return `${m[1]} × ${t(m[2])}${m[3] ?? ''}`;
  m = /^(.+?)( \(\d+ g\))$/.exec(a);
  if (m) return `${t(m[1])}${m[2]}`;
  return /^\d/.test(a) && / g$/.test(a) ? a : t(a);
}
