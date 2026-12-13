import { describe, expect, it } from 'vitest';
import { bestSetOf, buildWeeklyWrap, defaultWeekDay, mondayOf, shiftWeek, trendOf } from './weeklyWrap';
import { buildWeeklyText } from './weeklyWrapText';
import type { FoodEntry, PR, Workout } from '../types';

let n = 0;
const session = (date: string, lifts: Record<string, [number, number][]>, over: Partial<Workout> = {}): Workout => ({
  id: `w${++n}`,
  name: 'Leg Day',
  date,
  completed: true,
  durationSec: 60 * 60,
  exercises: Object.entries(lifts).map(([exerciseId, sets], i) => ({
    id: `e${n}-${i}`,
    exerciseId,
    sets: sets.map(([kg, reps], j) => ({ id: `s${n}-${i}-${j}`, weightKg: kg, reps, completed: true })),
  })),
  ...over,
});
const SQUAT = 'pow-1';
const BENCH = 'pow-3';
// Wed 9 Dec 2026 is inside the week Mon 7 – Sun 13 Dec.
const WEEK_DAY = new Date(2026, 11, 9, 12);
const AFTER = new Date(2026, 11, 20, 12); // the week is over

describe('weekly wrap basics', () => {
  it('finds the local Monday of any day and steps whole weeks', () => {
    expect(mondayOf(new Date(2026, 11, 13, 23)).getDate()).toBe(7); // Sunday night → that week
    expect(mondayOf(new Date(2026, 11, 7, 0, 5)).getDate()).toBe(7);
    expect(shiftWeek(WEEK_DAY, -1).getDate()).toBe(30);
  });

  it('scores the best set by e1RM, and bodyweight work by reps', () => {
    expect(bestSetOf([{ weightKg: 100, reps: 5 }, { weightKg: 110, reps: 1 }, { weightKg: 90, reps: 10 }])).toMatchObject({ weightKg: 90, reps: 10, bodyweight: false });
    expect(bestSetOf([{ weightKg: 0, reps: 12 }, { weightKg: 0, reps: 15 }])).toEqual({ weightKg: 0, reps: 15, score: 15, bodyweight: true });
    expect(bestSetOf([])).toBeNull();
  });

  it('treats ±2% as steady', () => {
    expect(trendOf(null)).toBe('new');
    expect(trendOf(1)).toBe('same');
    expect(trendOf(-1)).toBe('same');
    expect(trendOf(2)).toBe('up');
    expect(trendOf(-5)).toBe('down');
  });

  it('is null for a week without a finished session', () => {
    expect(buildWeeklyWrap({ history: [session('2026-11-02T18:00:00', { [SQUAT]: [[100, 5]] })], prs: [], day: WEEK_DAY })).toBeNull();
  });
});

describe('progress and regress against the last time', () => {
  const history = [
    session('2026-11-25T18:00:00', { [SQUAT]: [[100, 5]], [BENCH]: [[80, 5]] }), // older
    session('2026-12-02T18:00:00', { [SQUAT]: [[100, 5]], [BENCH]: [[80, 5]] }), // last week
    session('2026-12-08T18:00:00', { [SQUAT]: [[110, 5], [100, 5]], [BENCH]: [[75, 5]] }), // this week
    session('2026-12-10T18:00:00', { 'pow-2': [[140, 3]] }),
  ];
  const wrap = buildWeeklyWrap({ history, prs: [], day: WEEK_DAY, now: AFTER, weeklyGoal: 3 })!;

  it('compares each lift with the last session before this week', () => {
    const squat = wrap.exercises.find((e) => e.exerciseId === SQUAT)!;
    expect(squat.best).toEqual({ weightKg: 110, reps: 5 });
    expect(squat.prev?.weightKg).toBe(100);
    expect(squat.prev?.dateISO).toBe('2026-12-02T18:00:00');
    expect(squat.trend).toBe('up');
    expect(squat.deltaPct).toBe(10);
    expect(squat.sets).toBe(2);
    const bench = wrap.exercises.find((e) => e.exerciseId === BENCH)!;
    expect(bench.trend).toBe('down');
    expect(wrap.exercises.find((e) => e.exerciseId === 'pow-2')!.trend).toBe('new');
    expect(wrap.counts).toEqual({ up: 1, down: 1, same: 0, new: 1 });
  });

  it('lists sessions oldest first with totals and the change against last week', () => {
    expect(wrap.sessions.map((s) => s.dateISO)).toEqual(['2026-12-08T18:00:00', '2026-12-10T18:00:00']);
    expect(wrap.totals.sessions).toBe(2);
    expect(wrap.totals.trainingDays).toBe(2);
    expect(wrap.totals.volumeKg).toBe(110 * 5 + 100 * 5 + 75 * 5 + 140 * 3);
    expect(wrap.prevTotals?.volumeKg).toBe(900);
    expect(wrap.volumeDeltaPct).toBe(Math.round(((1845 - 900) / 900) * 100));
  });

  it('says what went well and what to watch', () => {
    expect(wrap.wins).toContainEqual({ kind: 'liftUp', name: wrap.exercises[0].name, pct: 10 });
    expect(wrap.watch.some((w) => w.kind === 'liftDown')).toBe(true);
    // 2 of 3 days once the week is over
    expect(wrap.watch).toContainEqual({ kind: 'goalMissed', days: 2, goal: 3 });
  });

  it('does not call the goal missed while the week is still running', () => {
    const live = buildWeeklyWrap({ history, prs: [], day: WEEK_DAY, now: new Date(2026, 11, 11), weeklyGoal: 3 })!;
    expect(live.inProgress).toBe(true);
    expect(live.watch.some((w) => w.kind === 'goalMissed')).toBe(false);
  });

  it('calls a first-ever week a start, not a regress', () => {
    const first = buildWeeklyWrap({ history: [session('2026-12-08T18:00:00', { [SQUAT]: [[60, 5]] })], prs: [], day: WEEK_DAY, now: AFTER })!;
    expect(first.verdict).toBe('start');
    expect(first.wins[0]).toEqual({ kind: 'firstWeek' });
  });

  it('calls a week of mostly heavier lifts progress and lighter ones regress', () => {
    const up = buildWeeklyWrap({
      history: [session('2026-12-01T18:00:00', { [SQUAT]: [[100, 5]], [BENCH]: [[80, 5]] }), session('2026-12-08T18:00:00', { [SQUAT]: [[105, 5]], [BENCH]: [[85, 5]] })],
      prs: [], day: WEEK_DAY, now: AFTER,
    })!;
    expect(up.verdict).toBe('progress');
    const down = buildWeeklyWrap({
      history: [session('2026-12-01T18:00:00', { [SQUAT]: [[100, 5]], [BENCH]: [[80, 5]] }), session('2026-12-08T18:00:00', { [SQUAT]: [[90, 5]], [BENCH]: [[70, 5]] })],
      prs: [], day: WEEK_DAY, now: AFTER,
    })!;
    expect(down.verdict).toBe('regress');
  });
});

describe('the rest of the week', () => {
  it('reports PRs, muscles against last week, bodyweight and nutrition', () => {
    const history = [
      session('2026-12-01T18:00:00', { [BENCH]: [[80, 5], [80, 5], [80, 5], [80, 5], [80, 5], [80, 5]] }),
      session('2026-12-08T18:00:00', { [SQUAT]: [[100, 5]] }),
    ];
    const prs: PR[] = [{ id: 'p', exerciseId: SQUAT, exerciseName: 'Back Squat', weightKg: 100, reps: 5, e1rm: 115, date: '2026-12-08T18:30:00' }];
    const food: FoodEntry[] = [
      { id: 'f1', name: 'a', calories: 2000, proteinG: 100, carbsG: 0, fatG: 0, sugarG: 0, date: '2026-12-08T09:00:00', source: 'manual' },
      { id: 'f2', name: 'b', calories: 2400, proteinG: 120, carbsG: 0, fatG: 0, sugarG: 0, date: '2026-12-09T09:00:00', source: 'manual' },
    ];
    const wrap = buildWeeklyWrap({
      history, prs, day: WEEK_DAY, now: AFTER, weeklyGoal: 1, food,
      macros: { calories: 2500, proteinG: 160, carbsG: 250, fatG: 70 },
      weighIns: [{ date: '2026-12-05', weightKg: 80 }, { date: '2026-12-12', weightKg: 80.6 }],
    })!;
    expect(wrap.prs).toEqual([{ name: 'Back Squat', weightKg: 100, reps: 5 }]);
    expect(wrap.exercises[0].pr).toBe(true);
    expect(wrap.muscles.find((m) => m.muscle === 'Chest')).toEqual({ muscle: 'Chest', sets: 0, prevSets: 6 });
    expect(wrap.watch).toContainEqual({ kind: 'muscleDropped', muscle: 'Chest' });
    expect(wrap.bodyweight).toEqual({ startKg: 80, endKg: 80.6, deltaKg: 0.6 });
    expect(wrap.nutrition).toEqual({ daysLogged: 2, avgKcal: 2200, avgProteinG: 110, targetKcal: 2500, targetProteinG: 160 });
    expect(wrap.watch).toContainEqual({ kind: 'proteinLow', avg: 110, target: 160 });
    expect(wrap.wins).toContainEqual({ kind: 'goalHit', days: 1, goal: 1 });
  });

  it('opens this week once it has a session, otherwise last week', () => {
    const now = new Date(2026, 11, 9, 12);
    expect(mondayOf(defaultWeekDay([], now)).getDate()).toBe(30);
    expect(mondayOf(defaultWeekDay([session('2026-12-08T18:00:00', { [SQUAT]: [[60, 5]] })], now)).getDate()).toBe(7);
  });

  it('writes a plain-text summary a coach can read in any chat', () => {
    const history = [
      session('2026-12-01T18:00:00', { [SQUAT]: [[100, 5]] }),
      session('2026-12-08T18:00:00', { [SQUAT]: [[110, 5]] }),
    ];
    const wrap = buildWeeklyWrap({ history, prs: [], day: WEEK_DAY, now: AFTER })!;
    const t = (k: string, p?: Record<string, string | number>) => Object.entries(p ?? {}).reduce((s, [a, b]) => s.replace(`{${a}}`, String(b)), k);
    const text = buildWeeklyText(wrap, { t, locale: 'en-GB', name: 'Peter' });
    expect(text).toContain('Peter');
    expect(text).toContain('Back Squat');
    expect(text).toContain('110 kg × 5');
    expect(text).toContain('▲ +10%');
    expect(text).toContain('100 kg × 5');
  });
});
