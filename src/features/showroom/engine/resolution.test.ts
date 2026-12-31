import { expect, it } from 'vitest';
import { bestRatio, Sharpness } from './resolution';

const run = (sharpness: Sharpness, frames: number[]) => frames.map((ms) => sharpness.sample(ms)).filter(Boolean).length;

it('caps the backing buffer even on large and high-density screens', () => {
  expect(bestRatio(390, 420, 3)).toBe(2.5);
  expect(bestRatio(1440, 900, 1)).toBeGreaterThan(1);
  expect(bestRatio(3840, 2160, 2) ** 2 * 3840 * 2160).toBeLessThanOrEqual(3_600_001);
});

it('keeps the car as sharp in motion as at rest, through stutters and pauses', () => {
  const sharpness = new Sharpness();
  expect(run(sharpness, Array.from({ length: 300 }, (_, i) => (i % 90 === 0 ? 170 : i % 5 === 0 ? 40 : 17)))).toBe(0);
  expect(sharpness.ratio(1440, 860, 1.25)).toBe(1.6);
});

it('eases a slow device once and never below its own screen', () => {
  const sharpness = new Sharpness();
  expect(run(sharpness, Array(200).fill(40))).toBe(1);
  expect(run(new Sharpness(), Array.from({ length: 300 }, (_, i) => (i % 2 ? 33 : 17)))).toBe(1);
  expect(sharpness.ratio(1440, 860, 1.25)).toBe(1.25);
  expect(sharpness.ratio(1440, 860, 1)).toBe(1);
  expect(sharpness.ratio(390, 370, 3)).toBe(2);
});
