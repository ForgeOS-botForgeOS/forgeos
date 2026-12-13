import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Share2, Download, Copy } from 'lucide-react';
import { Screen } from '../components/Screen';
import { Card } from '../components/ui';
import { WeeklyWrapPage } from '../components/wrap/WeeklyWrapPage';
import { PalettePicker } from '../components/wrap/PalettePicker';
import { useWorkout } from '../state/workoutStore';
import { useUser } from '../state/userStore';
import { useNutrition } from '../state/nutritionStore';
import { useSettings } from '../state/settingsStore';
import { buildWeeklyWrap, defaultWeekDay, mondayOf, shiftWeek } from '../lib/weeklyWrap';
import { buildWeeklyText, weekLabel } from '../lib/weeklyWrapText';
import { generateWeeklyCard } from '../lib/weeklyWrapCard';
import { paletteFromHues, paletteGradient, resolvePalette } from '../lib/wrapPalettes';
import { shareImage } from '../lib/shareImage';
import { downloadDataUrl } from '../lib/shareCard';
import { haptic } from '../lib/haptics';
import { toast } from '../lib/toast';
import { useLocale, useT } from '../lib/i18n';

const EMPTY_WEEK_PALETTE = paletteFromHues(205, 245);

// The Weekly Wrap: one page with everything a coach needs — sent as a picture
// or as plain text. The arrows step through earlier weeks.
export default function WeeklyWrap() {
  const navigate = useNavigate();
  const t = useT();
  const locale = useLocale();
  const history = useWorkout((s) => s.history);
  const prs = useWorkout((s) => s.prs);
  const profile = useUser((s) => s.profile);
  const weighIns = useUser((s) => s.weighIns);
  const food = useNutrition((s) => s.log);
  const weeklyGoal = useSettings((s) => s.weeklyGoal);
  const paletteId = useSettings((s) => s.wrapPalette);
  const name = profile?.name || t('Athlete');

  const [day, setDay] = useState(() => defaultWeekDay(history));
  const wrap = useMemo(
    () => buildWeeklyWrap({ history, prs, day, weeklyGoal, weighIns, food, macros: profile?.macros }),
    [history, prs, day, weeklyGoal, weighIns, food, profile?.macros],
  );
  const thisMonday = mondayOf(new Date()).getTime();
  const shownMonday = mondayOf(day).getTime();
  const oldest = useMemo(() => history.reduce((min, w) => (w.date < min ? w.date : min), new Date().toISOString()), [history]);
  const canBack = shownMonday > new Date(oldest).getTime();
  const canForward = shownMonday < thisMonday;
  const label = wrap ? weekLabel(wrap, locale) : mondayOf(day).toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });

  const autoPalette = wrap?.palette ?? EMPTY_WEEK_PALETTE;
  const palette = resolvePalette(paletteId, autoPalette);
  const fileName = wrap ? `forge-week-${wrap.weekStartKey}.png` : 'forge-week.png';
  const textOpts = { t, locale, name };

  function card(): string {
    if (!wrap) return '';
    try { return generateWeeklyCard(wrap, palette, textOpts); } catch { return ''; }
  }
  function save() {
    const url = card();
    if (!url) { toast(t('Could not draw the picture'), 'error'); return; }
    downloadDataUrl(url, fileName);
    haptic('success');
    toast(t('Weekly wrap saved'), 'success');
  }
  async function shareImg() {
    const url = card();
    if (!url || !wrap) { toast(t('Could not draw the picture'), 'error'); return; }
    const r = await shareImage(url, fileName, t('Weekly wrap'), buildWeeklyText(wrap, textOpts));
    if (r === 'cancelled') return;
    if (r === 'shared') { haptic('success'); return; }
    save(); // the app's WebView cannot share files: the picture is saved instead
  }
  async function sendText() {
    if (!wrap) return;
    const text = buildWeeklyText(wrap, textOpts);
    const nav = navigator as Navigator & { share?: (d: { text: string; title?: string }) => Promise<void> };
    if (typeof nav.share === 'function') {
      try { await nav.share({ title: t('Weekly wrap'), text }); return; } catch (e) {
        if (e instanceof Error && e.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      haptic('success');
      toast(t('Copied: paste it into the chat with your coach'), 'success');
    } catch {
      toast(t('Could not copy the text'), 'error');
    }
  }

  return (
    <Screen title={t('Weekly wrap')} subtitle={t('One page for your coach')}>
      <div className="flex items-center justify-between">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1 text-muted text-sm min-h-[44px] pr-3"><ChevronLeft size={16} /> {t('common.back')}</button>
        <div className="flex items-center gap-1">
          <button onClick={() => setDay((d) => shiftWeek(d, -1))} disabled={!canBack} aria-label={t('Previous week')} className="grid place-items-center w-10 h-10 rounded-full bg-surface-2 disabled:opacity-30"><ChevronLeft size={18} /></button>
          <span className="text-xs font-semibold min-w-[8.5rem] text-center">{label}</span>
          <button onClick={() => setDay((d) => shiftWeek(d, 1))} disabled={!canForward} aria-label={t('Next week')} className="grid place-items-center w-10 h-10 rounded-full bg-surface-2 disabled:opacity-30"><ChevronRight size={18} /></button>
        </div>
      </div>

      {!wrap && (
        <Card className="text-center py-8 space-y-1">
          <p className="text-2xl">🌱</p>
          <p className="text-sm text-muted">{t('No finished workouts in this week.')}</p>
        </Card>
      )}

      {wrap && (
        <>
          <motion.div
            key={wrap.weekStartKey}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 26 }}
            className="relative overflow-hidden rounded-3xl p-4 text-white shadow-xl"
            style={{ background: paletteGradient(palette) }}
          >
            <span aria-hidden="true" className="absolute -top-20 -right-16 w-60 h-60 rounded-full blur-3xl opacity-40" style={{ background: palette.glow }} />
            <div className="relative"><WeeklyWrapPage wrap={wrap} name={name} /></div>
          </motion.div>

          <div>
            <p className="text-[11px] uppercase tracking-wide text-muted">{t('Colours')}</p>
            <PalettePicker autoPalette={autoPalette} tone="app" />
          </div>

          <div className="space-y-2">
            <button onClick={() => void shareImg()} className="w-full rounded-2xl bg-accent text-black font-bold py-3.5 flex items-center justify-center gap-2 active:scale-[0.98] transition"><Share2 size={17} /> {t('Send to my coach')}</button>
            <div className="grid grid-cols-2 gap-2">
              <button onClick={save} className="rounded-2xl bg-surface-2 font-semibold py-3 flex items-center justify-center gap-2 text-sm active:scale-[0.98] transition"><Download size={15} /> {t('Save picture')}</button>
              <button onClick={() => void sendText()} className="rounded-2xl bg-surface-2 font-semibold py-3 flex items-center justify-center gap-2 text-sm active:scale-[0.98] transition"><Copy size={15} /> {t('Send as text')}</button>
            </div>
            <p className="text-[11px] text-muted text-center">{t('The picture is the page above. The text version has the same numbers and works in any chat.')}</p>
          </div>
        </>
      )}
    </Screen>
  );
}
