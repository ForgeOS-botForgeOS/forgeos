import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, X, Wand2, Copy, Trash2, ShoppingCart, CalendarCheck, ChefHat } from 'lucide-react';
import type { MealKey } from '../../types';
import { useNutrition } from '../../state/nutritionStore';
import { useUser } from '../../state/userStore';
import { useSettings } from '../../state/settingsStore';
import { useCookbook } from '../../state/cookbookStore';
import { recipeById } from '../../data/recipes';
import { buildNutritionPlan, suggestDay } from '../../lib/nutritionPlan';
import { MEALS, stampFor } from '../../lib/nutrition/diary';
import { addItem, clearDay, copyDay, dayFromSuggestion, planDayTotals, planShopping, planToEntries, planVsTarget, removeItem, weekdayIndex, type MealPlanWeek, type PlanItem } from '../../lib/nutrition/mealPlan';
import { localDateKey } from '../../lib/dateKey';
import { amountText } from '../../lib/nutrition/foodSearch';
import { useLocale, useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { Card, Button } from '../ui';
import { AddFoodSheet } from './AddFoodSheet';
import { MEAL_EMOJI, useMealLabel } from './DiaryTop';

// Your own meal plan, a week at a time. Build it dish by dish, or let it fill
// itself from your goal and then swap what you don't like. Every day shows how
// close it lands to your calories; a planned meal goes into the diary in one
// tap, and the whole week's ingredients become one shopping list.

const uid = () => Math.random().toString(36).slice(2, 10);
const WEEK = [0, 1, 2, 3, 4, 5, 6];

export function MealPlanTab() {
  const t = useT();
  const locale = useLocale();
  const navigate = useNavigate();
  const mealLabel = useMealLabel();
  const plan = useNutrition((s) => s.mealPlan);
  const setPlan = useNutrition((s) => s.setMealPlan);
  const addEntries = useNutrition((s) => s.addEntries);
  const profile = useUser((s) => s.profile);
  const diet = useSettings((s) => s.diet);
  const addToShopping = useCookbook((s) => s.addToShopping);
  const todayIdx = weekdayIndex(new Date());
  const [day, setDay] = useState(todayIdx);
  const [adding, setAdding] = useState<MealKey | null>(null);
  const [copyOpen, setCopyOpen] = useState(false);

  const target = profile?.macros?.calories ?? 2200;
  const goalPlan = useMemo(() => buildNutritionPlan({
    goal: profile?.goal ?? 'recomp',
    weightKg: profile?.weightKg ?? 75,
    tdee: profile?.tdee ?? 2400,
    trainingDay: true,
    diet,
  }), [profile?.goal, profile?.weightKg, profile?.tdee, diet]);
  const vs = planVsTarget(plan, target);
  const selected = plan[day];
  const totals = planDayTotals(selected);
  const names = useMemo(() => WEEK.map((i) => new Date(2024, 0, 1 + i).toLocaleDateString(locale, { weekday: 'short' })), [locale]); // 1 Jan 2024 was a Monday

  const save = (next: MealPlanWeek) => setPlan(next);
  const fillDay = (variant: number) => dayFromSuggestion(suggestDay(goalPlan, { diet, variant }), uid);
  const fillThis = () => { save({ ...plan, [day]: fillDay(day + 1 + Math.floor(Math.random() * 6)) }); haptic('success'); };
  const fillWeek = () => {
    let next = { ...plan };
    let filled = 0;
    for (const i of WEEK) if (planDayTotals(plan[i]).calories === 0) { next = { ...next, [i]: fillDay(i) }; filled += 1; }
    save(next);
    haptic('success');
    toast(filled ? t('Filled {n} empty days for your goal', { n: filled }) : t('Every day already has a plan'), 'success');
  };
  const logToToday = (meal?: MealKey) => {
    const entries = planToEntries(selected, stampFor(localDateKey()), meal);
    if (!entries.length) return;
    addEntries(entries);
    haptic('success');
    toast(t('Logged to today’s diary: {n} kcal', { n: Math.round(entries.reduce((a, e) => a + e.calories, 0)) }), 'success');
  };
  const shopping = () => {
    const lines = planShopping(plan, recipeById);
    if (!lines.length) { toast(t('Plan a few meals first'), 'info'); return; }
    const added = addToShopping(lines);
    toast(t('{n} items added to the shopping list', { n: added || lines.length }), 'success');
  };

  return (
    <div className="space-y-3">
      <div data-noswipe className="grid grid-cols-7 gap-1">
        {WEEK.map((i) => {
          const off = vs[i].offPct;
          const dot = off == null ? 'bg-line' : Math.abs(off) <= 10 ? 'bg-success' : off > 0 ? 'bg-danger' : 'bg-warn';
          return (
            <button key={i} onClick={() => { setDay(i); setCopyOpen(false); }} aria-pressed={day === i}
              className={`rounded-xl py-1.5 flex flex-col items-center gap-0.5 ${day === i ? 'bg-accent/15 ring-1 ring-accent' : 'bg-surface'}`}>
              <span className={`text-[10px] uppercase ${i === todayIdx ? 'text-accent font-bold' : 'text-muted'}`}>{names[i]}</span>
              <span className="text-[10px] font-mono font-bold">{vs[i].kcal ? Math.round(vs[i].kcal / 100) / 10 + 'k' : '–'}</span>
              <span className={`w-1.5 h-1.5 rounded-full ${dot}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>

      <Card className="space-y-2">
        <div className="flex items-baseline justify-between">
          <p className="text-sm font-bold">{names[day]}{day === todayIdx ? ` · ${t('Today')}` : ''}</p>
          <p className="text-xs text-muted"><b className="font-mono text-text">{Math.round(totals.calories)}</b> / {target} kcal · P {Math.round(totals.proteinG)} g</p>
        </div>
        <div className="h-2 rounded-full bg-surface-2 overflow-hidden">
          <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, (totals.calories / Math.max(1, target)) * 100)}%`, background: Math.abs(totals.calories - target) <= target * 0.1 ? 'rgb(var(--success))' : 'rgb(var(--accent))' }} />
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <Button variant="ghost" className="justify-center" onClick={fillThis}><span className="flex items-center gap-1.5 text-xs"><Wand2 size={14} /> {totals.calories ? t('New ideas for this day') : t('Fill this day for me')}</span></Button>
          <Button variant="ghost" className="justify-center" onClick={fillWeek}><span className="flex items-center gap-1.5 text-xs"><CalendarCheck size={14} /> {t('Fill empty days')}</span></Button>
        </div>
      </Card>

      {MEALS.map((meal) => {
        const items = selected?.[meal] ?? [];
        return (
          <section key={meal} className="fx-card rounded-2xl bg-surface border border-line overflow-hidden">
            <header className="flex items-center gap-2 px-4 pt-3 pb-2">
              <span className="text-lg" aria-hidden="true">{MEAL_EMOJI[meal]}</span>
              <p className="flex-1 font-bold text-sm">{mealLabel(meal)}</p>
              {day === todayIdx && items.length > 0 && (
                <button onClick={() => logToToday(meal)} className="text-[11px] font-semibold text-accent rounded-full bg-accent/10 px-2.5 py-1">{t('Ate this ✓')}</button>
              )}
            </header>
            {items.map((it: PlanItem) => (
              <div key={it.id} className="flex items-center gap-2 border-t border-line px-4 py-2">
                <button className="flex-1 min-w-0 text-left" onClick={() => it.recipeId && navigate(`/recipe/${it.recipeId}`)}>
                  <span className="block text-sm font-medium truncate">{it.recipeId && <ChefHat size={12} className="inline -mt-0.5 mr-1 text-accent" />}{it.name}</span>
                  <span className="block text-[11px] text-muted">{amountText(it.amount, t)} · {Math.round(it.macros.calories)} kcal · P {Math.round(it.macros.proteinG)}</span>
                </button>
                <button onClick={() => save(removeItem(plan, day, meal, it.id))} aria-label={t('Remove {name}', { name: it.name })} className="grid place-items-center w-9 h-9 text-muted"><X size={15} /></button>
              </div>
            ))}
            <button onClick={() => setAdding(meal)} className="w-full flex items-center justify-center gap-1.5 border-t border-line py-2 text-xs font-semibold text-accent"><Plus size={14} /> {t('Plan a dish or food')}</button>
          </section>
        );
      })}

      <div className="grid grid-cols-2 gap-2">
        {day === todayIdx && totals.calories > 0 && (
          <Button className="col-span-2 justify-center" onClick={() => logToToday()}><span className="flex items-center gap-1.5 text-sm"><CalendarCheck size={15} /> {t('Log today’s whole plan')}</span></Button>
        )}
        <Button variant="ghost" className="justify-center" onClick={shopping}><span className="flex items-center gap-1.5 text-xs"><ShoppingCart size={14} /> {t('Week’s shopping list')}</span></Button>
        <Button variant="ghost" className="justify-center" disabled={!totals.calories} onClick={() => setCopyOpen((v) => !v)}><span className="flex items-center gap-1.5 text-xs"><Copy size={14} /> {t('Copy this day to…')}</span></Button>
        {copyOpen && (
          <div data-noswipe className="col-span-2 grid grid-cols-7 gap-1">
            {WEEK.map((i) => i === day ? <span key={i} /> : (
              <button key={i} onClick={() => { save(copyDay(plan, day, i, uid)); setCopyOpen(false); toast(t('Copied to {day}', { day: names[i] }), 'success'); }} className="rounded-lg bg-surface-2 py-2 text-[11px] font-semibold">{names[i]}</button>
            ))}
          </div>
        )}
        <Button variant="ghost" className="col-span-2 justify-center text-muted" disabled={!totals.calories} onClick={() => save(clearDay(plan, day))}><span className="flex items-center gap-1.5 text-xs"><Trash2 size={13} /> {t('Clear this day')}</span></Button>
      </div>
      <p className="text-[11px] text-muted text-center">{t('The plan repeats every week until you change it. Tap a dish to open its recipe.')}</p>

      <AddFoodSheet
        open={adding !== null}
        onClose={() => setAdding(null)}
        meal={adding ?? 'lunch'}
        title={adding ? t('Plan for {meal}', { meal: mealLabel(adding) }) : undefined}
        onPick={(food, r) => {
          save(addItem(plan, day, r.meal, { id: uid(), name: food.name, amount: r.label, macros: r.macros, recipeId: food.recipeId, grams: r.grams }));
          haptic('success');
        }}
      />
    </div>
  );
}
