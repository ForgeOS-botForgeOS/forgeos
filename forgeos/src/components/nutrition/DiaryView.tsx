import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Moon, X } from 'lucide-react';
import type { FoodEntry, MacroTargets, MealKey } from '../../types';
import { useNutrition } from '../../state/nutritionStore';
import { useSettings } from '../../state/settingsStore';
import { useHealth } from '../../state/healthStore';
import { byMeal, copyEntries, dayEntries, loggingStreak, MEALS, shiftDay, stampFor, sumMacros, weekStrip } from '../../lib/nutrition/diary';
import { localDateKey } from '../../lib/dateKey';
import { askConfirm } from '../../lib/dialog';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { toast, celebrate } from '../../lib/toast';
import { Card, Button } from '../ui';
import { DayHeader, DaySummary, useMealLabel } from './DiaryTop';
import { MealSection } from './MealSection';
import { AddFoodSheet } from './AddFoodSheet';
import { EntrySheet } from './EntrySheet';
import { ScanFlow, type ScanFlowHandle } from './ScanFlow';

// The food diary: one day, four meals, one "+ Add food" per meal. Everything
// else (searching, scanning, portions) happens in the sheet that opens, so the
// page itself stays simple enough that nobody gets lost in it.

const HINT_KEY = 'forge-diary-hint-seen';
const WATER_GOAL_ML = 3000;

export function DiaryView({ macros }: { macros: MacroTargets }) {
  const t = useT();
  const navigate = useNavigate();
  const mealLabel = useMealLabel();
  const log = useNutrition((s) => s.log);
  const water = useNutrition((s) => s.water);
  const addWater = useNutrition((s) => s.addWater);
  const addEntry = useNutrition((s) => s.addEntry);
  const addEntries = useNutrition((s) => s.addEntries);
  const removeEntry = useNutrition((s) => s.removeEntry);
  const saveMeal = useNutrition((s) => s.saveMeal);
  const recoveryEnabled = useSettings((s) => s.recoveryEnabled);
  const healthDays = useHealth((s) => s.days);
  const today = localDateKey();
  const [day, setDay] = useState(today);
  const [adding, setAdding] = useState<MealKey | null>(null);
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [hint, setHint] = useState(() => { try { return !localStorage.getItem(HINT_KEY); } catch { return false; } });
  const scanRef = useRef<ScanFlowHandle>(null);

  const entries = useMemo(() => dayEntries(log, day), [log, day]);
  const meals = useMemo(() => byMeal(entries), [entries]);
  const yesterday = useMemo(() => byMeal(dayEntries(log, shiftDay(day, -1))), [log, day]);
  const eaten = useMemo(() => sumMacros(entries), [entries]);
  const strip = useMemo(() => weekStrip(log, macros.calories, day), [log, macros.calories, day]);
  const streak = useMemo(() => loggingStreak(log, today), [log, today]);
  const waterMl = water[day] ?? 0;
  const sleepMin = day === today && recoveryEnabled ? healthDays[today]?.sleepMinutes : undefined;
  const shortNight = typeof sleepMin === 'number' && sleepMin > 0 && sleepMin < 360 ? sleepMin : null;

  const dismissHint = () => { setHint(false); try { localStorage.setItem(HINT_KEY, '1'); } catch { /* fine */ } };
  const water250 = (ml: number) => {
    const hit = waterMl < WATER_GOAL_ML && waterMl + ml >= WATER_GOAL_ML;
    addWater(ml, day);
    if (hit) { celebrate(); toast(t('Hydration goal hit 💧')); } else haptic('tap');
  };

  return (
    <div className="space-y-3">
      <DayHeader dayKey={day} todayKey={today} strip={strip} streak={streak} onDay={setDay} />
      <DaySummary eaten={eaten} target={macros} onTargets={() => navigate('/nutrition-plan')} />

      {shortNight != null && (
        <Card className="border-warn/50 flex gap-3 items-start">
          <Moon size={18} className="text-warn mt-0.5 shrink-0" />
          <div>
            <p className="text-xs uppercase tracking-wide text-muted">{t('Short night (')}{Math.floor(shortNight / 60)}h {String(shortNight % 60).padStart(2, '0')}m)</p>
            <p className="text-sm mt-1">{t('Aim for')} <b>{t('+20 g protein')}</b> {t('and extra water today: poor sleep raises muscle breakdown and fake hunger.')}</p>
          </div>
        </Card>
      )}

      {hint && (
        <Card className="relative border-accent/40 bg-accent/5 space-y-1.5">
          <button onClick={dismissHint} aria-label={t('Dismiss')} className="absolute right-2 top-2 grid place-items-center w-9 h-9 text-muted"><X size={15} /></button>
          <p className="text-sm font-bold">{t('How your food diary works')}</p>
          <ol className="text-xs text-muted space-y-1 list-decimal pl-4 pr-6">
            <li>{t('Tap + Add food under the meal you are eating.')}</li>
            <li>{t('Search it (English or Slovak), pick it from Recent, or scan a photo or barcode.')}</li>
            <li>{t('Choose how much: 2 eggs, 1 slice, 150 g. The numbers above update straight away.')}</li>
          </ol>
          <p className="text-[11px] text-muted">{t('Tap any food later to change the amount or move it.')}</p>
        </Card>
      )}

      {MEALS.map((m) => (
        <MealSection
          key={m}
          meal={m}
          entries={meals[m]}
          hasYesterday={yesterday[m].length > 0}
          onAdd={() => setAdding(m)}
          onOpen={setEditing}
          onCopyYesterday={() => {
            addEntries(copyEntries(yesterday[m], day, m));
            haptic('success');
            toast(t('Copied yesterday’s {meal}', { meal: mealLabel(m).toLowerCase() }), 'success');
          }}
          onSaveMeal={() => {
            const tot = sumMacros(meals[m]);
            const name = meals[m].length === 1 ? meals[m][0].name : meals[m].map((e) => e.name).slice(0, 3).join(' + ');
            saveMeal({ name: name.slice(0, 80), ...tot });
            toast(t('Saved to My foods: log the whole meal in one tap next time'), 'success');
          }}
          onClear={async () => {
            if (!(await askConfirm({ title: t('Clear {meal}?', { meal: mealLabel(m) }), body: t('Removes {n} foods from this meal.', { n: meals[m].length }), confirmLabel: t('Clear'), tone: 'danger' }))) return;
            meals[m].forEach((e) => removeEntry(e.id));
            haptic('warning');
          }}
        />
      ))}

      <Card className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold">💧 {t('Water')}</p>
          <span className="font-mono text-sm">{(waterMl / 1000).toFixed(2)} / {(WATER_GOAL_ML / 1000).toFixed(1)} L</span>
        </div>
        <div className="h-2 rounded-full bg-surface-2 overflow-hidden"><div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, (waterMl / WATER_GOAL_ML) * 100)}%`, background: 'rgb(var(--water))' }} /></div>
        <div className="flex gap-2">
          <Button variant="ghost" className="flex-1 justify-center py-2.5" onClick={() => water250(250)}>+250 ml</Button>
          <Button variant="ghost" className="flex-1 justify-center py-2.5" onClick={() => water250(500)}>+500 ml</Button>
          <Button variant="ghost" className="justify-center py-2.5 px-5" aria-label={t('Remove 250 ml')} onClick={() => addWater(-250, day)}>−</Button>
        </div>
      </Card>

      <AddFoodSheet
        open={adding !== null}
        onClose={() => setAdding(null)}
        meal={adding ?? 'snack'}
        scan={{
          onPhoto: () => scanRef.current?.photo(adding ?? 'snack', day),
          onBarcode: () => scanRef.current?.barcode(adding ?? 'snack', day),
          onDescribe: (text) => scanRef.current?.describe(text, adding ?? 'snack', day),
        }}
        onPick={(food, r) => {
          addEntry({
            name: food.name,
            ...r.macros,
            meal: r.meal,
            date: stampFor(day),
            source: food.kind === 'recipe' || food.kind === 'myrecipe' ? 'recipe' : 'search',
            portion: r.label,
            grams: food.per100 ? r.grams : undefined,
            per100: food.per100,
          });
          haptic('success');
          toast(t('{name} · {kcal} kcal added to {meal}', { name: food.name, kcal: Math.round(r.macros.calories), meal: mealLabel(r.meal).toLowerCase() }), 'success');
        }}
      />
      <EntrySheet entry={editing} onClose={() => setEditing(null)} />
      <ScanFlow ref={scanRef} />
    </div>
  );
}
