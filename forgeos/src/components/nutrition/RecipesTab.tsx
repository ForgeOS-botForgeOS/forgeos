import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChefHat, Plus, Clock, Sparkles, Pencil, Trash2, ChevronRight } from 'lucide-react';
import { useNutrition } from '../../state/nutritionStore';
import { useUser } from '../../state/userStore';
import { useSettings } from '../../state/settingsStore';
import { RECIPES, recipesForGoal, type Recipe } from '../../data/recipes';
import { FRESH_RECIPES } from '../../data/recipes/fresh';
import { localiseMeal, localiseRecipe } from '../../lib/recipeLocale';
import { myRecipeOption, myRecipePerServing, type MyRecipe } from '../../lib/nutrition/foodSearch';
import { mealAt, stampFor } from '../../lib/nutrition/diary';
import { localDateKey } from '../../lib/dateKey';
import { useT } from '../../lib/i18n';
import { haptic } from '../../lib/haptics';
import { toast } from '../../lib/toast';
import { Button, Sheet } from '../ui';
import { AmountStep } from './AmountStep';
import { RecipeBuilder } from './RecipeBuilder';

// Recipes, without getting lost: the newest dishes, the best ones for YOUR
// goal, your own recipes, and one way into the full cookbook.

function DishCard({ r, onOpen }: { r: Recipe; onOpen: () => void }) {
  const lang = useSettings((s) => s.language);
  return (
    <button onClick={onOpen} className="shrink-0 w-44 rounded-2xl bg-surface border border-line p-3 text-left active:scale-[0.98] transition">
      <p className="text-sm font-bold leading-tight line-clamp-2 min-h-[2.5rem]">{r.name}</p>
      <p className="mt-1 text-[11px] text-muted flex items-center gap-1"><Clock size={10} /> {r.minutes} min · {localiseMeal(r.meal, lang)}</p>
      <p className="mt-1.5 text-xs font-mono"><b>{r.kcal}</b> kcal · <b style={{ color: 'rgb(var(--accent-2))' }}>{r.protein}g</b> P</p>
    </button>
  );
}

export function RecipesTab() {
  const t = useT();
  const navigate = useNavigate();
  const lang = useSettings((s) => s.language);
  const goal = useUser((s) => s.profile?.goal ?? 'recomp');
  const myRecipes = useNutrition((s) => s.myRecipes);
  const removeMyRecipe = useNutrition((s) => s.removeMyRecipe);
  const addEntry = useNutrition((s) => s.addEntry);
  const [builder, setBuilder] = useState<{ open: boolean; editing: MyRecipe | null; n: number }>({ open: false, editing: null, n: 0 });
  const [logging, setLogging] = useState<MyRecipe | null>(null);

  const fresh = useMemo(() => FRESH_RECIPES.map((r) => localiseRecipe(r, lang)), [lang]);
  // Best for your goal: protein per calorie, a real meal (not a condiment).
  const forGoal = useMemo(
    () => recipesForGoal(goal).filter((r) => r.kcal >= 250).sort((a, b) => b.protein / b.kcal - a.protein / a.kcal).slice(0, 8).map((r) => localiseRecipe(r, lang)),
    [goal, lang],
  );

  return (
    <div className="space-y-4">
      <button onClick={() => navigate('/cookbook')} className="w-full flex items-center gap-3 rounded-2xl bg-accent/10 border border-accent/40 px-4 py-3 text-left">
        <ChefHat size={22} className="text-accent shrink-0" />
        <span className="flex-1">
          <span className="block font-bold text-sm">{t('Open the cookbook')}</span>
          <span className="block text-[11px] text-muted">{t('{n} recipes with step-by-step methods, filters and a shopping list', { n: RECIPES.length })}</span>
        </span>
        <ChevronRight size={18} className="text-accent" />
      </button>

      <div>
        <p className="text-[11px] uppercase tracking-wide text-muted mb-1.5 flex items-center gap-1"><Sparkles size={11} className="text-accent-2" /> {t('New & tasty')}</p>
        <div data-noswipe className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {fresh.map((r) => <DishCard key={r.id} r={r} onOpen={() => navigate(`/recipe/${r.id}`)} />)}
        </div>
      </div>

      <div>
        <p className="text-[11px] uppercase tracking-wide text-muted mb-1.5">{t('Best for your goal')}</p>
        <div data-noswipe className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
          {forGoal.map((r) => <DishCard key={r.id} r={r} onOpen={() => navigate(`/recipe/${r.id}`)} />)}
        </div>
      </div>

      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-[11px] uppercase tracking-wide text-muted">{t('My recipes')}</p>
          <button onClick={() => setBuilder((b) => ({ open: true, editing: null, n: b.n + 1 }))} className="text-xs font-semibold text-accent flex items-center gap-1"><Plus size={13} /> {t('Create')}</button>
        </div>
        {myRecipes.length === 0 && (
          <button onClick={() => setBuilder((b) => ({ open: true, editing: null, n: b.n + 1 }))} className="w-full rounded-2xl border border-dashed border-line p-4 text-center">
            <p className="text-sm font-semibold">{t('Add a recipe you cook at home')}</p>
            <p className="text-[11px] text-muted mt-1">{t('Weigh what goes in once; log it in one tap forever after.')}</p>
          </button>
        )}
        {myRecipes.map((r) => {
          const per = myRecipePerServing(r);
          return (
            <div key={r.id} className="flex items-center gap-2 rounded-2xl bg-surface border border-line">
              <button onClick={() => setLogging(r)} className="flex-1 min-w-0 text-left px-4 py-3">
                <span className="block text-sm font-bold truncate">{r.name}</span>
                <span className="block text-[11px] text-muted">{t('{n} servings', { n: r.servings })} · {Math.round(per.calories)} kcal · P {Math.round(per.proteinG)} g {t('per serving')}</span>
              </button>
              <button onClick={() => setBuilder((b) => ({ open: true, editing: r, n: b.n + 1 }))} aria-label={t('Edit {name}', { name: r.name })} className="grid place-items-center w-9 h-9 text-muted"><Pencil size={14} /></button>
              <button onClick={() => { removeMyRecipe(r.id); haptic('warning'); }} aria-label={t('Delete {name}', { name: r.name })} className="grid place-items-center w-9 h-9 mr-1 text-muted"><Trash2 size={14} /></button>
            </div>
          );
        })}
      </div>

      <RecipeBuilder key={builder.n} open={builder.open} editing={builder.editing} onClose={() => setBuilder((b) => ({ ...b, open: false }))} />

      <Sheet open={!!logging} onClose={() => setLogging(null)} title={t('Log a serving')}>
        {logging && (
          <div className="space-y-3">
            <AmountStep
              key={logging.id}
              food={myRecipeOption(logging)}
              meal={mealAt(new Date())}
              onConfirm={(res) => {
                addEntry({ name: logging.name, ...res.macros, meal: res.meal, portion: res.label, source: 'recipe', date: stampFor(localDateKey()) });
                haptic('success');
                toast(t('Logged {name}', { name: logging.name }), 'success');
                setLogging(null);
              }}
            />
            {logging.items.length > 0 && (
              <div className="rounded-xl bg-surface-2 p-3">
                <p className="text-[11px] uppercase tracking-wide text-muted mb-1">{t('Ingredients')}</p>
                <ul className="text-xs space-y-0.5">{logging.items.map((i, k) => <li key={k}>{i.grams} g {i.name}</li>)}</ul>
                {logging.notes && <p className="text-xs text-muted mt-2 whitespace-pre-line">{logging.notes}</p>}
              </div>
            )}
            <Button variant="ghost" className="w-full justify-center" onClick={() => { setBuilder((b) => ({ open: true, editing: logging, n: b.n + 1 })); setLogging(null); }}>{t('Edit recipe')}</Button>
          </div>
        )}
      </Sheet>
    </div>
  );
}
