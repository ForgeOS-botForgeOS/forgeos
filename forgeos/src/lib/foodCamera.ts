// The judgement behind the guided food camera: is the phone held at the right
// angle, is there enough light, is it still. Pure, so it can be tested without
// a camera.
//
// Two angles, because they answer different questions. From the side (about
// 45 degrees) a photo shows how high the food is piled and what it is made of;
// from above it shows how much of the plate it covers. Together: a volume.

export type ShotKind = 'side' | 'top';

/** Angle between the camera's line of sight and straight down, in degrees. */
export const SHOT_ANGLE: Readonly<Record<ShotKind, { target: number; min: number; max: number }>> = {
  side: { target: 45, min: 32, max: 58 },
  top: { target: 0, min: 0, max: 16 },
};

const RAD = Math.PI / 180;

/** 0 = the camera looks straight down, 90 = at the horizon. Null without a sensor. */
export function cameraAngle(beta: number | null | undefined, gamma: number | null | undefined): number | null {
  if (beta == null || gamma == null || !Number.isFinite(beta) || !Number.isFinite(gamma)) return null;
  const cos = Math.cos(beta * RAD) * Math.cos(gamma * RAD);
  return Math.acos(Math.max(-1, Math.min(1, cos))) / RAD;
}

/** How round a plate looks from this angle: 1 from above, flatter from the side. */
export function plateRoundness(angle: number): number {
  return Math.max(0.12, Math.cos(Math.min(90, Math.max(0, angle)) * RAD));
}

export interface FrameStats {
  /** Average brightness, 0-255. */
  light: number;
  /** Share of the picture that is burnt out to white. */
  glare: number;
}

/** Brightness per pixel from RGBA data. */
export function toLuma(rgba: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = (rgba[i * 4] * 299 + rgba[i * 4 + 1] * 587 + rgba[i * 4 + 2] * 114) / 1000;
  return out;
}

export function frameStats(luma: Uint8Array): FrameStats {
  let sum = 0;
  let white = 0;
  for (const v of luma) { sum += v; if (v >= 253) white++; }
  return { light: sum / Math.max(1, luma.length), glare: white / Math.max(1, luma.length) };
}

/** Average change between two frames: how much the phone (or the plate) moved. */
export function frameMotion(a: Uint8Array | null, b: Uint8Array): number {
  if (!a || a.length !== b.length) return 0;
  let sum = 0;
  for (let i = 0; i < b.length; i++) sum += Math.abs(a[i] - b[i]);
  return sum / Math.max(1, b.length);
}

/** Edge energy (variance of the Laplacian): the sharper of two frames scores higher. */
export function sharpness(luma: Uint8Array, width: number): number {
  const height = Math.floor(luma.length / width);
  let sum = 0;
  let squares = 0;
  let n = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const d = 4 * luma[i] - luma[i - 1] - luma[i + 1] - luma[i - width] - luma[i + width];
      sum += d;
      squares += d * d;
      n++;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return squares / n - mean * mean;
}

export const MIN_LIGHT = 55;
export const MAX_GLARE = 0.28;
export const MAX_MOTION = 9;

export type CoachHint = 'dark' | 'glare' | 'lower' | 'higher' | 'still' | 'ready' | 'no-sensor';

export interface CoachInput extends FrameStats {
  shot: ShotKind;
  angle: number | null;
  motion: number;
}

/**
 * The one thing to fix next, worst first. Light comes before angle because no
 * angle rescues a photo nobody can see; stillness is last because the phone is
 * always moving while the angle is being found.
 */
export function coach({ shot, angle, light, glare, motion }: CoachInput): CoachHint {
  if (light < MIN_LIGHT) return 'dark';
  if (glare > MAX_GLARE) return 'glare';
  if (angle !== null) {
    const { min, max } = SHOT_ANGLE[shot];
    if (angle > max) return 'higher';
    if (angle < min) return 'lower';
  }
  if (motion > MAX_MOTION) return 'still';
  return angle === null ? 'no-sensor' : 'ready';
}

/** The part of a video frame an `object-fit: cover` box really shows. */
export function visibleCrop(videoW: number, videoH: number, boxW: number, boxH: number): { x: number; y: number; w: number; h: number } {
  if (!videoW || !videoH || !boxW || !boxH) return { x: 0, y: 0, w: videoW, h: videoH };
  const zoom = Math.max(boxW / videoW, boxH / videoH);
  const w = Math.min(videoW, boxW / zoom);
  const h = Math.min(videoH, boxH / zoom);
  return { x: (videoW - w) / 2, y: (videoH - h) / 2, w, h };
}
