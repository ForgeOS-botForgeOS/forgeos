import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { CardioLog, CardioMetric, PR, Routine, SetEntry, SpotifyTrack, Workout, WorkoutExercise } from '../types';
import { e1rm, volumeOf } from '../lib/fitness';
import { markRoutineUsed, routineFromWorkout, routinesFromFavourites, suggestRoutineName } from '../lib/routines';
import { exerciseById, EXERCISES } from '../data/exercises';
import { enqueue } from '../lib/offlineQueue';
import { pushPRsRemote } from '../lib/repositories';
import { pushMyActivity } from '../lib/activitySync';
import { useGami } from './gamificationStore';
import { useSettings } from './settingsStore';

const uid = () => Math.random().toString(36).slice(2, 10);
const cleanName = (n: string) => n.replace(/\s+/g, ' ').trim().slice(0, 40);

interface WorkoutState {
  history: Workout[];
  active: Workout | null;
  prs: PR[];
  customExerciseIds: string[];
  /** Named, reusable sessions. Replaced the old starred-history favourites. */
  routines: Routine[];
  /** Save a finished session (or the live one) as a named routine. */
  saveRoutine: (workoutId: string, name: string) => Routine | null;
  /** Start a fresh session from a routine — its sets/reps/weights pre-filled. */
  startRoutine: (id: string) => boolean;
  renameRoutine: (id: string, name: string) => void;
  deleteRoutine: (id: string) => void;
  /** The name to offer in the "save as routine" box for a given workout. */
  suggestName: (workoutId: string) => string;

  startWorkout: (
    name: string,
    exerciseIds?: string[],
    opts?: { targets?: Record<string, { sets: number; reps: number; weightKg?: number }>; maxWeightKg?: number },
  ) => void;
  // Start a fresh session that mirrors a past workout — same exercises and
  // structure, prior weights/reps pre-filled but uncompleted. Pass nothing to
  // repeat the most recent strength session.
  repeatWorkout: (id?: string) => boolean;
  // Begin a live session from a shared/imported workout — exercises already
  // hydrated with fresh ids and uncompleted sets (see lib/workoutShare).
  startSharedWorkout: (name: string, exercises: WorkoutExercise[]) => void;
  addExercise: (exerciseId: string) => void;
  addCardioToActive: (exerciseId: string, durationMin: number, note: string) => void;
  removeExercise: (workoutExerciseId: string) => void;
  swapExercise: (workoutExerciseId: string, newExerciseId: string) => void;
  addSet: (workoutExerciseId: string, seed?: Partial<SetEntry>) => void;
  updateSet: (workoutExerciseId: string, setId: string, patch: Partial<SetEntry>) => void;
  removeSet: (workoutExerciseId: string, setId: string) => void;
  completeSet: (workoutExerciseId: string, setId: string) => void;
  /** Take a tick back. The set keeps its numbers and its `counted` mark. */
  reopenSet: (workoutExerciseId: string, setId: string) => void;
  /** Put a deleted set or exercise back where it was (the Undo buttons). */
  restoreSet: (workoutExerciseId: string, set: SetEntry, index: number) => void;
  restoreExercise: (workoutId: string, exercise: WorkoutExercise, index: number) => void;
  linkSuperset: (idsInOrder: string[]) => void;
  reorderExercises: (orderedIds: string[]) => void;
  // Returns the saved workout plus any exercises that set a new all-time e1RM
  // best this session, so the UI can celebrate them by name.
  finishWorkout: (track?: SpotifyTrack | null) => { workout: Workout; newPrs: PR[] } | null;
  discardWorkout: () => void;

  updateHistoryWorkout: (id: string, w: Workout) => void;
  deleteHistoryWorkout: (id: string) => void;
  addManualWorkout: (w: Workout) => void;
  // Log a cardio session (distance + time + any custom metrics) as a first-class
  // workout. Returns whether it set a new distance / duration personal best.
  logCardio: (machine: string, distanceKm: number, durationMin: number, calories?: number, metrics?: CardioMetric[]) => { distancePR: boolean; durationPR: boolean };
  // Edit an existing cardio log in place (everything is editable after the fact).
  updateCardio: (id: string, fields: CardioLog & { date?: string }) => void;

  lastSetFor: (exerciseId: string, setIndex: number) => SetEntry | undefined;
  // All sets from the most recent workout that included this exercise — what
  // "last time" actually looked like, set for set (prefers completed sets).
  lastPerformance: (exerciseId: string) => SetEntry[] | undefined;
  bestE1rm: (exerciseId: string) => number;
}

// Build a cardio workout from its log fields, keeping the derived bits (name,
// duration, the placeholder set whose reps mirror the minutes) consistent — so
// both logging and later editing produce identical, well-formed records.
function buildCardioWorkout(id: string, cardio: CardioLog, date: string): Workout {
  const { machine, distanceKm, durationMin } = cardio;
  const ex = EXERCISES.find((x) => x.category === 'Cardio' && machine.toLowerCase().includes(x.name.split(' ')[0].toLowerCase()))
    ?? EXERCISES.find((x) => x.category === 'Cardio');
  return {
    id,
    name: `${machine}${distanceKm ? ` · ${distanceKm}km` : ''}${durationMin ? ` · ${Math.round(durationMin)}min` : ''}`,
    date,
    exercises: ex ? [{ id: uid(), exerciseId: ex.id, sets: [{ id: uid(), weightKg: 0, reps: Math.round(durationMin), completed: true }] }] : [],
    durationSec: Math.round(durationMin * 60),
    completed: true,
    totalVolumeKg: 0,
    cardio,
  };
}

export function computeVolume(w: Workout): number {
  return w.exercises.reduce(
    (sum, we) => sum + we.sets.filter((s) => s.completed).reduce((a, s) => a + s.weightKg * s.reps, 0),
    0,
  );
}

function recalcVolume(w: Workout): number {
  return w.exercises.reduce(
    (sum, we) => sum + we.sets.filter((s) => s.completed).reduce((a, s) => a + volumeOf(s.weightKg, s.reps), 0),
    0,
  );
}

export const useWorkout = create<WorkoutState>()(
  persist(
    (set, get) => ({
      history: [],
      active: null,
      prs: [],
      customExerciseIds: [],
      routines: [],

      saveRoutine: (workoutId, name) => {
        const source = get().history.find((w) => w.id === workoutId) ?? (get().active?.id === workoutId ? get().active : null);
        if (!source) return null;
        const routine = routineFromWorkout(source, name, uid());
        if (routine.exerciseIds.length === 0) return null;
        set({ routines: [routine, ...get().routines] });
        return routine;
      },

      startRoutine: (id) => {
        const r = get().routines.find((x) => x.id === id);
        if (!r || r.exerciseIds.length === 0) return false;
        get().startWorkout(r.name, r.exerciseIds, { targets: r.targets });
        set({ routines: get().routines.map((x) => (x.id === id ? markRoutineUsed(x) : x)) });
        return true;
      },

      renameRoutine: (id, name) => set({
        routines: get().routines.map((r) => (r.id === id ? { ...r, name: cleanName(name) || r.name } : r)),
      }),

      deleteRoutine: (id) => set({ routines: get().routines.filter((r) => r.id !== id) }),

      suggestName: (workoutId) => {
        const w = get().history.find((x) => x.id === workoutId) ?? (get().active?.id === workoutId ? get().active : null);
        return w ? suggestRoutineName(w, (exId) => exerciseById(exId)?.name) : 'My routine';
      },

      startWorkout: (name, exerciseIds = [], opts = {}) => {
        const seedWeight = opts.maxWeightKg ? Math.min(20, opts.maxWeightKg) : 20;
        // Settings toggle: pre-fill new sets from workout history (default on).
        // When on, history beats planned targets — sets start exactly where you
        // left off last time (same weight, reps and RPE, set for set).
        const prefill = useSettings.getState().prefillWeights;
        const exercises: WorkoutExercise[] = exerciseIds.map((id) => {
          const target = opts.targets?.[id];
          const prev = prefill ? get().lastPerformance(id) : undefined;
          let sets: SetEntry[];
          if (prev?.length) {
            const setCount = Math.max(1, target?.sets ?? prev.length);
            sets = Array.from({ length: setCount }, (_, i) => {
              const p = prev[Math.min(i, prev.length - 1)];
              return { id: uid(), weightKg: p.weightKg, reps: p.reps, rpe: p.rpe ?? 7, completed: false };
            });
          } else {
            const weightKg = target?.weightKg && target.weightKg > 0 ? target.weightKg : seedWeight;
            const setCount = Math.max(1, target?.sets ?? 1);
            sets = Array.from({ length: setCount }, () => ({ id: uid(), weightKg, reps: target?.reps ?? 8, completed: false, rpe: 7 }));
          }
          return { id: uid(), exerciseId: id, sets, restPresetSec: 90 };
        });
        set({
          active: { id: uid(), name, date: new Date().toISOString(), exercises, completed: false, synced: false },
        });
        void pushMyActivity(true); // friends see "training now" while a session is live
      },

      repeatWorkout: (id) => {
        const history = get().history;
        // Most recent non-cardio session, or a specific one by id.
        const src = id ? history.find((w) => w.id === id) : history.find((w) => !w.cardio && w.exercises.length > 0);
        if (!src || src.exercises.length === 0) return false;
        const exercises: WorkoutExercise[] = src.exercises.map((we) => ({
          id: uid(),
          exerciseId: we.exerciseId,
          supersetGroup: we.supersetGroup ? `g-${uid()}` : undefined,
          restPresetSec: we.restPresetSec ?? 90,
          sets: we.sets.map((s) => ({
            id: uid(),
            weightKg: s.weightKg,
            reps: s.reps,
            rpe: s.rpe ?? 7,
            subKind: s.subKind ?? 'none',
            grip: s.grip,
            completed: false,
          })),
        }));
        set({ active: { id: uid(), name: src.name, date: new Date().toISOString(), exercises, completed: false, synced: false } });
        void pushMyActivity(true);
        return true;
      },

      startSharedWorkout: (name, exercises) => {
        if (exercises.length === 0) return;
        set({ active: { id: uid(), name, date: new Date().toISOString(), exercises, completed: false, synced: false } });
        void pushMyActivity(true); // friends see "training now" while the session is live
      },

      addExercise: (exerciseId) => {
        const a = get().active;
        if (!a) return;
        // Pre-fill from the last session that included this exercise (toggleable
        // in settings) — same sets, weights and reps as last time.
        const prev = useSettings.getState().prefillWeights ? get().lastPerformance(exerciseId) : undefined;
        const sets: SetEntry[] = prev?.length
          ? prev.map((p) => ({ id: uid(), weightKg: p.weightKg, reps: p.reps, rpe: p.rpe ?? 7, completed: false }))
          : [{ id: uid(), weightKg: 20, reps: 8, completed: false, rpe: 7 }];
        const we: WorkoutExercise = { id: uid(), exerciseId, sets, restPresetSec: 90 };
        set({ active: { ...a, exercises: [...a.exercises, we] } });
      },

      addCardioToActive: (exerciseId, durationMin, note) => {
        const a = get().active;
        if (!a) return;
        const we: WorkoutExercise = {
          id: uid(),
          exerciseId,
          sets: [{ id: uid(), weightKg: 0, reps: Math.round(durationMin), completed: true, note }],
          restPresetSec: 90,
        };
        set({ active: { ...a, exercises: [...a.exercises, we] } });
      },

      removeExercise: (weId) => {
        const a = get().active;
        if (!a) return;
        set({ active: { ...a, exercises: a.exercises.filter((e) => e.id !== weId) } });
      },

      swapExercise: (weId, newExerciseId) => {
        const a = get().active;
        if (!a) return;
        set({
          active: {
            ...a,
            exercises: a.exercises.map((e) => (e.id === weId ? { ...e, exerciseId: newExerciseId } : e)),
          },
        });
      },

      addSet: (weId, seed) => {
        const a = get().active;
        if (!a) return;
        set({
          active: {
            ...a,
            exercises: a.exercises.map((e) => {
              if (e.id !== weId) return e;
              const last = e.sets[e.sets.length - 1];
              return {
                ...e,
                sets: [
                  ...e.sets,
                  {
                    id: uid(),
                    weightKg: seed?.weightKg ?? last?.weightKg ?? 20,
                    reps: seed?.reps ?? last?.reps ?? 8,
                    rpe: seed?.rpe ?? last?.rpe ?? 7,
                    completed: false,
                    subKind: last?.subKind ?? 'none',
                    grip: last?.grip,
                  },
                ],
              };
            }),
          },
        });
      },

      updateSet: (weId, setId, patch) => {
        const a = get().active;
        if (!a) return;
        set({
          active: {
            ...a,
            exercises: a.exercises.map((e) =>
              e.id !== weId ? e : { ...e, sets: e.sets.map((s) => (s.id === setId ? { ...s, ...patch } : s)) },
            ),
          },
        });
      },

      removeSet: (weId, setId) => {
        const a = get().active;
        if (!a) return;
        set({
          active: {
            ...a,
            exercises: a.exercises.map((e) =>
              e.id !== weId ? e : { ...e, sets: e.sets.filter((s) => s.id !== setId) },
            ),
          },
        });
      },

      completeSet: (weId, setId) => {
        get().updateSet(weId, setId, { completed: true, counted: true });
      },

      reopenSet: (weId, setId) => {
        get().updateSet(weId, setId, { completed: false, counted: true });
      },

      restoreSet: (weId, restored, index) => {
        const a = get().active;
        if (!a) return;
        set({
          active: {
            ...a,
            exercises: a.exercises.map((e) => {
              if (e.id !== weId || e.sets.some((s) => s.id === restored.id)) return e;
              return { ...e, sets: [...e.sets.slice(0, index), restored, ...e.sets.slice(index)] };
            }),
          },
        });
      },

      restoreExercise: (workoutId, exercise, index) => {
        const a = get().active;
        // The Undo button can outlive the workout it belongs to.
        if (!a || a.id !== workoutId || a.exercises.some((e) => e.id === exercise.id)) return;
        set({ active: { ...a, exercises: [...a.exercises.slice(0, index), exercise, ...a.exercises.slice(index)] } });
      },

      linkSuperset: (idsInOrder) => {
        const a = get().active;
        if (!a) return;
        const group = uid();
        set({
          active: {
            ...a,
            exercises: a.exercises.map((e) =>
              idsInOrder.includes(e.id) ? { ...e, supersetGroup: group } : e,
            ),
          },
        });
      },

      reorderExercises: (orderedIds) => {
        const a = get().active;
        if (!a) return;
        const byId = new Map(a.exercises.map((e) => [e.id, e]));
        const next = orderedIds.map((id) => byId.get(id)!).filter(Boolean);
        set({ active: { ...a, exercises: next } });
      },

      finishWorkout: (track) => {
        const a = get().active;
        if (!a) return null;
        const totalVolumeKg = recalcVolume(a);
        const done: Workout = {
          ...a,
          completed: true,
          totalVolumeKg,
          spotifyTrack: track ?? null,
          synced: false,
        };

        // PR detection — best e1RM per exercise from completed sets.
        const newPrs: PR[] = [...get().prs];
        const beaten: PR[] = []; // PRs actually set this session (for celebration)
        for (const we of a.exercises) {
          const ex = exerciseById(we.exerciseId);
          for (const s of we.sets.filter((x) => x.completed)) {
            const est = e1rm(s.weightKg, s.reps);
            const existing = newPrs.find((p) => p.exerciseId === we.exerciseId);
            if (!existing || est > existing.e1rm) {
              const pr: PR = {
                id: uid(),
                exerciseId: we.exerciseId,
                exerciseName: ex?.name ?? 'Exercise',
                weightKg: s.weightKg,
                reps: s.reps,
                e1rm: est,
                date: done.date,
                spotifyTrack: track ?? null,
              };
              const i = newPrs.findIndex((p) => p.exerciseId === we.exerciseId);
              if (i >= 0) newPrs[i] = pr;
              else newPrs.push(pr);
              // Only count it as a celebration-worthy PR if there was a prior
              // best to beat (a first-ever lift isn't really a "new record").
              const bi = beaten.findIndex((p) => p.exerciseId === we.exerciseId);
              if (existing) { if (bi >= 0) beaten[bi] = pr; else beaten.push(pr); }
            }
          }
        }

        // Offline-first: queue the write, flushed by the sync engine on reconnect.
        void enqueue('workouts', done);

        set({ history: [done, ...get().history], active: null, prs: newPrs });
        void pushMyActivity(false); // session ended → clear "training now", stamp last-active
        void pushPRsRemote(newPrs); // keep friends' PR count / top lift accurate
        return { workout: done, newPrs: beaten };
      },

      discardWorkout: () => { set({ active: null }); void pushMyActivity(false); },

      updateHistoryWorkout: (id, w) => {
        const updated = { ...w, totalVolumeKg: computeVolume(w) };
        set({ history: get().history.map((h) => (h.id === id ? updated : h)) });
      },
      deleteHistoryWorkout: (id) => set({ history: get().history.filter((h) => h.id !== id) }),
      addManualWorkout: (w) => {
        set({ history: [{ ...w, totalVolumeKg: computeVolume(w) }, ...get().history] });
        // A manually-registered / past-dated workout counts toward an active bet
        // (if within its window) and this week's streak — "count it as it is".
        useGami.getState().countSession(w.date);
      },

      logCardio: (machine, distanceKm, durationMin, calories, metrics) => {
        const cardioHistory = get().history.filter((w) => w.cardio);
        const prevBestDist = Math.max(0, ...cardioHistory.map((w) => w.cardio!.distanceKm));
        const prevBestDur = Math.max(0, ...cardioHistory.map((w) => w.cardio!.durationMin));
        const cardio: CardioLog = { machine, distanceKm, durationMin, calories, metrics: metrics?.length ? metrics : undefined };
        const w = buildCardioWorkout(uid(), cardio, new Date().toISOString());
        set({ history: [w, ...get().history] });
        void enqueue('workouts', w); // sync so friends' feeds/activity reflect it
        void pushMyActivity(false); // stamp last-active from this session
        return { distancePR: distanceKm > prevBestDist && distanceKm > 0, durationPR: durationMin > prevBestDur && durationMin > 0 };
      },

      updateCardio: (id, fields) => {
        set({
          history: get().history.map((h) => {
            if (h.id !== id) return h;
            const cardio: CardioLog = {
              machine: fields.machine,
              distanceKm: fields.distanceKm,
              durationMin: fields.durationMin,
              calories: fields.calories,
              metrics: fields.metrics?.length ? fields.metrics : undefined,
            };
            return buildCardioWorkout(id, cardio, fields.date ?? h.date);
          }),
        });
        const updated = get().history.find((h) => h.id === id);
        if (updated) void enqueue('workouts', updated);
      },

      lastSetFor: (exerciseId, setIndex) => {
        for (const w of get().history) {
          const we = w.exercises.find((e) => e.exerciseId === exerciseId);
          if (we && we.sets[setIndex]) return we.sets[setIndex];
        }
        return undefined;
      },

      lastPerformance: (exerciseId) => {
        for (const w of get().history) {
          const we = w.exercises.find((e) => e.exerciseId === exerciseId);
          if (!we || we.sets.length === 0) continue;
          const done = we.sets.filter((s) => s.completed);
          return done.length ? done : we.sets;
        }
        return undefined;
      },

      bestE1rm: (exerciseId) => {
        const pr = get().prs.find((p) => p.exerciseId === exerciseId);
        return pr?.e1rm ?? 0;
      },
    }),
    {
      name: 'forge-workouts',
      version: 1,
      // v0 -> v1: starred history rows become real, named routines. A favourite
      // was only a pin on a session that history could later drop; a routine
      // owns its own copy, so nothing pinned is lost when history is trimmed.
      migrate: (persisted, from) => {
        const state = (persisted ?? {}) as Partial<WorkoutState> & { favouriteIds?: string[] };
        if (from >= 1 || !state.favouriteIds?.length) return state as WorkoutState;
        const migrated = routinesFromFavourites(
          state.favouriteIds,
          state.history ?? [],
          (exId) => exerciseById(exId)?.name,
          () => Math.random().toString(36).slice(2, 10),
        );
        return { ...state, routines: [...(state.routines ?? []), ...migrated], favouriteIds: undefined } as WorkoutState;
      },
    },
  ),
);
