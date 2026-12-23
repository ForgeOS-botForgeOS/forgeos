import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { DesignMode, Settings, ThemeId } from '../types';
import { setHapticsEnabled } from '../lib/haptics';
import { isWrapPaletteId } from '../lib/wrapPalettes';

interface SettingsState extends Settings {
  set: <K extends keyof Settings>(key: K, value: Settings[K]) => void;
  applyTheme: (theme: ThemeId) => void;
  applyDesign: (mode: DesignMode) => void;
  applyA11y: (large: boolean) => void;
}

const DESIGN_MODES: readonly DesignMode[] = ['v2', 'nova', 'bolt', 'classic'];

/**
 * Every look still offered (Tempo, Nova, Bolt, Legacy) is kept as saved. Only
 * retired or unknown values (the old 'forge' / 'aurora', garbage) become
 * Tempo, the default.
 */
export function coerceDesign(mode: unknown): DesignMode {
  return DESIGN_MODES.includes(mode as DesignMode) ? (mode as DesignMode) : 'v2';
}

const DEFAULTS: Settings = {
  language: 'en',
  gym: { name: 'My Forge', lat: 52.52, lng: 13.405, radiusM: 120, maxWeightKg: 20 },
  appLock: { enabled: false, code: '' },
  publicProfile: false,
  heavyQuotesEnabled: true,
  weeklyGoal: 4,
  streakMode: 'weekly',
  reminder: { enabled: false, time: '18:00', days: [0, 1, 2, 3, 4] },
  theme: 'forge-dark',
  autoTheme: false,
  designMode: 'v2', // Tempo is the default look; Nova, Bolt and Legacy stay selectable
  quoteGenre: 'stoic',
  leaderboardPublic: true,
  shareActivity: true,
  streakGambling: false,
  marketplaceEnabled: true,
  xpToCoinRate: 100, // 100 XP -> 1 Forge Coin (expensive on purpose)
  geofenceEnabled: false,
  hapticsEnabled: true,
  recoveryEnabled: true,
  bedtimeNudge: true,
  autoImportWorkouts: true,
  prefillWeights: true,
  restTimerEnabled: true,
  keepAwake: true,
  voiceCoach: false,
  showProgressCharts: true,
  setRowDetail: 'subtarget',
  units: 'metric',
  diet: 'omnivore',
  // Off by default: an existing user must never wake up in a different app.
  // New users are offered it by name on the first-run card (components/Tutorial).
  apprentice: false,
  a11yLargeTargets: false,
  wrapPalette: 'auto',
};

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      ...DEFAULTS,
      set: (key, value) => {
        set({ [key]: value } as Partial<SettingsState>);
        if (key === 'hapticsEnabled') setHapticsEnabled(value as boolean);
        if (key === 'theme') get().applyTheme(value as ThemeId);
        if (key === 'designMode') get().applyDesign(value as DesignMode);
        if (key === 'a11yLargeTargets') get().applyA11y(value as boolean);
      },
      // One class on <html>, exactly like the design modes — so the whole app
      // grows at once and turning it off restores the original sizing exactly.
      applyA11y: (large) => {
        if (typeof document === 'undefined') return;
        document.documentElement.classList.toggle('ui-a11y', large);
      },
      applyTheme: (theme) => {
        if (typeof document !== 'undefined') {
          document.documentElement.setAttribute('data-theme', theme);
        }
      },
      // Each design mode is a single class on <html> that a scoped CSS block keys
      // off — so switching is instant and 'classic' means no class at all
      // (the original look returns exactly). Only one mode class is ever set.
      applyDesign: (mode) => {
        if (typeof document === 'undefined') return;
        const root = document.documentElement.classList;
        root.toggle('ui-nova', mode === 'nova');
        root.toggle('ui-bolt', mode === 'bolt');
        root.toggle('ui-v2', mode === 'v2');
      },
    }),
    {
      name: 'forge-settings',
      // Deep-merge persisted state over DEFAULTS so nested objects (gym,
      // reminder, appLock) always carry every default key. Without this, an
      // older saved blob missing a nested field (e.g. reminder.days) would
      // surface as `undefined` and crash a screen that reads it — this is what
      // made the "You" tab appear dead for early users.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<Settings>;
        const deep = <T,>(def: T, saved: unknown): T => {
          if (def && typeof def === 'object' && !Array.isArray(def) && saved && typeof saved === 'object') {
            const out = { ...(def as object) } as Record<string, unknown>;
            for (const k of Object.keys(out)) {
              out[k] = deep((def as Record<string, unknown>)[k], (saved as Record<string, unknown>)[k]);
            }
            return out as T;
          }
          return (saved === undefined ? def : saved) as T;
        };
        const merged = { ...current, ...deep(DEFAULTS, p) } as SettingsState;
        merged.designMode = coerceDesign(merged.designMode);
        if (!isWrapPaletteId(merged.wrapPalette)) merged.wrapPalette = 'auto';
        return merged;
      },
      onRehydrateStorage: () => (state) => {
        if (state) {
          state.applyTheme(state.theme);
          state.applyDesign(state.designMode);
          state.applyA11y(state.a11yLargeTargets);
          setHapticsEnabled(state.hapticsEnabled);
        }
      },
    },
  ),
);
