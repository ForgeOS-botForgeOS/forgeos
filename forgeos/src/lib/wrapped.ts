import type { PR, Workout } from '../types';
import { exerciseById } from '../data/exercises';
import { paletteFromHues, type WrapPalette } from './wrapPalettes';
import type { Recap, RecapSection } from './wrapRecap';

// Forge Wrapped — the month that was, from your own data. Pure arithmetic over
// the stores (same philosophy as coach.ts / weeklyReview.ts).

export interface WrappedStats {
  monthLabel: string; // "July 2026"
  monthKey: string; // "2026-07" — dismissal / identity key
  sessions: number;
  volumeKg: number;
  sets: number;
  durationMin: number;
  prCount: number;
  bestLift: { exerciseName: string; weightKg: number } | null;
  favoriteExercise: string | null; // most completed sets
}

/** The most recent fully completed month relative to `now`. */
export function lastCompletedMonth(now: number): { year: number; monthIndex: number } {
  const d = new Date(now);
  const monthIndex = d.getMonth() === 0 ? 11 : d.getMonth() - 1;
  const year = d.getMonth() === 0 ? d.getFullYear() - 1 : d.getFullYear();
  return { year, monthIndex };
}

/** Stats for one calendar month. Null when it had no finished workouts. */
export function buildWrapped(history: Workout[], prs: PR[], year: number, monthIndex: number, locale = 'en-GB'): WrappedStats | null {
  const inMonth = (iso: string) => {
    const d = new Date(iso);
    return d.getFullYear() === year && d.getMonth() === monthIndex;
  };
  const month = history.filter((w) => w.completed && inMonth(w.date));
  if (month.length === 0) return null;

  let volumeKg = 0;
  let sets = 0;
  let durationMin = 0;
  const setsPerExercise = new Map<string, number>();
  for (const w of month) {
    volumeKg += w.totalVolumeKg ?? 0;
    durationMin += Math.round((w.durationSec ?? 0) / 60);
    for (const we of w.exercises) {
      const done = we.sets.filter((s) => s.completed).length;
      sets += done;
      if (done > 0) setsPerExercise.set(we.exerciseId, (setsPerExercise.get(we.exerciseId) ?? 0) + done);
    }
  }

  let favoriteId: string | null = null;
  for (const [id, n] of setsPerExercise) {
    if (favoriteId === null || n > (setsPerExercise.get(favoriteId) ?? 0)) favoriteId = id;
  }

  const monthPrs = prs.filter((p) => inMonth(p.date));
  let bestLift: WrappedStats['bestLift'] = null;
  for (const p of monthPrs) {
    if (!bestLift || p.weightKg > bestLift.weightKg) bestLift = { exerciseName: p.exerciseName, weightKg: p.weightKg };
  }

  return {
    monthLabel: new Date(year, monthIndex, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' }),
    monthKey: `${year}-${String(monthIndex + 1).padStart(2, '0')}`,
    sessions: month.length,
    volumeKg: Math.round(volumeKg),
    sets,
    durationMin,
    prCount: monthPrs.length,
    bestLift,
    favoriteExercise: favoriteId ? exerciseById(favoriteId)?.name ?? null : null,
  };
}

// ---- The month as a story card ----
// Same Recap model the workout Wrap draws (lib/wrapRecap.ts), so the month gets
// the same page, the same shareable image and the same palettes.

type T = (key: string, params?: Record<string, string | number>) => string;

/** The month's own colours: a hue per calendar month, so June never looks like March. */
export function monthPalette(monthIndex: number): WrapPalette {
  const h = (monthIndex * 31 + 200) % 360;
  return paletteFromHues(h, h + 60);
}

/** Step a {year, monthIndex} by whole months (negative = back). */
export function shiftMonth(year: number, monthIndex: number, by: number): { year: number; monthIndex: number } {
  const total = year * 12 + monthIndex + by;
  return { year: Math.floor(total / 12), monthIndex: ((total % 12) + 12) % 12 };
}

export function buildMonthlyRecap(w: WrappedStats, t: T, locale: string, name: string, meta: string): Recap {
  const sections: RecapSection[] = [];
  if (w.bestLift) sections.push({ kind: 'fact', label: t('Best lift'), value: `${w.bestLift.exerciseName} · ${w.bestLift.weightKg} kg` });
  if (w.favoriteExercise) sections.push({ kind: 'fact', label: t('Most trained'), value: w.favoriteExercise });
  const perWeek = Math.round((w.sessions / 4.35) * 10) / 10;
  sections.push({ kind: 'fact', label: t('Per week'), value: t('{n} sessions', { n: perWeek }) });
  return {
    kicker: t('Monthly wrap'),
    footer: t('ww.recap.footer'),
    emoji: w.prCount > 0 ? '🏆' : '🗓️',
    title: w.monthLabel,
    line: w.prCount > 0 ? t('{n} personal records this month.', { n: w.prCount }) : t('Every session counted.'),
    name,
    meta,
    big: { value: w.volumeKg.toLocaleString(locale), unit: `kg · ${t('ww.lbl.volume')}` },
    stats: [
      { value: String(w.sessions), label: t('wrap.lblSessions') },
      { value: String(w.sets), label: t('ww.lbl.sets') },
      { value: String(Math.round((w.durationMin / 60) * 10) / 10), label: t('Hours') },
      { value: String(w.prCount), label: t('wrap.lblPRs') },
    ],
    sections,
  };
}
