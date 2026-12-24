import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { CameraOff, Flashlight, Images, RefreshCw, RotateCcw, Sparkles, X } from 'lucide-react';
import { plateRoundness, SHOT_ANGLE, type CoachHint, type ShotKind } from '../../lib/foodCamera';
import { useFoodCamera, type FoodCamera as Cam } from '../../state/useFoodCamera';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { EASE_OUT } from '../../lib/motion';
import { Button } from '../ui';

// The guided food camera. The dashed plate is where a plate should appear; the
// solid line is how a plate looks from the way the phone is held right now.
// Tilt until they meet. Then an optional second photo from above, a chance to
// say what the food is, and off it goes.

const MAX_PHOTOS = 2;
const RING_W = 300;
const RING_BOX = 320;

const HINTS: Record<CoachHint, string> = {
  dark: 'Too dark: more light, please',
  glare: 'Too bright: turn away from the light',
  higher: 'Hold it higher and look down more',
  lower: 'Go lower, more from the side',
  still: 'Hold still…',
  ready: 'Perfect, take it',
  'no-sensor': 'Fit the plate inside the line',
};

export function FoodCamera({ open, busy, error, onClose, onAnalyse }: {
  open: boolean;
  busy: boolean;
  /** Why the last attempt failed. The photos stay, so trying again is one tap. */
  error: string | null;
  onClose: () => void;
  onAnalyse: (photos: File[], note: string) => void;
}) {
  const root = typeof document === 'undefined' ? null : document.getElementById('phone-root');
  const tree = (
    <AnimatePresence>
      {open && <CameraScreen key="food-camera" busy={busy} error={error} onClose={onClose} onAnalyse={onAnalyse} />}
    </AnimatePresence>
  );
  return root ? createPortal(tree, root) : tree;
}

function CameraScreen({ busy, error, onClose, onAnalyse }: { busy: boolean; error: string | null; onClose: () => void; onAnalyse: (photos: File[], note: string) => void }) {
  const t = useT();
  const [photos, setPhotos] = useState<File[]>([]);
  const [reviewing, setReviewing] = useState(false);
  const [note, setNote] = useState('');
  const pickRef = useRef<HTMLInputElement>(null);
  const shooting = useRef(false);
  const shot: ShotKind = photos.length === 0 ? 'side' : 'top';
  const cam = useFoodCamera({ active: !reviewing, shot });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  function add(files: File[]) {
    const next = [...photos, ...files].slice(0, MAX_PHOTOS);
    setPhotos(next);
    if (next.length >= MAX_PHOTOS) setReviewing(true);
  }
  async function shoot() {
    if (shooting.current || cam.state !== 'live') return;
    shooting.current = true;
    haptic('tap');
    const file = await cam.capture();
    shooting.current = false;
    if (file) add([file]);
  }
  function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = '';
    if (!files.length) return;
    add(files);
    setReviewing(true);
  }
  function startOver() {
    setPhotos([]);
    setReviewing(false);
  }

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label={t('Photo of your food')}
      data-noswipe
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.16 } }}
      transition={{ duration: 0.22, ease: EASE_OUT }}
      className="absolute inset-0 z-[60] flex flex-col overflow-hidden bg-black text-white"
    >
      <input ref={pickRef} type="file" accept="image/*" multiple className="hidden" onChange={onPick} />
      {!reviewing && <video ref={cam.videoRef} muted playsInline className="absolute inset-0 h-full w-full object-cover" />}

      <div className="relative z-10 flex items-center justify-between gap-2 bg-gradient-to-b from-black/70 to-transparent px-4 pb-8 pt-[max(1rem,env(safe-area-inset-top))]">
        <RoundButton label={t('Close')} onClick={onClose}><X size={20} /></RoundButton>
        <p className="text-center text-sm font-semibold" aria-live="polite">
          {reviewing ? t('Ready to analyse') : shot === 'side' ? t('1 of 2 · From the side') : t('2 of 2 · From above')}
        </p>
        {!reviewing && cam.canTorch
          ? <RoundButton label={t('Torch')} pressed={cam.torchOn} onClick={cam.toggleTorch}><Flashlight size={18} /></RoundButton>
          : <span className="w-11" />}
      </div>

      {reviewing ? (
        <ReadyStep photos={photos} note={note} setNote={setNote} busy={busy} error={error} onRetake={startOver} onAnalyse={() => onAnalyse(photos, note)} />
      ) : (
        <>
          <div className="pointer-events-none relative z-10 flex flex-1 flex-col items-center justify-center gap-5">
            {cam.state === 'live' && <PlateGuide cam={cam} shot={shot} />}
            {cam.state === 'live' && <HintPill hint={cam.hint} />}
            {cam.state === 'starting' && <p className="text-sm text-white/80">{t('Starting the camera…')}</p>}
            {(cam.state === 'denied' || cam.state === 'unavailable') && (
              <div className="pointer-events-auto mx-8 space-y-4 text-center">
                <CameraOff className="mx-auto" size={32} />
                <p className="text-sm">{cam.state === 'denied' ? t('The camera is blocked. Allow it for ForgeOS in your phone settings, or pick a photo.') : t('The camera could not start. Pick a photo instead.')}</p>
                <div className="flex justify-center gap-2">
                  <Button variant="ghost" className="flex items-center gap-2" onClick={cam.retry}><RefreshCw size={15} /> {t('Try again')}</Button>
                  <Button className="flex items-center gap-2" onClick={() => pickRef.current?.click()}><Images size={15} /> {t('Pick a photo')}</Button>
                </div>
              </div>
            )}
            {cam.state === 'live' && cam.needsTiltPermission && (
              <button onClick={cam.askTiltPermission} className="pointer-events-auto min-h-[44px] rounded-full bg-white/15 px-4 text-sm font-medium">{t('Turn on the angle guide')}</button>
            )}
          </div>

          <div className="relative z-10 space-y-4 bg-gradient-to-t from-black/80 to-transparent px-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-8">
            <p className="text-center text-sm font-medium text-white [text-shadow:0_1px_4px_black]">
              {shot === 'side' ? t('Put a fork next to the plate: it shows the real size.') : t('Same plate, straight from above. It makes the weight more exact.')}
            </p>
            <div className="grid grid-cols-3 items-center">
              <div className="justify-self-start">
                {photos.length ? <Thumb file={photos[0]} className="h-14 w-14" /> : <RoundButton label={t('Pick a photo')} onClick={() => pickRef.current?.click()}><Images size={20} /></RoundButton>}
              </div>
              <button
                onClick={() => void shoot()}
                disabled={cam.state !== 'live'}
                aria-label={t('Take the photo')}
                className="justify-self-center rounded-full border-4 p-1 transition-colors duration-200 disabled:opacity-40"
                style={{ borderColor: cam.hint === 'ready' ? 'rgb(var(--success))' : 'white' }}
              >
                <span className="block h-14 w-14 rounded-full bg-white" />
              </button>
              <div className="justify-self-end">
                {photos.length > 0 && <button onClick={() => setReviewing(true)} className="min-h-[44px] rounded-full bg-white/15 px-4 text-sm font-semibold">{t('Skip')}</button>}
              </div>
            </div>
          </div>
        </>
      )}
    </motion.div>
  );
}

/** Drawn straight to the DOM: the sensor is far too chatty for React state. */
function PlateGuide({ cam, shot }: { cam: Cam; shot: ShotKind }) {
  const live = useRef<SVGEllipseElement>(null);
  const { angleRef } = cam;
  useEffect(() => {
    let raf = 0;
    const draw = () => {
      const angle = angleRef.current;
      const el = live.current;
      if (el) {
        el.style.opacity = angle === null ? '0' : '1';
        if (angle !== null) el.setAttribute('ry', String((RING_W / 2) * plateRoundness(angle)));
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [angleRef]);

  const ready = cam.hint === 'ready';
  useEffect(() => { if (ready) haptic('tick'); }, [ready]);
  const colour = ready ? 'rgb(var(--success))' : 'white';
  return (
    <svg width={RING_BOX} height={RING_BOX} viewBox={`0 0 ${RING_BOX} ${RING_BOX}`} aria-hidden="true" className="max-w-full drop-shadow-[0_0_6px_rgba(0,0,0,0.6)]">
      {/* Scaled, not resized: framer animates transforms, and an ellipse is a squashed circle. */}
      <motion.circle cx={RING_BOX / 2} cy={RING_BOX / 2} r={RING_W / 2} initial={false} animate={{ scaleY: plateRoundness(SHOT_ANGLE[shot].target) }} transition={{ duration: 0.35, ease: EASE_OUT }} vectorEffect="non-scaling-stroke" fill="rgb(255 255 255 / 0.06)" stroke={colour} strokeWidth={3} strokeDasharray="9 9" />
      <ellipse ref={live} cx={RING_BOX / 2} cy={RING_BOX / 2} rx={RING_W / 2} ry={RING_W / 2} fill="none" stroke={colour} strokeWidth={4} style={{ opacity: 0, transition: 'stroke 200ms ease' }} />
    </svg>
  );
}

function HintPill({ hint }: { hint: CoachHint | null }) {
  const t = useT();
  const ready = hint === 'ready';
  return (
    <p role="status" className={`min-h-[36px] rounded-full px-4 py-2 text-sm font-semibold transition-colors duration-200 ${ready ? 'bg-success text-black' : 'bg-black/60 text-white'}`}>
      {t(HINTS[hint ?? 'no-sensor'])}
    </p>
  );
}

function ReadyStep({ photos, note, setNote, busy, error, onRetake, onAnalyse }: { photos: File[]; note: string; setNote: (v: string) => void; busy: boolean; error: string | null; onRetake: () => void; onAnalyse: () => void }) {
  const t = useT();
  return (
    <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="flex min-h-0 flex-1 gap-2">
        {photos.map((p, i) => <Thumb key={i} file={p} className={`min-w-0 flex-1 ${busy ? 'food-scanning' : ''}`} />)}
      </div>
      {error && <p role="alert" className="rounded-xl bg-white/10 px-4 py-3 text-sm">{error}</p>}
      <label className="block space-y-1.5">
        <span className="text-xs text-white/80">{t('Know what it is? Tell the AI (optional)')}</span>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={200}
          disabled={busy}
          placeholder={t('e.g. pork schnitzel fried in oil, 200 g potatoes')}
          className="w-full rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-base text-white outline-none placeholder:text-white/50 focus:border-white/60"
        />
      </label>
      <div className="flex gap-2">
        <button onClick={onRetake} disabled={busy} className="flex min-h-[48px] items-center gap-2 rounded-xl bg-white/10 px-4 text-sm font-semibold disabled:opacity-40"><RotateCcw size={16} /> {t('Retake')}</button>
        <Button className="flex flex-1 items-center justify-center gap-2" disabled={busy} onClick={onAnalyse}><Sparkles size={16} /> {busy ? t('Looking at your food…') : error ? t('Try again') : t('Analyse')}</Button>
      </div>
    </div>
  );
}

function Thumb({ file, className }: { file: File; className: string }) {
  const t = useT();
  const [url, setUrl] = useState('');
  useEffect(() => {
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return (
    <motion.div initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.2, ease: EASE_OUT }} className={`relative overflow-hidden rounded-2xl bg-white/10 ${className}`}>
      {url && <img src={url} alt={t('Photo of your food')} className="absolute inset-0 h-full w-full object-cover" />}
    </motion.div>
  );
}

function RoundButton({ label, pressed, onClick, children }: { label: string; pressed?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-label={label} aria-pressed={pressed} className={`flex h-11 w-11 items-center justify-center rounded-full ${pressed ? 'bg-white text-black' : 'bg-black/45 text-white'}`}>{children}</button>
  );
}
