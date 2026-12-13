import { useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { Per100 } from '../../types';
import { useNutrition } from '../../state/nutritionStore';
import type { CustomFood } from '../../lib/nutrition/foodSearch';
import { cleanText } from '../../lib/sanitize';
import { useT } from '../../lib/i18n';
import { toast } from '../../lib/toast';
import { Button } from '../ui';

// A food from its packet. EU labels print values per 100 g, so that is what is
// asked for; a serving ("1 bar = 45 g") is optional and becomes a one-tap
// portion. Saved foods show up first in search from then on.

const FIELDS = ['kcal', 'protein', 'carbs', 'fat', 'sugar'] as const;
type Field = (typeof FIELDS)[number];

/** Label numbers that cannot be real per 100 g are refused rather than logged. */
export function validLabel(v: Record<Field, number>): string | null {
  if (!(v.kcal > 0) || v.kcal > 900) return 'Calories per 100 g must be between 1 and 900.';
  if (v.protein + v.carbs + v.fat > 100.5) return 'Protein + carbs + fat cannot be more than 100 g per 100 g.';
  if (v.sugar > v.carbs + 0.5) return 'Sugar is part of carbs, so it cannot be more than carbs.';
  return null;
}

export function CreateFoodForm({ onCancel, onSaved }: { onCancel: () => void; onSaved: (f: CustomFood) => void }) {
  const t = useT();
  const save = useNutrition((s) => s.saveCustomFood);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [vals, setVals] = useState<Record<Field, string>>({ kcal: '', protein: '', carbs: '', fat: '', sugar: '' });
  const [servingLabel, setServingLabel] = useState('');
  const [servingG, setServingG] = useState('');
  const num = (s: string) => Math.max(0, Number(s.replace(',', '.')) || 0);
  const parsed = Object.fromEntries(FIELDS.map((f) => [f, num(vals[f])])) as Record<Field, number>;
  const problem = validLabel(parsed);
  const labels: Record<Field, string> = { kcal: t('Calories (kcal)'), protein: t('Protein g'), carbs: t('Carbs g'), fat: t('Fat g'), sugar: t('of which sugar g') };

  function submit() {
    const cleanName = cleanText(name, { max: 80 }).trim();
    if (!cleanName || problem) return;
    const per100: Per100 = [parsed.kcal, parsed.protein, parsed.carbs, parsed.fat, parsed.sugar];
    const sg = num(servingG);
    const food = { name: cleanName, brand: cleanText(brand, { max: 60 }).trim() || undefined, per100, servingLabel: sg > 0 ? cleanText(servingLabel, { max: 30 }).trim() || t('1 serving') : undefined, servingG: sg > 0 ? Math.min(2000, sg) : undefined };
    const id = save(food);
    toast(t('Saved {name} to My foods', { name: cleanName }), 'success');
    onSaved({ ...food, id });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <button onClick={onCancel} aria-label={t('common.back')} className="grid place-items-center w-9 h-9 -ml-1 rounded-full bg-surface-2"><ChevronLeft size={17} /></button>
        <p className="font-bold">{t('New food from its label')}</p>
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Name, e.g. Protein yoghurt')} className="w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm" />
      <input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder={t('Brand (optional)')} className="w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm" />
      <p className="text-[11px] uppercase tracking-wide text-muted">{t('Per 100 g (as printed on the label)')}</p>
      <div className="grid grid-cols-2 gap-2">
        {FIELDS.map((f) => (
          <label key={f} className="text-xs text-muted">
            {labels[f]}
            <input inputMode="decimal" value={vals[f]} placeholder="0" onChange={(e) => setVals({ ...vals, [f]: e.target.value.replace(/[^\d.,]/g, '').slice(0, 6) })} className="w-full rounded-lg bg-surface-2 border border-line px-3 py-2.5 text-sm mt-1 text-text font-mono" />
          </label>
        ))}
      </div>
      <p className="text-[11px] uppercase tracking-wide text-muted">{t('One serving (optional)')}</p>
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <input value={servingLabel} onChange={(e) => setServingLabel(e.target.value)} placeholder={t('e.g. 1 bar, 1 pot')} className="rounded-lg bg-surface-2 border border-line px-3 py-2.5 text-sm" />
        <input inputMode="decimal" value={servingG} onChange={(e) => setServingG(e.target.value.replace(/[^\d.,]/g, '').slice(0, 5))} placeholder={t('grams')} className="rounded-lg bg-surface-2 border border-line px-3 py-2.5 text-sm font-mono" />
      </div>
      {vals.kcal !== '' && problem && <p className="text-xs text-warn">{t(problem)}</p>}
      <Button className="w-full justify-center" disabled={!name.trim() || !!problem} onClick={submit}>{t('Save and add')}</Button>
    </div>
  );
}
