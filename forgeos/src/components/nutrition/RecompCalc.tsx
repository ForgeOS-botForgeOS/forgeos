import { useState } from 'react';
import { useUser } from '../../state/userStore';
import { useT } from '../../lib/i18n';
import { Sheet } from '../ui';

// Recomp calculator: lean mass, protein per kg and calorie cycling between
// training and rest days. Moved out of the Food screen unchanged.

export function RecompCalc({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT();
  const profile = useUser((s) => s.profile);
  const weight = profile?.weightKg ?? 80;
  const [bf, setBf] = useState(profile?.bodyFatPct ?? 18);
  const [proteinPerKg, setProteinPerKg] = useState(2.0);
  const [trainAdj, setTrainAdj] = useState(15); // % calorie bump on training days

  const lbm = Math.round(weight * (1 - bf / 100) * 10) / 10;
  const proteinG = Math.round(weight * proteinPerKg);
  const base = profile?.tdee ?? 2400;
  const trainingCals = Math.round(base * (1 + trainAdj / 100));
  const restCals = Math.round(base * (1 - trainAdj / 100));

  return (
    <Sheet open={open} onClose={onClose} title={t('Recomp calculator')}>
      <div className="space-y-4">
        <Slider label={`Body fat: ${bf}%`} min={5} max={45} step={1} value={bf} onChange={setBf} />
        <Slider label={`Protein: ${proteinPerKg.toFixed(1)} g/kg`} min={1.4} max={2.8} step={0.1} value={proteinPerKg} onChange={setProteinPerKg} />
        <Slider label={`Calorie cycling: ±${trainAdj}%`} min={0} max={25} step={1} value={trainAdj} onChange={setTrainAdj} />
        <div className="grid grid-cols-3 gap-2 text-center">
          <RC label={t('LBM')} v={`${lbm} kg`} />
          <RC label={t('Protein')} v={`${proteinG} g`} />
          <RC label={t('Base')} v={`${base}`} />
        </div>
        <div className="grid grid-cols-2 gap-2 text-center">
          <div className="rounded-xl bg-accent/15 py-3"><p className="text-xs text-muted">{t('Training day')}</p><p className="font-mono font-bold">{trainingCals} kcal</p></div>
          <div className="rounded-xl bg-surface-2 py-3"><p className="text-xs text-muted">{t('Rest day')}</p><p className="font-mono font-bold">{restCals} kcal</p></div>
        </div>
      </div>
    </Sheet>
  );
}

function Slider({ label, min, max, step, value, onChange }: { label: string; min: number; max: number; step: number; value: number; onChange: (v: number) => void }) {
  return (
    <div>
      <p className="text-sm mb-1">{label}</p>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[rgb(var(--accent))]" />
    </div>
  );
}

function RC({ label, v }: { label: string; v: string }) {
  return <div className="rounded-xl bg-surface-2 py-3"><p className="text-xs text-muted">{label}</p><p className="font-mono font-bold">{v}</p></div>;
}
