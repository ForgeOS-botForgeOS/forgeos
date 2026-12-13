import { ChevronLeft, ChevronRight, Flame } from 'lucide-react';
import type { MealKey, MacroTargets } from '../../types';
import type { DayState, Macros } from '../../lib/nutrition/diary';
import { remainingOf, shiftDay } from '../../lib/nutrition/diary';
import { useLocale, useT } from '../../lib/i18n';
import { Card } from '../ui';

// The top of the food diary: which day you are on (with the week around it)
// and "Goal − Food = Remaining" — the one sum every good food app leads with.

export const MEAL_EMOJI: Record<MealKey, string> = { breakfast: '🍳', lunch: '🥗', dinner: '🍲', snack: '🍎' };

export function useMealLabel() {
  const t = useT();
  return (m: MealKey) => ({ breakfast: t('Breakfast'), lunch: t('Lunch'), dinner: t('Dinner'), snack: t('Snacks') })[m];
}

const DOT: Record<DayState, string> = {
  empty: 'bg-line',
  under: 'bg-warn',
  on: 'bg-success',
  over: 'bg-danger',
};

const keyDate = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };

export function DayHeader({ dayKey, todayKey, strip, streak, onDay }: {
  dayKey: string;
  todayKey: string;
  strip: { key: string; kcal: number; state: DayState }[];
  streak: number;
  onDay: (key: string) => void;
}) {
  const t = useT();
  const locale = useLocale();
  const title = dayKey === todayKey
    ? t('Today')
    : dayKey === shiftDay(todayKey, -1)
      ? t('Yesterday')
      : keyDate(dayKey).toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'short' });
  return (
    <div className="space-y-2" data-noswipe>
      <div className="flex items-center justify-between">
        <button onClick={() => onDay(shiftDay(dayKey, -1))} aria-label={t('Previous day')} className="grid place-items-center w-10 h-10 rounded-full bg-surface-2"><ChevronLeft size={18} /></button>
        <div className="text-center">
          <p className="text-base font-bold leading-tight">{title}</p>
          {streak > 1 && <p className="text-[11px] text-accent flex items-center justify-center gap-1"><Flame size={11} /> {t('{n}-day logging streak', { n: streak })}</p>}
        </div>
        <button onClick={() => onDay(shiftDay(dayKey, 1))} disabled={dayKey >= todayKey} aria-label={t('Next day')} className="grid place-items-center w-10 h-10 rounded-full bg-surface-2 disabled:opacity-30"><ChevronRight size={18} /></button>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {strip.map((s) => {
          const dd = keyDate(s.key);
          const sel = s.key === dayKey;
          return (
            <button
              key={s.key}
              disabled={s.key > todayKey}
              onClick={() => onDay(s.key)}
              aria-label={dd.toLocaleDateString(locale, { weekday: 'long', day: 'numeric' })}
              aria-pressed={sel}
              className={`rounded-xl py-1.5 flex flex-col items-center gap-1 transition ${sel ? 'bg-accent/15 ring-1 ring-accent' : 'bg-surface'} disabled:opacity-30`}
            >
              <span className="text-[10px] text-muted uppercase">{dd.toLocaleDateString(locale, { weekday: 'narrow' })}</span>
              <span className={`text-xs font-bold ${s.key === todayKey ? 'text-accent' : ''}`}>{dd.getDate()}</span>
              <span className={`w-1.5 h-1.5 rounded-full ${DOT[s.state]}`} aria-hidden="true" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DaySummary({ eaten, target, onTargets }: { eaten: Macros; target: MacroTargets; onTargets: () => void }) {
  const t = useT();
  const left = remainingOf(eaten, target);
  const over = left.calories < 0;
  const pct = target.calories > 0 ? Math.min(1, eaten.calories / target.calories) : 0;
  const R = 44;
  const C = 2 * Math.PI * R;
  const bars = [
    { key: 'p', label: t('Protein'), v: eaten.proteinG, max: target.proteinG, left: left.proteinG, color: 'rgb(var(--accent-2))' },
    { key: 'c', label: t('Carbs'), v: eaten.carbsG, max: target.carbsG, left: left.carbsG, color: 'rgb(var(--success))' },
    { key: 'f', label: t('Fat'), v: eaten.fatG, max: target.fatG, left: left.fatG, color: 'rgb(var(--warn))' },
  ];
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-4">
        <div className="relative w-[104px] h-[104px] shrink-0">
          <svg viewBox="0 0 104 104" className="w-full h-full -rotate-90" aria-hidden="true">
            <circle cx="52" cy="52" r={R} fill="none" stroke="rgb(var(--surface-2))" strokeWidth="10" />
            <circle cx="52" cy="52" r={R} fill="none" stroke={over ? 'rgb(var(--danger))' : 'rgb(var(--accent))'} strokeWidth="10" strokeLinecap="round"
              strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: 'stroke-dashoffset .6s cubic-bezier(.16,1,.3,1)' }} />
          </svg>
          <div className="absolute inset-0 grid place-items-center text-center">
            <div>
              <p className={`font-mono font-black text-xl leading-none ${over ? 'text-danger' : ''}`}>{Math.abs(left.calories).toLocaleString()}</p>
              <p className="text-[10px] text-muted mt-0.5">{over ? t('kcal over') : t('kcal left')}</p>
            </div>
          </div>
        </div>
        <div className="flex-1 min-w-0 space-y-1.5">
          <div className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-xs items-baseline">
            <span className="text-muted">{t('Goal')}</span><span className="font-mono font-bold text-right">{target.calories.toLocaleString()}</span>
            <span className="text-muted">− {t('Food')}</span><span className="font-mono font-bold text-right">{Math.round(eaten.calories).toLocaleString()}</span>
            <span className="text-muted border-t border-line pt-0.5">= {over ? t('Over') : t('Remaining')}</span>
            <span className={`font-mono font-black text-right border-t border-line pt-0.5 ${over ? 'text-danger' : 'text-accent'}`}>{left.calories.toLocaleString()}</span>
          </div>
          <button onClick={onTargets} className="text-[11px] text-accent font-semibold">{t('Targets & guide →')}</button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {bars.map((b) => (
          <div key={b.key} className="min-w-0">
            <p className="text-xs text-muted">{b.label}</p>
            <p className="font-mono text-sm font-bold">{Math.round(b.v)}<span className="text-muted font-normal"> / {b.max} g</span></p>
            <div className="mt-1 h-1.5 rounded-full bg-surface-2 overflow-hidden">
              <div className="h-full rounded-full transition-all" style={{ width: `${Math.min(100, b.max > 0 ? (b.v / b.max) * 100 : 0)}%`, background: b.color }} />
            </div>
            <p className={`mt-0.5 text-[10px] font-semibold ${b.left < 0 ? 'text-danger' : 'text-muted'}`}>{b.left < 0 ? t('{n} g over', { n: -b.left }) : t('{n} g left', { n: b.left })}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}
