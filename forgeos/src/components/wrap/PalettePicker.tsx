import { Check } from 'lucide-react';
import { useSettings } from '../../state/settingsStore';
import { WRAP_PALETTES, type WrapPalette, type WrapPaletteId } from '../../lib/wrapPalettes';
import { haptic } from '../../lib/haptics';
import { useT } from '../../lib/i18n';

// One row of swatches that recolours every Wrap. The choice is saved in
// settings, so the week, the month and each workout all follow it. The first
// swatch, "Auto", keeps each wrap's own colours and shows the current one.

const swatch = (p: WrapPalette) => `linear-gradient(135deg, ${p.from}, ${p.via} 60%, ${p.to})`;

export function PalettePicker({ autoPalette, tone = 'light' }: { autoPalette: WrapPalette; tone?: 'light' | 'app' }) {
  const t = useT();
  const value = useSettings((s) => s.wrapPalette);
  const setSetting = useSettings((s) => s.set);
  const pick = (id: WrapPaletteId) => {
    setSetting('wrapPalette', id);
    haptic('tap');
  };
  const options: { id: WrapPaletteId; name: string; palette: WrapPalette }[] = [
    { id: 'auto', name: t('Auto'), palette: autoPalette },
    ...WRAP_PALETTES.map((p) => ({ id: p.id, name: t(p.name), palette: p.palette })),
  ];
  const ring = tone === 'light' ? 'ring-white' : 'ring-accent';
  return (
    <div role="radiogroup" aria-label={t('Wrap colours')} data-noswipe className="flex gap-2 overflow-x-auto no-scrollbar py-1.5 px-1">
      {options.map((o) => {
        const on = value === o.id;
        return (
          <button
            key={o.id}
            role="radio"
            aria-checked={on}
            aria-label={o.name}
            title={o.name}
            onClick={() => pick(o.id)}
            className={`relative shrink-0 w-9 h-9 rounded-full grid place-items-center transition-transform active:scale-90 ${on ? `ring-2 ${ring} scale-110` : 'opacity-90'}`}
            style={{ background: swatch(o.palette) }}
          >
            {o.id === 'auto' && !on && <span className="text-[9px] font-black text-white tracking-wide">{t('AUTO')}</span>}
            {on && <Check size={15} strokeWidth={3} className="text-white drop-shadow" aria-hidden="true" />}
          </button>
        );
      })}
    </div>
  );
}
