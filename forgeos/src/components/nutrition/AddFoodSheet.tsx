import { useMemo, useState, type ReactNode } from 'react';
import { Search, X, Camera, Barcode, Pencil, Plus, Trash2, Zap, Clock, BookUser } from 'lucide-react';
import type { MealKey } from '../../types';
import { useNutrition } from '../../state/nutritionStore';
import { RECIPES } from '../../data/recipes';
import { frequentInMeal, recentFoods, type RecentFood } from '../../lib/nutrition/diary';
import { customOption, myRecipeOption, savedOption, searchFoods, type FoodOption } from '../../lib/nutrition/foodSearch';
import { useT } from '../../lib/i18n';
import { Sheet, Button } from '../ui';
import { AmountStep, type AmountResult } from './AmountStep';
import { CreateFoodForm } from './CreateFoodForm';
import { useMealLabel } from './DiaryTop';

// One place to add any food, whichever way you know it: search (EN/SK, 470
// foods + yours + 100+ dishes), what you usually eat, your own foods, a photo
// or barcode, or just the calories. Every path ends in the same "How much?"
// step, so the amount is always exact.

type Tab = 'search' | 'mine' | 'scan' | 'quick';
type Step = { kind: 'browse' } | { kind: 'amount'; food: FoodOption; qty?: number; portion?: number } | { kind: 'create' };

export interface ScanHandlers {
  onPhoto: () => void;
  onBarcode: () => void;
  onDescribe: (text: string) => void;
}

function recentToOption(r: RecentFood): { food: FoodOption; qty: number; portion: number } {
  if (r.per100 && r.grams) {
    return {
      food: { key: `recent:${r.name}`, kind: 'table', name: r.name, per100: r.per100, portions: [{ label: 'g', grams: 1 }, { label: '100 g', grams: 100 }] },
      qty: r.grams,
      portion: 0,
    };
  }
  return {
    food: { key: `recent:${r.name}`, kind: 'saved', name: r.name, subtitle: r.portion, base: r.macros, portions: [{ label: 'same as last time', factor: 1 }, { label: '½ of it', factor: 0.5 }] },
    qty: 1,
    portion: 0,
  };
}

export function AddFoodSheet({ open, onClose, meal, onPick, scan, title }: {
  open: boolean;
  onClose: () => void;
  meal: MealKey;
  onPick: (food: FoodOption, r: AmountResult) => void;
  /** Photo / barcode / describe: only where scanning makes sense (the diary). */
  scan?: ScanHandlers;
  title?: string;
}) {
  const t = useT();
  const mealLabel = useMealLabel();
  const log = useNutrition((s) => s.log);
  const custom = useNutrition((s) => s.customFoods);
  const saved = useNutrition((s) => s.savedMeals);
  const myRecipes = useNutrition((s) => s.myRecipes);
  const removeCustomFood = useNutrition((s) => s.removeCustomFood);
  const removeSavedMeal = useNutrition((s) => s.removeSavedMeal);
  const [tab, setTab] = useState<Tab>('search');
  const [q, setQ] = useState('');
  const [step, setStep] = useState<Step>({ kind: 'browse' });
  const [desc, setDesc] = useState('');
  const [quick, setQuick] = useState({ name: '', kcal: '', p: '', c: '', f: '' });

  const results = useMemo(() => searchFoods(q, { custom, saved, recipes: RECIPES, myRecipes }), [q, custom, saved, myRecipes]);
  const usual = useMemo(() => frequentInMeal(log, meal, 6), [log, meal]);
  const recent = useMemo(() => recentFoods(log, 20).filter((r) => !usual.some((u) => u.name === r.name)).slice(0, 14), [log, usual]);

  const close = () => { setStep({ kind: 'browse' }); setQ(''); onClose(); };
  const choose = (food: FoodOption, qty?: number, portion?: number) => setStep({ kind: 'amount', food, qty, portion });
  const done = (food: FoodOption, r: AmountResult) => { onPick(food, r); close(); };

  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'search', label: t('Search'), icon: <Search size={14} /> },
    { id: 'mine', label: t('My foods'), icon: <BookUser size={14} /> },
    ...(scan ? [{ id: 'scan' as const, label: t('Scan'), icon: <Camera size={14} /> }] : []),
    { id: 'quick', label: t('Quick'), icon: <Zap size={14} /> },
  ];

  const row = (key: string, name: string, sub: string, kcal: number | null, onClick: () => void, onDelete?: () => void) => (
    <div key={key} className="flex items-center gap-2 rounded-xl bg-surface-2">
      <button onClick={onClick} className="flex-1 min-w-0 flex items-center gap-3 px-3.5 py-2.5 text-left">
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium truncate">{name}</span>
          <span className="block text-[11px] text-muted truncate">{sub}</span>
        </span>
        {kcal != null && <span className="font-mono text-xs font-bold text-muted shrink-0">{kcal}</span>}
        <Plus size={16} className="text-accent shrink-0" />
      </button>
      {onDelete && <button onClick={onDelete} aria-label={t('Delete')} className="grid place-items-center w-10 h-10 text-muted shrink-0"><Trash2 size={14} /></button>}
    </div>
  );

  const optionSub = (f: FoodOption) => {
    if (f.per100) return `${f.subtitle ? `${f.subtitle} · ` : ''}${f.per100[0]} kcal / 100 g · P ${f.per100[1]}`;
    const k = { recipe: t('Recipe'), myrecipe: t('My recipe'), saved: t('Saved meal'), custom: t('My food'), table: '' }[f.kind];
    return `${k}${f.base ? ` · ${Math.round(f.base.calories)} kcal · P ${Math.round(f.base.proteinG)}` : ''}`;
  };

  return (
    <Sheet open={open} onClose={close} title={title ?? t('Add to {meal}', { meal: mealLabel(meal) })}>
      {step.kind === 'amount' && (
        <AmountStep key={step.food.key} food={step.food} meal={meal} initialQty={step.qty} initialPortion={step.portion} onBack={() => setStep({ kind: 'browse' })} onConfirm={(r) => done(step.food, r)} />
      )}
      {step.kind === 'create' && (
        <CreateFoodForm onCancel={() => setStep({ kind: 'browse' })} onSaved={(f) => choose(customOption(f), f.servingG ? 1 : 100, 0)} />
      )}
      {step.kind === 'browse' && (
        <div className="space-y-3">
          <div data-noswipe className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }} role="tablist">
            {tabs.map((x) => (
              <button key={x.id} role="tab" aria-selected={tab === x.id} onClick={() => setTab(x.id)}
                className={`rounded-xl py-2 text-xs font-semibold flex items-center justify-center gap-1 ${tab === x.id ? 'bg-accent text-black' : 'bg-surface-2 text-muted'}`}>
                {x.icon} {x.label}
              </button>
            ))}
          </div>

          {tab === 'search' && (
            <>
              <div className="flex items-center gap-2 rounded-xl bg-surface-2 border border-line px-3 py-2.5">
                <Search size={16} className="text-muted" />
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search food: chicken, ryža, oats…')} className="flex-1 bg-transparent text-sm outline-none" />
                {q && <button onClick={() => setQ('')} aria-label={t('Clear')} className="text-muted"><X size={14} /></button>}
              </div>
              <div className="space-y-1.5 max-h-[52vh] overflow-y-auto no-scrollbar">
                {q.trim() === '' && usual.length > 0 && (
                  <>
                    <p className="text-[11px] uppercase tracking-wide text-muted flex items-center gap-1 pt-1">{t('Your usual {meal}', { meal: mealLabel(meal).toLowerCase() })}</p>
                    {usual.map((r) => { const o = recentToOption(r); return row(`u-${r.name}`, r.name, `${r.portion ?? (r.grams ? `${r.grams} g` : '')} · ${t('{n}× logged', { n: r.times })}`, Math.round(r.macros.calories), () => choose(o.food, o.qty, o.portion)); })}
                  </>
                )}
                {q.trim() === '' && recent.length > 0 && (
                  <>
                    <p className="text-[11px] uppercase tracking-wide text-muted flex items-center gap-1 pt-2"><Clock size={11} /> {t('Recent')}</p>
                    {recent.map((r) => { const o = recentToOption(r); return row(`r-${r.name}`, r.name, r.portion ?? (r.grams ? `${r.grams} g` : ''), Math.round(r.macros.calories), () => choose(o.food, o.qty, o.portion)); })}
                  </>
                )}
                {q.trim() === '' && usual.length === 0 && recent.length === 0 && (
                  <p className="text-sm text-muted text-center py-6">{t('Type a food above. Your recent foods will show up here for one-tap logging.')}</p>
                )}
                {q.trim() !== '' && results.map((f) => row(f.key, f.name, optionSub(f), null, () => choose(f, f.portions[0].label === 'g' ? 100 : 1, 0)))}
                {q.trim() !== '' && results.length === 0 && (
                  <div className="text-center py-5 space-y-2">
                    <p className="text-sm text-muted">{t('Nothing found for "{q}".', { q })}</p>
                    <Button variant="ghost" onClick={() => setStep({ kind: 'create' })}><span className="flex items-center gap-1.5 text-xs"><Plus size={13} /> {t('Create it from the label')}</span></Button>
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'mine' && (
            <div className="space-y-1.5 max-h-[56vh] overflow-y-auto no-scrollbar">
              <Button variant="outline" className="w-full justify-center" onClick={() => setStep({ kind: 'create' })}><span className="flex items-center gap-1.5 text-sm"><Plus size={15} /> {t('Create a food from its label')}</span></Button>
              {myRecipes.length > 0 && <p className="text-[11px] uppercase tracking-wide text-muted pt-2">{t('My recipes')}</p>}
              {myRecipes.map((r) => { const o = myRecipeOption(r); return row(o.key, r.name, optionSub(o), null, () => choose(o, 1, 0)); })}
              {custom.length > 0 && <p className="text-[11px] uppercase tracking-wide text-muted pt-2">{t('My foods')}</p>}
              {custom.map((f) => { const o = customOption(f); return row(o.key, f.name, optionSub(o), null, () => choose(o, f.servingG ? 1 : 100, 0), () => removeCustomFood(f.id)); })}
              {saved.length > 0 && <p className="text-[11px] uppercase tracking-wide text-muted pt-2">{t('Saved meals')}</p>}
              {saved.map((m) => { const o = savedOption(m); return row(o.key, m.name, optionSub(o), null, () => choose(o, 1, 0), () => removeSavedMeal(m.id)); })}
              {custom.length + saved.length + myRecipes.length === 0 && (
                <p className="text-sm text-muted text-center py-6">{t('Foods you create, meals you save (⋯ on a meal) and your own recipes live here.')}</p>
              )}
            </div>
          )}

          {tab === 'scan' && scan && (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Button className="flex flex-col items-center gap-1 py-4" onClick={() => { scan.onPhoto(); close(); }}><Camera size={20} /><span className="text-xs">{t('Photo of the meal')}</span></Button>
                <Button variant="ghost" className="flex flex-col items-center gap-1 py-4" onClick={() => { scan.onBarcode(); close(); }}><Barcode size={20} /><span className="text-xs">{t('Barcode (exact)')}</span></Button>
              </div>
              <div className="rounded-xl bg-surface-2 border border-line p-3 space-y-2" data-noswipe>
                <label htmlFor="add-desc" className="text-[11px] uppercase tracking-wide text-muted flex items-center gap-1.5"><Pencil size={11} /> {t('Or describe it')}</label>
                <textarea id="add-desc" rows={2} value={desc} onChange={(e) => setDesc(e.target.value)} placeholder={t('200g chicken, 150g rice, salad')} className="w-full resize-none rounded-lg bg-surface border border-line px-3 py-2 text-sm outline-none focus:border-accent/60" />
                <Button variant="ghost" className="w-full justify-center" disabled={!desc.trim()} onClick={() => { scan.onDescribe(desc); setDesc(''); close(); }}>{t('Work it out')}</Button>
              </div>
              <p className="text-[11px] text-muted">{t('Barcode = exact label values. Photo and description = an estimate you can correct before it is logged.')}</p>
            </div>
          )}

          {tab === 'quick' && (
            <QuickAdd value={quick} onChange={setQuick} onAdd={() => {
              const num = (s: string) => Math.max(0, Number(s.replace(',', '.')) || 0);
              const kcal = num(quick.kcal);
              const food: FoodOption = { key: 'quick', kind: 'saved', name: quick.name.trim() || t('Quick add'), base: { calories: kcal, proteinG: num(quick.p), carbsG: num(quick.c), fatG: num(quick.f), sugarG: 0 }, portions: [{ label: 'serving', factor: 1 }] };
              done(food, { macros: food.base!, label: t('Quick add'), meal });
              setQuick({ name: '', kcal: '', p: '', c: '', f: '' });
            }} />
          )}
        </div>
      )}
    </Sheet>
  );
}

function QuickAdd({ value, onChange, onAdd }: { value: { name: string; kcal: string; p: string; c: string; f: string }; onChange: (v: { name: string; kcal: string; p: string; c: string; f: string }) => void; onAdd: () => void }) {
  const t = useT();
  const field = (k: 'kcal' | 'p' | 'c' | 'f', label: string) => (
    <label className="text-xs text-muted">
      {label}
      <input inputMode="decimal" value={value[k]} onChange={(e) => onChange({ ...value, [k]: e.target.value.replace(/[^\d.,]/g, '').slice(0, 6) })} placeholder="0" className="w-full rounded-lg bg-surface-2 border border-line px-3 py-2.5 text-sm mt-1 text-text font-mono" />
    </label>
  );
  return (
    <div className="space-y-3">
      <p className="text-[11px] text-muted">{t('Know only the numbers? Log them straight away: a restaurant meal, a coffee, a packet you binned.')}</p>
      <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value.slice(0, 60) })} placeholder={t('Name (optional)')} className="w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm" />
      <div className="grid grid-cols-2 gap-2">
        {field('kcal', t('Calories'))}
        {field('p', t('Protein g'))}
        {field('c', t('Carbs g'))}
        {field('f', t('Fat g'))}
      </div>
      <Button className="w-full justify-center" disabled={!(Number(value.kcal.replace(',', '.')) > 0)} onClick={onAdd}>{t('Add')}</Button>
    </div>
  );
}
