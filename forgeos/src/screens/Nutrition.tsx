import { useState, type ReactNode } from 'react';
import { BookOpen, CalendarDays, ChefHat, LineChart, Calculator } from 'lucide-react';
import { Screen } from '../components/Screen';
import { Button } from '../components/ui';
import { CalInfo } from '../components/CalInfo';
import { DiaryView } from '../components/nutrition/DiaryView';
import { MealPlanTab } from '../components/nutrition/MealPlanTab';
import { RecipesTab } from '../components/nutrition/RecipesTab';
import { RecompCalc } from '../components/nutrition/RecompCalc';
import { useNutrition } from '../state/nutritionStore';
import { useUser } from '../state/userStore';
import { useSettings } from '../state/settingsStore';
import { localDateKey } from '../lib/dateKey';
import { useT } from '../lib/i18n';
import { haptic } from '../lib/haptics';

// The Food tab, in four clear places — the layout the best food apps share:
//   Diary   = what you ate, meal by meal, on any day (the everyday screen)
//   Plan    = your own week of meals, filled by you or for your goal
//   Recipes = new dishes, the best ones for your goal, your own recipes
//   Trends  = what the numbers mean and how the week went
// Apprentice Mode keeps Diary and Recipes only.

type Tab = 'diary' | 'plan' | 'recipes' | 'trends';

export default function Nutrition() {
  const t = useT();
  const profile = useUser((s) => s.profile);
  const log = useNutrition((s) => s.log);
  const simple = useSettings((s) => s.apprentice);
  const [tab, setTab] = useState<Tab>('diary');
  const [recompOpen, setRecompOpen] = useState(false);
  const macros = profile?.macros ?? { calories: 2200, proteinG: 160, carbsG: 220, fatG: 60 };

  const tabs: { id: Tab; label: string; icon: ReactNode }[] = [
    { id: 'diary', label: t('Diary'), icon: <BookOpen size={15} /> },
    ...(simple ? [] : [{ id: 'plan' as const, label: t('Plan'), icon: <CalendarDays size={15} /> }]),
    { id: 'recipes', label: t('Recipes'), icon: <ChefHat size={15} /> },
    ...(simple ? [] : [{ id: 'trends' as const, label: t('Trends'), icon: <LineChart size={15} /> }]),
  ];

  return (
    <Screen title={t('nut.title')} subtitle={`${t(`goal.${profile?.goal ?? 'recomp'}`)} · ${macros.calories.toLocaleString()} kcal`}>
      <div data-noswipe role="tablist" aria-label={t('Food')} className="grid gap-1 rounded-2xl bg-surface-2 p-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((x) => (
          <button
            key={x.id}
            role="tab"
            aria-selected={tab === x.id}
            onClick={() => { setTab(x.id); haptic('tap'); }}
            className={`rounded-xl py-2 text-xs font-semibold flex flex-col items-center gap-0.5 transition ${tab === x.id ? 'bg-surface text-accent shadow' : 'text-muted'}`}
          >
            {x.icon}
            {x.label}
          </button>
        ))}
      </div>

      {tab === 'diary' && <DiaryView macros={macros} />}
      {tab === 'plan' && <MealPlanTab />}
      {tab === 'recipes' && <RecipesTab />}
      {tab === 'trends' && (
        <>
          <CalInfo log={log} today={localDateKey()} macros={macros} profile={profile} />
          <Button variant="ghost" className="w-full justify-center" onClick={() => setRecompOpen(true)}>
            <span className="flex items-center gap-1.5 text-sm"><Calculator size={15} /> {t('Recomp calculator')}</span>
          </Button>
        </>
      )}
      <RecompCalc open={recompOpen} onClose={() => setRecompOpen(false)} />
    </Screen>
  );
}
