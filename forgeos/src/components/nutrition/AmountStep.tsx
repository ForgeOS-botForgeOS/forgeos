import { useState } from 'react';
import { ChevronLeft, Minus, Plus } from 'lucide-react';
import type { MealKey } from '../../types';
import { MEALS, type Macros } from '../../lib/nutrition/diary';
import { amountLabel, amountMacros, type FoodOption, type Portion } from '../../lib/nutrition/foodSearch';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { Button } from '../ui';
import { useMealLabel } from './DiaryTop';

// "How much?" — the step that makes a diary precise: pick a real portion
// (1 egg, 1 slice, 100 g, grams) and how many, see the exact macros change as
// you go, choose the meal, add. Used for new foods and for editing an entry.

export interface AmountResult {
  macros: Macros;
  label: string;
  grams?: number;
  meal: MealKey;
}

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

export function AmountStep({ food, meal: initialMeal, initialPortion = 0, initialQty, confirmLabel, onConfirm, onBack, showMeal = true }: {
  food: FoodOption;
  meal: MealKey;
  initialPortion?: number;
  initialQty?: number;
  confirmLabel?: string;
  onConfirm: (r: AmountResult) => void;
  onBack?: () => void;
  showMeal?: boolean;
}) {
  const t = useT();
  const mealLabel = useMealLabel();
  const [pi, setPi] = useState(Math.min(initialPortion, food.portions.length - 1));
  const portion: Portion = food.portions[pi];
  const isGrams = portion.label === 'g';
  const [qtyText, setQtyText] = useState(String(initialQty ?? (isGrams ? 100 : 1)));
  const [meal, setMeal] = useState<MealKey>(initialMeal);
  const qty = Math.max(0, Number(qtyText.replace(',', '.')) || 0);
  const m = amountMacros(food, portion, qty);
  const grams = portion.grams != null ? Math.round(portion.grams * qty) : undefined;
  const step = isGrams ? 10 : 0.5;

  const pickPortion = (i: number) => {
    const next = food.portions[i];
    // A named portion ("2 eggs", "1 slice") means one of it. Switching to
    // grams keeps the weight already chosen, so nothing jumps.
    const weight = portion.grams != null && qty > 0 ? portion.grams * qty : 100;
    if (next.label === 'g') setQtyText(String(Math.round(weight)));
    else if (next.label === '100 g') setQtyText(String(Math.round((weight / 100) * 10) / 10));
    else setQtyText('1');
    setPi(i);
    haptic('tap');
  };
  const bump = (dir: 1 | -1) => {
    setQtyText(String(Math.max(0, Math.round((qty + dir * step) * 100) / 100)));
    haptic('tap');
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        {onBack && <button onClick={onBack} aria-label={t('common.back')} className="grid place-items-center w-9 h-9 -ml-1 rounded-full bg-surface-2 shrink-0"><ChevronLeft size={17} /></button>}
        <div className="min-w-0">
          <p className="font-bold leading-tight">{food.name}</p>
          {food.per100 && <p className="text-[11px] text-muted">{t('per 100 g')}: {food.per100[0]} kcal · P {food.per100[1]} · C {food.per100[2]} · F {food.per100[3]}</p>}
          {!food.per100 && food.subtitle && <p className="text-[11px] text-muted">{food.subtitle}</p>}
        </div>
      </div>

      <div data-noswipe className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1" role="radiogroup" aria-label={t('Portion')}>
        {food.portions.map((p, i) => (
          <button key={p.label} role="radio" aria-checked={i === pi} onClick={() => pickPortion(i)}
            className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium ${i === pi ? 'bg-accent text-black' : 'bg-surface-2 text-muted'}`}>
            {p.label === 'g' ? t('grams') : t(p.label)}{p.grams && p.label !== 'g' && p.label !== '100 g' ? ` · ${p.grams} g` : ''}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-3">
        <button onClick={() => bump(-1)} aria-label={t('Less')} className="grid place-items-center w-12 h-12 rounded-2xl bg-surface-2"><Minus size={18} /></button>
        <label className="flex-1">
          <span className="sr-only">{t('Amount')}</span>
          <input
            inputMode="decimal"
            value={qtyText}
            onChange={(e) => setQtyText(e.target.value.replace(/[^\d.,]/g, '').slice(0, 7))}
            onFocus={(e) => e.currentTarget.select()}
            className="w-full rounded-2xl bg-surface-2 border border-line text-center font-mono text-2xl font-black py-2.5 outline-none focus:border-accent/60"
          />
        </label>
        <button onClick={() => bump(1)} aria-label={t('More')} className="grid place-items-center w-12 h-12 rounded-2xl bg-surface-2"><Plus size={18} /></button>
      </div>
      <p className="text-center text-xs text-muted -mt-2">{isGrams ? t('grams') : `× ${t(portion.label)}`}{grams != null && !isGrams ? ` = ${grams} g` : ''}</p>

      <div className="grid grid-cols-4 gap-2 text-center rounded-2xl bg-surface-2 p-3">
        <div><p className="font-mono font-black text-lg leading-tight">{Math.round(m.calories)}</p><p className="text-[10px] text-muted">kcal</p></div>
        <div><p className="font-mono font-bold leading-tight" style={{ color: 'rgb(var(--accent-2))' }}>{fmt(m.proteinG)}</p><p className="text-[10px] text-muted">{t('protein')}</p></div>
        <div><p className="font-mono font-bold leading-tight text-success">{fmt(m.carbsG)}</p><p className="text-[10px] text-muted">{t('carbs')}</p></div>
        <div><p className="font-mono font-bold leading-tight text-warn">{fmt(m.fatG)}</p><p className="text-[10px] text-muted">{t('fat')}</p></div>
      </div>

      {showMeal && (
        <div data-noswipe className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label={t('Meal')}>
          {MEALS.map((k) => (
            <button key={k} role="radio" aria-checked={meal === k} onClick={() => setMeal(k)}
              className={`rounded-xl py-2 text-xs font-semibold ${meal === k ? 'bg-accent/20 text-accent ring-1 ring-accent' : 'bg-surface-2 text-muted'}`}>
              {mealLabel(k)}
            </button>
          ))}
        </div>
      )}

      <Button className="w-full justify-center py-3" disabled={qty <= 0} onClick={() => onConfirm({ macros: m, label: amountLabel(portion, qty), grams, meal })}>
        {confirmLabel ?? t('Add to {meal}', { meal: mealLabel(meal) })}
      </Button>
    </div>
  );
}
