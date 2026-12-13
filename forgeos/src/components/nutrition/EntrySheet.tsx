import { Star, Trash2 } from 'lucide-react';
import type { FoodEntry } from '../../types';
import { useNutrition } from '../../state/nutritionStore';
import type { FoodOption } from '../../lib/nutrition/foodSearch';
import { mealOf } from '../../lib/nutrition/diary';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { Sheet, Button } from '../ui';
import { AmountStep } from './AmountStep';

// Tap a food in the diary: change how much (exact when it was weighed, as a
// multiple otherwise), move it to another meal, keep it as a favourite, or
// delete it.

function asOption(e: FoodEntry): { food: FoodOption; qty: number } {
  if (e.per100 && e.grams) {
    return { food: { key: `e:${e.id}`, kind: 'table', name: e.name, per100: e.per100, portions: [{ label: 'g', grams: 1 }, { label: '100 g', grams: 100 }] }, qty: e.grams };
  }
  return {
    food: {
      key: `e:${e.id}`, kind: 'saved', name: e.name, subtitle: e.portion,
      base: { calories: e.calories, proteinG: e.proteinG, carbsG: e.carbsG, fatG: e.fatG, sugarG: e.sugarG },
      portions: [{ label: 'as logged', factor: 1 }],
    },
    qty: 1,
  };
}

export function EntrySheet({ entry, onClose }: { entry: FoodEntry | null; onClose: () => void }) {
  const t = useT();
  const updateEntry = useNutrition((s) => s.updateEntry);
  const removeEntry = useNutrition((s) => s.removeEntry);
  const saveMeal = useNutrition((s) => s.saveMeal);
  const opt = entry ? asOption(entry) : null;
  return (
    <Sheet open={!!entry} onClose={onClose} title={t('Edit food')}>
      {entry && opt && (
        <div className="space-y-3">
          <AmountStep
            key={entry.id}
            food={opt.food}
            meal={mealOf(entry)}
            initialQty={opt.qty}
            confirmLabel={t('Save changes')}
            onConfirm={(r) => {
              const weighed = !!(entry.per100 && entry.grams);
              updateEntry(entry.id, {
                ...r.macros,
                meal: r.meal,
                grams: weighed ? r.grams : entry.grams,
                portion: weighed ? r.label : r.label === 'as logged' ? entry.portion : `${r.label.replace(/ × as logged$/, '')}× ${entry.portion ?? t('1 serving')}`,
              });
              haptic('success');
              onClose();
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" className="justify-center" onClick={() => {
              saveMeal({ name: entry.name, calories: entry.calories, proteinG: entry.proteinG, carbsG: entry.carbsG, fatG: entry.fatG, sugarG: entry.sugarG });
              toast(t('Saved to My foods'), 'success');
            }}><span className="flex items-center gap-1.5 text-xs"><Star size={14} /> {t('Save to My foods')}</span></Button>
            <Button variant="ghost" className="justify-center text-danger" onClick={() => { removeEntry(entry.id); haptic('warning'); onClose(); }}>
              <span className="flex items-center gap-1.5 text-xs"><Trash2 size={14} /> {t('Delete')}</span>
            </Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
