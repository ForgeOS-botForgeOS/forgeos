import { forwardRef, useCallback, useImperativeHandle, useRef, useState } from 'react';
import { Check, Eye, RefreshCw } from 'lucide-react';
import type { MealKey, ScanResult } from '../../types';
import { useNutrition } from '../../state/nutritionStore';
import { useSettings } from '../../state/settingsStore';
import { scanMeal, VisionError } from '../../lib/vision';
import { scanDescription } from '../../lib/foodDescribe';
import { UploadError, uploadErrorMessage } from '../../lib/upload';
import { stampFor } from '../../lib/nutrition/diary';
import { hasRange, sureness, toEntry, toReview, withGrams, withMacro, type ReviewItem, type Sureness } from '../../lib/nutrition/scanReview';
import { localDateKey } from '../../lib/dateKey';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { Sheet, Button } from '../ui';
import { BarcodeScanner } from '../BarcodeScanner';
import { FoodCamera } from './FoodCamera';
import { useMealLabel } from './DiaryTop';

// Photo, barcode and "describe it" logging, aimed at one meal on one day. A
// photo or description is an estimate, so it always opens the review first:
// what the AI saw, how sure it is, and every number open to correction. A food
// you rename is sent along with the next photo, so a mistake is made once.

export interface ScanFlowHandle {
  photo: (meal: MealKey, dayKey: string) => void;
  barcode: (meal: MealKey, dayKey: string) => void;
  describe: (text: string, meal: MealKey, dayKey: string) => void;
}

const SURE_LABEL: Record<Sureness, string> = { sure: 'Sure', likely: 'Likely', unsure: 'Not sure' };
const SURE_STYLE: Record<Sureness, string> = { sure: 'bg-success/15 text-success', likely: 'bg-accent-2/15 text-accent-2', unsure: 'bg-danger/15 text-danger' };

export const ScanFlow = forwardRef<ScanFlowHandle>(function ScanFlow(_props, ref) {
  const t = useT();
  const mealLabel = useMealLabel();
  const addEntries = useNutrition((s) => s.addEntries);
  const addEntry = useNutrition((s) => s.addEntry);
  const learn = useNutrition((s) => s.learn);
  const getLearned = useNutrition((s) => s.getLearned);
  const addScanFix = useNutrition((s) => s.addScanFix);
  const [target, setTarget] = useState<{ meal: MealKey; dayKey: string }>({ meal: 'snack', dayKey: '' });
  const [cameraOpen, setCameraOpen] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [items, setItems] = useState<ReviewItem[] | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [note, setNote] = useState<string | null>(null);
  const [correction, setCorrection] = useState('');
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  // Closing the camera or the sheet abandons the scan: a late answer must not
  // pop up over whatever the person is doing by then.
  const run = useRef(0);

  function openItems(r: ScanResult, fromPhoto: boolean) {
    let learnedCount = 0;
    const list = (r.items ?? [r]).map((it) => {
      const row = toReview(it);
      // Photo foods scale from per-100g values; a remembered total only fits
      // the exact same description.
      const l = fromPhoto ? null : getLearned(row.name);
      if (!l) return row;
      learnedCount++;
      return { ...row, calories: l.calories, proteinG: l.proteinG, carbsG: l.carbsG, fatG: l.fatG, sugarG: l.sugarG };
    });
    setItems(list);
    setSelected(new Set(list.map((_, i) => i)));
    setCorrection('');
    const learnedNote = learnedCount ? t('Auto-corrected {n} item(s) from your past edits.', { n: learnedCount }) : '';
    setNote([r.tip, learnedNote].filter(Boolean).join(' ') || null);
  }

  function failure(err: unknown): string {
    if (err instanceof UploadError) return t(uploadErrorMessage(err));
    const reason = err instanceof VisionError ? err.reason : 'failed';
    if (reason === 'not-food') return t('I could not see any food there. Get closer, or write what it is.');
    if (reason === 'busy') return t('Too many scans right now. Wait a few minutes and try again.');
    if (reason === 'offline') return t('You are offline. Your photo is kept: try again when you are connected.');
    return t('The AI could not read this photo. Try again, or write what it is.');
  }

  async function analyse(files: File[], hint: string) {
    const id = ++run.current;
    setBusy(true);
    setError(null);
    setPhotos(files);
    try {
      const result = await scanMeal(files, { note: hint, lang: useSettings.getState().language, fixes: useNutrition.getState().scanFixes });
      if (id !== run.current) return;
      openItems(result, true);
      setCameraOpen(false);
      haptic('success');
    } catch (err) {
      if (id !== run.current) return;
      const message = failure(err);
      setError(message);
      if (!cameraOpen) toast(message, 'error');
      haptic('warning');
    } finally {
      if (id === run.current) setBusy(false);
    }
  }

  const abandon = useCallback(() => { run.current++; setBusy(false); setError(null); setCameraOpen(false); }, []);
  const closeReview = useCallback(() => { run.current++; setBusy(false); setItems(null); setPhotos([]); }, []);

  useImperativeHandle(ref, () => ({
    photo: (meal, dayKey) => { setTarget({ meal, dayKey }); setError(null); setCameraOpen(true); },
    barcode: (meal, dayKey) => { setTarget({ meal, dayKey }); setBarcodeOpen(true); },
    describe: (text, meal, dayKey) => {
      setTarget({ meal, dayKey });
      setPhotos([]);
      setBusy(true);
      void scanDescription(text).then((r) => {
        if (!r) { toast(t('No food found in that text: try "200g chicken, 150g rice".'), 'error'); haptic('warning'); return; }
        openItems(r, false);
        haptic('success');
      }).finally(() => setBusy(false));
    },
  }));

  const change = (idx: number, next: (it: ReviewItem) => ReviewItem) => setItems((cur) => (cur ? cur.map((it, i) => (i === idx ? next(it) : it)) : cur));
  const toggle = (idx: number) => setSelected((s) => { const n = new Set(s); if (n.has(idx)) n.delete(idx); else n.add(idx); return n; });

  function lookAgain(hint: string) {
    if (!photos.length || !hint.trim() || busy) return;
    void analyse(photos, hint);
  }
  function swapToMaybe(it: ReviewItem) {
    if (!it.maybe) return;
    addScanFix({ from: it.original, to: it.maybe });
    // The other foods keep the names on screen, so only this one changes.
    lookAgain((items ?? []).map((x) => (x === it ? it.maybe : x.name)).join(', '));
  }
  function addSelected() {
    if (!items) return;
    const date = stampFor(target.dayKey || localDateKey());
    const chosen = items.filter((_, i) => selected.has(i));
    addEntries(chosen.map((it) => toEntry(it, target.meal, date)));
    chosen.forEach((it) => {
      if (photos.length) addScanFix({ from: it.original, to: it.name });
      else learn({ name: it.name, calories: it.calories, proteinG: it.proteinG, carbsG: it.carbsG, fatG: it.fatG, sugarG: it.sugarG });
    });
    haptic('success');
    closeReview();
  }

  return (
    <>
      {busy && !cameraOpen && !items && (
        <div className="fixed inset-x-0 bottom-24 z-40 flex justify-center pointer-events-none">
          <span className="rounded-full bg-surface border border-line px-4 py-2 text-sm shadow-xl animate-pulse">{t('Analysing…')}</span>
        </div>
      )}
      <FoodCamera open={cameraOpen} busy={busy} error={error} onClose={abandon} onAnalyse={(files, hint) => void analyse(files, hint)} />
      <Sheet open={!!items} onClose={closeReview} title={t('Review: {meal}', { meal: mealLabel(target.meal) })}>
        {items && (
          <div className="space-y-3">
            {note && <p className="text-xs text-accent-2 bg-accent-2/10 rounded-lg px-3 py-2">{note}</p>}
            <div className={`space-y-2 max-h-[48vh] overflow-y-auto no-scrollbar transition-opacity ${busy ? 'pointer-events-none opacity-50' : ''}`}>
              {items.map((it, idx) => (
                <FoundFood key={idx} it={it} on={selected.has(idx)} onToggle={() => toggle(idx)} onChange={(next) => change(idx, next)} onMaybe={photos.length ? () => swapToMaybe(it) : undefined} />
              ))}
            </div>
            {photos.length > 0 && (
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); lookAgain(correction); }}>
                <input value={correction} onChange={(e) => setCorrection(e.target.value)} maxLength={200} aria-label={t('Not right? Say what it is')} placeholder={t('Not right? Say what it is')} className="min-w-0 flex-1 rounded-xl border border-line bg-surface-2 px-3 py-2.5 text-sm" />
                <Button type="submit" variant="ghost" className="flex shrink-0 items-center gap-1.5 whitespace-nowrap" disabled={busy || !correction.trim()}><RefreshCw size={14} className={busy ? 'animate-spin' : ''} /> {t('Look again')}</Button>
              </form>
            )}
            <p className="text-xs text-muted text-center">{t('Selected total:')} {items.filter((_, i) => selected.has(i)).reduce((a, b) => a + b.calories, 0)} kcal</p>
            <Button className="w-full justify-center" disabled={selected.size === 0 || busy} onClick={addSelected}>{t('Add to {meal}', { meal: mealLabel(target.meal) })}</Button>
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

function FoundFood({ it, on, onToggle, onChange, onMaybe }: { it: ReviewItem; on: boolean; onToggle: () => void; onChange: (next: (it: ReviewItem) => ReviewItem) => void; onMaybe?: () => void }) {
  const t = useT();
  const sure = sureness(it.confidence);
  const macro = (key: 'calories' | 'proteinG' | 'carbsG' | 'fatG' | 'sugarG') => (v: number) => onChange((x) => withMacro(x, key, v));
  return (
    <div className={`rounded-xl border p-3 space-y-2 ${on ? 'border-accent/50 bg-surface-2' : 'border-line opacity-60'}`}>
      <div className="flex items-center gap-2">
        <button onClick={onToggle} role="checkbox" aria-checked={on} aria-label={t('Include {name}', { name: it.name })} className={`w-7 h-7 shrink-0 rounded-md border flex items-center justify-center ${on ? 'bg-accent border-accent text-black' : 'border-line'}`}>{on && <Check size={13} strokeWidth={3} />}</button>
        <input value={it.name} onChange={(e) => { const name = e.target.value; onChange((x) => ({ ...x, name })); }} aria-label={t('Food name')} className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none" />
        {sure && <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${SURE_STYLE[sure]}`}>{t(SURE_LABEL[sure])}</span>}
      </div>
      {it.why && <p className="flex gap-1.5 text-xs text-muted"><Eye size={13} className="mt-0.5 shrink-0" /><span><span className="font-semibold">{t('What the photo shows:')}</span> {it.why}</span></p>}
      {it.maybe && onMaybe && (
        <button onClick={onMaybe} className="min-h-[36px] rounded-lg border border-line px-3 text-left text-xs font-medium">{t('Is it {food} instead?', { food: it.maybe })}</button>
      )}
      <div className="grid grid-cols-5 gap-1.5">
        <MiniNum label="kcal" v={it.calories} onChange={macro('calories')} />
        <MiniNum label="P" v={it.proteinG} onChange={macro('proteinG')} />
        <MiniNum label="C" v={it.carbsG} onChange={macro('carbsG')} />
        <MiniNum label="F" v={it.fatG} onChange={macro('fatG')} />
        <MiniNum label={t('sug')} v={it.sugarG} onChange={macro('sugarG')} />
      </div>
      {on && (it.per100 && it.grams !== undefined ? <WeightRow it={it} onChange={onChange} /> : <PortionRow onChange={onChange} />)}
    </div>
  );
}

const GRAM_STEP = 10;

function WeightRow({ it, onChange }: { it: ReviewItem; onChange: (next: (it: ReviewItem) => ReviewItem) => void }) {
  const t = useT();
  const step = (by: number) => { onChange((x) => withGrams(x, (x.grams ?? 0) + by)); haptic('tick'); };
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-muted">{t('Weight')}{hasRange(it) && <> · {t('likely {low}–{high} g', { low: it.gramsLow!, high: it.gramsHigh! })}</>}</span>
      <div className="flex items-center gap-1">
        <button onClick={() => step(-GRAM_STEP)} aria-label={t('Less')} className="h-9 w-9 rounded-md bg-surface text-base">−</button>
        <input type="number" inputMode="numeric" value={it.grams} onChange={(e) => { const g = Number(e.target.value); onChange((x) => withGrams(x, g)); }} aria-label={t('Weight in grams')} className="h-9 w-16 rounded-md border border-line bg-surface text-center font-mono text-sm" />
        <span className="text-xs text-muted">g</span>
        <button onClick={() => step(GRAM_STEP)} aria-label={t('More')} className="h-9 w-9 rounded-md bg-surface text-base">+</button>
      </div>
    </div>
  );
}

/** For foods without a known weight: scale the whole row. */
function PortionRow({ onChange }: { onChange: (next: (it: ReviewItem) => ReviewItem) => void }) {
  const t = useT();
  const scale = (k: number) => {
    const r = (v: number) => Math.round(v * k);
    onChange((x) => ({ ...x, calories: r(x.calories), proteinG: r(x.proteinG), carbsG: r(x.carbsG), fatG: r(x.fatG), sugarG: r(x.sugarG) }));
    haptic('tap');
  };
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-muted">{t('Portion')}</span>
      <div className="flex gap-1">
        {([[0.9, '−10%'], [0.5, '½×'], [2, '2×'], [1.1, '+10%']] as const).map(([k, l]) => (
          <button key={l} onClick={() => scale(k)} className="rounded-md bg-surface px-2 py-1 text-[11px] font-medium">{l}</button>
        ))}
      </div>
    </div>
  );
}

function MiniNum({ label, v, onChange }: { label: string; v: number; onChange: (v: number) => void }) {
  return (
    <label className="text-center">
      <input type="number" value={v} onChange={(e) => onChange(Math.max(0, Number(e.target.value) || 0))} className="w-full rounded-md bg-surface border border-line px-1 py-1 text-xs text-center font-mono text-text" />
      <span className="text-[9px] text-muted">{label}</span>
    </label>
  );
}
