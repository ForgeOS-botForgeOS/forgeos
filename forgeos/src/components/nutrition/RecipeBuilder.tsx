import { useMemo, useState } from 'react';
import { Search, X, Trash2, Minus, Plus } from 'lucide-react';
import { useNutrition } from '../../state/nutritionStore';
import { myRecipePerServing, myRecipeTotals, searchFoods, type MyRecipe, type MyRecipeItem } from '../../lib/nutrition/foodSearch';
import { cleanText } from '../../lib/sanitize';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { Sheet, Button } from '../ui';

// Your own recipe from what actually goes in the pot: add each ingredient with
// its weight, say how many servings it makes, and the app works out the macros
// per serving exactly — the way Cronometer and MyFitnessPal do it.

export function RecipeBuilder({ open, onClose, editing }: { open: boolean; onClose: () => void; editing?: MyRecipe | null }) {
  const t = useT();
  const custom = useNutrition((s) => s.customFoods);
  const saveMyRecipe = useNutrition((s) => s.saveMyRecipe);
  const [name, setName] = useState(editing?.name ?? '');
  const [servings, setServings] = useState(editing?.servings ?? 2);
  const [items, setItems] = useState<MyRecipeItem[]>(editing?.items ?? []);
  const [notes, setNotes] = useState(editing?.notes ?? '');
  const [q, setQ] = useState('');
  const hits = useMemo(() => searchFoods(q, { custom }, 8).filter((f) => f.per100), [q, custom]);
  const total = myRecipeTotals({ items });
  const per = myRecipePerServing({ items, servings });

  const add = (n: string, per100: MyRecipeItem['per100']) => { setItems((cur) => [...cur, { name: n, grams: 100, per100 }]); setQ(''); haptic('tap'); };
  const setGrams = (i: number, g: string) => setItems((cur) => cur.map((it, k) => (k === i ? { ...it, grams: Math.min(5000, Math.max(0, Number(g.replace(',', '.')) || 0)) } : it)));
  const save = () => {
    const clean = cleanText(name, { max: 80 }).trim();
    if (!clean || items.length === 0) return;
    saveMyRecipe({ id: editing?.id, name: clean, servings, items, notes: cleanText(notes, { max: 1000, multiline: true }).trim() || undefined });
    haptic('success');
    toast(t('Saved {name} to My recipes', { name: clean }), 'success');
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={editing ? t('Edit recipe') : t('New recipe')}>
      <div className="space-y-3">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Recipe name, e.g. Mum’s chicken rice')} className="w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm" />
        <div className="flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2">
          <span className="text-sm">{t('Makes servings')}</span>
          <div className="flex items-center gap-2">
            <button onClick={() => setServings((s) => Math.max(1, s - 1))} aria-label={t('Less')} className="grid place-items-center w-9 h-9 rounded-full bg-surface"><Minus size={15} /></button>
            <span className="font-mono font-bold w-6 text-center">{servings}</span>
            <button onClick={() => setServings((s) => Math.min(20, s + 1))} aria-label={t('More')} className="grid place-items-center w-9 h-9 rounded-full bg-surface"><Plus size={15} /></button>
          </div>
        </div>

        <p className="text-[11px] uppercase tracking-wide text-muted">{t('Ingredients')}</p>
        {items.map((it, i) => (
          <div key={`${it.name}-${i}`} className="flex items-center gap-2 rounded-xl bg-surface-2 px-3 py-2">
            <span className="flex-1 min-w-0 text-sm truncate">{it.name}</span>
            <input inputMode="decimal" value={String(it.grams)} onChange={(e) => setGrams(i, e.target.value)} aria-label={t('Grams of {name}', { name: it.name })} className="w-20 rounded-lg bg-surface border border-line px-2 py-1.5 text-sm text-right font-mono" />
            <span className="text-xs text-muted">g</span>
            <button onClick={() => setItems((cur) => cur.filter((_, k) => k !== i))} aria-label={t('Remove {name}', { name: it.name })} className="grid place-items-center w-8 h-8 text-muted"><Trash2 size={14} /></button>
          </div>
        ))}
        <div className="rounded-xl border border-dashed border-line p-2 space-y-1.5">
          <div className="flex items-center gap-2 px-1">
            <Search size={15} className="text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Add an ingredient: rice, kuracie prsia…')} className="flex-1 bg-transparent text-sm outline-none py-1.5" />
            {q && <button onClick={() => setQ('')} aria-label={t('Clear')} className="text-muted"><X size={14} /></button>}
          </div>
          {hits.map((f) => (
            <button key={f.key} onClick={() => add(f.name, f.per100!)} className="w-full flex items-center justify-between rounded-lg bg-surface-2 px-3 py-2 text-left">
              <span className="text-sm truncate">{f.name}</span>
              <span className="text-[11px] text-muted shrink-0">{f.per100![0]} kcal / 100 g</span>
            </button>
          ))}
        </div>

        {items.length > 0 && (
          <div className="rounded-2xl bg-accent/10 p-3 grid grid-cols-4 gap-2 text-center">
            <div className="col-span-4 text-[11px] text-muted">{t('Per serving (whole pot: {kcal} kcal)', { kcal: Math.round(total.calories) })}</div>
            <div><p className="font-mono font-black">{Math.round(per.calories)}</p><p className="text-[10px] text-muted">kcal</p></div>
            <div><p className="font-mono font-bold">{Math.round(per.proteinG)}</p><p className="text-[10px] text-muted">{t('protein')}</p></div>
            <div><p className="font-mono font-bold">{Math.round(per.carbsG)}</p><p className="text-[10px] text-muted">{t('carbs')}</p></div>
            <div><p className="font-mono font-bold">{Math.round(per.fatG)}</p><p className="text-[10px] text-muted">{t('fat')}</p></div>
          </div>
        )}
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t('Method / notes (optional)')} className="w-full resize-none rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm" />
        <Button className="w-full justify-center" disabled={!name.trim() || items.length === 0} onClick={save}>{t('Save recipe')}</Button>
      </div>
    </Sheet>
  );
}
