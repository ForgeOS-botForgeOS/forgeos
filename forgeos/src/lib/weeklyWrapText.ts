import type { ExerciseProgress, Insight, WeeklyWrap } from './weeklyWrap';

// Words for the Weekly Wrap, shared by the page, the image and the plain-text
// version that goes into a chat with a coach. Pure: `t` is passed in.

type T = (key: string, params?: Record<string, string | number>) => string;

export function verdictText(v: WeeklyWrap['verdict'], t: T): string {
  switch (v) {
    case 'progress': return t('Progress week');
    case 'regress': return t('Down week');
    case 'start': return t('First week');
    default: return t('Steady week');
  }
}

export function verdictLine(w: WeeklyWrap, t: T): string {
  const { up, down, same } = w.counts;
  if (w.verdict === 'start') return t('Baseline set: next week every lift gets compared with this one.');
  return t('{up} lifts up, {same} held, {down} down against last time.', { up, same, down });
}

export function weekLabel(w: WeeklyWrap, locale: string): string {
  const [ys, ms, ds] = w.weekStartKey.split('-').map(Number);
  const [ye, me, de] = w.weekEndKey.split('-').map(Number);
  const a = new Date(ys, ms - 1, ds).toLocaleDateString(locale, { day: 'numeric', month: 'short' });
  const b = new Date(ye, me - 1, de).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
  return `${a} – ${b}`;
}

export const setText = (s: { weightKg: number; reps: number }, t: T) => (s.weightKg > 0 ? `${s.weightKg} kg × ${s.reps}` : t('{n} reps', { n: s.reps }));

/** "1 set", "3 sets" (and Slovak's 2–4 form) with only `t` to hand. */
export const setsLabel = (n: number, t: T) => t(`count.sets.${n === 1 ? 'one' : n >= 2 && n <= 4 ? 'few' : 'other'}`, { n });

export const signedPct = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${Math.abs(n)}%`;

/** "▲ +10%", "▼ −6%", "= ±1%", "★ new" — the trend column, readable without colour. */
export function trendBadge(e: ExerciseProgress, t: T): string {
  if (e.trend === 'new' || e.deltaPct === null) return `★ ${t('new')}`;
  const arrow = e.trend === 'up' ? '▲' : e.trend === 'down' ? '▼' : '=';
  return `${arrow} ${signedPct(e.deltaPct)}`;
}

export function insightText(i: Insight, t: T): string {
  switch (i.kind) {
    case 'liftUp': return t('{name} up {n}% on last time', { name: i.name, n: i.pct });
    case 'liftDown': return t('{name} down {n}% on last time', { name: i.name, n: i.pct });
    case 'prs': return i.n === 1 ? t('A new personal record') : t('{n} personal records', { n: i.n });
    case 'volumeUp': return t('Volume up {n}% on last week', { n: i.pct });
    case 'volumeDown': return t('Volume down {n}% on last week', { n: i.pct });
    case 'goalHit': return t('Trained {days} of {goal} planned days', { days: i.days, goal: i.goal });
    case 'goalMissed': return t('Only {days} of {goal} planned days', { days: i.days, goal: i.goal });
    case 'proteinLow': return t('Protein averaged {avg} g of {target} g', { avg: i.avg, target: i.target });
    case 'proteinOk': return t('Protein on target: {avg} g of {target} g', { avg: i.avg, target: i.target });
    case 'muscleDropped': return t('No {muscle} work this week (last week had plenty)', { muscle: t(i.muscle) });
    case 'firstWeek': return t('First tracked week: the baseline everything is compared with');
  }
}

/** The week as plain text for WhatsApp / Messenger / e-mail — the same facts as the page. */
export function buildWeeklyText(w: WeeklyWrap, o: { t: T; locale: string; name: string }): string {
  const { t, locale } = o;
  const n = (x: number) => x.toLocaleString(locale);
  const lines: string[] = [];
  lines.push(`🏋️ ForgeOS · ${t('Weekly wrap')}: ${o.name}`);
  lines.push(`${weekLabel(w, locale)} · ${verdictText(w.verdict, t)}${w.inProgress ? ` (${t('week in progress')})` : ''}`);
  lines.push(verdictLine(w, t));
  lines.push('');
  const vol = w.volumeDeltaPct !== null ? ` (${signedPct(w.volumeDeltaPct)} ${t('vs last week')})` : '';
  lines.push(`${t('Days trained')} ${w.totals.trainingDays}/${w.goal} · ${t('Volume')} ${n(w.totals.volumeKg)} kg${vol} · ${t('Sets')} ${w.totals.sets} · ${t('Time')} ${Math.round(w.totals.durationMin)} min`);
  if (w.totals.cardioMin > 0) lines.push(`${t('Cardio')}: ${w.totals.cardioKm > 0 ? `${w.totals.cardioKm} km · ` : ''}${w.totals.cardioMin} min`);
  if (w.bodyweight) lines.push(`${t('Bodyweight')}: ${w.bodyweight.startKg} → ${w.bodyweight.endKg} kg (${w.bodyweight.deltaKg > 0 ? '+' : ''}${w.bodyweight.deltaKg})`);
  if (w.nutrition) {
    const nu = w.nutrition;
    lines.push(`${t('Food')}: ${t('avg {kcal} kcal', { kcal: n(nu.avgKcal) })}${nu.targetKcal ? ` / ${n(nu.targetKcal)}` : ''} · ${t('protein')} ${nu.avgProteinG}${nu.targetProteinG ? ` / ${nu.targetProteinG}` : ''} g (${t('{n} days logged', { n: nu.daysLogged })})`);
  }
  lines.push('');
  lines.push(`${t('LIFTS')} (${t('best set · vs last time')})`);
  for (const e of w.exercises) {
    const prev = e.prev ? ` · ${t('was')} ${setText(e.prev, t)}` : '';
    const est = !e.bodyweight ? ` (e1RM ${Math.round(e.score)})` : '';
    lines.push(`${trendBadge(e, t)}  ${e.name}${e.pr ? ' 🏆' : ''}: ${setText(e.best, t)}${est}${prev} · ${setsLabel(e.sets, t)}`);
  }
  lines.push('');
  lines.push(t('SESSIONS'));
  for (const s of w.sessions) {
    const day = new Date(s.dateISO).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
    const what = s.cardio ? `${s.cardio.machine}${s.cardio.distanceKm ? ` ${s.cardio.distanceKm} km` : ''}` : `${n(s.volumeKg)} kg · ${setsLabel(s.sets, t)}`;
    lines.push(`${day} · ${s.name} · ${s.durationMin} min · ${what}`);
  }
  if (w.wins.length) { lines.push(''); lines.push(`✅ ${t('Went well')}:`); w.wins.forEach((i) => lines.push(`• ${insightText(i, t)}`)); }
  if (w.watch.length) { lines.push(''); lines.push(`⚠️ ${t('To watch')}:`); w.watch.forEach((i) => lines.push(`• ${insightText(i, t)}`)); }
  return lines.join('\n');
}
