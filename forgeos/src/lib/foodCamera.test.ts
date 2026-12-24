import { describe, expect, it } from 'vitest';
import { cameraAngle, coach, frameMotion, frameStats, plateRoundness, sharpness, toLuma, visibleCrop } from './foodCamera';

const good = { angle: 45, light: 130, glare: 0.02, motion: 2 };

describe('camera angle from the tilt sensor', () => {
  it('is 0 flat over the table, 45 tilted, 90 upright', () => {
    expect(cameraAngle(0, 0)).toBeCloseTo(0);
    expect(cameraAngle(45, 0)).toBeCloseTo(45);
    expect(cameraAngle(90, 0)).toBeCloseTo(90);
  });
  it('counts a sideways lean and survives a missing sensor', () => {
    expect(cameraAngle(0, 30)).toBeCloseTo(30);
    expect(cameraAngle(null, 0)).toBeNull();
    expect(cameraAngle(NaN, 0)).toBeNull();
  });
  it('draws a round plate from above and a flatter one from the side', () => {
    expect(plateRoundness(0)).toBe(1);
    expect(plateRoundness(45)).toBeCloseTo(0.707, 2);
    expect(plateRoundness(120)).toBe(0.12);
  });
});

describe('coach', () => {
  it('says ready only when everything is right', () => {
    expect(coach({ ...good, shot: 'side' })).toBe('ready');
    expect(coach({ ...good, shot: 'top', angle: 6 })).toBe('ready');
  });
  it('asks for the right correction for each shot', () => {
    expect(coach({ ...good, shot: 'side', angle: 80 })).toBe('higher');
    expect(coach({ ...good, shot: 'side', angle: 10 })).toBe('lower');
    expect(coach({ ...good, shot: 'top', angle: 45 })).toBe('higher');
  });
  it('fixes light first, movement last', () => {
    expect(coach({ shot: 'side', angle: 80, light: 20, glare: 0, motion: 50 })).toBe('dark');
    expect(coach({ shot: 'side', angle: 80, light: 200, glare: 0.5, motion: 50 })).toBe('glare');
    expect(coach({ ...good, shot: 'side', motion: 50 })).toBe('still');
  });
  it('never claims a perfect angle it cannot measure', () => {
    expect(coach({ ...good, shot: 'side', angle: null })).toBe('no-sensor');
  });
});

describe('reading frames', () => {
  it('measures light, glare and movement', () => {
    const dark = toLuma([10, 10, 10, 255, 10, 10, 10, 255]);
    const white = toLuma([255, 255, 255, 255, 255, 255, 255, 255]);
    expect(frameStats(dark).light).toBeCloseTo(10, 0);
    expect(frameStats(white).glare).toBe(1);
    expect(frameMotion(dark, white)).toBeGreaterThan(200);
    expect(frameMotion(null, white)).toBe(0);
  });
  it('scores a sharp edge above a soft one', () => {
    const row = (vals: number[]) => Array.from({ length: 6 }, () => vals).flat();
    expect(sharpness(Uint8Array.from(row([0, 0, 0, 255, 255, 255])), 6)).toBeGreaterThan(sharpness(Uint8Array.from(row([0, 51, 102, 153, 204, 255])), 6));
  });
  it('keeps only what the viewfinder showed', () => {
    expect(visibleCrop(1920, 1080, 390, 844)).toMatchObject({ y: 0, h: 1080 });
    expect(visibleCrop(1920, 1080, 390, 844).w).toBeCloseTo(499, 0);
  });
});
