import { useState } from 'react';
import { Plus, MoreHorizontal, Copy, Star, Trash2 } from 'lucide-react';
import type { FoodEntry, MealKey } from '../../types';
import { sumMacros } from '../../lib/nutrition/diary';
import { amountText } from '../../lib/nutrition/foodSearch';
import { useT } from '../../lib/i18n';
import { MEAL_EMOJI, useMealLabel } from './DiaryTop';

// One meal of the day: its total, every food in it (tap to change the amount
// or move it), one big "+ Add" and a small menu for the things people repeat:
// same as yesterday, save the whole meal, clear it.

const fmt = (n: number) => (Math.round(n * 10) / 10).toString();

export function MealSection({ meal, entries, onAdd, onOpen, onCopyYesterday, onSaveMeal, onClear, hasYesterday }: {
  meal: MealKey;
  entries: FoodEntry[];
  onAdd: () => void;
  onOpen: (e: FoodEntry) => void;
  onCopyYesterday: () => void;
  onSaveMeal: () => void;
  onClear: () => void;
  hasYesterday: boolean;
}) {
  const t = useT();
  const label = useMealLabel();
  const [menu, setMenu] = useState(false);
  const tot = sumMacros(entries);
  return (
    <section className="fx-card rounded-2xl bg-surface border border-line overflow-hidden" aria-label={label(meal)}>
      <header className="flex items-center gap-2 px-4 pt-3 pb-2">
        <span className="text-xl" aria-hidden="true">{MEAL_EMOJI[meal]}</span>
        <div className="flex-1 min-w-0">
          <p className="font-bold text-sm leading-tight">{label(meal)}</p>
          <p className="text-[11px] text-muted">
            {entries.length ? `${Math.round(tot.calories)} kcal · P ${Math.round(tot.proteinG)} · C ${Math.round(tot.carbsG)} · F ${Math.round(tot.fatG)}` : t('Nothing yet')}
          </p>
        </div>
        <div className="relative">
          <button onClick={() => setMenu((v) => !v)} aria-label={t('Meal options')} aria-expanded={menu} className="grid place-items-center w-10 h-10 text-muted"><MoreHorizontal size={18} /></button>
          {menu && (
            <div className="absolute right-0 top-10 z-20 w-56 rounded-xl border border-line bg-surface shadow-xl p-1" role="menu" onClick={() => setMenu(false)}>
              <button role="menuitem" disabled={!hasYesterday} onClick={onCopyYesterday} className="w-full flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-left hover:bg-surface-2 disabled:opacity-40"><Copy size={14} /> {t('Same as yesterday')}</button>
              <button role="menuitem" disabled={!entries.length} onClick={onSaveMeal} className="w-full flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-left hover:bg-surface-2 disabled:opacity-40"><Star size={14} /> {t('Save as one meal')}</button>
              <button role="menuitem" disabled={!entries.length} onClick={onClear} className="w-full flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-left text-danger hover:bg-surface-2 disabled:opacity-40"><Trash2 size={14} /> {t('Clear this meal')}</button>
            </div>
          )}
        </div>
      </header>
      {entries.length > 0 && (
        <ul className="divide-y divide-line border-t border-line">
          {entries.map((e) => (
            <li key={e.id}>
              <button onClick={() => onOpen(e)} className="w-full flex items-center gap-3 px-4 py-2.5 text-left active:bg-surface-2 transition">
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium truncate">{e.name}</span>
                  <span className="block text-[11px] text-muted truncate">
                    {e.portion ? amountText(e.portion, t) : e.grams ? `${e.grams} g` : t('1 serving')} · P {fmt(e.proteinG)} · C {fmt(e.carbsG)} · F {fmt(e.fatG)}
                  </span>
                </span>
                <span className="font-mono text-sm font-bold shrink-0">{Math.round(e.calories)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <button onClick={onAdd} className="w-full flex items-center justify-center gap-1.5 border-t border-line py-2.5 text-sm font-semibold text-accent active:bg-surface-2 transition">
        <Plus size={16} strokeWidth={2.5} /> {t('Add food')}
      </button>
    </section>
  );
}
