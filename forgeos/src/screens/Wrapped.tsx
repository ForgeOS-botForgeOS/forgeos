import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Share2, Download } from 'lucide-react';
import { Screen } from '../components/Screen';
import { Card } from '../components/ui';
import { WrapRecap } from '../components/wrap/WrapRecap';
import { PalettePicker } from '../components/wrap/PalettePicker';
import { celebrate, toast } from '../lib/toast';
import { useWorkout } from '../state/workoutStore';
import { useUser } from '../state/userStore';
import { useGami } from '../state/gamificationStore';
import { useSettings } from '../state/settingsStore';
import { rankForXp, rankLabel } from '../data/ranks';
import { buildMonthlyRecap, buildWrapped, lastCompletedMonth, monthPalette, shiftMonth } from '../lib/wrapped';
import { paletteGradient, resolvePalette } from '../lib/wrapPalettes';
import { generateWrapCard } from '../lib/wrapCard';
import { shareImage } from '../lib/shareImage';
import { downloadDataUrl } from '../lib/shareCard';
import { haptic } from '../lib/haptics';
import { useT, useLocale } from '../lib/i18n';

// Forge Wrapped — a month as one story card, in the palette you pick, with the
// arrows stepping back through every month you trained.
export default function Wrapped() {
  const navigate = useNavigate();
  const t = useT();
  const locale = useLocale();
  const history = useWorkout((s) => s.history);
  const prs = useWorkout((s) => s.prs);
  const name = useUser((s) => s.profile?.name ?? 'Athlete');
  const xp = useGami((s) => s.xp);
  const paletteId = useSettings((s) => s.wrapPalette);
  const [offset, setOffset] = useState(0); // months back from the last completed one

  const latest = lastCompletedMonth(Date.now());
  const month = shiftMonth(latest.year, latest.monthIndex, -offset);
  const wrapped = useMemo(
    () => buildWrapped(history, prs, month.year, month.monthIndex, locale),
    [history, prs, month.year, month.monthIndex, locale],
  );
  const monthLabel = new Date(month.year, month.monthIndex, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
  const oldest = useMemo(() => history.reduce((min, w) => (w.date < min ? w.date : min), new Date().toISOString()), [history]);
  const canGoBack = new Date(month.year, month.monthIndex, 1).getTime() > new Date(oldest).getTime();
  // The month in progress is allowed too: a recap mid-month is still useful.
  const canGoForward = offset > -1;

  const autoPalette = monthPalette(month.monthIndex);
  const palette = resolvePalette(paletteId, autoPalette);
  const recap = useMemo(
    () => (wrapped ? buildMonthlyRecap(wrapped, t, locale, name, rankLabel(rankForXp(xp).tier)) : null),
    [wrapped, t, locale, name, xp],
  );

  // A recap is a small ceremony — confetti once per visit.
  const celebrated = useRef(false);
  useEffect(() => {
    if (wrapped && !celebrated.current) {
      celebrated.current = true;
      celebrate();
    }
  }, [wrapped]);

  const cardName = wrapped ? `forge-wrapped-${wrapped.monthKey}.png` : 'forge-wrapped.png';
  const card = () => (recap ? generateWrapCard({ palette, seed: month.monthIndex * 13 + month.year }, recap) : '');

  function save() {
    const url = card();
    if (!url) { toast(t('wrap.cardError'), 'error'); return; }
    downloadDataUrl(url, cardName);
    haptic('success');
    toast(t('wrap.cardSaved'), 'success');
  }
  async function share() {
    const url = card();
    if (!url || !recap) { toast(t('wrap.cardError'), 'error'); return; }
    const r = await shareImage(url, cardName, recap.title, `${recap.kicker} · ${recap.title}`);
    if (r === 'cancelled') return;
    if (r === 'shared') { haptic('success'); return; }
    save(); // no file sharing here (the app's WebView): save the picture instead
  }

  return (
    <Screen title={t('wrap.title')} subtitle={monthLabel}>
      <div className="flex items-center justify-between">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-muted text-sm min-h-[44px] pr-3"><ChevronLeft size={16} /> {t('common.back')}</button>
        <div className="flex items-center gap-1">
          <button onClick={() => setOffset((o) => o + 1)} disabled={!canGoBack} aria-label={t('Previous month')} className="grid place-items-center w-10 h-10 rounded-full bg-surface-2 disabled:opacity-30"><ChevronLeft size={18} /></button>
          <span className="text-sm font-semibold min-w-[8rem] text-center">{monthLabel}</span>
          <button onClick={() => setOffset((o) => o - 1)} disabled={!canGoForward} aria-label={t('Next month')} className="grid place-items-center w-10 h-10 rounded-full bg-surface-2 disabled:opacity-30"><ChevronRight size={18} /></button>
        </div>
      </div>

      {!wrapped && (
        <Card className="text-center py-8 space-y-1">
          <p className="text-2xl">🌱</p>
          <p className="text-sm text-muted">{offset === 0 ? t('wrap.empty') : t('No finished workouts in {month}.', { month: monthLabel })}</p>
        </Card>
      )}

      {wrapped && recap && (
        <>
          <motion.div
            key={`${wrapped.monthKey}-${paletteId}`}
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            className="relative overflow-hidden rounded-3xl p-4 text-white shadow-xl"
            style={{ background: paletteGradient(palette) }}
          >
            <span aria-hidden="true" className="absolute -top-16 -left-12 w-56 h-56 rounded-full blur-3xl opacity-50" style={{ background: palette.glow }} />
            <div className="relative"><WrapRecap recap={recap} /></div>
          </motion.div>

          <div>
            <p className="text-[11px] uppercase tracking-wide text-muted">{t('Colours')}</p>
            <PalettePicker autoPalette={autoPalette} tone="app" />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => void share()} className="rounded-2xl bg-accent text-black font-bold py-3 flex items-center justify-center gap-2 active:scale-[0.98] transition"><Share2 size={16} /> {t('ww.recap.share')}</button>
            <button onClick={save} className="rounded-2xl bg-surface-2 font-semibold py-3 flex items-center justify-center gap-2 active:scale-[0.98] transition"><Download size={16} /> {t('wrap.saveCard')}</button>
          </div>
        </>
      )}
    </Screen>
  );
}
