import { describe, expect, it } from 'vitest';
import { lastTimeFor } from './lastTime';
import type { Workout } from '../types';

let n = 0;
const w = (name: string, date: string, ids: string[], over: Partial<Workout> = {}): Workout => ({
  id: `w${++n}`, name, date, completed: true,
  exercises: ids.map((exerciseId, i) => ({ id: `e${n}-${i}`, exerciseId, sets: [{ id: `s${n}-${i}`, weightKg: 100, reps: 5, completed: true }] })),
  ...over,
});

describe('last time on this workout', () => {
  const history = [
    w('Leg Day', '2026-12-01T18:00:00', ['squat', 'lunge', 'calf']),
    w('Push Day', '2026-12-03T18:00:00', ['bench', 'ohp']),
    w('leg day ', '2026-12-05T18:00:00', ['squat', 'rdl']),
  ];

  it('offers the newest session with the same name, case and spacing ignored', () => {
    const last = lastTimeFor(history, 'Leg Day', []);
    expect(last?.dateISO).toBe('2026-12-05T18:00:00');
    expect(last?.exercises.map((e) => e.exerciseId)).toEqual(['squat', 'rdl']);
    expect(last?.exercises[0].best).toEqual({ weightKg: 100, reps: 5 });
  });

  it('leaves out exercises already in the workout', () => {
    expect(lastTimeFor(history, 'Leg Day', ['squat'])?.exercises.map((e) => e.exerciseId)).toEqual(['rdl']);
  });

  it('falls back to the last session sharing an exercise when the name is new', () => {
    const last = lastTimeFor(history, 'Quick Workout', ['ohp']);
    expect(last?.workoutName).toBe('Push Day');
    expect(last?.exercises.map((e) => e.exerciseId)).toEqual(['bench']);
  });

  it('ignores the session being edited, unfinished and cardio sessions', () => {
    const active = w('Leg Day', '2026-12-09T18:00:00', ['squat'], { completed: false });
    const cardio = w('Leg Day', '2026-12-08T18:00:00', [], { cardio: { machine: 'Bike', distanceKm: 10, durationMin: 20 } });
    expect(lastTimeFor([...history, active, cardio], 'Leg Day', [], active.id)?.dateISO).toBe('2026-12-05T18:00:00');
  });

  it('is null with nothing to go on', () => {
    expect(lastTimeFor(history, 'Brand New', [])).toBeNull();
    expect(lastTimeFor([], 'Leg Day', [])).toBeNull();
  });
});
