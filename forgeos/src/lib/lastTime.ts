import type { Workout } from '../types';
import { bestSetOf } from './weeklyWrap';

// "Last time on Leg Day you did…" — the exercises of the previous session of
// the same workout, offered at the top of the exercise picker so rebuilding a
// session is a few taps. Matched by workout name first; when this workout has
// a new name, the last session that shares an exercise with it stands in.

export interface LastTimeExercise {
  exerciseId: string;
  best: { weightKg: number; reps: number } | null;
  sets: number;
}

export interface LastTime {
  workoutName: string;
  dateISO: string;
  exercises: LastTimeExercise[];
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function lastTimeFor(history: Workout[], workoutName: string, currentIds: string[], excludeId?: string): LastTime | null {
  const done = history
    .filter((w) => w.completed && !w.cardio && w.id !== excludeId && w.exercises.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date));
  const name = norm(workoutName);
  const current = new Set(currentIds);
  const match = (name && done.find((w) => norm(w.name) === name))
    || (current.size > 0 ? done.find((w) => w.exercises.some((e) => current.has(e.exerciseId))) : undefined);
  if (!match) return null;
  const seen = new Set<string>();
  const exercises: LastTimeExercise[] = [];
  for (const we of match.exercises) {
    if (seen.has(we.exerciseId) || current.has(we.exerciseId)) continue;
    seen.add(we.exerciseId);
    const sets = we.sets.filter((s) => s.completed);
    const best = bestSetOf(sets);
    exercises.push({ exerciseId: we.exerciseId, best: best ? { weightKg: best.weightKg, reps: best.reps } : null, sets: sets.length });
  }
  return { workoutName: match.name, dateISO: match.date, exercises };
}
