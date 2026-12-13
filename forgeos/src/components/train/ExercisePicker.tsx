import { useMemo, useState } from 'react';
import { History, Plus, Star } from 'lucide-react';
import { useWorkout } from '../../state/workoutStore';
import { useExercises } from '../../state/exerciseStore';
import { EXERCISES, exerciseById, EXERCISE_CATEGORIES } from '../../data/exercises';
import { lastTimeFor } from '../../lib/lastTime';
import { setsLabel } from '../../lib/weeklyWrapText';
import { haptic } from '../../lib/haptics';
import { useLocale, useT } from '../../lib/i18n';
import type { Exercise } from '../../types';

// "Add exercise" during a workout. Quick rails (favourites, recent) up top,
// the filters, then — right under the category chips — what you did the last
// time you ran this workout ("Last time on Leg Day: Back Squat 100 kg × 5"),
// so rebuilding a session is a tap per exercise, or one tap for all of them.

const EQUIP_PRESETS = ['Any', 'Home', 'Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight'];
const HOME_OK = ['Bodyweight', 'Dumbbell', 'Band', 'Kettlebell', 'Rings'];

interface Props {
  workoutName: string;
  workoutId: string;
  currentIds: string[];
  onPick: (id: string) => void;
  onPickMany: (ids: string[]) => void;
}

export function ExercisePicker({ workoutName, workoutId, currentIds, onPick, onPickMany }: Props) {
  const t = useT();
  const locale = useLocale();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('All');
  const [equip, setEquip] = useState<string>('Any');
  const history = useWorkout((s) => s.history);
  const favIds = useExercises((s) => s.favouriteIds);
  const toggleFav = useExercises((s) => s.toggleFavourite);

  const equipOk = (eq: string) => equip === 'Any' || (equip === 'Home' ? HOME_OK.includes(eq) : eq === equip);
  const fits = (e: Exercise) => (cat === 'All' || e.category === cat) && equipOk(e.equipment);
  const list = EXERCISES.filter((e) => fits(e) && e.name.toLowerCase().includes(q.toLowerCase())).slice(0, 40);

  // Quick-pick rails (only when you're not searching/filtering): the exercises
  // you use most recently, and the ones you starred.
  const recent = useMemo(() => {
    const seen = new Set<string>();
    const out: Exercise[] = [];
    for (const w of history) {
      for (const we of w.exercises) {
        if (seen.has(we.exerciseId)) continue;
        seen.add(we.exerciseId);
        const ex = exerciseById(we.exerciseId);
        if (ex) out.push(ex);
        if (out.length >= 8) return out;
      }
    }
    return out;
  }, [history]);
  const favourites = useMemo(
    () => favIds.map((id) => exerciseById(id)).filter((e): e is NonNullable<typeof e> => !!e),
    [favIds],
  );
  const currentKey = currentIds.join(',');
  const lastTime = useMemo(
    () => lastTimeFor(history, workoutName, currentKey ? currentKey.split(',') : [], workoutId),
    [history, workoutName, currentKey, workoutId],
  );
  const lastItems = (lastTime?.exercises ?? [])
    .map((x) => ({ ...x, ex: exerciseById(x.exerciseId) }))
    .filter((x): x is typeof x & { ex: Exercise } => !!x.ex && fits(x.ex));
  const showQuick = q.trim() === '' && cat === 'All' && equip === 'Any';

  return (
    <div className="space-y-3">
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search exercises…')} className="w-full rounded-xl bg-surface-2 border border-line px-4 py-2.5 text-sm" />

      {showQuick && favourites.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted mb-1.5 flex items-center gap-1"><Star size={11} className="text-accent-2" /> {t('Favourites')}</p>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1" data-noswipe>
            {favourites.map((e) => <button key={e.id} onClick={() => onPick(e.id)} className="whitespace-nowrap rounded-full bg-accent-2/15 text-accent-2 px-3 py-1 text-xs">{e.name}</button>)}
          </div>
        </div>
      )}
      {showQuick && recent.length > 0 && (
        <div>
          <p className="text-[10px] uppercase tracking-wide text-muted mb-1.5">{t('Recent')}</p>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1" data-noswipe>
            {recent.map((e) => <button key={e.id} onClick={() => onPick(e.id)} className="whitespace-nowrap rounded-full bg-surface-2 text-muted px-3 py-1 text-xs">{e.name}</button>)}
          </div>
        </div>
      )}

      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1" data-noswipe>
        {EQUIP_PRESETS.map((eqp) => (
          <button key={eqp} onClick={() => setEquip(eqp)} className={`whitespace-nowrap rounded-full px-3 py-1 text-xs ${equip === eqp ? 'bg-accent-2 text-black' : 'bg-surface-2 text-muted'}`}>{eqp === 'Home' ? t('🏠 Home') : eqp}</button>
        ))}
      </div>
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1" data-noswipe>
        {['All', ...EXERCISE_CATEGORIES].map((c) => (
          <button key={c} onClick={() => setCat(c)} className={`whitespace-nowrap rounded-full px-3 py-1 text-xs ${cat === c ? 'bg-accent text-black' : 'bg-surface-2 text-muted'}`}>{c}</button>
        ))}
      </div>

      <div className="space-y-1.5 max-h-80 overflow-y-auto no-scrollbar">
        {q.trim() === '' && lastTime && lastItems.length > 0 && (
          <div className="rounded-2xl border border-accent/40 bg-accent/5 p-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 px-1">
              <p className="text-[11px] font-semibold text-accent flex items-center gap-1.5 min-w-0">
                <History size={12} className="shrink-0" />
                <span className="truncate">{t('Last time on {name}', { name: lastTime.workoutName })} · {new Date(lastTime.dateISO).toLocaleDateString(locale, { day: 'numeric', month: 'short' })}</span>
              </p>
              {lastItems.length > 1 && (
                <button onClick={() => onPickMany(lastItems.map((x) => x.exerciseId))} className="shrink-0 rounded-full bg-accent text-black px-2.5 py-1 text-[11px] font-bold flex items-center gap-1">
                  <Plus size={11} strokeWidth={3} /> {t('Add all {n}', { n: lastItems.length })}
                </button>
              )}
            </div>
            {lastItems.map((x) => (
              <button key={x.exerciseId} onClick={() => onPick(x.exerciseId)} className="w-full flex items-center gap-2 rounded-xl bg-surface-2 px-4 py-2.5 text-left">
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-medium truncate">{x.ex.name}</span>
                  <span className="block text-xs text-muted">{x.ex.primary} · {x.best ? (x.best.weightKg > 0 ? `${x.best.weightKg} kg × ${x.best.reps}` : t('{n} reps', { n: x.best.reps })) : '–'} · {setsLabel(x.sets, t)}</span>
                </span>
                <Plus size={16} className="text-accent shrink-0" />
              </button>
            ))}
          </div>
        )}
        {list.map((e) => {
          const fav = favIds.includes(e.id);
          return (
            <div key={e.id} className="flex items-center gap-2 rounded-xl bg-surface-2 px-4 py-2.5">
              <button onClick={() => onPick(e.id)} className="flex-1 text-left min-w-0">
                <p className="text-sm font-medium">{e.name}</p>
                <p className="text-xs text-muted">{e.primary} · {e.equipment}</p>
              </button>
              <button onClick={() => { toggleFav(e.id); haptic('tap'); }} aria-label={fav ? t('Unfavourite') : t('Favourite')} className={fav ? 'text-accent-2 shrink-0' : 'text-muted shrink-0'}>
                <Star size={16} className={fav ? 'fill-accent-2' : ''} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
