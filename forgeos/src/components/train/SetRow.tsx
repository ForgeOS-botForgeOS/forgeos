import { useT } from '../../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { animate, motion, AnimatePresence, useIsPresent, useMotionValue, useTransform } from 'framer-motion';
import { Check, RotateCcw, Trash2 } from 'lucide-react';
import type { SetEntry } from '../../types';
import { e1rm } from '../../lib/fitness';
import { haptic } from '../../lib/haptics';
import { useSettings } from '../../state/settingsStore';
import { GRIP_POSITIONS, GRIP_LABEL, GRIP_HINT } from '../../lib/grip';
import { INTENT_PX, isArmed, swipeIntent, swipeOutcome, swipeTravel, type Intent } from '../../lib/setSwipe';
import { isCatchingScroll } from '../../lib/scrollTap';
import { useHoldRepeat } from '../../lib/useHoldRepeat';
import { RollingNumber } from '../RollingNumber';
import { EASE_OUT, SPRING_SETTLE } from '../../lib/motion';

const LONG_PRESS_MS = 550;
const BURST_MS = 650;
/** A double tap means "done", said twice. It must not tick and untick. */
const REOPEN_LOCK_MS = 600;

interface Props {
  set: SetEntry;
  index: number;
  ghost?: SetEntry;
  onChange: (patch: Partial<SetEntry>) => void;
  onComplete: () => void;
  /** Take a tick back. A set done by mistake must never be a dead end. */
  onReopen: () => void;
  onDelete: () => void;
  onLongPress: () => void;
  /**
   * Cardio and mobility are logged as minutes, not kilos × reps. By the app's
   * convention the minutes live in `reps` and `weightKg` stays 0.
   */
  timed?: boolean;
}

/** "60 kg × 8", with the effort only when one was actually recorded. */
function ghostLabel(ghost: SetEntry, timed = false): string {
  if (timed) return `${ghost.reps} min`;
  const base = `${ghost.weightKg} kg × ${ghost.reps}`;
  return ghost.rpe == null ? base : `${base} · RPE ${ghost.rpe}`;
}

/** One touch on the row, from finger down to finger up. */
interface Press {
  id: number;
  x: number;
  y: number;
  intent: Intent;
  /** Where the row already was: it can be caught while springing back. */
  from: number;
  /** Finger travel used up deciding this was a swipe, so the row never jumps. */
  slack: number;
  lastX: number;
  lastT: number;
  velocity: number;
  armed: boolean;
}

export function SetRow({ set, index, ghost, onChange, onComplete, onReopen, onDelete, onLongPress, timed = false }: Props) {
  const t = useT();
  const detail = useSettings((s) => s.setRowDetail);
  const [rpeOpen, setRpeOpen] = useState(false);
  const [subOpen, setSubOpen] = useState(false);
  const [armed, setArmed] = useState(false);
  const isPresent = useIsPresent();
  const subKind = set.subKind ?? 'none';

  const rowRef = useRef<HTMLDivElement>(null);
  const x = useMotionValue(0);
  const rightShown = useTransform(x, (v) => (v > 0.5 ? 1 : 0));
  const leftShown = useTransform(x, (v) => (v < -0.5 ? 1 : 0));

  const press = useRef<Press | null>(null);
  const pressTimer = useRef<number | null>(null);
  const swallowClick = useRef(false);

  // One-shot celebration the moment a set flips to completed.
  const [burst, setBurst] = useState(false);
  const wasDone = useRef(set.completed);
  useEffect(() => {
    const justDone = set.completed && !wasDone.current;
    wasDone.current = set.completed;
    if (!justDone) { setBurst(false); return; }
    setBurst(true);
    const id = window.setTimeout(() => setBurst(false), BURST_MS);
    return () => window.clearTimeout(id);
  }, [set.completed]);

  const doneAt = useRef(-Infinity);
  function toggleDone() {
    if (!set.completed) { doneAt.current = performance.now(); onComplete(); return; }
    if (performance.now() - doneAt.current < REOPEN_LOCK_MS) return;
    haptic('tap');
    onReopen();
  }

  function clearHold() {
    if (pressTimer.current != null) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
  }

  function settle(velocity = 0) {
    press.current = null;
    clearHold();
    setArmed(false);
    if (x.get() !== 0) animate(x, 0, { ...SPRING_SETTLE, velocity });
  }

  // Safety net: whatever interrupted the touch (a call, the app switcher, an
  // undo that brings a deleted row back), the row always returns to its place.
  useEffect(() => {
    if (isPresent) x.set(0);
    const heal = () => { if (document.visibilityState === 'hidden') { press.current = null; clearHold(); setArmed(false); x.jump(0); } };
    document.addEventListener('visibilitychange', heal);
    return () => { document.removeEventListener('visibilitychange', heal); clearHold(); };
  }, [isPresent, x]);

  function onPointerDown(e: React.PointerEvent) {
    swallowClick.current = false;
    if (!e.isPrimary || e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select')) return; // the effort slider keeps its own drag
    x.stop();
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, intent: 'pending', from: x.get(), slack: 0, lastX: e.clientX, lastT: e.timeStamp, velocity: 0, armed: false };
    clearHold();
    // Holding + or - counts up; only the quiet parts of the row open the note.
    // And a finger resting on the list to stop it is not asking for anything.
    if (target.closest('button') || isCatchingScroll()) return;
    pressTimer.current = window.setTimeout(() => {
      pressTimer.current = null;
      settle();
      swallowClick.current = true;
      haptic('warning');
      onLongPress();
    }, LONG_PRESS_MS);
  }

  function onPointerMove(e: React.PointerEvent) {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    if (p.intent === 'pending') {
      p.intent = swipeIntent(dx, e.clientY - p.y);
      if (p.intent === 'pending') return;
      clearHold();
      if (p.intent === 'scroll') { settle(); return; }
      p.slack = Math.sign(dx) * INTENT_PX;
      swallowClick.current = true;
      rowRef.current?.setPointerCapture(e.pointerId);
    }
    const dt = e.timeStamp - p.lastT;
    if (dt > 0) p.velocity = p.velocity * 0.4 + ((e.clientX - p.lastX) / dt) * 1000 * 0.6;
    p.lastX = e.clientX;
    p.lastT = e.timeStamp;
    const pulled = p.from + dx - p.slack;
    x.set(swipeTravel(pulled, rowRef.current?.offsetWidth ?? 340));
    const nowArmed = isArmed(pulled);
    if (nowArmed !== p.armed) { p.armed = nowArmed; setArmed(nowArmed); haptic('tick'); }
  }

  function endPress(e: React.PointerEvent, cancelled: boolean) {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (p.intent !== 'swipe') { settle(); return; }
    // A finger that stopped before letting go has no speed left to flick with.
    const velocity = e.timeStamp - p.lastT > 80 ? 0 : p.velocity;
    const outcome = swipeOutcome({ dx: p.from + e.clientX - p.x - p.slack, velocity, completed: set.completed, cancelled });
    if (outcome === 'delete') {
      press.current = null;
      haptic('warning');
      const width = rowRef.current?.offsetWidth ?? 340;
      void animate(x, -width, { duration: 0.16, ease: EASE_OUT }).then(() => { setArmed(false); onDelete(); });
      return;
    }
    settle(velocity);
    if (outcome === 'complete') { haptic('success'); onComplete(); }
    if (outcome === 'reopen') { haptic('tap'); onReopen(); }
  }

  return (
    <motion.div
      data-noswipe
      data-set-row
      className="relative overflow-hidden rounded-xl"
      style={{ pointerEvents: isPresent ? undefined : 'none' }}
      initial={{ height: 0, opacity: 0 }}
      animate={{ height: 'auto', opacity: 1 }}
      exit={{ height: 0, opacity: 0, marginTop: 0 }}
      transition={{ duration: 0.22, ease: EASE_OUT }}
    >
      {/* What the swipe is about to do, waiting behind the row. It fills in the
          moment letting go would count. */}
      <motion.div
        aria-hidden="true"
        style={{ opacity: rightShown }}
        className={`absolute inset-0 flex items-center gap-2 rounded-xl px-5 text-xs font-bold transition-colors duration-150 ${armed ? 'bg-success text-black' : 'bg-success/20 text-success'}`}
      >
        <span className={`transition-transform duration-150 ${armed ? 'scale-125' : ''}`}>{set.completed ? <RotateCcw size={18} /> : <Check size={18} strokeWidth={3} />}</span>
      </motion.div>
      <motion.div
        aria-hidden="true"
        style={{ opacity: leftShown }}
        className={`absolute inset-0 flex items-center justify-end gap-2 rounded-xl px-5 text-xs font-bold transition-colors duration-150 ${armed ? 'bg-danger text-black' : 'bg-danger/20 text-danger'}`}
      >
        <span className={`transition-transform duration-150 ${armed ? 'scale-125' : ''}`}><Trash2 size={18} /></span>
      </motion.div>

      <motion.div
        ref={rowRef}
        style={{ x, touchAction: 'pan-y' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPress(e, false)}
        // A scroll the browser takes over ends in pointercancel, never pointerup.
        onPointerCancel={(e) => endPress(e, true)}
        // Only the row's own: a swipe that starts on a button takes the touch from
        // it, and that button's "lost capture" bubbles through here too.
        onLostPointerCapture={(e) => { if (e.target === e.currentTarget) endPress(e, true); }}
        onClickCapture={(e) => { if (swallowClick.current) { swallowClick.current = false; e.preventDefault(); e.stopPropagation(); } }}
        className={`relative select-none overflow-hidden border rounded-xl bg-surface px-2.5 py-2 transition-colors duration-200 ${set.completed ? 'border-success/45' : 'border-line'}`}
      >
        <div aria-hidden="true" className={`pointer-events-none absolute inset-0 bg-success transition-opacity duration-200 ${set.completed ? 'opacity-[0.07]' : 'opacity-0'}`} />
        {burst && <div aria-hidden="true" className="set-sweep pointer-events-none absolute inset-0" />}
        <div className="relative">
          <div className="flex items-center gap-1.5">
            <span className={`w-5 h-6 shrink-0 rounded-md text-xs flex items-center justify-center font-bold transition-colors duration-200 ${set.completed ? 'bg-success text-black' : 'bg-surface-2 text-muted'}`}>
              {index + 1}
            </span>

            {!timed && (
              <Stepper
                value={set.weightKg}
                step={2.5}
                unit="kg"
                label={t('weight')}
                onChange={(v) => onChange({ weightKg: Math.max(0, v) })}
              />
            )}
            <Stepper
              value={set.reps}
              step={1}
              unit={timed ? 'min' : 'rep'}
              label={timed ? 'minutes' : 'reps'}
              onChange={(v) => onChange({ reps: Math.max(0, v) })}
            />

            {/* The same button in the same place both ways: tick it, or take the
                tick back. It used to vanish once a set was done. */}
            <button
              onClick={toggleDone}
              aria-label={set.completed ? t('Set done, tap to reopen it') : t('Complete set')}
              aria-pressed={set.completed}
              className={`relative ml-auto shrink-0 grid place-items-center h-11 w-11 rounded-lg transition-colors duration-200 ${set.completed ? 'bg-success text-black' : 'bg-success/20 text-success'}`}
            >
              {burst && <span aria-hidden="true" className="set-ring absolute inset-0 rounded-lg" />}
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 12.5 9 17.5 20 6.5" pathLength={1} className={burst ? 'set-check' : undefined} />
              </svg>
            </button>
          </div>

          {/* One quiet line under the set: last time, effort, sub-target. The
              effort slider used to sit open under every set and tripled the
              height of the row; it now opens only when its chip is tapped. */}
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            {ghost && <span className="text-xs text-muted">{t('Last')} {ghostLabel(ghost, timed)}{ghost.grip ? ` · ${GRIP_LABEL[ghost.grip].toLowerCase()} grip` : ''}</span>}
            <span className="flex-1" />
            {set.completed && !timed && <span className="font-mono text-xs text-accent">e1RM {e1rm(set.weightKg, set.reps)}</span>}
            {!timed && detail === 'subtarget' && !(set.completed && subKind === 'none') && (
              <button
                onClick={() => setSubOpen((o) => !o)}
                aria-expanded={subOpen}
                className={`inline-flex items-center rounded-full px-2.5 min-h-[32px] text-xs font-medium active:scale-95 transition ${subKind === 'none' ? 'bg-surface-2 text-muted' : 'bg-accent-2/12 text-accent-2'}`}
              >
                {subKind === 'none' ? t('+ Sub-target') : subKind === 'grip' && set.grip ? `Grip: ${GRIP_LABEL[set.grip].toLowerCase()}` : SUB_LABEL[subKind]}
              </button>
            )}
            {!timed && (
              <button
                onClick={() => setRpeOpen((o) => !o)}
                aria-expanded={rpeOpen}
                aria-label={set.rpe == null ? t('Rate the effort of this set') : `Effort ${set.rpe} out of 10, change`}
                className={`inline-flex items-center rounded-full px-2.5 min-h-[32px] text-xs font-medium active:scale-95 transition ${set.rpe == null ? 'bg-surface-2 text-muted' : 'bg-accent-2/12 text-accent-2'}`}
              >
                {set.rpe == null ? 'RPE' : `RPE ${set.rpe}`}
              </button>
            )}
          </div>

          <Reveal open={rpeOpen && !timed}>
            <div className="flex items-center gap-2 pt-1.5">
              <span className="text-xs text-muted">{t('Easy')}</span>
              <input
                type="range"
                min={1}
                max={10}
                step={0.5}
                value={set.rpe ?? 7}
                aria-label={t('Effort, 1 to 10')}
                onChange={(e) => onChange({ rpe: Number(e.target.value) })}
                className="flex-1 h-6 accent-[rgb(var(--accent-2))]"
              />
              <span className="text-xs text-muted">{t('Max')}</span>
            </div>
          </Reveal>

          {/* The space under the set is yours to spend (Settings → Set card focus):
              the sub-target controls, or a big readout of the weight / reps. */}
          <Reveal open={!timed && detail === 'subtarget' && subOpen}><SubTarget set={set} onChange={onChange} /></Reveal>
          {!timed && detail !== 'subtarget' && <BigMetric set={set} metric={detail} />}
        </div>
      </motion.div>
    </motion.div>
  );
}

/** The effort slider and sub-targets slide open instead of shoving the list. */
function Reveal({ open, children }: { open: boolean; children: React.ReactNode }) {
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          className="overflow-hidden"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Stepper({ value, step, unit, label, onChange }: { value: number; step: number; unit: string; label: string; onChange: (v: number) => void }) {
  const btn = 'w-8 h-10 shrink-0 rounded-md bg-surface-2 text-muted text-base transition-colors active:bg-line active:text-text';
  const less = useHoldRepeat(() => onChange(value - step));
  const more = useHoldRepeat(() => onChange(value + step));
  return (
    <div className="flex items-center gap-0.5 shrink-0">
      <button {...less} aria-label={`Less ${label}`} className={btn}>−</button>
      <div className="w-10 text-center">
        <RollingNumber value={value} className="font-mono font-bold text-[15px] leading-tight" />
        <span className="text-[11px] text-muted block leading-none">{unit}</span>
      </div>
      <button {...more} aria-label={`More ${label}`} className={btn}>+</button>
    </div>
  );
}

// The alternative to sub-targets: turn the space under the set into a big,
// glanceable readout of that set's weight or reps — easier to read mid-lift.
function BigMetric({ set, metric }: { set: SetEntry; metric: 'weight' | 'reps' }) {
  const value = metric === 'weight' ? set.weightKg : set.reps;
  const unit = metric === 'weight' ? 'kg' : 'reps';
  return (
    <div className="mt-1.5 flex items-baseline gap-1.5">
      <RollingNumber value={value} className="font-mono font-extrabold leading-none text-[2rem] text-accent" />
      <span className="text-xs font-semibold text-muted">{unit}</span>
    </div>
  );
}

const SUB_LABEL: Record<NonNullable<SetEntry['subKind']>, string> = {
  none: 'None', tut: 'Tempo', band: 'Band', isometric: 'Hold', grip: 'Grip',
};

function SubTarget({ set, onChange }: { set: SetEntry; onChange: (patch: Partial<SetEntry>) => void }) {
  const t = useT();
  const kind = set.subKind ?? 'none';
  return (
        <div className="mt-1.5 flex flex-wrap gap-1.5 items-center">
          {(['none', 'tut', 'band', 'isometric', 'grip'] as const).map((k) => (
            <button
              key={k}
              onClick={() => onChange({ subKind: k })}
              className={`rounded-full px-3 min-h-[32px] text-xs ${kind === k ? 'bg-accent-2 text-black' : 'bg-surface-2 text-muted'}`}
            >
              {SUB_LABEL[k]}
            </button>
          ))}
          {kind === 'tut' && (
            <input type="number" inputMode="numeric" placeholder={t('sec')} value={set.tutSeconds ?? ''} onChange={(e) => onChange({ tutSeconds: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })} className="w-16 rounded bg-surface-2 px-2 py-1.5 text-xs" />
          )}
          {kind === 'band' && (
            <input placeholder={t('band colour')} value={set.bandColor ?? ''} onChange={(e) => onChange({ bandColor: e.target.value })} className="w-24 rounded bg-surface-2 px-2 py-1.5 text-xs" />
          )}
          {kind === 'grip' && (
            <div className="w-full space-y-1">
              <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={t('Grip position')}>
                {GRIP_POSITIONS.map((g) => (
                  <button
                    key={g}
                    role="radio"
                    aria-checked={set.grip === g}
                    onClick={() => { onChange({ grip: g }); haptic('tap'); }}
                    className={`rounded-md px-2.5 min-h-[32px] text-xs ${set.grip === g ? 'bg-accent text-black' : 'bg-surface-2 text-muted'}`}
                  >
                    {GRIP_LABEL[g]}
                  </button>
                ))}
              </div>
              {set.grip && <p className="text-xs text-muted">{GRIP_HINT[set.grip]}</p>}
            </div>
          )}
          {kind === 'isometric' && (
            <input type="number" inputMode="numeric" placeholder={t('hold s')} value={set.isoSeconds ?? ''} onChange={(e) => onChange({ isoSeconds: e.target.value === '' ? undefined : Math.max(0, Number(e.target.value) || 0) })} className="w-16 rounded bg-surface-2 px-2 py-1.5 text-xs" />
          )}
        </div>
  );
}
