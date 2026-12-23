import { create } from 'zustand';
import { bumpRest, isRestOver, pauseRest, resumeRest, startRest, type RestClock } from '../lib/restClock';

// The rest between sets. It lives outside the workout screen so it keeps
// counting while you look up an exercise or answer a friend. Not persisted: a
// rest from before the app was closed is over.
interface RestState {
  clock: RestClock | null;
  start: (seconds: number) => void;
  toggle: () => void;
  bump: (seconds: number) => void;
  close: () => void;
}

export const useRest = create<RestState>((set, get) => ({
  clock: null,
  start: (seconds) => set({ clock: startRest(seconds, Date.now()) }),
  toggle: () => {
    const c = get().clock;
    if (!c) return;
    const now = Date.now();
    // Play on a finished rest runs the same rest again.
    if (isRestOver(c, now)) { set({ clock: startRest(c.totalMs / 1000, now) }); return; }
    set({ clock: c.endsAt == null ? resumeRest(c, now) : pauseRest(c, now) });
  },
  bump: (seconds) => {
    const c = get().clock;
    if (c) set({ clock: bumpRest(c, seconds, Date.now()) });
  },
  close: () => set({ clock: null }),
}));
