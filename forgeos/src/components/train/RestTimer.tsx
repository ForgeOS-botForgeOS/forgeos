import { useT } from '../../lib/i18n';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue } from 'framer-motion';
import { Timer, X, Plus, Minus, Pause, Play } from 'lucide-react';
import { haptic } from '../../lib/haptics';
import { isRestOver, restLeftMs, restSeconds, type RestClock } from '../../lib/restClock';
import { useRest } from '../../state/restStore';

// Remembers where you last dragged the pill, so it stays put across the
// back-to-back re-opens between sets (module-scoped = one workout session).
let lastPos = { x: 0, y: 0 };

// A short two-tone beep so you hear rest is over even with the phone face-down.
// Created lazily on first use — autoplay policies allow it after a tap.
function beep() {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    const tone = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = 'sine';
      osc.connect(gain);
      gain.connect(ctx.destination);
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + start);
      gain.gain.exponentialRampToValueAtTime(0.3, ctx.currentTime + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + start + dur);
      osc.start(ctx.currentTime + start);
      osc.stop(ctx.currentTime + start + dur);
    };
    tone(880, 0, 0.18);
    tone(1320, 0.2, 0.22);
    setTimeout(() => void ctx.close(), 600);
  } catch { /* audio not available — haptic still fires */ }
}

/** A rest that ended longer ago than this while the phone slept makes no noise. */
const LATE_MS = 5000;
const LINGER_MS = 4500;

// The rest countdown pill. Mounted once in the app shell and driven by
// restStore, so it keeps counting on every screen; the time left is always
// worked out from the real clock (lib/restClock).
export function RestTimer() {
  const clock = useRest((s) => s.clock);
  return <AnimatePresence>{clock && <RestPill key="rest" clock={clock} />}</AnimatePresence>;
}

function RestPill({ clock }: { clock: RestClock }) {
  const tr = useT();
  const { toggle, bump, close } = useRest.getState();
  const [now, setNow] = useState(() => Date.now());
  const running = clock.endsAt != null && !isRestOver(clock, now);
  const done = isRestOver(clock, now);
  const announced = useRef<RestClock | null>(null);
  // When the pill is parked against an edge it shrinks to a tidy chip that
  // tucks into the corner instead of sitting big in the middle of the workout.
  const [compact, setCompact] = useState(false);
  const [side, setSide] = useState<'left' | 'right' | 'top' | 'none'>('none');
  const frameRef = useRef<HTMLElement | null>(null);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const x = useMotionValue(lastPos.x);
  const y = useMotionValue(lastPos.y);
  useEffect(() => { frameRef.current = document.getElementById('phone-root'); }, []);

  // Decide whether the pill is hugging an edge, from its live position within
  // the phone frame. Transform-origin follows the docking side so the scale-down
  // pulls *away* from the edge, keeping that edge anchored (no jitter).
  const senseEdge = () => {
    const f = frameRef.current?.getBoundingClientRect();
    const p = pillRef.current?.getBoundingClientRect();
    if (!f || !p) return;
    const EDGE = 20;
    const nearLeft = p.left - f.left < EDGE;
    const nearRight = f.right - p.right < EDGE;
    const nearTop = p.top - f.top < EDGE;
    setSide(nearLeft ? 'left' : nearRight ? 'right' : nearTop ? 'top' : 'none');
    setCompact(nearLeft || nearRight || nearTop);
  };
  // Restore the docked/compact look when the pill comes back at a saved spot.
  useEffect(() => { senseEdge(); }, []);

  // Look at the clock four times a second, and the moment the phone wakes up.
  useEffect(() => {
    const look = () => setNow(Date.now());
    look();
    if (clock.endsAt == null) return;
    const id = window.setInterval(look, 250);
    document.addEventListener('visibilitychange', look);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', look); };
  }, [clock]);

  // Over: say so once, then tidy up.
  useEffect(() => {
    if (!done) return;
    if (announced.current !== clock) {
      announced.current = clock;
      if (clock.endsAt == null || Date.now() - clock.endsAt < LATE_MS) { haptic('rest-done'); beep(); }
    }
    const id = window.setTimeout(close, LINGER_MS);
    return () => window.clearTimeout(id);
  }, [done, clock, close]);

  const secs = restSeconds(clock, now);
  const mm = String(Math.floor(secs / 60)).padStart(2, '0');
  const ss = String(secs % 60).padStart(2, '0');
  const frac = clock.totalMs > 0 ? restLeftMs(clock, now) / clock.totalMs : 0;
  const lastSeconds = running && secs <= 5;

  // Scale toward whichever edge it's docking to, so shrinking pulls it neatly
  // into the corner rather than away from it.
  const originClass = side === 'left' ? 'origin-left' : side === 'right' ? 'origin-right' : side === 'top' ? 'origin-top' : 'origin-bottom';

  // A slim pill that floats just above the tab bar — present but out of the way.
  // Drag it anywhere; park it against an edge and it shrinks into a tidy chip.
  //
  // The 74px offset is what "above the tab bar" costs (the same one the
  // now-playing pill uses): this is positioned against the phone frame, which
  // *contains* the tab bar, so a small `bottom` sat the timer on the tab labels.
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[74px] z-40 flex justify-center">
      <motion.div
        ref={pillRef}
        drag
        dragMomentum={false}
        dragElastic={0.06}
        dragConstraints={frameRef}
        style={{ x, y }}
        onDrag={senseEdge}
        onDragEnd={() => { lastPos = { x: x.get(), y: y.get() }; senseEdge(); }}
        initial={{ opacity: 0, scale: 0.92 }}
        animate={{ opacity: 1, scale: compact ? 0.82 : 1 }}
        exit={{ opacity: 0, scale: 0.94, transition: { duration: 0.15 } }}
        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
        className={`pointer-events-auto max-w-sm touch-none cursor-grab active:cursor-grabbing ${originClass}`}
      >
        <div className="relative overflow-hidden rounded-full bg-surface-2/95 border border-line backdrop-blur px-2 py-1.5 flex items-center gap-2 shadow-lg">
          {/* subtle depleting fill so progress reads at a glance */}
          <div
            className={`absolute inset-0 origin-left ${done ? 'bg-success/20' : 'bg-accent/15'}`}
            style={{ transform: `scaleX(${done ? 1 : frac})`, transition: 'transform 260ms linear, background-color 200ms ease' }}
          />
          <span className="relative flex items-center gap-1.5 pl-2">
            <Timer size={14} className={done ? 'text-success' : 'text-accent'} />
            <span className={`font-mono font-bold tabular-nums text-lg leading-none ${done ? 'text-success' : lastSeconds ? 'text-accent' : ''}`}>{mm}:{ss}</span>
          </span>
          {!compact && <span className="relative text-[11px] text-muted">{done ? tr('go 💪') : tr('rest')}</span>}
          <div className="relative ml-auto flex items-center gap-0.5">
            {!compact && <button onClick={() => { bump(-15); haptic('tap'); }} aria-label={tr('Minus 15 seconds')} className="w-8 h-8 rounded-full flex items-center justify-center text-muted active:scale-90"><Minus size={15} /></button>}
            {!compact && <button onClick={() => { bump(15); haptic('tap'); }} aria-label={tr('Plus 15 seconds')} className="w-8 h-8 rounded-full flex items-center justify-center text-muted active:scale-90"><Plus size={15} /></button>}
            <button onClick={() => { toggle(); haptic('tap'); }} aria-label={running ? tr('Pause') : tr('Start')} className="w-8 h-8 rounded-full bg-accent text-black flex items-center justify-center active:scale-90">
              {running ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <button onClick={close} aria-label={tr('Close rest timer')} className="w-8 h-8 rounded-full flex items-center justify-center text-muted active:scale-90"><X size={15} /></button>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
