import type { ReactNode } from 'react';
import { useT, useLocale } from '../../lib/i18n';
import type { ExerciseProgress, Trend, WeeklyWrap } from '../../lib/weeklyWrap';
import { insightText, setsLabel, setText, signedPct, trendBadge, verdictLine, verdictText, weekLabel } from '../../lib/weeklyWrapText';

// The Weekly Wrap as one page: what a coach needs to see at a glance, top to
// bottom — the verdict, the numbers against last week, every lift against the
// last time it was done, then sessions, muscles, body, food and the notes.
// lib/weeklyWrapCard.ts draws the same model as the image that gets sent.

export const TREND_STYLE: Record<Trend, string> = {
  up: 'bg-emerald-300 text-emerald-950',
  down: 'bg-rose-300 text-rose-950',
  same: 'bg-white/25 text-white',
  new: 'bg-amber-200 text-amber-950',
};

function Label({ children }: { children: ReactNode }) {
  return <p className="text-[10px] font-extrabold uppercase tracking-[0.22em] text-white/70">{children}</p>;
}

function Tile({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`rounded-2xl bg-white/[0.13] p-3 ${className}`}>{children}</div>;
}

function Delta({ pct }: { pct: number | null }) {
  if (pct === null) return null;
  const tone = pct > 0 ? 'text-emerald-200' : pct < 0 ? 'text-rose-200' : 'text-white/70';
  return <span className={`text-[10px] font-bold ${tone}`}>{signedPct(pct)}</span>;
}

export function WeeklyWrapPage({ wrap, name }: { wrap: WeeklyWrap; name: string }) {
  const t = useT();
  const locale = useLocale();
  const n = (x: number) => x.toLocaleString(locale);
  const hours = Math.floor(wrap.totals.durationMin / 60);
  const mins = wrap.totals.durationMin % 60;
  const maxMuscle = Math.max(1, ...wrap.muscles.map((m) => Math.max(m.sets, m.prevSets)));

  return (
    <div className="space-y-3">
      <header className="text-center space-y-1 pt-1">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.3em] text-white/70">{t('ForgeOS ·')} {t('Weekly wrap')}</p>
        <h2 className="text-2xl font-black leading-tight">{name}</h2>
        <p className="text-xs font-semibold text-white/80">{weekLabel(wrap, locale)}{wrap.inProgress ? ` · ${t('week in progress')}` : ''}</p>
        <div className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 mt-1 text-black">
          <span className="text-sm font-black uppercase tracking-wide">{verdictText(wrap.verdict, t)}</span>
          <span aria-hidden="true">{wrap.verdict === 'progress' ? '📈' : wrap.verdict === 'regress' ? '📉' : wrap.verdict === 'start' ? '🌱' : '➡️'}</span>
        </div>
        <p className="text-xs text-white/85">{verdictLine(wrap, t)}</p>
      </header>

      <div className="grid grid-cols-4 gap-1.5">
        <Tile className="text-center px-1"><p className="text-lg font-black font-mono leading-tight">{wrap.totals.trainingDays}<span className="text-white/60 text-sm">/{wrap.goal}</span></p><p className="text-[9px] font-bold uppercase tracking-wide text-white/70">{t('Days')}</p></Tile>
        <Tile className="text-center px-1"><p className="text-lg font-black font-mono leading-tight">{wrap.totals.volumeKg >= 10000 ? `${Math.round(wrap.totals.volumeKg / 100) / 10}k` : n(wrap.totals.volumeKg)}</p><p className="text-[9px] font-bold uppercase tracking-wide text-white/70">{t('kg volume')}</p><Delta pct={wrap.volumeDeltaPct} /></Tile>
        <Tile className="text-center px-1"><p className="text-lg font-black font-mono leading-tight">{wrap.totals.sets}</p><p className="text-[9px] font-bold uppercase tracking-wide text-white/70">{t('Sets')}</p><Delta pct={wrap.setsDeltaPct} /></Tile>
        <Tile className="text-center px-1"><p className="text-lg font-black font-mono leading-tight">{hours > 0 ? `${hours}h${String(mins).padStart(2, '0')}` : `${mins}m`}</p><p className="text-[9px] font-bold uppercase tracking-wide text-white/70">{t('Time')}</p></Tile>
      </div>

      {wrap.exercises.length > 0 && (
        <Tile>
          <div className="flex items-baseline justify-between gap-2">
            <Label>{t('Lifts vs last time')}</Label>
            <span className="text-[9px] text-white/60">{t('best set of the week')}</span>
          </div>
          <ul className="mt-2 divide-y divide-white/10">
            {wrap.exercises.map((e) => <LiftRow key={e.exerciseId} e={e} />)}
          </ul>
        </Tile>
      )}

      <Tile>
        <Label>{t('Sessions')}</Label>
        <ul className="mt-1.5 space-y-1">
          {wrap.sessions.map((s) => (
            <li key={s.id} className="flex items-baseline justify-between gap-2 text-xs">
              <span className="min-w-0 truncate"><b className="font-mono">{new Date(s.dateISO).toLocaleDateString(locale, { weekday: 'short', day: 'numeric' })}</b> · {s.name}</span>
              <span className="shrink-0 font-mono text-white/85">{s.cardio ? `${s.cardio.distanceKm ? `${s.cardio.distanceKm} km · ` : ''}${s.durationMin}m` : `${n(s.volumeKg)} kg · ${s.durationMin}m`}</span>
            </li>
          ))}
        </ul>
      </Tile>

      {wrap.muscles.length > 0 && (
        <Tile>
          <div className="flex items-baseline justify-between">
            <Label>{t('Sets per muscle')}</Label>
            <span className="text-[9px] text-white/60">{t('▮ this week · ▯ last week')}</span>
          </div>
          <ul className="mt-2 space-y-1.5">
            {wrap.muscles.slice(0, 8).map((m) => (
              <li key={m.muscle} className="grid grid-cols-[5.5rem_1fr_2.75rem] items-center gap-2 text-[11px] font-bold">
                <span className="truncate">{t(m.muscle)}</span>
                <span className="relative h-2.5 rounded-full bg-white/10">
                  <span className="absolute inset-y-0 left-0 rounded-full border border-white/50" style={{ width: `${(m.prevSets / maxMuscle) * 100}%` }} />
                  <span className="absolute inset-y-0 left-0 rounded-full bg-white" style={{ width: `${(m.sets / maxMuscle) * 100}%` }} />
                </span>
                <span className="text-right font-mono">{m.sets}<span className="text-white/55">/{m.prevSets}</span></span>
              </li>
            ))}
          </ul>
        </Tile>
      )}

      {(wrap.bodyweight || wrap.nutrition || wrap.prs.length > 0) && (
        <div className="grid grid-cols-2 gap-2">
          {wrap.bodyweight && (
            <Tile>
              <Label>{t('Bodyweight')}</Label>
              <p className="mt-1 text-lg font-black font-mono leading-tight">{wrap.bodyweight.endKg} kg</p>
              <p className="text-[10px] text-white/75">{wrap.bodyweight.deltaKg > 0 ? '+' : ''}{wrap.bodyweight.deltaKg} kg · {t('from')} {wrap.bodyweight.startKg}</p>
            </Tile>
          )}
          {wrap.nutrition && (
            <Tile>
              <Label>{t('Food (avg/day)')}</Label>
              <p className="mt-1 text-lg font-black font-mono leading-tight">{n(wrap.nutrition.avgKcal)}<span className="text-xs text-white/60"> kcal</span></p>
              <p className="text-[10px] text-white/75">{t('protein')} {wrap.nutrition.avgProteinG}{wrap.nutrition.targetProteinG ? `/${wrap.nutrition.targetProteinG}` : ''} g · {t('{n} days logged', { n: wrap.nutrition.daysLogged })}</p>
            </Tile>
          )}
          {wrap.prs.length > 0 && (
            <Tile className={(wrap.bodyweight ? 1 : 0) + (wrap.nutrition ? 1 : 0) === 1 ? '' : 'col-span-2'}>
              <Label>{t('Personal records')}</Label>
              <ul className="mt-1 space-y-0.5">
                {wrap.prs.slice(0, 4).map((p, i) => <li key={`${p.name}-${i}`} className="text-xs font-bold truncate">🏆 {p.name} <span className="font-mono">{p.weightKg} kg × {p.reps}</span></li>)}
              </ul>
            </Tile>
          )}
        </div>
      )}

      {(wrap.wins.length > 0 || wrap.watch.length > 0) && (
        <div className="grid grid-cols-2 gap-2">
          <Tile className={wrap.watch.length === 0 ? 'col-span-2' : ''}>
            <Label>✅ {t('Went well')}</Label>
            <ul className="mt-1 space-y-1">{wrap.wins.map((i, k) => <li key={k} className="text-[11px] leading-snug">{insightText(i, t)}</li>)}</ul>
          </Tile>
          {wrap.watch.length > 0 && (
            <Tile className={wrap.wins.length === 0 ? 'col-span-2' : ''}>
              <Label>⚠️ {t('To watch')}</Label>
              <ul className="mt-1 space-y-1">{wrap.watch.map((i, k) => <li key={k} className="text-[11px] leading-snug">{insightText(i, t)}</li>)}</ul>
            </Tile>
          )}
        </div>
      )}
      <p className="text-center text-[10px] font-semibold text-white/60">{t('▲ heavier · ▼ lighter · = within 2% · ★ first time · based on estimated 1-rep max')}</p>
    </div>
  );
}

function LiftRow({ e }: { e: ExerciseProgress }) {
  const t = useT();
  return (
    <li className="flex items-center gap-2 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold leading-tight truncate">{e.name}{e.pr ? ' 🏆' : ''}</p>
        <p className="text-[10px] text-white/65 leading-tight truncate">
          {e.prev ? `${t('was')} ${setText(e.prev, t)}` : t('first time logged')} · {setsLabel(e.sets, t)}
        </p>
      </div>
      <span className="font-mono text-[13px] font-black shrink-0">{setText(e.best, t)}</span>
      <span className={`shrink-0 min-w-[3.6rem] text-center rounded-full px-2 py-0.5 text-[11px] font-black font-mono ${TREND_STYLE[e.trend]}`}>{trendBadge(e, t)}</span>
    </li>
  );
}
