// Small canvas drawing kit shared by the story images (lib/wrapCard.ts for one
// workout and the month, lib/weeklyWrapCard.ts for the week). Pure canvas
// calls, nothing leaves the phone.

export type Ctx = CanvasRenderingContext2D;

/** The typefaces the current design mode shows on screen, so a card matches the page. */
export function pageFonts(): { sans: string; mono: string } {
  let sans = 'Inter, sans-serif';
  let mono = 'ui-monospace, monospace';
  try {
    sans = getComputedStyle(document.body).fontFamily || sans;
    const probe = document.createElement('span');
    probe.className = 'font-mono';
    document.body.appendChild(probe);
    mono = getComputedStyle(probe).fontFamily || mono;
    probe.remove();
  } catch { /* keep the defaults */ }
  return { sans, mono };
}

export interface CardLook {
  palette: { from: string; via: string; to: string };
  /** Places the two soft light blobs, so every card is a little different. */
  seed: number;
}

export function paintGradient(ctx: Ctx, look: CardLook, w: number, h: number) {
  const bg = ctx.createLinearGradient(0, 0, w * 0.4, h);
  bg.addColorStop(0, look.palette.from);
  bg.addColorStop(0.55, look.palette.via);
  bg.addColorStop(1, look.palette.to);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);
  const blob = (x: number, y: number, r: number, a: number) => {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  };
  const s = look.seed;
  blob(200 + (s * 37) % 680, 240 + (s * 53) % 260, 520, 0.22);
  blob(300 + (s * 71) % 500, h * 0.68 + (s * 29) % 300, 600, 0.1);
}

export function tile(ctx: Ctx, x: number, y: number, w: number, h: number, a = 0.12) {
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  roundRect(ctx, x, y, w, h, 36);
}

export function roundRect(ctx: Ctx, x: number, y: number, rw: number, rh: number, r: number) {
  const rr = Math.min(r, rw / 2, rh / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + rw, y, x + rw, y + rh, rr);
  ctx.arcTo(x + rw, y + rh, x, y + rh, rr);
  ctx.arcTo(x, y + rh, x, y, rr);
  ctx.arcTo(x, y, x + rw, y, rr);
  ctx.closePath();
  ctx.fill();
}

export const spaced = (s: string) => s.split('').join(' ');

/** Largest font size (down to 60% of `size`) at which `str` fits in `maxW`. */
export function fit(ctx: Ctx, str: string, size: number, maxW: number, family: string, weight: number): number {
  let px = size;
  ctx.font = `${weight} ${px}px ${family}`;
  while (px > size * 0.6 && ctx.measureText(str).width > maxW) {
    px -= 4;
    ctx.font = `${weight} ${px}px ${family}`;
  }
  return px;
}

export function ellipsis(ctx: Ctx, str: string, x: number, y: number, maxW: number) {
  let s = str;
  if (ctx.measureText(s).width > maxW) {
    while (s.length > 1 && ctx.measureText(`${s}…`).width > maxW) s = s.slice(0, -1);
    s = `${s.trimEnd()}…`;
  }
  ctx.fillText(s, x, y);
}

/** Draws up to `maxLines` lines from baseline `y`; returns the baseline after the last one. */
export function wrapText(ctx: Ctx, str: string, x: number, y: number, maxW: number, lineH: number, maxLines: number, align: CanvasTextAlign = 'center'): number {
  ctx.textAlign = align;
  const words = str.split(' ');
  const lines: string[] = [];
  let cur = '';
  for (const word of words) {
    const next = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(next).width > maxW && cur) {
      lines.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  const shown = lines.slice(0, maxLines);
  shown.forEach((l, i) => {
    if (i === maxLines - 1 && lines.length > maxLines) ellipsis(ctx, `${l} ${lines.slice(maxLines).join(' ')}`, x, y + i * lineH, maxW);
    else ctx.fillText(l, x, y + i * lineH);
  });
  return y + (shown.length - 1) * lineH + lineH;
}
