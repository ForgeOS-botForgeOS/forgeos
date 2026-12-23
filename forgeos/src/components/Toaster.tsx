import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, Info, AlertTriangle } from 'lucide-react';
import { useToast } from '../lib/toast';
import { useRest } from '../state/restStore';
import { SPRING_POP } from '../lib/motion';
import { haptic } from '../lib/haptics';
import { Confetti } from './Celebrate';

const ICONS = {
  success: <CheckCircle2 size={16} className="text-success" />,
  info: <Info size={16} className="text-accent-2" />,
  error: <AlertTriangle size={16} className="text-danger" />,
};

// App-wide toast stack + confetti bursts. Mounted once inside the phone frame.
export function Toaster() {
  const toasts = useToast((s) => s.toasts);
  const dismiss = useToast((s) => s.dismiss);
  const celebrating = useToast((s) => s.celebrating);
  const resting = useRest((s) => s.clock != null);
  const [burst, setBurst] = useState(0);

  useEffect(() => {
    if (celebrating === 0) return;
    setBurst((b) => b + 1);
    const t = setTimeout(() => setBurst((b) => Math.max(0, b - 1)), 2000);
    return () => clearTimeout(t);
  }, [celebrating]);

  return (
    <>
      <AnimatePresence>{burst > 0 && <div className="pointer-events-none absolute inset-0 z-[85]"><Confetti /></div>}</AnimatePresence>

      <div
        role="status"
        aria-live="polite"
        // Above the rest pill when there is one, so neither hides the other.
        className={`pointer-events-none absolute inset-x-0 z-[90] flex flex-col items-center gap-2 px-4 ${resting ? 'bottom-[130px]' : 'bottom-24'}`}
      >
        <AnimatePresence mode="popLayout">
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ y: 24, opacity: 0, scale: 0.95 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 12, opacity: 0, scale: 0.96, transition: { duration: 0.15 } }}
              transition={SPRING_POP}
              // Flick it down, the way it came, or just tap it.
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0.08, bottom: 0.7 }}
              onDragEnd={(_, info) => { if (info.offset.y > 24 || info.velocity.y > 300) dismiss(t.id); }}
              onClick={() => dismiss(t.id)}
              style={{ touchAction: 'none' }}
              className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-line bg-surface-2/95 px-4 py-2.5 text-sm shadow-lg backdrop-blur"
            >
              {ICONS[t.type]}
              <span className="truncate">{t.message}</span>
              {t.action && (
                <button
                  onClick={(e) => { e.stopPropagation(); haptic('tap'); t.action?.run(); dismiss(t.id); }}
                  className="-my-2.5 -mr-4 shrink-0 min-h-[44px] pl-3 pr-4 font-bold text-accent"
                >
                  {t.action.label}
                </button>
              )}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
