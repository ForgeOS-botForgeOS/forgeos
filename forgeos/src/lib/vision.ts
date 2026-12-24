import type { ScanResult, ScanItem, ScanFix, CardioScan, Language } from '../types';
import { prepareImage } from './upload';
import { displayTitle } from './sanitize';

// Meal-photo macro counting via the Cloudflare Worker proxy (VITE_VISION_API_URL).
// AI keys live server-side in the Worker — never in this bundle, where anyone
// could extract them. Without a Worker, returns a realistic mocked estimate.
const WORKER_URL = import.meta.env.VITE_VISION_API_URL as string | undefined;
export const visionIsLive = Boolean(WORKER_URL);
export const cardioScanIsLive = Boolean(WORKER_URL);

export type CardioSource = 'machine' | 'watch';

// Read a cardio session from a photo — either a gym-machine console or a
// fitness watch / phone activity screen. Needs the Worker for real reads;
// returns a believable sample otherwise.
export async function scanCardio(file: File, source: CardioSource = 'machine'): Promise<CardioScan> {
  // Validated, downscaled and re-encoded before it leaves the phone — see
  // lib/upload.ts. Throws UploadError for a file that is not a readable image.
  const { base64: data, mime } = await prepareImage(file);
  if (!WORKER_URL) {
    await new Promise((r) => setTimeout(r, 700));
    return source === 'watch'
      ? { machine: 'Run', durationMin: 28, distanceKm: 5.2, calories: 340, avgPace: '5:23 /km', avgHr: 148, confidence: 0.3, tip: 'Sample: add a vision Worker to read your watch for real.' }
      : { machine: 'Treadmill', durationMin: 30, distanceKm: 5, calories: 320, avgPace: '6:00 /km', confidence: 0.3, tip: 'Sample: add a vision Worker to read real consoles.' };
  }
  const res = await fetch(WORKER_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ image: data, mime, mode: 'cardio', source }),
  });
  if (!res.ok) throw new VisionError(`Vision worker error ${res.status}.`, res.status);
  const out = await res.json();
  if (out.error) throw new VisionError(String(out.error));
  out.confidence = Math.max(0, Math.min(1, out.confidence ?? 0.5));
  // Model output is text from somewhere else, and it is rendered on a screen.
  out.machine = displayTitle(out.machine, 'Cardio');
  out.tip = displayTitle(out.tip);
  out.avgPace = displayTitle(out.avgPace).slice(0, 20);
  return out as CardioScan;
}

// The note is pasted into a model prompt, so it is trimmed to one plain line
// of bounded length: braces and newlines would fight the JSON-only instruction
// the prompt ends with.
const SCAN_TIMEOUT_MS = 65_000;
const MAX_NOTE_CHARS = 200;
export function cleanNote(note?: string): string | undefined {
  const clean = String(note ?? '').replace(/[{}\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NOTE_CHARS);
  return clean || undefined;
}

/**
 * Names and tips come back from a model that was itself fed a photo and a user
 * note, so they are third-party text on a direct path to the screen — capped
 * and stripped of anything invisible before anyone sees them.
 */
function sanitiseItem(it: ScanItem): ScanItem {
  const per100 = Array.isArray(it.per100) && it.per100.length === 5 && it.per100.every((v) => Number.isFinite(v) && v >= 0) ? it.per100 : undefined;
  const grams = Number(it.grams) > 0 ? Math.round(Number(it.grams)) : undefined;
  return {
    name: displayTitle(it.name, 'Item'),
    calories: amount(it.calories), proteinG: amount(it.proteinG), carbsG: amount(it.carbsG), fatG: amount(it.fatG), sugarG: amount(it.sugarG),
    // Without a weight the per-100g numbers have nothing to multiply.
    ...(grams ? { grams, per100, gramsLow: Number(it.gramsLow) || grams, gramsHigh: Number(it.gramsHigh) || grams } : {}),
    ...(it.label ? { label: displayTitle(it.label), food: displayTitle(it.food ?? it.name) } : {}),
    ...(it.why ? { why: displayTitle(it.why) } : {}),
    ...(it.maybe ? { maybe: displayTitle(it.maybe) } : {}),
    ...(Number.isFinite(it.confidence) ? { confidence: Math.max(0, Math.min(1, Number(it.confidence))) } : {}),
  };
}
const amount = (v: unknown) => Math.max(0, Math.round(Number(v) || 0));

function sanitiseScan(r: ScanResult): ScanResult {
  const whole: ScanItem = { name: r.name, calories: r.calories, proteinG: r.proteinG, carbsG: r.carbsG, fatG: r.fatG, sugarG: r.sugarG };
  return {
    ...r,
    name: displayTitle(r.name, 'Meal'),
    tip: displayTitle(r.tip),
    items: (r.items?.length ? r.items : [whole]).map(sanitiseItem),
  };
}

export type VisionFailure = 'not-food' | 'busy' | 'offline' | 'failed';

export class VisionError extends Error {
  constructor(message: string, readonly status?: number, readonly reason: VisionFailure = 'failed') {
    super(message);
  }
}

export interface MealScanOptions {
  /** What the person says the food is: identification is where a photo is weakest. */
  note?: string;
  /** Language for the names and explanations that come back. */
  lang?: Language;
  /** Earlier mistakes the person corrected, so they are not repeated. */
  fixes?: ScanFix[];
}

/**
 * Read a meal from one or two photos of it (the second is another angle of the
 * same plate, which is what makes the height, and so the weight, visible).
 *
 * Fails with a reason instead of making a meal up: a diary entry nobody ate is
 * worse than no entry. Typing a description with no photo at all is handled
 * on-device by `lib/foodDescribe.ts`.
 */
export async function scanMeal(files: File[], { note, lang, fixes }: MealScanOptions = {}): Promise<ScanResult> {
  const [first, second] = await Promise.all(files.slice(0, 2).map((f) => prepareImage(f)));
  if (!WORKER_URL) throw new VisionError('No vision endpoint configured.');

  let res: Response;
  try {
    res = await fetch(WORKER_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: first.base64, image2: second?.base64, mime: first.mime, mode: 'food', note: cleanNote(note), lang, fixes }),
      signal: AbortSignal.timeout?.(SCAN_TIMEOUT_MS),
    });
  } catch {
    throw new VisionError('Vision worker unreachable.', undefined, navigator.onLine === false ? 'offline' : 'failed');
  }
  if (!res.ok) throw new VisionError(`Vision worker error ${res.status}.`, res.status, res.status === 429 ? 'busy' : 'failed');
  const out = await res.json();
  if (out.error) throw new VisionError(String(out.error));
  if (out.notFood) throw new VisionError('No food in the photo.', undefined, 'not-food');
  out.confidence = Math.max(0, Math.min(1, out.confidence ?? 0.6));
  return sanitiseScan(out as ScanResult);
}
