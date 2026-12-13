import type { WeeklyWrap, Trend } from './weeklyWrap';
import type { WrapPalette } from './wrapPalettes';
import { type Ctx, ellipsis, fit, pageFonts, paintGradient, roundRect, spaced, tile, wrapText } from './canvasKit';
import { insightText, setsLabel, setText, signedPct, trendBadge, verdictLine, verdictText, weekLabel } from './weeklyWrapText';

// The Weekly Wrap as one tall image (1080 wide, as tall as the week needs), so
// it can be sent to a coach in any chat and read without the app. It draws the
// same model as the page (components/wrap/WeeklyWrapPage.tsx). Pure canvas,
// nothing leaves the phone until the user shares it.

type T = (key: string, params?: Record<string, string | number>) => string;

const W = 1080;
const PAD = 60;
const GAP = 22;
const INNER = W - PAD * 2;
const MAX_LIFTS = 16;
let SANS = 'Inter, sans-serif';
let MONO = 'ui-monospace, monospace';

const TREND_FILL: Record<Trend, [string, string]> = {
  up: ['#6ee7b7', '#022c22'],
  down: ['#fda4af', '#4c0519'],
  same: ['rgba(255,255,255,0.25)', '#ffffff'],
  new: ['#fde68a', '#451a03'],
};

interface Block { h: number; draw: (ctx: Ctx, y: number) => void }

export function generateWeeklyCard(wrap: WeeklyWrap, palette: WrapPalette, o: { t: T; locale: string; name: string }): string {
  ({ sans: SANS, mono: MONO } = pageFonts());
  const probe = document.createElement('canvas').getContext('2d');
  if (!probe) return '';
  const blocks = buildBlocks(wrap, o, probe);
  const height = 60 + blocks.reduce((a, b) => a + b.h + GAP, 0) + 90;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  paintGradient(ctx, { palette, seed: Number(wrap.weekStartKey.replace(/-/g, '')) % 997 }, W, height);
  let y = 60;
  for (const b of blocks) {
    b.draw(ctx, y);
    y += b.h + GAP;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255,255,255,0.6)';
  ctx.font = `600 26px ${SANS}`;
  ctx.fillText(o.t('▲ heavier · ▼ lighter · = within 2% · ★ first time · based on estimated 1-rep max'), W / 2, height - 50);
  return canvas.toDataURL('image/png');
}

function label(ctx: Ctx, text: string, x: number, y: number, maxW = INNER - 56) {
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = `800 22px ${SANS}`;
  ellipsis(ctx, spaced(text.toUpperCase()), x, y, maxW);
}

function buildBlocks(w: WeeklyWrap, o: { t: T; locale: string; name: string }, probe: Ctx): Block[] {
  const { t, locale } = o;
  const n = (x: number) => x.toLocaleString(locale);
  const blocks: Block[] = [];

  // Header + verdict pill
  blocks.push({
    h: 330,
    draw(ctx, y) {
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(255,255,255,0.72)';
      ctx.font = `800 28px ${SANS}`;
      ctx.fillText(spaced(`FORGEOS · ${t('Weekly wrap')}`.toUpperCase()), W / 2, y + 30);
      ctx.fillStyle = '#fff';
      ctx.font = `900 76px ${SANS}`;
      ellipsis(ctx, o.name, W / 2 - 0, y + 116, INNER);
      ctx.textAlign = 'center';
      ctx.font = `600 32px ${SANS}`;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(`${weekLabel(w, locale)}${w.inProgress ? ` · ${t('week in progress')}` : ''}`, W / 2, y + 166);
      const pill = verdictText(w.verdict, t).toUpperCase();
      ctx.font = `900 38px ${SANS}`;
      const pw = ctx.measureText(pill).width + 80;
      ctx.fillStyle = '#fff';
      roundRect(ctx, W / 2 - pw / 2, y + 196, pw, 64, 32);
      ctx.fillStyle = '#000';
      ctx.fillText(pill, W / 2, y + 241);
      ctx.fillStyle = 'rgba(255,255,255,0.88)';
      ctx.font = `500 28px ${SANS}`;
      ctx.fillText(verdictLine(w, t), W / 2, y + 310);
    },
  });

  // Four numbers
  const stats: [string, string, number | null][] = [
    [`${w.totals.trainingDays}/${w.goal}`, t('Days'), null],
    [n(w.totals.volumeKg), t('kg volume'), w.volumeDeltaPct],
    [String(w.totals.sets), t('Sets'), w.setsDeltaPct],
    [`${Math.floor(w.totals.durationMin / 60)}h${String(w.totals.durationMin % 60).padStart(2, '0')}`, t('Time'), null],
  ];
  blocks.push({
    h: 150,
    draw(ctx, y) {
      const cw = (INNER - GAP * 3) / 4;
      stats.forEach(([v, l, d], i) => {
        const x = PAD + i * (cw + GAP);
        tile(ctx, x, y, cw, 150);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fff';
        ctx.font = `900 ${fit(ctx, v, 54, cw - 24, MONO, 900)}px ${MONO}`;
        ctx.fillText(v, x + cw / 2, y + 62);
        ctx.fillStyle = 'rgba(255,255,255,0.72)';
        ctx.font = `700 21px ${SANS}`;
        ellipsis(ctx, l.toUpperCase(), x + cw / 2, y + 98, cw - 28);
        if (d !== null) {
          ctx.textAlign = 'center';
          ctx.fillStyle = d > 0 ? '#a7f3d0' : d < 0 ? '#fecdd3' : 'rgba(255,255,255,0.7)';
          ctx.font = `800 24px ${SANS}`;
          ctx.fillText(`${signedPct(d)} ${t('vs last wk')}`, x + cw / 2, y + 132);
        }
      });
    },
  });

  // Lifts table — the part a coach reads first
  const lifts = w.exercises.slice(0, MAX_LIFTS);
  if (lifts.length) {
    const rowH = 78;
    const extra = w.exercises.length - lifts.length;
    blocks.push({
      h: 80 + lifts.length * rowH + (extra > 0 ? 40 : 0) + 10,
      draw(ctx, y) {
        tile(ctx, PAD, y, INNER, this.h);
        label(ctx, t('Lifts vs last time'), PAD + 28, y + 48, INNER / 2);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = `500 22px ${SANS}`;
        ctx.fillText(t('best set of the week'), PAD + INNER - 28, y + 48);
        lifts.forEach((e, i) => {
          const ry = y + 80 + i * rowH;
          if (i > 0) { ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(PAD + 28, ry, INNER - 56, 2); }
          const badge = trendBadge(e, t);
          const [bg, fg] = TREND_FILL[e.trend];
          ctx.font = `900 26px ${MONO}`;
          const bw = Math.max(130, ctx.measureText(badge).width + 34);
          const bx = PAD + INNER - 28 - bw;
          ctx.fillStyle = bg;
          roundRect(ctx, bx, ry + 18, bw, 42, 21);
          ctx.fillStyle = fg;
          ctx.textAlign = 'center';
          ctx.fillText(badge, bx + bw / 2, ry + 48);
          const best = setText(e.best, t);
          ctx.font = `900 32px ${MONO}`;
          ctx.textAlign = 'right';
          ctx.fillStyle = '#fff';
          ctx.fillText(best, bx - 22, ry + 48);
          const nameW = bx - 22 - ctx.measureText(best).width - 30 - (PAD + 28);
          ctx.textAlign = 'left';
          ctx.font = `800 30px ${SANS}`;
          ellipsis(ctx, `${e.name}${e.pr ? ' 🏆' : ''}`, PAD + 28, ry + 38, nameW);
          ctx.fillStyle = 'rgba(255,255,255,0.65)';
          ctx.font = `500 21px ${SANS}`;
          ellipsis(ctx, `${e.prev ? `${t('was')} ${setText(e.prev, t)}` : t('first time logged')} · ${setsLabel(e.sets, t)}`, PAD + 28, ry + 66, nameW);
        });
        if (extra > 0) {
          ctx.textAlign = 'left';
          ctx.fillStyle = 'rgba(255,255,255,0.7)';
          ctx.font = `600 22px ${SANS}`;
          ctx.fillText(`+${extra}`, PAD + 28, y + 80 + lifts.length * rowH + 28);
        }
      },
    });
  }

  // Sessions
  const rowS = 44;
  blocks.push({
    h: 74 + w.sessions.length * rowS,
    draw(ctx, y) {
      tile(ctx, PAD, y, INNER, this.h);
      label(ctx, t('Sessions'), PAD + 28, y + 46);
      w.sessions.forEach((s, i) => {
        const ry = y + 92 + i * rowS;
        const day = new Date(s.dateISO).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
        const right = s.cardio ? `${s.cardio.distanceKm ? `${s.cardio.distanceKm} km · ` : ''}${s.durationMin} min` : `${n(s.volumeKg)} kg · ${s.durationMin} min`;
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.font = `700 26px ${MONO}`;
        ctx.fillText(right, PAD + INNER - 28, ry);
        const rw = ctx.measureText(right).width;
        ctx.textAlign = 'left';
        ctx.fillStyle = '#fff';
        ctx.font = `700 27px ${SANS}`;
        ellipsis(ctx, `${day} · ${s.name}`, PAD + 28, ry, INNER - 56 - rw - 24);
      });
    },
  });

  // Muscles
  const muscles = w.muscles.slice(0, 8);
  if (muscles.length) {
    const max = Math.max(1, ...muscles.map((m) => Math.max(m.sets, m.prevSets)));
    blocks.push({
      h: 80 + muscles.length * 44,
      draw(ctx, y) {
        tile(ctx, PAD, y, INNER, this.h);
        label(ctx, t('Sets per muscle'), PAD + 28, y + 46, INNER / 2);
        ctx.textAlign = 'right';
        ctx.fillStyle = 'rgba(255,255,255,0.6)';
        ctx.font = `500 22px ${SANS}`;
        ctx.fillText(t('▮ this week · ▯ last week'), PAD + INNER - 28, y + 46);
        muscles.forEach((m, i) => {
          const ry = y + 92 + i * 44;
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fff';
          ctx.font = `700 25px ${SANS}`;
          ellipsis(ctx, t(m.muscle), PAD + 28, ry + 8, 200);
          const bx = PAD + 250;
          const bw = INNER - 250 - 130;
          ctx.fillStyle = 'rgba(255,255,255,0.1)';
          roundRect(ctx, bx, ry - 10, bw, 20, 10);
          if (m.prevSets > 0) {
            ctx.strokeStyle = 'rgba(255,255,255,0.55)';
            ctx.lineWidth = 2;
            ctx.strokeRect(bx, ry - 10, Math.max(8, (bw * m.prevSets) / max), 20);
          }
          if (m.sets > 0) {
            ctx.fillStyle = '#fff';
            roundRect(ctx, bx, ry - 10, Math.max(20, (bw * m.sets) / max), 20, 10);
          }
          ctx.textAlign = 'right';
          ctx.font = `700 24px ${MONO}`;
          ctx.fillStyle = '#fff';
          ctx.fillText(`${m.sets}/${m.prevSets}`, PAD + INNER - 28, ry + 8);
        });
      },
    });
  }

  // Body, food, PRs — small facts side by side
  const facts: { label: string; value: string; detail: string }[] = [];
  if (w.bodyweight) facts.push({ label: t('Bodyweight'), value: `${w.bodyweight.endKg} kg`, detail: `${w.bodyweight.deltaKg > 0 ? '+' : ''}${w.bodyweight.deltaKg} kg · ${t('from')} ${w.bodyweight.startKg}` });
  if (w.nutrition) facts.push({ label: t('Food (avg/day)'), value: `${n(w.nutrition.avgKcal)} kcal`, detail: `${t('protein')} ${w.nutrition.avgProteinG}${w.nutrition.targetProteinG ? `/${w.nutrition.targetProteinG}` : ''} g · ${t('{n} days logged', { n: w.nutrition.daysLogged })}` });
  if (w.prs.length) facts.push({ label: t('Personal records'), value: String(w.prs.length), detail: w.prs.slice(0, 2).map((p) => `${p.name} ${p.weightKg}×${p.reps}`).join(' · ') });
  if (facts.length) {
    blocks.push({
      h: 170,
      draw(ctx, y) {
        const cw = (INNER - GAP * (facts.length - 1)) / facts.length;
        facts.forEach((f, i) => {
          const x = PAD + i * (cw + GAP);
          tile(ctx, x, y, cw, 170);
          label(ctx, f.label, x + 26, y + 44, cw - 52);
          ctx.textAlign = 'left';
          ctx.fillStyle = '#fff';
          ctx.font = `900 ${fit(ctx, f.value, 48, cw - 52, MONO, 900)}px ${MONO}`;
          ctx.fillText(f.value, x + 26, y + 104);
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.font = `500 21px ${SANS}`;
          ellipsis(ctx, f.detail, x + 26, y + 142, cw - 52);
        });
      },
    });
  }

  // Wins / watch — written as plain sentences
  const notes: { title: string; items: string[] }[] = [];
  if (w.wins.length) notes.push({ title: `✅ ${t('Went well')}`, items: w.wins.map((i) => insightText(i, t)) });
  if (w.watch.length) notes.push({ title: `⚠️ ${t('To watch')}`, items: w.watch.map((i) => insightText(i, t)) });
  for (const note of notes) {
    const lineH = 36;
    probe.font = `500 27px ${SANS}`;
    const lines = note.items.reduce((a, item) => a + Math.min(2, countLines(probe, `• ${item}`, INNER - 56)), 0);
    blocks.push({
      h: 70 + lines * lineH + note.items.length * 4,
      draw(ctx, y) {
        tile(ctx, PAD, y, INNER, this.h);
        ctx.textAlign = 'left';
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = `800 26px ${SANS}`;
        ctx.fillText(note.title, PAD + 28, y + 48);
        let ly = y + 94;
        ctx.fillStyle = '#fff';
        ctx.font = `500 27px ${SANS}`;
        for (const item of note.items) ly = wrapText(ctx, `• ${item}`, PAD + 28, ly, INNER - 56, lineH, 2, 'left') + 4;
      },
    });
  }
  return blocks;
}

/** How many lines wrapText would need for `str` at the current font. */
function countLines(ctx: Ctx, str: string, maxW: number): number {
  let lines = 1;
  let cur = '';
  for (const word of str.split(' ')) {
    const next = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(next).width > maxW && cur) { lines += 1; cur = word; } else cur = next;
  }
  return lines;
}
