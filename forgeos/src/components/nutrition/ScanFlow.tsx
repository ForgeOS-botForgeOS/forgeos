import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import type { FoodItem, MealKey, ScanResult } from '../../types';
import { useNutrition } from '../../state/nutritionStore';
import { scanMeal, estimateMock } from '../../lib/vision';
import { scanDescription } from '../../lib/foodDescribe';
import { UploadError, uploadErrorMessage } from '../../lib/upload';
import { stampFor } from '../../lib/nutrition/diary';
import { localDateKey } from '../../lib/dateKey';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { Sheet, Button } from '../ui';
import { BarcodeScanner } from '../BarcodeScanner';
import { useMealLabel } from './DiaryTop';

// Photo, barcode and "describe it" logging, aimed at one meal on one day. A
// photo or description is an estimate, so it always opens the review first:
// tick, correct, scale — corrections are remembered for the next scan.

export interface ScanFlowHandle {
  photo: (meal: MealKey, dayKey: string) => void;
  barcode: (meal: MealKey, dayKey: string) => void;
  describe: (text: string, meal: MealKey, dayKey: string) => void;
}

export const ScanFlow = forwardRef<ScanFlowHandle>(function ScanFlow(_props, ref) {
  const t = useT();
  const mealLabel = useMealLabel();
  const addEntry = useNutrition((s) => s.addEntry);
  const learn = useNutrition((s) => s.learn);
  const getLearned = useNutrition((s) => s.getLearned);
  const fileRef = useRef<HTMLInputElement>(null);
  const [target, setTarget] = useState<{ meal: MealKey; dayKey: string }>({ meal: 'snack', dayKey: '' });
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<FoodItem[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const pending = useRef('');

  function openItems(r: ScanResult, extra?: string) {
    let learnedCount = 0;
    const list = (r.items ?? [r]).map((it) => {
      const l = getLearned(it.name);
      if (l) { learnedCount++; return { name: it.name, calories: l.calories, proteinG: l.proteinG, carbsG: l.carbsG, fatG: l.fatG, sugarG: l.sugarG }; }
      return { name: it.name, calories: it.calories, proteinG: it.proteinG, carbsG: it.carbsG, fatG: it.fatG, sugarG: it.sugarG };
    });
    setItems(list);
    setSelected(new Set(list.map((_, i) => i)));
    const learnedNote = learnedCount ? t('Auto-corrected {n} item(s) from your past edits.', { n: learnedCount }) : '';
    setNote([extra, learnedNote].filter(Boolean).join(' ') || null);
  }

  useImperativeHandle(ref, () => ({
    photo: (meal, dayKey) => { setTarget({ meal, dayKey }); pending.current = ''; fileRef.current?.click(); },
    barcode: (meal, dayKey) => { setTarget({ meal, dayKey }); setBarcodeOpen(true); },
    describe: (text, meal, dayKey) => {
      setTarget({ meal, dayKey });
      setBusy(true);
      void scanDescription(text).then((r) => {
        if (!r) { toast(t('No food found in that text: try "200g chicken, 150g rice".'), 'error'); haptic('warning'); return; }
        openItems(r, r.tip);
        haptic('success');
      }).finally(() => setBusy(false));
    },
  }));

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setNote(null);
    try {
      openItems(await scanMeal(file, pending.current));
      haptic('success');
    } catch (err) {
      if (err instanceof UploadError) { toast(uploadErrorMessage(err), 'error'); haptic('warning'); return; }
      openItems(estimateMock(file), err instanceof Error ? `${err.message} ${t('Showing an estimate instead.')}` : t('AI unavailable: showing an estimate.'));
      haptic('warning');
    } finally {
      setBusy(false);
      e.target.value = '';
    }
  }

  const patch = (idx: number, p: Partial<FoodItem>) => setItems((cur) => (cur ? cur.map((it, i) => (i === idx ? { ...it, ...p } : it)) : cur));
  const scale = (idx: number, k: number) => {
    setItems((cur) => (cur ? cur.map((it, i) => (i === idx ? { ...it, calories: Math.round(it.calories * k), proteinG: Math.round(it.proteinG * k), carbsG: Math.round(it.carbsG * k), fatG: Math.round(it.fatG * k), sugarG: Math.round(it.sugarG * k) } : it)) : cur));
    haptic('tap');
  };
  function addSelected() {
    if (!items) return;
    const date = stampFor(target.dayKey || localDateKey());
    items.forEach((it, i) => {
      if (!selected.has(i)) return;
      addEntry({ ...it, source: 'scan', meal: target.meal, date });
      learn(it);
    });
    haptic('success');
    setItems(null);
  }

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={onFile} />
      {busy && (
        <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center pointer-events-none">
          <span className="rounded-full bg-surface border border-line px-4 py-2 text-sm shadow-xl animate-pulse">{t('Analysing…')}</span>
        </div>
      )}
      <Sheet open={!!items} onClose={() => setItems(null)} title={t('Review: {meal}', { meal: mealLabel(target.meal) })}>
        {items && (
          <div className="space-y-3">
            {note && <p className="text-xs text-accent-2 bg-accent-2/10 rounded-lg px-3 py-2">{note}</p>}
            <p className="text-[11px] text-muted">{t('Tick the items to log and tweak anything: your edits are remembered for next time.')}</p>
            <div className="space-y-2 max-h-[52vh] overflow-y-auto no-scrollbar">
              {items.map((it, idx) => {
                const on = selected.has(idx);
                return (
                  <div key={idx} className={`rounded-xl border p-3 space-y-2 ${on ? 'border-accent/50 bg-surface-2' : 'border-line opacity-60'}`}>
                    <div className="flex items-center gap-2">
                      <button onClick={() => setSelected((s) => { const n = new Set(s); if (n.has(idx)) n.delete(idx); else n.add(idx); return n; })} role="checkbox" aria-checked={on} aria-label={t('Include {name}', { name: it.name })} className={`w-7 h-7 shrink-0 rounded-md border flex items-center justify-center ${on ? 'bg-accent border-accent text-black' : 'border-line'}`}>{on && <Check size={13} strokeWidth={3} />}</button>
                      <input value={it.name} onChange={(e) => patch(idx, { name: e.target.value })} aria-label={t('Food name')} className="flex-1 bg-transparent text-sm font-semibold outline-none" />
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      <MiniNum label="kcal" v={it.calories} onChange={(v) => patch(idx, { calories: v })} />
                      <MiniNum label="P" v={it.proteinG} onChange={(v) => patch(idx, { proteinG: v })} />
                      <MiniNum label="C" v={it.carbsG} onChange={(v) => patch(idx, { carbsG: v })} />
                      <MiniNum label="F" v={it.fatG} onChange={(v) => patch(idx, { fatG: v })} />
                      <MiniNum label={t('sug')} v={it.sugarG} onChange={(v) => patch(idx, { sugarG: v })} />
                    </div>
                    {on && (
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-muted">{t('Portion')}</span>
                        <div className="flex gap-1">
                          {[[0.9, '−10%'], [0.5, '½×'], [2, '2×'], [1.1, '+10%']].map(([k, l]) => (
                            <button key={String(l)} onClick={() => scale(idx, k as number)} className="rounded-md bg-surface px-2 py-1 text-[11px] font-medium">{l}</button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted text-center">{t('Selected total:')} {items.filter((_, i) => selected.has(i)).reduce((a, b) => a + b.calories, 0)} kcal</p>
            <Button className="w-full justify-center" disabled={selected.size === 0} onClick={addSelected}>{t('Add to {meal}', { meal: mealLabel(target.meal) })}</Button>
          </div>
        )}
      </Sheet>
      <BarcodeScanner
        open={barcodeOpen}
        onClose={() => setBarcodeOpen(false)}
        onAdd={(it) => { addEntry({ ...it, source: 'scan', meal: target.meal, date: stampFor(target.dayKey || localDateKey()) }); learn(it); }}
      />
    </>
  );
});

function MiniNum({ label, v, onChange }: { label: string; v: number; onChange: (v: number) => void }) {
  return (
    <label className="text-center">
      <input type="number" value={v} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} className="w-full rounded-md bg-surface border border-line px-1 py-1 text-xs text-center font-mono text-text" />
      <span className="text-[9px] text-muted">{label}</span>
    </label>
  );
}
