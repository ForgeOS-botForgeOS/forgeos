import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, SlidersHorizontal, Coins, Cloud, History, Sparkles, Zap, Palette, MapPin, RefreshCw, BookOpen, Music, Lock, CalendarDays, LogOut, Languages, Trophy, Bell, Database, HelpCircle, Shield, Globe2, LineChart, Smartphone, Download, Pencil, Watch, Gift, Check, Target, MessageCircle, Send } from 'lucide-react';
import { Screen } from '../components/Screen';
import { Card, Button, Toggle, Badge, SectionTitle, Pill, Fold, Sheet } from '../components/ui';
import { DeleteAccountPanel } from '../components/DeleteAccount';
import { useSocial } from '../state/socialStore';
import { unblockUserRemote } from '../lib/moderation';
import { ModeSwitch } from '../components/ModeSwitch';
import { AppIconPicker } from '../components/AppIconPicker';
import { FeedbackLink } from '../components/Feedback';
import { hashPasscode } from '../lib/appLock';
import { pushMyActivity } from '../lib/activitySync';
import { configureBackgroundSync } from '../lib/healthConnect';
import { checkForApkUpdate } from '../lib/appUpdate';
import { installApkUpdate } from '../lib/webUpdate';
import { useHealth } from '../state/healthStore';
import { useSettings } from '../state/settingsStore';
import { useUser } from '../state/userStore';
import { useGami } from '../state/gamificationStore';
import { rankForXp, rankLabel } from '../data/ranks';
import { pendingCount, syncQueue } from '../lib/offlineQueue';
import { useT, LANGUAGES } from '../lib/i18n';
import { QUOTE_GENRES } from '../data/quotes';
import { requestNotifyPermission } from '../lib/reminders';
import { exportData, importData } from '../lib/backup';
import { useCosmetics } from '../state/cosmeticsStore';
import { useAchievements } from '../state/useAchievements';
import { useTrainer } from '../state/trainerStore';
import { cosmeticById } from '../data/cosmetics';
import { openTutorial } from '../components/Tutorial';
import { ChangePasswordSheet, PasscodeSheet } from '../components/SecuritySheets';
import { toast } from '../lib/toast';
import { isPlaceholderGym } from '../lib/geo';
import { askConfirm } from '../lib/dialog';
import { pushCloudBackup, pullCloudBackup, cloudSyncAvailable } from '../lib/cloudSync';
import { signOutEverywhere } from '../lib/supabase';
import { useWorkout } from '../state/workoutStore';
import { useQuotes } from '../state/quoteStore';
import { ACHIEVEMENTS } from '../data/achievements';
import { shareProfile, generateProfileCard, type PublicProfile } from '../lib/profileShare';
import { downloadDataUrl } from '../lib/shareCard';
import { EXERCISES } from '../data/exercises';
import type { DesignMode, ThemeId, Goal, SetRowDetail } from '../types';
import { buildWeekPlan } from './onboarding/planGenerator';
import { phaseSpans, goalNudge, GOAL_LABEL } from '../lib/goalPhases';
import { haptic } from '../lib/haptics';

const GOALS: { id: Goal; label: string; emoji: string }[] = [
  { id: 'lose', label: 'Lose fat', emoji: '🔥' },
  { id: 'maintain', label: 'Maintain', emoji: '🧭' },
  { id: 'gain', label: 'Build muscle', emoji: '📈' },
  { id: 'recomp', label: 'Recomp', emoji: '⚖️' },
  { id: 'strength', label: 'Get stronger', emoji: '🏋️' },
];

const DESIGN_MODES: { id: DesignMode; name: string; icon: typeof Activity; desc: string }[] = [
  { id: 'v2', name: 'Tempo', icon: Activity, desc: 'Condensed italic type, live meters and sweeping charts' },
  { id: 'nova', name: 'Nova', icon: Sparkles, desc: 'Gradient glass: soft type, vivid gradients, a floating nav' },
  { id: 'bolt', name: 'Bolt', icon: Zap, desc: 'Bold editorial: grotesque type, flat high-contrast blocks, hard shadows' },
  { id: 'classic', name: 'Legacy', icon: History, desc: 'The original ForgeOS look, kept for comparison' },
];

const SET_FOCUS: { id: SetRowDetail; label: string }[] = [
  { id: 'subtarget', label: 'Sub-targets' },
  { id: 'weight', label: 'Big weight' },
  { id: 'reps', label: 'Big reps' },
];

const THEMES: { id: ThemeId; name: string; locked: boolean; unlockRank: string }[] = [
  { id: 'forge-dark', name: 'Forge Dark', locked: false, unlockRank: '' },
  { id: 'nebula', name: 'Nebula', locked: false, unlockRank: '' },
  { id: 'sunset-blaze', name: 'Sunset Blaze', locked: false, unlockRank: '' },
  { id: 'iron-dawn', name: 'Iron Dawn', locked: false, unlockRank: '' },
  { id: 'crimson-titan', name: 'Crimson Titan', locked: false, unlockRank: '' },
  { id: 'arctic-steel', name: 'Arctic Steel', locked: false, unlockRank: '' },
  { id: 'daybreak-light', name: 'Daybreak (light)', locked: false, unlockRank: '' },
  { id: 'paper-light', name: 'Paper (light)', locked: false, unlockRank: '' },
  { id: 'midnight-ocean', name: 'Midnight Ocean', locked: false, unlockRank: '' },
  { id: 'forest-moss', name: 'Forest Moss', locked: false, unlockRank: '' },
  { id: 'rose-quartz', name: 'Rose Quartz', locked: false, unlockRank: '' },
  { id: 'volcanic-ash', name: 'Volcanic Ash', locked: false, unlockRank: '' },
  { id: 'emerald-forge', name: 'Emerald Forge', locked: true, unlockRank: 'Gold' },
  { id: 'cyber-lime', name: 'Cyber Lime', locked: true, unlockRank: 'Gold' },
  { id: 'obsidian-platinum', name: 'Obsidian Platinum', locked: true, unlockRank: 'Platinum' },
  { id: 'royal-amethyst', name: 'Royal Amethyst', locked: true, unlockRank: 'Platinum' },
  { id: 'synthwave', name: 'Synthwave', locked: true, unlockRank: 'Legend' },
  { id: 'blood-moon', name: 'Blood Moon', locked: true, unlockRank: 'Legend' },
  { id: 'solar-flare', name: 'Solar Flare', locked: true, unlockRank: 'Strongman' },
  { id: 'champions-forge', name: 'Champion’s Forge', locked: true, unlockRank: 'Apex Forged 🏆' },
];

const RANK_ORDER = ['Bronze', 'Silver', 'Gold', 'Platinum', 'Legend', 'Strongman'];

export default function Profile() {
  const tr = useT();
  const t = useT();
  const s = useSettings();
  const profile = useUser((u) => u.profile);
  const reset = useUser((u) => u.reset);
  const updateProfile = useUser((u) => u.updateProfile);
  const weekPlan = useUser((u) => u.weekPlan);
  const setWeekPlan = useUser((u) => u.setWeekPlan);
  const weighIns = useUser((u) => u.weighIns);
  const goalHistory = useUser((u) => u.goalHistory);
  const [editingName, setEditingName] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const xp = useGami((g) => g.xp);
  const navigate = useNavigate();
  const [pending, setPending] = useState(0);
  const [gymBusy, setGymBusy] = useState(false);
  const [gymMsg, setGymMsg] = useState<string | null>(null);
  const [pwSheet, setPwSheet] = useState(false);
  const [passcodeSheet, setPasscodeSheet] = useState<null | 'set' | 'change'>(null);
  const [cloudConfirm, setCloudConfirm] = useState(false);
  const backupFileRef = useRef<HTMLInputElement>(null);
  const [updateReady, setUpdateReady] = useState(false);
  const [updating, setUpdating] = useState(false);
  useEffect(() => { void checkForApkUpdate().then((u) => setUpdateReady(u.available)); }, []);

  // One-tap core update: the app downloads the APK itself and Android's
  // installer takes over. Old APKs without the native method fall back to the
  // classic download page.
  async function handleApkUpdate() {
    setUpdating(true);
    toast(tr('Getting the update… Android will ask you to confirm 📲'), 'info');
    const started = await installApkUpdate();
    setUpdating(false);
    if (!started) navigate('/download');
  }
  const equippedTitle = useCosmetics((c) => c.equippedTitle);
  const equippedFrame = useCosmetics((c) => c.equippedFrame);
  const equippedBadge = useCosmetics((c) => c.equippedBadge);
  const ownedCosmetics = useCosmetics((c) => c.owned);
  const pendingAchievements = useAchievements().pending.count;
  const trainerConsent = useTrainer((s) => s.hasConsent)();

  function saveName() {
    const next = nameDraft.trim();
    setEditingName(false);
    if (!next || next === profile?.name) return;
    updateProfile({ name: next });
    void pushMyActivity(); // let friends see the new name
    haptic('success');
    toast(tr('Name updated ✅'));
  }

  // `enabling`: called from the check-in toggle while the gym is still the
  // placeholder. The gym card's message is far down the screen, so answer with
  // a toast instead, and switch the check-in back off if there is no location.
  function setGymToHere(enabling = false) {
    const fail = (msg: string) => {
      setGymBusy(false);
      setGymMsg(msg);
      if (enabling) {
        s.set('geofenceEnabled', false);
        toast(`${msg} Set your gym in “Your gym” below.`, 'error');
      }
    };
    if (!navigator.geolocation) {
      fail('Location not available on this device.');
      return;
    }
    setGymBusy(true);
    setGymMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        s.set('gym', { ...s.gym, lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGymBusy(false);
        setGymMsg('Saved this spot as your gym ✅');
        if (enabling) toast(tr('Check-in on: this spot is now your gym ✅'));
        haptic('success');
      },
      () => fail('Couldn’t get your location (permission denied?).'),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }

  function toggleGeofence(on: boolean) {
    s.set('geofenceEnabled', on);
    if (on && isPlaceholderGym(s.gym)) setGymToHere(true);
  }

  function buildSummary(): PublicProfile {
    const w = useWorkout.getState();
    const g = useGami.getState();
    const q = useQuotes.getState();
    const { tier, index } = rankForXp(g.xp);
    const stats = {
      sessions: w.history.length,
      prs: w.prs.length,
      streak: g.streakDays,
      totalVolumeKg: w.history.reduce((a, x) => a + (x.totalVolumeKg ?? 0), 0),
      quotes: q.collected.length,
      coins: g.coins,
      rankIndex: index,
      heavyLifts: g.heavyLifts,
      cardioKm: w.history.reduce((a, x) => a + (x.cardio?.distanceKm ?? 0), 0),
      sleepNights8h: Object.values(useHealth.getState().days).filter((d) => (d.sleepMinutes ?? 0) >= 480).length,
      totalSteps: Object.values(useHealth.getState().days).reduce((a, d) => a + (d.steps ?? 0), 0),
    };
    const achievements = ACHIEVEMENTS.filter((a) => a.value(stats) >= a.goal).length;
    const bestLifts = [...w.prs].sort((a, b) => b.e1rm - a.e1rm).slice(0, 3).map((p) => ({ name: p.exerciseName, e1rm: p.e1rm }));
    return { name: profile?.name ?? 'Athlete', rank: rankLabel(tier), xp: g.xp, streak: g.weekStreak, sessions: w.history.length, achievements, title: title ?? undefined, bestLifts };
  }
  async function shareMyProfile() {
    const r = await shareProfile(buildSummary());
    if (r === 'copied') toast(tr('Public profile link copied to clipboard.'));
    else toast(tr('Profile shared 🔥'));
  }

  const { tier } = rankForXp(xp);
  const rankIdx = RANK_ORDER.indexOf(tier.name);

  useEffect(() => {
    void pendingCount().then(setPending);
  }, []);

  function themeUnlocked(t: (typeof THEMES)[number]) {
    if (!t.locked) return true;
    // An unknown `unlockRank` must never unlock anything: indexOf returns -1 and
    // every rank index is >= -1, which would hand out achievement-only themes.
    const needRank = RANK_ORDER.indexOf(t.unlockRank);
    if (needRank >= 0 && rankIdx >= needRank) return true;
    // Or bought in the Forge Shop / granted by an achievement.
    return ownedCosmetics.some((id) => cosmeticById(id)?.type === 'theme' && cosmeticById(id)?.value === t.id);
  }

  const title = equippedTitle ? cosmeticById(equippedTitle)?.value : null;
  const frame = equippedFrame ? cosmeticById(equippedFrame)?.value : null;
  const badge = equippedBadge ? cosmeticById(equippedBadge)?.value : null;

  return (
    <Screen title={profile?.name ?? tr('You')} subtitle={title ?? (profile?.email ?? `${profile?.authProvider ?? 'guest'} account`)}>
      {/* APK update nudge — only appears when a newer build is published */}
      {updateReady && (
        <Card className="border-accent/40 bg-accent/5 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-accent/15 flex items-center justify-center shrink-0"><Download size={18} className="text-accent" /></div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold">{tr('Core update ready')}</p>
            <p className="text-[11px] text-muted">{tr('Tap Update: the app fetches it and Android asks to confirm the install. Nothing is lost.')}</p>
          </div>
          <Button disabled={updating} onClick={() => { void handleApkUpdate(); }}>{updating ? tr('Getting it…') : tr('Update')}</Button>
        </Card>
      )}

      {/* Identity card with equipped cosmetics — V2 adds a rank·XP console line */}
      <Card className="flex items-center gap-3">
        <div className="relative w-14 h-14 shrink-0 rounded-full p-[3px]" style={{ background: frame ?? 'rgb(var(--line))' }}>
          <div className="w-full h-full rounded-full bg-surface-2 flex items-center justify-center text-lg font-extrabold text-accent">
            {(profile?.name ?? 'Y').slice(0, 2).toUpperCase()}
          </div>
          {badge && (
            <span aria-label={tr('Badge')} className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full border border-line bg-surface text-sm leading-none">
              {badge}
            </span>
          )}
        </div>
        <div className="flex-1 min-w-0">
          {editingName ? (
            <input
              autoFocus
              value={nameDraft}
              maxLength={24}
              onChange={(e) => setNameDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveName(); if (e.key === 'Escape') setEditingName(false); }}
              onBlur={saveName}
              placeholder={tr('Your name')}
              className="w-full rounded-lg bg-surface-2 border border-line px-2 py-1 text-sm font-bold"
            />
          ) : (
            <button
              onClick={() => { setNameDraft(profile?.name ?? ''); setEditingName(true); haptic('tap'); }}
              className={`flex items-center gap-1.5 text-left font-bold ${s.designMode === 'v2' ? 'uppercase italic text-lg leading-tight' : ''}`}
            >
              <span className="truncate">{profile?.name ?? tr('You')}</span>
              <Pencil size={13} className="text-muted shrink-0" />
            </button>
          )}
          {s.designMode === 'v2' && (
            <p className="text-[12px] mt-0.5" style={{ color: tier.color }}>{rankLabel(tier)} · <span className="font-mono text-muted">{xp.toLocaleString()} XP</span></p>
          )}
          {title && <p className="text-xs text-accent-2 font-semibold">“{title}”</p>}
        </div>
        <Button variant="ghost" className="py-1.5 shrink-0" onClick={() => navigate('/shop')}>{tr('Shop')}</Button>
      </Card>

      {/* How much app you want — Apprentice Mode lives here for everyone, so the
          way in and the way out are the same control in the same place. */}
      <ModeSwitch />

      {/* Goal — changing it recalculates your calories & macros */}
      <div>
        <SectionTitle action={<Target size={14} className="text-muted" />}>{tr('Your goal')}</SectionTitle>
        <div className="grid grid-cols-2 gap-2">
          {GOALS.map((g) => {
            const active = profile?.goal === g.id;
            return (
              <button
                key={g.id}
                onClick={() => { updateProfile({ goal: g.id }); haptic('success'); toast(`Goal set to ${g.label}: macros recalculated`); }}
                className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-sm text-left transition active:scale-[0.99] ${active ? 'border-accent bg-accent/10' : 'border-line bg-surface'}`}
              >
                <span>{g.emoji}</span>
                <span className="flex-1">{tr(g.label)}</span>
                {active && <Check size={14} className="text-accent shrink-0" />}
              </button>
            );
          })}
        </div>
        {profile?.macros && (
          <p className="text-[11px] text-muted mt-2">{tr('Now targeting')} <span className="font-mono text-text">{profile.macros.calories.toLocaleString()} kcal</span> · {profile.macros.proteinG}{tr('g protein: recalculated from your goal.')}</p>
        )}
        <Button
          variant="ghost"
          className="w-full justify-center mt-2"
          onClick={() => {
            const days = weekPlan?.days.filter((d) => !d.rest).length || s.weeklyGoal || 4;
            const style = profile?.quizAnswers?.['style']?.split(' · ')[0] ?? 'A bit of everything';
            setWeekPlan(buildWeekPlan(days, style, profile?.goal ?? 'recomp', { includeCardio: true }));
            haptic('success');
            toast(tr('Week plan re-tuned to your goal 🔁'));
            navigate('/plan');
          }}
        >
          <span className="flex items-center gap-2"><RefreshCw size={15} /> {tr('Re-tune my week plan to this goal')}</span>
        </Button>

        {/* Auto-suggest: nudge a goal switch when the weight trend stops matching */}
        {profile && goalNudge(profile.goal, weighIns) && (
          <div className="mt-2 rounded-xl bg-accent-2/10 border border-accent-2/30 px-3 py-2 text-[12px] flex gap-2">
            <span className="shrink-0">💡</span>
            <span>{goalNudge(profile.goal, weighIns)}</span>
          </div>
        )}

        {/* Phase history — your bulk / cut / maintain timeline */}
        {(goalHistory.length > 0 || profile) && (() => {
          const hist = goalHistory.length ? goalHistory : profile ? [{ goal: profile.goal, startISO: new Date().toISOString() }] : [];
          // A profile restored from an old backup can lack a goal: skip it instead of crashing the tab.
          const spans = phaseSpans(hist.filter((h) => h.goal in GOAL_LABEL));
          if (spans.length === 0) return null;
          return (
            <div className="mt-3">
              <p className="text-[10px] uppercase tracking-wide text-muted mb-1.5">{tr('Your phases')}</p>
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                {spans.map((sp, i) => (
                  <span key={i} className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] ${sp.current ? 'bg-accent/15 text-accent' : 'bg-surface-2 text-muted'}`}>
                    {GOAL_LABEL[sp.goal].emoji} {GOAL_LABEL[sp.goal].label} · {sp.current ? 'now' : `${sp.weeks} wk`}
                  </span>
                ))}
              </div>
            </div>
          );
        })()}
      </div>

      {/* Theme switcher */}
      <Fold icon={<Palette size={16} />} title={t('p.theme')} summary={THEMES.find((x) => x.id === s.theme)?.name}>
        <div className="grid grid-cols-2 gap-2">
          {THEMES.map((th) => {
            const unlocked = themeUnlocked(th);
            const active = s.theme === th.id;
            return (
              <button
                key={th.id}
                disabled={!unlocked}
                onClick={() => { s.set('theme', th.id); haptic('tap'); }}
                data-theme={th.id}
                className={`relative rounded-xl border p-3 text-left ${active ? 'border-accent ring-1 ring-accent' : 'border-line'} ${!unlocked ? 'opacity-50' : ''}`}
                style={{ background: 'rgb(var(--surface))' }}
              >
                <div className="flex gap-1 mb-2">
                  <span className="w-4 h-4 rounded-full" style={{ background: 'rgb(var(--accent))' }} />
                  <span className="w-4 h-4 rounded-full" style={{ background: 'rgb(var(--accent-2))' }} />
                  <span className="w-4 h-4 rounded-full" style={{ background: 'rgb(var(--surface-2))' }} />
                </div>
                <p className="text-sm font-medium flex items-center gap-1" style={{ color: 'rgb(var(--text))' }}>
                  {th.name} {!unlocked && <Lock size={12} />}
                </p>
                {!unlocked && <p className="text-[10px]" style={{ color: 'rgb(var(--muted))' }}>{th.unlockRank} {tr('rank · or buy in Shop')}</p>}
              </button>
            );
          })}
        </div>
        <div className="flex items-center justify-between mt-2">
          <div>
            <p className="text-sm">{tr('Auto day / night')}</p>
            <p className="text-[11px] text-muted">{tr('Light by day, dark at night')}</p>
          </div>
          <Toggle label={tr('Auto day / night')} checked={s.autoTheme} onChange={(v) => s.set('autoTheme', v)} />
        </div>
        <AppIconPicker />
        <div className={s.apprentice ? 'hidden' : 'mt-3'}>
          <p className="text-sm font-medium mb-2 flex items-center gap-1.5">{tr('App design')}</p>
          <div className="space-y-2" data-noswipe>
            {DESIGN_MODES.map((m) => {
              const active = s.designMode === m.id;
              return (
                <button
                  key={m.id}
                  onClick={() => { s.set('designMode', m.id); haptic('tap'); }}
                  className={`w-full text-left rounded-xl border px-4 py-3 flex items-center gap-3 transition active:scale-[0.99] ${active ? 'border-accent ring-1 ring-accent bg-accent/5' : 'border-line bg-surface hover:bg-surface-2'}`}
                >
                  <m.icon size={20} className={`shrink-0 ${active ? 'text-accent' : 'text-muted'}`} aria-hidden />
                  <span className="flex-1 min-w-0">
                    <span className="text-sm font-semibold block">{m.name}</span>
                    <span className="text-[11px] text-muted block">{m.desc}</span>
                  </span>
                  <span className={`w-4 h-4 rounded-full border-2 shrink-0 ${active ? 'border-accent bg-accent' : 'border-line'}`} />
                </button>
              );
            })}
          </div>
        </div>
      </Fold>

      {/* Language */}
      <div>
        <SectionTitle action={<Languages size={14} className="text-muted" />}>{t('p.language')}</SectionTitle>
        <div className="flex gap-2">
          {LANGUAGES.map((l) => (
            <Pill key={l.id} active={s.language === l.id} onClick={() => s.set('language', l.id)}>{l.label}</Pill>
          ))}
        </div>
      </div>

      {/* Quote genre */}
      <Fold hidden={s.apprentice} icon={<BookOpen size={16} />} title={t('p.quoteGenre')} summary={QUOTE_GENRES.find((g) => g.id === s.quoteGenre)?.label ?? tr('All')}>
        <div className="flex gap-2 flex-wrap" data-noswipe>
          {QUOTE_GENRES.map((g) => (
            <Pill key={g.id} active={s.quoteGenre === g.id} onClick={() => s.set('quoteGenre', g.id)}>{g.label}</Pill>
          ))}
          <Pill active={s.quoteGenre === 'all'} onClick={() => s.set('quoteGenre', 'all')}>{tr('All')}</Pill>
        </div>
        <button onClick={() => navigate('/collection')} className="text-xs text-accent-2 mt-2 flex items-center gap-1">
          <BookOpen size={13} /> {tr('View quote collection')}
        </button>
      </Fold>

      {/* Toggles */}
      <Fold hidden={s.apprentice} icon={<SlidersHorizontal size={16} />} title={t('p.preferences')}>
        <Card className="divide-y divide-line">
          <Row label={t('p.publicLeaderboard')} desc={tr('Show your rank to others')}>
            <Toggle label={t('p.publicLeaderboard')} checked={s.leaderboardPublic} onChange={(v) => s.set('leaderboardPublic', v)} />
          </Row>
          <Row label={tr('Share activity')} desc={tr('Let friends see your real sessions & PRs')}>
            <Toggle label={tr('Share activity')} checked={s.shareActivity} onChange={(v) => { s.set('shareActivity', v); void pushMyActivity(); }} />
          </Row>
          <Row label={t('p.streakGambling')} desc={tr('Wager coins on session targets')}>
            <Toggle label={t('p.streakGambling')} checked={s.streakGambling} onChange={(v) => s.set('streakGambling', v)} />
          </Row>
          <Row label={tr('Pre-fill from last time')} desc={tr('New sets start at your last weights and reps')}>
            <Toggle label={tr('Pre-fill from last time')} checked={s.prefillWeights} onChange={(v) => s.set('prefillWeights', v)} />
          </Row>
          <Row label={tr('Rest timer')} desc={tr('Auto-open the rest countdown after each set')}>
            <Toggle label={tr('Rest timer')} checked={s.restTimerEnabled} onChange={(v) => s.set('restTimerEnabled', v)} />
          </Row>
          <Row label={tr('Keep the screen on')} desc={tr('Your phone does not lock while a workout is running')}>
            <Toggle label={tr('Keep the screen on')} checked={s.keepAwake} onChange={(v) => s.set('keepAwake', v)} />
          </Row>
          <div className="py-3" data-noswipe>
            <p className="text-sm">{tr('Set card focus')}</p>
            <p className="text-[11px] text-muted mb-2">{tr('What fills the space under each set')}</p>
            <div className="flex gap-2">
              {SET_FOCUS.map((o) => (
                <Pill key={o.id} active={s.setRowDetail === o.id} onClick={() => { s.set('setRowDetail', o.id); haptic('tap'); }}>{o.label}</Pill>
              ))}
            </div>
          </div>
          <Row label={tr('Voice cues')} desc={tr('Speak the next set aloud during a workout')}>
            <Toggle label={tr('Voice cues')} checked={s.voiceCoach} onChange={(v) => s.set('voiceCoach', v)} />
          </Row>
          <Row label={tr('Progress charts')} desc={tr('PR timeline & XP growth curve on the Quests screen')}>
            <Toggle label={tr('Progress charts')} checked={s.showProgressCharts} onChange={(v) => s.set('showProgressCharts', v)} />
          </Row>
          <Row label={t('p.marketplace')} desc={tr('Buy & sell programs')}>
            <Toggle label={t('p.marketplace')} checked={s.marketplaceEnabled} onChange={(v) => s.set('marketplaceEnabled', v)} />
          </Row>
          <Row label={t('p.haptics')} desc={tr('Vibration feedback')}>
            <Toggle label={t('p.haptics')} checked={s.hapticsEnabled} onChange={(v) => s.set('hapticsEnabled', v)} />
          </Row>
          {/* Independent of Apprentice Mode on purpose: gloves, cold hands and
              long nails are a different problem from being new to the app. */}
          <Row label={t('p.bigControls')} desc={t('p.bigControlsDesc')}>
            <Toggle label={t('p.bigControls')} checked={s.a11yLargeTargets} onChange={(v) => { s.set('a11yLargeTargets', v); haptic('tap'); }} />
          </Row>
          <Row label={t('p.geofence')} desc={tr('“Welcome to the Forge” check-in')}>
            <Toggle label={t('p.geofence')} checked={s.geofenceEnabled} onChange={toggleGeofence} />
          </Row>
          <Row label={tr('Health & recovery')} desc={tr('Sleep, readiness & Garmin sync')}>
            <Toggle label={tr('Health & recovery')} checked={s.recoveryEnabled} onChange={(v) => { s.set('recoveryEnabled', v); void configureBackgroundSync(v, { bedtime: s.bedtimeNudge }); }} />
          </Row>
          {s.recoveryEnabled && (
            <Row label={tr('Bedtime reminder')} desc={tr('Evening nudge when sleep debt builds')}>
              <Toggle label={tr('Bedtime reminder')} checked={s.bedtimeNudge} onChange={(v) => { s.set('bedtimeNudge', v); void configureBackgroundSync(true, { bedtime: v }); }} />
            </Row>
          )}
          {s.recoveryEnabled && (
            <Row label={tr('Import watch workouts')} desc={tr('Garmin runs & sessions join your history')}>
              <Toggle label={tr('Import watch workouts')} checked={s.autoImportWorkouts} onChange={(v) => s.set('autoImportWorkouts', v)} />
            </Row>
          )}
        </Card>
      </Fold>

      {/* XP -> coin exchange rate */}
      <Fold hidden={s.apprentice} icon={<Coins size={16} />} title={t('XP to coin rate')} summary={`${s.xpToCoinRate} XP = 🪙 1`}>
        <Card>
          <input type="range" min={50} max={300} step={10} value={s.xpToCoinRate} onChange={(e) => s.set('xpToCoinRate', Number(e.target.value))} className="w-full accent-[rgb(var(--accent))]" />
          <p className="text-sm text-center font-mono">{s.xpToCoinRate} XP = 🪙 1</p>
        </Card>
      </Fold>

      {/* Plan editor */}
      <Button variant="ghost" className="w-full justify-center" onClick={() => navigate('/plan')}>
        <span className="flex items-center gap-2"><CalendarDays size={16} /> {t('p.editPlan')}</span>
      </Button>

      {/* Offline sync */}
      <Card className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <RefreshCw size={16} className="text-muted" />
          <div>
            <p className="text-sm">{t('p.offlineSync')}</p>
            <p className="text-[11px] text-muted">{pending} {tr('queued ·')} {navigator.onLine ? 'online' : 'offline'}</p>
          </div>
        </div>
        <Button variant="outline" className="py-1.5" onClick={async () => { const r = await syncQueue(); setPending(0); haptic('success'); toast(`Synced ${r.synced} item(s).`); }}>{t('p.syncNow')}</Button>
      </Card>

      <Card className="flex items-center justify-between" onClick={() => navigate('/spotify')}>
        <div className="flex items-center gap-2"><Music size={16} className="text-muted" /><span className="text-sm">{t('p.spotify')}</span></div>
        <Badge>{t('common.open')}</Badge>
      </Card>
      <Card className="flex items-center justify-between" onClick={() => navigate('/library')}>
        <div className="flex items-center gap-2"><BookOpen size={16} className="text-muted" /><span className="text-sm">{tr('Exercise library')}</span></div>
        <Badge>{EXERCISES.length}</Badge>
      </Card>
      <Card className="flex items-center justify-between" onClick={() => navigate('/calendar')}>
        <div className="flex items-center gap-2"><CalendarDays size={16} className="text-muted" /><span className="text-sm">{tr('Workout calendar')}</span></div>
        <Badge>{t('common.open')}</Badge>
      </Card>
      <Card className="flex items-center justify-between" onClick={() => navigate('/trainer')}>
        <div className="flex items-center gap-2"><MessageCircle size={16} className="text-muted" /><span className="text-sm">{t('trainer.profileRow')}</span></div>
        <Badge color={trainerConsent ? 'rgb(var(--success))' : 'rgb(var(--muted))'}>{trainerConsent ? 'AI' : t('trainer.offlineTag')}</Badge>
      </Card>
      <Card className="flex items-center justify-between" onClick={() => navigate('/achievements')}>
        <div className="flex items-center gap-2"><Trophy size={16} className="text-muted" /><span className="text-sm">{t('ach.title')}</span></div>
        {/* Rewards you've earned but not collected shouldn't stay invisible. */}
        {pendingAchievements > 0
          ? <Badge color="rgb(var(--accent-2))">{t('ach.rowPending', { n: pendingAchievements })}</Badge>
          : <Badge>{t('common.open')}</Badge>}
      </Card>
      <Card className="flex items-center justify-between" onClick={() => navigate('/weekly-wrap')}>
        <div className="flex items-center gap-2"><Send size={16} className="text-muted" /><span className="text-sm">{tr('Weekly wrap: one page for your coach')}</span></div>
        <Badge>{t('common.open')}</Badge>
      </Card>
      <Card className="flex items-center justify-between" onClick={() => navigate('/wrapped')}>
        <div className="flex items-center gap-2"><Gift size={16} className="text-muted" /><span className="text-sm">{tr('Forge Wrapped: last month\'s recap')}</span></div>
        <Badge>{t('common.open')}</Badge>
      </Card>
      <Card className="flex items-center justify-between" onClick={() => navigate('/progress')}>
        <div className="flex items-center gap-2"><LineChart size={16} className="text-muted" /><span className="text-sm">{tr('Progress & body')}</span></div>
        <Badge>{t('common.open')}</Badge>
      </Card>
      {s.recoveryEnabled && (
        <Card className="flex items-center justify-between" onClick={() => navigate('/health')}>
          <div className="flex items-center gap-2"><Watch size={16} className="text-muted" /><span className="text-sm">{tr('Health & recovery (Garmin sync)')}</span></div>
          <Badge color="rgb(var(--accent))">{tr('Open')}</Badge>
        </Card>
      )}
      <Card className="flex items-center justify-between" onClick={() => navigate('/download')}>
        <div className="flex items-center gap-2"><Smartphone size={16} className="text-muted" /><span className="text-sm">{tr('Get the app (install / APK)')}</span></div>
        <Badge color="rgb(var(--accent))">{tr('Open')}</Badge>
      </Card>
      <Card className="flex items-center justify-between" onClick={() => navigate('/import-progress')}>
        <div className="flex items-center gap-2"><Download size={16} className="text-muted" /><span className="text-sm">{tr('Import progress from another app')}</span></div>
        <Badge color="rgb(var(--accent-2))">{tr('Open')}</Badge>
      </Card>

      {/* Training & rewards */}
      <div>
        <SectionTitle action={<Trophy size={14} className="text-muted" />}>{tr('Training & rewards')}</SectionTitle>
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm">{tr('Weekly session goal')}</span>
            <div className="flex items-center gap-1">
              <button onClick={() => s.set('weeklyGoal', Math.max(1, s.weeklyGoal - 1))} className="w-8 h-8 rounded-md bg-surface-2">−</button>
              <span className="w-8 text-center font-mono text-sm">{s.weeklyGoal}</span>
              <button onClick={() => s.set('weeklyGoal', Math.min(7, s.weeklyGoal + 1))} className="w-8 h-8 rounded-md bg-surface-2">+</button>
            </div>
          </div>
          <p className="text-[11px] text-muted -mt-1">{tr('Your streak counts')} <b>{tr('weeks')}</b> {tr('you hit this many planned sessions: not daily gym days.')}</p>
          <div className="flex items-center justify-between">
            <div><p className="text-sm">{tr('Heavy-set quote drops')}</p><p className="text-[11px] text-muted">{tr('Rare/legendary quotes past 100 kg')}</p></div>
            <Toggle label={tr('Heavy-set quote drops')} checked={s.heavyQuotesEnabled} onChange={(v) => s.set('heavyQuotesEnabled', v)} />
          </div>
        </Card>
      </div>
      <Card className="flex items-center justify-between" onClick={() => openTutorial()}>
        <div className="flex items-center gap-2"><HelpCircle size={16} className="text-muted" /><span className="text-sm">{tr('Replay app tour')}</span></div>
        <Badge>{t('common.open')}</Badge>
      </Card>

      {/* Workout reminders */}
      <Fold icon={<Bell size={16} />} title={t('Workout reminders')}>
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm">{tr('Daily reminder')}</span>
            <Toggle label={tr('Daily reminder')} checked={s.reminder.enabled} onChange={async (v) => { if (v) { const ok = await requestNotifyPermission(); if (!ok) { toast(tr('Enable notifications in your browser to use reminders.'), 'error'); return; } } s.set('reminder', { ...s.reminder, enabled: v }); }} />
          </div>
          {s.reminder.enabled && (
            <>
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted">{tr('Time')}</span>
                <input type="time" value={s.reminder.time} onChange={(e) => s.set('reminder', { ...s.reminder, time: e.target.value })} className="rounded-lg bg-surface-2 border border-line px-3 py-1.5 text-sm" />
              </div>
              <div className="flex gap-1 justify-between">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => {
                  const on = s.reminder.days.includes(i);
                  return (
                    <button key={d} onClick={() => s.set('reminder', { ...s.reminder, days: on ? s.reminder.days.filter((x) => x !== i) : [...s.reminder.days, i] })} className={`flex-1 rounded-lg py-1.5 text-[10px] ${on ? 'bg-accent text-black' : 'bg-surface-2 text-muted'}`}>{d}</button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted/70">{tr('Fires while the app is open or in the background. Say “notify me when…” for one-offs.')}</p>
            </>
          )}
        </Card>
      </Fold>

      {/* Public profile */}
      <Fold icon={<Globe2 size={16} />} title={t('Public profile')}>
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <div><p className="text-sm">{tr('Shareable profile')}</p><p className="text-[11px] text-muted">{tr('Let others view your rank & stats via a link')}</p></div>
            <Toggle label={tr('Shareable profile')} checked={s.publicProfile} onChange={(v) => s.set('publicProfile', v)} />
          </div>
          {s.publicProfile ? (
            <div className="flex gap-2">
              <Button className="flex-1 justify-center" onClick={shareMyProfile}>{tr('Share profile')}</Button>
              <Button variant="ghost" className="flex-1 justify-center" onClick={() => downloadDataUrl(generateProfileCard(buildSummary()), 'forgeos-profile.png')}>{tr('Save card')}</Button>
            </div>
          ) : (
            <p className="text-[11px] text-muted/70">{tr('Turn on to generate a read-only share link and a profile card.')}</p>
          )}
        </Card>
      </Fold>

      {/* Security */}
      <Fold icon={<Shield size={16} />} title={t('Security')}>
        <Card className="space-y-3">
          <div className="flex items-center justify-between">
            <div><p className="text-sm">{tr('App passcode lock')}</p><p className="text-[11px] text-muted">{tr('Ask for a code on launch')}</p></div>
            <Toggle label={tr('App passcode lock')} checked={s.appLock.enabled} onChange={(v) => {
              if (v) setPasscodeSheet('set');
              else s.set('appLock', { enabled: false, code: '' });
            }} />
          </div>
          {s.appLock.enabled && (
            <Button variant="ghost" className="w-full justify-center" onClick={() => setPasscodeSheet('change')}>{tr('Change passcode')}</Button>
          )}
          <Button variant="ghost" className="w-full justify-center" onClick={() => setPwSheet(true)}>{tr('Change account password')}</Button>
        </Card>
      </Fold>

      <ChangePasswordSheet open={pwSheet} onClose={() => setPwSheet(false)} />
      <PasscodeSheet
        open={passcodeSheet !== null}
        mode={passcodeSheet ?? 'set'}
        onClose={() => setPasscodeSheet(null)}
        // The passcode is hashed before it touches storage — see lib/appLock.ts.
        onSave={(code) => { void hashPasscode(code).then((secret) => s.set('appLock', { enabled: true, code: secret })); }}
      />

      {/* Backup */}
      <Fold icon={<Database size={16} />} title={t('Backup & restore')}>
        <div className="flex gap-2">
          <Button variant="ghost" className="flex-1 justify-center" onClick={exportData}>{tr('Export file')}</Button>
          <Button variant="ghost" className="flex-1 justify-center" onClick={() => backupFileRef.current?.click()}>{tr('Import file')}</Button>
        </div>
        {cloudSyncAvailable() && (
          <div className="flex gap-2 mt-2">
            <Button variant="ghost" className="flex-1 justify-center" onClick={async () => {
              const r = await pushCloudBackup();
              toast(r === 'ok' ? 'Backed up to the cloud.' : r === 'unauth' ? 'Log in with email to use cloud backup.' : 'Cloud backup failed. Try again.', r === 'ok' ? 'success' : 'error');
            }}><Cloud size={15} aria-hidden /> {tr('Back up to cloud')}</Button>
            <Button variant="ghost" className="flex-1 justify-center" onClick={async () => {
              if (cloudConfirm) {
                const r = await pullCloudBackup();
                if (r === 'restored') { toast(tr('Restoring…')); setTimeout(() => location.reload(), 600); }
                else toast(r === 'none' ? 'No cloud backup found.' : r === 'unauth' ? 'Log in to restore.' : 'Restore failed.', 'error');
                setCloudConfirm(false);
              } else { setCloudConfirm(true); toast(tr('Tap again to replace local data with your cloud backup.'), 'info'); }
            }}>{cloudConfirm ? tr('Confirm restore') : tr('Restore from cloud')}</Button>
          </div>
        )}
        {/* GDPR art. 9: health data needs explicit consent, so say what the
            button uploads before anyone taps it. */}
        {cloudSyncAvailable() && (
          <p className="text-[11px] text-muted mt-1.5">
            {tr('A cloud backup includes your health data (sleep, heart rate, weight, measurements). Tapping Back up means you agree to store it on our EU server. Details in the')} <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener noreferrer" className="underline">{tr('privacy policy')}</a>.
          </p>
        )}
        <input ref={backupFileRef} type="file" accept="application/json" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { try { await importData(f); toast(tr('Backup restored ✅')); } catch { toast(tr('That file is not a valid ForgeOS backup.'), 'error'); } } }} />
      </Fold>

      {/* Your gym */}
      <Fold icon={<MapPin size={16} />} title={t('p.yourGym')} summary={s.gym.name || undefined}>
        <Card className="space-y-3">
          <input
            value={s.gym.name}
            onChange={(e) => s.set('gym', { ...s.gym, name: e.target.value })}
            placeholder={tr('Gym name')}
            className="w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm"
          />
          <Button variant="outline" className="w-full justify-center" onClick={() => setGymToHere()}>
            <span className="flex items-center gap-2"><MapPin size={15} /> {gymBusy ? t('p.locating') : t('p.useLocation')}</span>
          </Button>
          {gymMsg && <p className="text-[11px] text-accent-2">{gymMsg}</p>}
          <div>
            <p className="text-xs text-muted mb-1">{t('p.radius')}: {s.gym.radiusM} m</p>
            <input type="range" min={50} max={500} step={10} value={s.gym.radiusM} onChange={(e) => s.set('gym', { ...s.gym, radiusM: Number(e.target.value) })} className="w-full accent-[rgb(var(--accent))]" />
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm">{t('p.maxWeight')}</span>
            <div className="flex items-center gap-1">
              <button onClick={() => s.set('gym', { ...s.gym, maxWeightKg: Math.max(0, s.gym.maxWeightKg - 2.5) })} className="w-8 h-8 rounded-md bg-surface-2">−</button>
              <span className="font-mono font-bold w-16 text-center">{s.gym.maxWeightKg} kg</span>
              <button onClick={() => s.set('gym', { ...s.gym, maxWeightKg: s.gym.maxWeightKg + 2.5 })} className="w-8 h-8 rounded-md bg-surface-2">+</button>
            </div>
          </div>
          <p className="text-[11px] text-muted/70">{t('p.gymHint')}</p>
        </Card>
      </Fold>

      <Button variant="outline" className="w-full justify-center text-danger" onClick={async () => {
        if (!(await askConfirm({
          title: 'Sign out of this device?',
          body: 'This device’s profile is cleared. Your cloud account and everything synced to it stay saved.',
          confirmLabel: 'Sign out',
          tone: 'danger',
        }))) return;
        await signOutEverywhere(); // kill the Supabase session + block auto re-sign-in
        reset();
        navigate('/onboarding', { replace: true });
      }}>
        <span className="flex items-center gap-2"><LogOut size={16} /> {tr('Sign out')}</span>
      </Button>

      <BlockedPeople />
      <button onClick={() => setDeleteOpen(true)} className="w-full text-center text-xs text-danger/90 underline min-h-[40px]">{tr('Delete my account and data')}</button>
      <Sheet open={deleteOpen} onClose={() => setDeleteOpen(false)} title={tr('Delete my account')}>
        <DeleteAccountPanel onDone={() => { window.location.hash = '#/onboarding'; window.location.reload(); }} />
      </Sheet>

      {/* Quiet on purpose: the last line above the version number, where
          somebody annoyed enough to report a bug will look, and nobody else. */}
      <FeedbackLink />

      {/* Required for publishing, and the honest place for them: one line, at
          the bottom, pointing at pages that live outside the app so they work
          even when someone has not installed it. */}
      <p className="text-center text-[11px] text-muted/70">
        <a href={`${import.meta.env.BASE_URL}privacy.html`} target="_blank" rel="noopener noreferrer" className="underline">{tr('Privacy')}</a>
        {' · '}
        <a href={`${import.meta.env.BASE_URL}terms.html`} target="_blank" rel="noopener noreferrer" className="underline">{tr('Terms')}</a>
      </p>

      <p className="text-center text-[11px] text-muted pb-2">
        ForgeOS {__APP_VERSION__ === 'dev' ? tr('dev build') : `v${__APP_VERSION__}`}
      </p>
    </Screen>
  );
}

function Row({ label, desc, children }: { label: string; desc: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between py-3 first:pt-0 last:pb-0">
      <div>
        <p className="text-sm">{label}</p>
        <p className="text-[11px] text-muted">{desc}</p>
      </div>
      {children}
    </div>
  );
}


/** People you blocked, with Unblock. Shown only when there is someone in it. */
function BlockedPeople() {
  const t = useT();
  const blocked = useSocial((s) => s.blocked);
  const unblock = useSocial((s) => s.unblock);
  if (blocked.length === 0) return null;
  return (
    <Card className="space-y-2">
      <SectionTitle>{t('Blocked people')}</SectionTitle>
      {blocked.map((b) => (
        <div key={b.id} className="flex items-center justify-between gap-2">
          <span className="text-sm truncate">{b.name}</span>
          <Button variant="ghost" className="py-1.5 text-xs" onClick={async () => {
            const r = await unblockUserRemote(b.id);
            if (r === 'failed') { toast(t('Could not unblock right now. Try again with a connection.'), 'error'); return; }
            unblock(b.id);
            toast(t('{name} is unblocked. Add them again with their friend code if you want.', { name: b.name }), 'success');
          }}>{t('Unblock')}</Button>
        </div>
      ))}
    </Card>
  );
}
