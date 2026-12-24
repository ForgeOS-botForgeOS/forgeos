import { useCallback, useEffect, useRef, useState } from 'react';
import { coach, cameraAngle, frameMotion, frameStats, sharpness, toLuma, visibleCrop, type CoachHint, type ShotKind } from '../lib/foodCamera';

// The hardware half of the guided food camera: the stream, the tilt sensor and
// a small frame sampled five times a second. What it all means is decided in
// lib/foodCamera.ts.

export type FoodCameraState = 'starting' | 'live' | 'denied' | 'unavailable';

const SAMPLE_MS = 200;
const SAMPLE_W = 64;
const SAMPLE_H = 85;
/** Frames compared when the shutter is pressed: pressing it shakes the phone. */
const BURST = 4;
const BURST_GAP_MS = 60;
const SHOT_MAX_EDGE = 1600;
const SHOT_QUALITY = 0.9;

const CONSTRAINTS: MediaStreamConstraints = {
  video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1440 } },
};

type OrientationEventClass = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<'granted' | 'denied'> };
const orientationClass = (): OrientationEventClass | undefined =>
  typeof DeviceOrientationEvent === 'undefined' ? undefined : (DeviceOrientationEvent as OrientationEventClass);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function drawVisible(video: HTMLVideoElement, canvas: HTMLCanvasElement, w: number, h: number): CanvasRenderingContext2D | null {
  const crop = visibleCrop(video.videoWidth, video.videoHeight, video.clientWidth, video.clientHeight);
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx?.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, w, h);
  return ctx;
}

export interface FoodCamera {
  videoRef: React.RefObject<HTMLVideoElement>;
  state: FoodCameraState;
  hint: CoachHint | null;
  /** Latest angle from straight down, for drawing: a ref, it changes 60x a second. */
  angleRef: React.MutableRefObject<number | null>;
  canTorch: boolean;
  torchOn: boolean;
  toggleTorch: () => void;
  /** iPhones only give out the tilt sensor after a tap. */
  needsTiltPermission: boolean;
  askTiltPermission: () => void;
  capture: () => Promise<File | null>;
  retry: () => void;
}

export function useFoodCamera({ active, shot }: { active: boolean; shot: ShotKind }): FoodCamera {
  const videoRef = useRef<HTMLVideoElement>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const angleRef = useRef<number | null>(null);
  const [state, setState] = useState<FoodCameraState>('starting');
  const [hint, setHint] = useState<CoachHint | null>(null);
  const [canTorch, setCanTorch] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [needsTiltPermission, setNeedsTiltPermission] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // ---- stream ----
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    let stream: MediaStream | null = null;
    const video = videoRef.current;
    setState('starting');
    setCanTorch(false);
    setTorchOn(false);
    const start = async () => {
      if (!video || !navigator.mediaDevices?.getUserMedia) { setState('unavailable'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (!cancelled) setState(name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable');
        return;
      }
      // Closed while the permission prompt was open: the camera must not stay lit.
      if (cancelled) { stream.getTracks().forEach((t) => t.stop()); return; }
      const track = stream.getVideoTracks()[0] ?? null;
      trackRef.current = track;
      setCanTorch(!!(track?.getCapabilities?.() as { torch?: boolean } | undefined)?.torch);
      // Android takes the camera away when another app opens it.
      track?.addEventListener('ended', () => { if (!cancelled) setState('unavailable'); });
      video.srcObject = stream;
      await video.play().catch(() => undefined);
      if (!cancelled) setState('live');
    };
    void start();
    return () => {
      cancelled = true;
      if (video) video.srcObject = null;
      trackRef.current = null;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [active, attempt]);

  // ---- tilt ----
  useEffect(() => {
    if (!active) return;
    setNeedsTiltPermission(typeof orientationClass()?.requestPermission === 'function' && angleRef.current === null);
    const onTilt = (e: DeviceOrientationEvent) => {
      const angle = cameraAngle(e.beta, e.gamma);
      if (angle === null) return;
      setNeedsTiltPermission(false);
      // Light smoothing: raw sensor noise makes the guide line shiver.
      angleRef.current = angleRef.current === null ? angle : angleRef.current + (angle - angleRef.current) * 0.35;
    };
    window.addEventListener('deviceorientation', onTilt);
    return () => { window.removeEventListener('deviceorientation', onTilt); angleRef.current = null; };
  }, [active]);

  const askTiltPermission = useCallback(() => {
    void orientationClass()?.requestPermission?.().catch(() => 'denied').then(() => setNeedsTiltPermission(false));
  }, []);

  // ---- coaching ----
  useEffect(() => {
    if (!active || state !== 'live') { setHint(null); return; }
    const canvas = document.createElement('canvas');
    let last: Uint8Array | null = null;
    const timer = window.setInterval(() => {
      const video = videoRef.current;
      if (!video || document.hidden || video.readyState < 2 || !video.videoWidth) return;
      const ctx = drawVisible(video, canvas, SAMPLE_W, SAMPLE_H);
      if (!ctx) return;
      const luma = toLuma(ctx.getImageData(0, 0, SAMPLE_W, SAMPLE_H).data);
      setHint(coach({ shot, angle: angleRef.current, motion: frameMotion(last, luma), ...frameStats(luma) }));
      last = luma;
    }, SAMPLE_MS);
    return () => window.clearInterval(timer);
  }, [active, state, shot]);

  const capture = useCallback(async (): Promise<File | null> => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const crop = visibleCrop(video.videoWidth, video.videoHeight, video.clientWidth, video.clientHeight);
    const k = Math.min(1, SHOT_MAX_EDGE / Math.max(crop.w, crop.h));
    const probe = document.createElement('canvas');
    let best: HTMLCanvasElement | null = null;
    let bestScore = -1;
    for (let i = 0; i < BURST; i++) {
      if (i) await wait(BURST_GAP_MS);
      if (!video.videoWidth) break;
      const full = document.createElement('canvas');
      drawVisible(video, full, Math.round(crop.w * k), Math.round(crop.h * k));
      const ctx = drawVisible(video, probe, 180, 240);
      const score = ctx ? sharpness(toLuma(ctx.getImageData(0, 0, 180, 240).data), 180) : 0;
      if (score > bestScore) { best = full; bestScore = score; }
    }
    const blob = await new Promise<Blob | null>((r) => (best ? best.toBlob(r, 'image/jpeg', SHOT_QUALITY) : r(null)));
    return blob ? new File([blob], 'meal.jpg', { type: 'image/jpeg' }) : null;
  }, []);

  const toggleTorch = useCallback(() => {
    const next = !torchOn;
    trackRef.current
      ?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] })
      .then(() => setTorchOn(next))
      .catch(() => setCanTorch(false));
  }, [torchOn]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  return { videoRef, state, hint, angleRef, canTorch, torchOn, toggleTorch, needsTiltPermission, askTiltPermission, capture, retry };
}
