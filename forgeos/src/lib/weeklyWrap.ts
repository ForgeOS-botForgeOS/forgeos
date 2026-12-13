import type { FoodEntry, MacroTargets, MuscleGroup, PR, WeighIn, Workout } from '../types';
import { exerciseById } from '../data/exercises';
import { e1rm } from './fitness';
import { localDateKey } from './dateKey';
import { paletteFromHues, type WrapPalette } from './wrapPalettes';

// The Weekly Wrap: one page that tells a coach exactly what happened this week.
// Every lift is compared with the last time it was done BEFORE this week (not
// with a generic average), so "up" and "down" mean the same thing a coach
// means by progress and regress. Pure: the page, the image and the text all
// come from this one model.

export type Trend = 'up' | 'down' | 'same' | 'new';

/** Within ±2% of last time counts as holding steady: one rep at a high weight moves e1RM ~3%. */
export const STEADY_PCT = 2;

export interface ExerciseProgress {
  exerciseId: string;
  name: string;
  muscle: MuscleGroup | null;
  sets: number;
  /** Best set of the week: heaviest e1RM (or most reps for bodyweight work). */
  best: { weightKg: number; reps: number };
  /** e1RM in kg; for bodyweight work (no load) the best reps instead. */
  score: number;
  bodyweight: boolean;
  volumeKg: number;
  prev: { weightKg: number; reps: number; score: number; dateISO: string } | null;
  deltaPct: number | null;
  trend: Trend;
  pr: boolean;
}

export interface WeekSession {
  id: string;
  name: string;
  dateISO: string;
  durationMin: number;
  volumeKg: number;
  sets: number;
  cardio: { machine: string; distanceKm: number; durationMin: number } | null;
}

export interface WeekTotals {
  sessions: number;
  trainingDays: number;
  volumeKg: number;
  sets: number;
  reps: number;
  durationMin: number;
  cardioKm: number;
  cardioMin: number;
}

export type Insight =
  | { kind: 'liftUp'; name: string; pct: number }
  | { kind: 'liftDown'; name: string; pct: number }
  | { kind: 'prs'; n: number }
  | { kind: 'volumeUp'; pct: number }
  | { kind: 'volumeDown'; pct: number }
  | { kind: 'goalHit'; days: number; goal: number }
  | { kind: 'goalMissed'; days: number; goal: number }
  | { kind: 'proteinLow'; avg: number; target: number }
  | { kind: 'proteinOk'; avg: number; target: number }
  | { kind: 'muscleDropped'; muscle: string }
  | { kind: 'firstWeek' };

export interface WeeklyWrap {
  weekStartKey: string; // yyyy-mm-dd (local Monday)
  weekEndKey: string; // yyyy-mm-dd (local Sunday)
  inProgress: boolean; // the week has not ended yet
  sessions: WeekSession[];
  totals: WeekTotals;
  prevTotals: WeekTotals | null;
  volumeDeltaPct: number | null;
  setsDeltaPct: number | null;
  exercises: ExerciseProgress[];
  counts: { up: number; down: number; same: number; new: number };
  muscles: { muscle: MuscleGroup; sets: number; prevSets: number }[];
  prs: { name: string; weightKg: number; reps: number }[];
  bodyweight: { startKg: number; endKg: number; deltaKg: number } | null;
  nutrition: { daysLogged: number; avgKcal: number; avgProteinG: number; targetKcal: number; targetProteinG: number } | null;
  goal: number;
  verdict: 'progress' | 'steady' | 'regress' | 'start';
  wins: Insight[];
  watch: Insight[];
  palette: WrapPalette;
}

export interface WeeklyWrapInput {
  history: Workout[];
  prs: PR[];
  /** Any day inside the week to wrap. */
  day: Date;
  now?: Date;
  weeklyGoal?: number;
  weighIns?: WeighIn[];
  food?: FoodEntry[];
  macros?: MacroTargets | null;
}

const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export function mondayOf(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return addDays(x, -((x.getDay() + 6) % 7));
}

const pct = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null);
const doneSets = (w: Workout) => w.exercises.flatMap((e) => e.sets.filter((s) => s.completed).map((s) => ({ e, s })));
const volumeOf = (w: Workout) => w.totalVolumeKg ?? doneSets(w).reduce((a, { s }) => a + s.weightKg * s.reps, 0);

function totalsOf(ws: Workout[]): WeekTotals {
  const days = new Set(ws.map((w) => localDateKey(new Date(w.date))));
  let sets = 0;
  let reps = 0;
  for (const w of ws) for (const { s } of doneSets(w)) { sets += 1; reps += s.reps; }
  return {
    sessions: ws.length,
    trainingDays: days.size,
    volumeKg: Math.round(ws.reduce((a, w) => a + (w.cardio ? 0 : volumeOf(w)), 0)),
    sets,
    reps,
    durationMin: Math.round(ws.reduce((a, w) => a + (w.durationSec ?? 0) / 60, 0)),
    cardioKm: Math.round(ws.reduce((a, w) => a + (w.cardio?.distanceKm ?? 0), 0) * 10) / 10,
    cardioMin: Math.round(ws.reduce((a, w) => a + (w.cardio?.durationMin ?? 0), 0)),
  };
}

/** The best set of one exercise in one workout, scored by e1RM (or reps without load). */
export function bestSetOf(sets: { weightKg: number; reps: number }[]): { weightKg: number; reps: number; score: number; bodyweight: boolean } | null {
  const real = sets.filter((s) => s.reps > 0);
  if (real.length === 0) return null;
  const loaded = real.filter((s) => s.weightKg > 0);
  if (loaded.length === 0) {
    const top = real.reduce((a, b) => (b.reps > a.reps ? b : a));
    return { weightKg: 0, reps: top.reps, score: top.reps, bodyweight: true };
  }
  let best = loaded[0];
  let score = e1rm(best.weightKg, best.reps);
  for (const s of loaded.slice(1)) {
    const sc = e1rm(s.weightKg, s.reps);
    if (sc > score || (sc === score && s.weightKg > best.weightKg)) { best = s; score = sc; }
  }
  return { weightKg: best.weightKg, reps: best.reps, score, bodyweight: false };
}

export function trendOf(deltaPct: number | null): Trend {
  if (deltaPct === null) return 'new';
  if (deltaPct >= STEADY_PCT) return 'up';
  if (deltaPct <= -STEADY_PCT) return 'down';
  return 'same';
}

function exerciseProgress(week: Workout[], before: Workout[], prs: PR[], from: number, to: number): ExerciseProgress[] {
  const order: string[] = [];
  const byId = new Map<string, { sets: { weightKg: number; reps: number }[]; volume: number }>();
  for (const w of week) {
    for (const we of w.exercises) {
      const sets = we.sets.filter((s) => s.completed && s.reps > 0);
      if (sets.length === 0) continue;
      if (!byId.has(we.exerciseId)) { byId.set(we.exerciseId, { sets: [], volume: 0 }); order.push(we.exerciseId); }
      const cur = byId.get(we.exerciseId)!;
      cur.sets.push(...sets);
      cur.volume += sets.reduce((a, s) => a + s.weightKg * s.reps, 0);
    }
  }
  const prIds = new Set(prs.filter((p) => { const t = new Date(p.date).getTime(); return t >= from && t < to; }).map((p) => p.exerciseId));
  const out: ExerciseProgress[] = [];
  for (const id of order) {
    const cur = byId.get(id)!;
    const best = bestSetOf(cur.sets);
    if (!best) continue;
    // The last session before this week that had this exercise (before is newest-first).
    let prev: ExerciseProgress['prev'] = null;
    for (const w of before) {
      const we = w.exercises.find((x) => x.exerciseId === id);
      const b = we ? bestSetOf(we.sets.filter((s) => s.completed)) : null;
      if (b && b.bodyweight === best.bodyweight) { prev = { weightKg: b.weightKg, reps: b.reps, score: b.score, dateISO: w.date }; break; }
    }
    const deltaPct = prev ? pct(best.score, prev.score) : null;
    const ex = exerciseById(id);
    out.push({
      exerciseId: id,
      name: ex?.name ?? 'Exercise',
      muscle: ex?.primary ?? null,
      sets: cur.sets.length,
      best: { weightKg: best.weightKg, reps: best.reps },
      score: best.score,
      bodyweight: best.bodyweight,
      volumeKg: Math.round(cur.volume),
      prev,
      deltaPct,
      trend: trendOf(deltaPct),
      pr: prIds.has(id),
    });
  }
  return out;
}

function muscleSets(ws: Workout[]): Map<MuscleGroup, number> {
  const m = new Map<MuscleGroup, number>();
  for (const w of ws) for (const { e } of doneSets(w)) {
    const g = exerciseById(e.exerciseId)?.primary;
    if (g) m.set(g, (m.get(g) ?? 0) + 1);
  }
  return m;
}

function bodyweightOf(weighIns: WeighIn[], from: number, to: number): WeeklyWrap['bodyweight'] {
  const sorted = [...weighIns].sort((a, b) => a.date.localeCompare(b.date));
  const inWeek = sorted.filter((w) => { const t = new Date(w.date).getTime(); return t >= from && t < to; });
  if (inWeek.length === 0) return null;
  // Start from the last weigh-in before the week when there is one: a single
  // weigh-in mid-week still says which way the scale moved.
  const prior = sorted.filter((w) => new Date(w.date).getTime() < from).pop();
  const start = prior ?? inWeek[0];
  const end = inWeek[inWeek.length - 1];
  if (start === end) return null;
  return { startKg: start.weightKg, endKg: end.weightKg, deltaKg: Math.round((end.weightKg - start.weightKg) * 10) / 10 };
}

function nutritionOf(food: FoodEntry[], macros: MacroTargets | null | undefined, from: number, to: number): WeeklyWrap['nutrition'] {
  const perDay = new Map<string, { kcal: number; p: number }>();
  for (const f of food) {
    const t = new Date(f.date).getTime();
    if (t < from || t >= to) continue;
    const k = localDateKey(new Date(f.date));
    const cur = perDay.get(k) ?? { kcal: 0, p: 0 };
    perDay.set(k, { kcal: cur.kcal + f.calories, p: cur.p + f.proteinG });
  }
  const days = [...perDay.values()];
  if (days.length === 0) return null;
  return {
    daysLogged: days.length,
    avgKcal: Math.round(days.reduce((a, d) => a + d.kcal, 0) / days.length),
    avgProteinG: Math.round(days.reduce((a, d) => a + d.p, 0) / days.length),
    targetKcal: macros?.calories ?? 0,
    targetProteinG: macros?.proteinG ?? 0,
  };
}

function insights(w: Omit<WeeklyWrap, 'verdict' | 'wins' | 'watch' | 'palette'>, hadHistory: boolean): { wins: Insight[]; watch: Insight[] } {
  const wins: Insight[] = [];
  const watch: Insight[] = [];
  if (!hadHistory) wins.push({ kind: 'firstWeek' });
  const ups = w.exercises.filter((e) => e.trend === 'up').sort((a, b) => (b.deltaPct ?? 0) - (a.deltaPct ?? 0));
  const downs = w.exercises.filter((e) => e.trend === 'down').sort((a, b) => (a.deltaPct ?? 0) - (b.deltaPct ?? 0));
  ups.slice(0, 2).forEach((e) => wins.push({ kind: 'liftUp', name: e.name, pct: e.deltaPct ?? 0 }));
  if (w.prs.length) wins.push({ kind: 'prs', n: w.prs.length });
  if (w.volumeDeltaPct !== null && w.volumeDeltaPct >= 10) wins.push({ kind: 'volumeUp', pct: w.volumeDeltaPct });
  if (!w.inProgress || w.totals.trainingDays >= w.goal) {
    if (w.totals.trainingDays >= w.goal) wins.push({ kind: 'goalHit', days: w.totals.trainingDays, goal: w.goal });
    else watch.push({ kind: 'goalMissed', days: w.totals.trainingDays, goal: w.goal });
  }
  downs.slice(0, 2).forEach((e) => watch.push({ kind: 'liftDown', name: e.name, pct: Math.abs(e.deltaPct ?? 0) }));
  if (!w.inProgress && w.volumeDeltaPct !== null && w.volumeDeltaPct <= -20) watch.push({ kind: 'volumeDown', pct: Math.abs(w.volumeDeltaPct) });
  if (w.nutrition && w.nutrition.targetProteinG > 0) {
    const ratio = w.nutrition.avgProteinG / w.nutrition.targetProteinG;
    if (ratio < 0.85) watch.push({ kind: 'proteinLow', avg: w.nutrition.avgProteinG, target: w.nutrition.targetProteinG });
    else wins.push({ kind: 'proteinOk', avg: w.nutrition.avgProteinG, target: w.nutrition.targetProteinG });
  }
  // A muscle trained hard last week and not at all this week.
  if (!w.inProgress) {
    const dropped = w.muscles.filter((m) => m.sets === 0 && m.prevSets >= 6).sort((a, b) => b.prevSets - a.prevSets)[0];
    if (dropped) watch.push({ kind: 'muscleDropped', muscle: dropped.muscle });
  }
  return { wins, watch };
}

export function buildWeeklyWrap(input: WeeklyWrapInput): WeeklyWrap | null {
  const now = input.now ?? new Date();
  const monday = mondayOf(input.day);
  const nextMonday = addDays(monday, 7);
  const prevMonday = addDays(monday, -7);
  const from = monday.getTime();
  const to = nextMonday.getTime();
  const done = input.history.filter((w) => w.completed).sort((a, b) => b.date.localeCompare(a.date));
  const inRange = (w: Workout, a: number, b: number) => { const t = new Date(w.date).getTime(); return t >= a && t < b; };
  const week = done.filter((w) => inRange(w, from, to));
  if (week.length === 0) return null;
  const prevWeek = done.filter((w) => inRange(w, prevMonday.getTime(), from));
  const before = done.filter((w) => new Date(w.date).getTime() < from);

  const totals = totalsOf(week);
  const prevTotals = prevWeek.length ? totalsOf(prevWeek) : null;
  const exercises = exerciseProgress([...week].reverse(), before, input.prs, from, to);
  const counts = { up: 0, down: 0, same: 0, new: 0 };
  for (const e of exercises) counts[e.trend] += 1;

  const now1 = muscleSets(week);
  const was = muscleSets(prevWeek);
  const muscles = [...new Set([...now1.keys(), ...was.keys()])]
    .map((muscle) => ({ muscle, sets: now1.get(muscle) ?? 0, prevSets: was.get(muscle) ?? 0 }))
    .sort((a, b) => b.sets - a.sets || b.prevSets - a.prevSets);

  const prs = input.prs
    .filter((p) => { const t = new Date(p.date).getTime(); return t >= from && t < to; })
    .map((p) => ({ name: p.exerciseName, weightKg: p.weightKg, reps: p.reps }));

  const base = {
    weekStartKey: localDateKey(monday),
    weekEndKey: localDateKey(addDays(monday, 6)),
    inProgress: now.getTime() < to,
    sessions: [...week].reverse().map((w) => {
      const sets = doneSets(w).length;
      return {
        id: w.id,
        name: w.name,
        dateISO: w.date,
        durationMin: Math.round((w.durationSec ?? 0) / 60) || Math.round(w.cardio?.durationMin ?? 0),
        volumeKg: w.cardio ? 0 : Math.round(volumeOf(w)),
        sets,
        cardio: w.cardio ? { machine: w.cardio.machine, distanceKm: w.cardio.distanceKm, durationMin: w.cardio.durationMin } : null,
      };
    }),
    totals,
    prevTotals,
    volumeDeltaPct: prevTotals ? pct(totals.volumeKg, prevTotals.volumeKg) : null,
    setsDeltaPct: prevTotals ? pct(totals.sets, prevTotals.sets) : null,
    exercises,
    counts,
    muscles,
    prs,
    bodyweight: bodyweightOf(input.weighIns ?? [], from, to),
    nutrition: nutritionOf(input.food ?? [], input.macros, from, to),
    goal: Math.max(1, input.weeklyGoal ?? 3),
  };

  const compared = counts.up + counts.down + counts.same;
  let verdict: WeeklyWrap['verdict'] = 'steady';
  if (before.length === 0 || compared === 0) verdict = 'start';
  else if (counts.up > counts.down && counts.up >= Math.ceil(compared / 3)) verdict = 'progress';
  else if (counts.down > counts.up && counts.down >= Math.ceil(compared / 3)) verdict = 'regress';

  // Colour of the verdict: green-gold for progress, steel blue for steady,
  // ember for a regress week, violet for a first week.
  const hues: Record<WeeklyWrap['verdict'], [number, number]> = { progress: [150, 45], steady: [205, 245], regress: [10, 335], start: [270, 200] };
  const [h1, h2] = hues[verdict];
  return { ...base, verdict, ...insights(base, before.length > 0), palette: paletteFromHues(h1, h2) };
}

/** The week to open by default: this one once it has a session, otherwise last week. */
export function defaultWeekDay(history: Workout[], now: Date = new Date()): Date {
  const from = mondayOf(now).getTime();
  const hasThisWeek = history.some((w) => w.completed && new Date(w.date).getTime() >= from);
  return hasThisWeek ? now : addDays(mondayOf(now), -7);
}

export const shiftWeek = (day: Date, weeks: number): Date => addDays(mondayOf(day), weeks * 7);
