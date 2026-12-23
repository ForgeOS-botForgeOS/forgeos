import { forwardRef, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ButtonHTMLAttributes, CSSProperties, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence, useDragControls, useMotionValue, useTransform } from 'framer-motion';
import { EASE_OUT, SPRING_SHEET, sheetCloses } from '../lib/motion';
import { useSettings } from '../state/settingsStore';
import { useT } from '../lib/i18n';

export function Card({
  children,
  className = '',
  onClick,
  style,
}: {
  children: ReactNode;
  className?: string;
  onClick?: () => void;
  style?: CSSProperties;
}) {
  return (
    <div
      onClick={onClick}
      style={style}
      className={`fx-card rounded-2xl bg-surface border border-line p-4 animate-fade-in-up ${onClick ? 'cursor-pointer active:scale-[0.99] transition hover:border-line/80' : ''} ${className}`}
    >
      {children}
    </div>
  );
}

type BtnProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'onAnimationStart' | 'onAnimationEnd' | 'onDrag' | 'onDragStart' | 'onDragEnd'> & {
  variant?: 'primary' | 'ghost' | 'outline' | 'danger';
};
const PRESS = { type: 'spring' as const, stiffness: 500, damping: 30 };
// forwardRef so callers can move focus to a button — the dialog focuses its
// confirm action on open, which a modal must do to be usable by keyboard.
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button(
  { variant = 'primary', className = '', children, ...rest }, ref,
) {
  const styles: Record<string, string> = {
    primary: 'fx-primary bg-accent text-black font-semibold hover:brightness-110',
    ghost: 'bg-surface-2 text-text hover:bg-line',
    outline: 'border border-line text-text hover:bg-surface-2',
    danger: 'bg-danger text-black font-semibold hover:brightness-110',
  };
  return (
    <motion.button
      ref={ref}
      whileTap={rest.disabled ? undefined : { scale: 0.95 }}
      transition={PRESS}
      className={`fx-btn rounded-xl px-4 py-2.5 text-sm transition-colors disabled:opacity-40 ${styles[variant]} ${className}`}
      {...rest}
    >
      {children}
    </motion.button>
  );
});

export function Pill({ children: raw, active = false, onClick }: { children: ReactNode; active?: boolean; onClick?: () => void }) {
  const children = useLabel(raw);
  return (
    <motion.button
      onClick={onClick}
      whileTap={{ scale: 0.92 }}
      transition={PRESS}
      className={`fx-pill whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
        active ? 'bg-accent text-black' : 'bg-surface-2 text-muted hover:text-text'
      }`}
    >
      {children}
    </motion.button>
  );
}

/**
 * Pills, badges and section titles are usually handed a value straight from
 * data ("friends", "Chest", "daily"). A plain string is run through the
 * translator here, so those labels follow the language without every call
 * site having to remember; anything not in the dictionary is shown as is.
 */
function useLabel(children: ReactNode): ReactNode {
  const t = useT();
  return typeof children === 'string' ? t(children) : children;
}

export function SectionTitle({ children: raw, action }: { children: ReactNode; action?: ReactNode }) {
  const children = useLabel(raw);
  return (
    <div className="flex items-center justify-between mb-2 mt-1">
      <h2 className="text-sm font-semibold tracking-wide text-muted uppercase">{children}</h2>
      {action}
    </div>
  );
}

export function Stat({ label, value, sub }: { label: string; value: ReactNode; sub?: string }) {
  const v2 = useSettings((s) => s.designMode) === 'v2';
  // Tempo telemetry readout: micro label ABOVE the value (channel-readout order).
  if (v2) {
    return (
      <div className="flex flex-col">
        <span className="text-[10px] uppercase tracking-[0.12em] text-muted leading-none mb-1">{label}</span>
        <span className="text-2xl font-bold font-mono leading-none">{value}</span>
        {sub && <span className="text-[10px] text-muted/70 mt-1">{sub}</span>}
      </div>
    );
  }
  return (
    <div className="flex flex-col">
      <span className="text-2xl font-bold font-mono leading-none">{value}</span>
      <span className="text-[11px] text-muted mt-1">{label}</span>
      {sub && <span className="text-[10px] text-muted/70">{sub}</span>}
    </div>
  );
}

// Circular progress ring (calories / rank progress).
export function Ring({
  value,
  max,
  size = 120,
  stroke = 12,
  color = 'rgb(var(--accent))',
  children,
}: {
  value: number;
  max: number;
  size?: number;
  stroke?: number;
  color?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  // Tempo signature: the ring becomes a segmented telemetry METER that sweeps
  // in — same props, drop-in. The readout (children) sits above the meter.
  const v2 = useSettings((s) => s.designMode) === 'v2';
  if (v2) {
    return (
      <div className="v2-ring inline-flex flex-col items-center justify-center gap-3" style={{ width: size, minHeight: size }}>
        <div className="text-center leading-none">{children}</div>
        <div className="v2-meter" style={{ width: size }}>
          <motion.div
            className="v2-meter-fill"
            style={{ background: color }}
            initial={{ width: 0 }}
            animate={{ width: `${pct * 100}%` }}
            transition={{ duration: 0.8, ease: [0.22, 1, 0.36, 1] }}
          />
          <div className="v2-meter-seg" />
        </div>
      </div>
    );
  }
  return (
    <div className="relative inline-flex items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(var(--surface-2))" strokeWidth={stroke} />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - pct) }}
          transition={{ duration: 0.8, ease: 'easeOut' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">{children}</div>
    </div>
  );
}

export function Sheet({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}) {
  // Swipe-to-dismiss is driven only from the grab handle/header (via drag
  // controls) so the body can scroll freely — putting `drag` on the scroll
  // container itself swallows vertical scrolling.
  const dragControls = useDragControls();
  // Only a press that began on the backdrop closes the sheet. The finger that
  // opened it with a long press is still down, and its release lands here.
  const pressedHere = useRef(false);
  const dragStart = useRef(0);
  useEffect(() => { if (open) pressedHere.current = false; }, [open]);
  const panelY = useMotionValue<number | string>(0);
  // The page behind lights up again as the sheet is pulled away.
  const pulledDim = useTransform(panelY, (v) => (typeof v === 'number' ? Math.max(0.25, 1 - Math.max(0, v) / 480) : 1));
  // Portal to the phone root so the sheet always covers the FULL frame. Screen
  // wrappers animate `y` (a CSS transform), which would otherwise trap this
  // `absolute` sheet inside the screen's (often short) box and cut it off.
  // Escape closes it. A sheet is a dialog; leaving it keyboard-inescapable was
  // the one thing separating it from the real modal in DialogHost.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const root = (typeof document !== 'undefined' && document.getElementById('phone-root')) || null;
  // A sheet on its way out lets touches through: the tap you make next belongs
  // to the page, not to something that is already leaving.
  const tree = (
    <div className="absolute inset-0 z-50" style={{ pointerEvents: open ? 'auto' : 'none' }}>
    <AnimatePresence>
      {open && (
        <div
          className="absolute inset-0 flex items-end"
          onPointerDown={() => { pressedHere.current = true; }}
          onClick={(e) => { if (pressedHere.current || e.detail === 0) onClose(); }}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.18 } }}
            className="absolute inset-0"
          >
            <motion.div style={{ opacity: pulledDim }} className="absolute inset-0 bg-black/60 backdrop-blur-sm" />
          </motion.div>
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={title}
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%', transition: { duration: 0.22, ease: [0.32, 0.72, 0, 1] } }}
            transition={SPRING_SHEET}
            style={{ y: panelY }}
            drag="y"
            dragListener={false}
            dragControls={dragControls}
            dragConstraints={{ top: 0, bottom: 0 }}
            // Glued to the finger on the way down. A flick closes it as surely as
            // a long pull, and pulling back up at the end keeps it open.
            dragElastic={{ top: 0.04, bottom: 1 }}
            onDragStart={() => { dragStart.current = performance.now(); }}
            onDragEnd={(_, info) => {
              // framer reads the last frames only, which on a busy phone can miss
              // a flick altogether; a quick gesture's overall speed cannot lie.
              const ms = performance.now() - dragStart.current;
              const overall = ms < 350 ? (info.offset.y / Math.max(16, ms)) * 1000 : 0;
              const speed = info.velocity.y < 0 ? info.velocity.y : Math.max(info.velocity.y, overall);
              if (sheetCloses(info.offset.y, speed)) onClose();
            }}
            className="fx-sheet relative flex max-h-[85%] w-full flex-col rounded-t-2xl bg-surface border-t border-line"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="shrink-0 cursor-grab touch-none px-5 pt-3 active:cursor-grabbing"
              onPointerDown={(e) => dragControls.start(e)}
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line" />
              {title && <h3 className="text-lg font-bold">{title}</h3>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto no-scrollbar px-5 pb-8 pt-3">
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
    </div>
  );
  return root ? createPortal(tree, root) : tree;
}

// A switch, not a decorated div: `role="switch"` + `aria-checked` is what makes
// a screen reader say "Vibration feedback, switch, on" instead of "button".
// `label` is required because the control has no text of its own — without it
// every setting in the app announced as an anonymous button.
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <motion.button
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      whileTap={{ scale: 0.9 }}
      transition={PRESS}
      className={`fx-toggle relative h-7 w-12 shrink-0 rounded-full transition-colors ${checked ? 'bg-accent' : 'bg-surface-2'}`}
    >
      <motion.span
        layout
        animate={{ x: checked ? 20 : 0 }}
        transition={{ type: 'spring', stiffness: 600, damping: 32 }}
        className="fx-toggle-thumb absolute top-1 left-1 h-5 w-5 rounded-full bg-white shadow"
      />
    </motion.button>
  );
}

export function Badge({ children: raw, color = 'rgb(var(--accent))' }: { children: ReactNode; color?: string }) {
  const children = useLabel(raw);
  return (
    <span
      className="fx-badge inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold"
      style={{ backgroundColor: `${color}22`, color }}
    >
      {children}
    </span>
  );
}

/**
 * A settings section that stays folded until asked for. The You tab was one
 * 5,500px scroll with every control of every section open at once; folded, the
 * whole list fits on about two screens and `summary` still shows the current
 * choice without opening anything.
 */
export function Fold({ icon, title, summary, children, hidden = false, defaultOpen = false }: {
  icon?: ReactNode;
  title: string;
  summary?: string;
  children: ReactNode;
  hidden?: boolean;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  if (hidden) return null;
  return (
    <section>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className={`fx-card flex w-full items-center gap-3 rounded-2xl border bg-surface px-4 min-h-[56px] text-left ${open ? 'border-accent/40' : 'border-line'}`}
      >
        {icon && <span className="shrink-0 text-muted">{icon}</span>}
        <span className="flex-1 min-w-0 text-sm font-semibold">{title}</span>
        {summary && !open && <span className="max-w-[45%] truncate text-xs text-muted">{summary}</span>}
        <ChevronDown size={16} className={`shrink-0 text-muted transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0, overflow: 'hidden' }}
            // Unclipped once open, so focus rings and pickers can reach past it.
            animate={{ height: 'auto', opacity: 1, transitionEnd: { overflow: 'visible' } }}
            exit={{ height: 0, opacity: 0, overflow: 'hidden' }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
          >
            <div className="pt-2">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
