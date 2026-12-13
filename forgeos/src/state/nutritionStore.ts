import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { FoodEntry } from '../types';
import { localDateKey } from '../lib/dateKey';
import { dayEntries, sumMacros, type NewEntry } from '../lib/nutrition/diary';
import type { CustomFood, MyRecipe } from '../lib/nutrition/foodSearch';
import type { MealPlanWeek } from '../lib/nutrition/mealPlan';

const uid = () => Math.random().toString(36).slice(2, 10);
// Local calendar day: the UTC day was "yesterday" for the first hour or two
// after midnight in Slovakia, so late water and snacks landed on the wrong day.
const todayKey = () => localDateKey();

export interface SavedMeal {
  id: string;
  name: string;
  calories: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  sugarG: number;
}

interface NutritionState {
  log: FoodEntry[];
  water: Record<string, number>; // local dateKey -> ml
  savedMeals: SavedMeal[];
  /** Foods typed in from a label (per 100 g). */
  customFoods: CustomFood[];
  /** Your own recipes, built from ingredients. */
  myRecipes: MyRecipe[];
  /** Your week of planned meals (Mon = 0). */
  mealPlan: MealPlanWeek;
  addEntry: (e: Omit<FoodEntry, 'id' | 'date'> & { date?: string }) => void;
  addEntries: (es: NewEntry[]) => void;
  updateEntry: (id: string, patch: Partial<Omit<FoodEntry, 'id'>>) => void;
  removeEntry: (id: string) => void;
  todaysEntries: () => FoodEntry[];
  todaysTotals: () => { calories: number; proteinG: number; carbsG: number; fatG: number; sugarG: number };
  addWater: (ml: number, dayKey?: string) => void;
  todaysWaterMl: () => number;
  saveMeal: (m: Omit<SavedMeal, 'id'>) => void;
  removeSavedMeal: (id: string) => void;
  saveCustomFood: (f: Omit<CustomFood, 'id'> & { id?: string }) => string;
  removeCustomFood: (id: string) => void;
  saveMyRecipe: (r: Omit<MyRecipe, 'id' | 'createdAt'> & { id?: string }) => string;
  removeMyRecipe: (id: string) => void;
  setMealPlan: (plan: MealPlanWeek) => void;
  learned: Record<string, SavedMeal>;
  learn: (m: Omit<SavedMeal, 'id'>) => void;
  getLearned: (name: string) => SavedMeal | null;
}

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
const clamp = (n: number) => (Number.isFinite(n) ? Math.max(0, n) : 0);

export const useNutrition = create<NutritionState>()(
  persist(
    (set, get) => ({
      log: [],
      water: {},
      savedMeals: [],
      customFoods: [],
      myRecipes: [],
      mealPlan: {},
      addEntry: (e) =>
        set({ log: [{ id: uid(), date: e.date ?? new Date().toISOString(), ...e }, ...get().log] }),
      addEntries: (es) => set({ log: [...es.map((e) => ({ ...e, id: uid() })), ...get().log] }),
      updateEntry: (id, patch) =>
        set({
          log: get().log.map((x) => (x.id === id ? {
            ...x,
            ...patch,
            calories: clamp(patch.calories ?? x.calories),
            proteinG: clamp(patch.proteinG ?? x.proteinG),
            carbsG: clamp(patch.carbsG ?? x.carbsG),
            fatG: clamp(patch.fatG ?? x.fatG),
            sugarG: clamp(patch.sugarG ?? x.sugarG),
          } : x)),
        }),
      removeEntry: (id) => set({ log: get().log.filter((x) => x.id !== id) }),
      addWater: (ml, dayKey) => {
        const k = dayKey ?? todayKey();
        set({ water: { ...get().water, [k]: Math.max(0, (get().water[k] ?? 0) + ml) } });
      },
      todaysWaterMl: () => get().water[todayKey()] ?? 0,
      saveMeal: (m) => {
        if (get().savedMeals.some((s) => s.name === m.name)) return;
        set({ savedMeals: [{ id: uid(), ...m }, ...get().savedMeals] });
      },
      removeSavedMeal: (id) => set({ savedMeals: get().savedMeals.filter((s) => s.id !== id) }),
      saveCustomFood: (f) => {
        const id = f.id ?? `cf-${uid()}`;
        const food: CustomFood = { ...f, id, name: f.name.trim().slice(0, 80) };
        set({ customFoods: [food, ...get().customFoods.filter((x) => x.id !== id)] });
        return id;
      },
      removeCustomFood: (id) => set({ customFoods: get().customFoods.filter((x) => x.id !== id) }),
      saveMyRecipe: (r) => {
        const id = r.id ?? `my-${uid()}`;
        const prev = get().myRecipes.find((x) => x.id === id);
        const recipe: MyRecipe = { ...r, id, name: r.name.trim().slice(0, 80), servings: Math.max(1, Math.round(r.servings)), createdAt: prev?.createdAt ?? new Date().toISOString() };
        set({ myRecipes: [recipe, ...get().myRecipes.filter((x) => x.id !== id)] });
        return id;
      },
      removeMyRecipe: (id) => set({ myRecipes: get().myRecipes.filter((x) => x.id !== id) }),
      setMealPlan: (plan) => set({ mealPlan: plan }),
      learned: {},
      // Remember a (corrected) food so future scans of the same name auto-apply it.
      learn: (m) => {
        const key = normalize(m.name);
        if (!key) return;
        set({ learned: { ...get().learned, [key]: { id: key, ...m } } });
      },
      getLearned: (name) => {
        const key = normalize(name);
        const lm = get().learned;
        if (lm[key]) return lm[key];
        // loose match: a learned name contained in the scanned name (or vice-versa)
        const hit = Object.keys(lm).find((k) => k.length > 3 && (key.includes(k) || k.includes(key)));
        return hit ? lm[hit] : null;
      },
      todaysEntries: () => dayEntries(get().log, todayKey()),
      todaysTotals: () => sumMacros(get().todaysEntries()),
    }),
    {
      name: 'forge-nutrition',
      // v1 (2026-12-13): custom foods, own recipes and the meal plan. Older
      // saves just gain empty ones; entries without a meal are placed by time.
      version: 1,
      migrate: (persisted) => {
        const p = (persisted ?? {}) as Partial<NutritionState>;
        return { ...p, customFoods: p.customFoods ?? [], myRecipes: p.myRecipes ?? [], mealPlan: p.mealPlan ?? {} } as NutritionState;
      },
    },
  ),
);
