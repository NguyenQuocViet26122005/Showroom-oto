import { expect, it } from 'vitest';
import { bestRatio, Sharpness } from './resolution';

const run = (frames: number[], screen = 1000 / 60) => {
  const sharpness = new Sharpness();
  for (let i = 0; i < 20; i++) sharpness.listen(screen);
  const eased = frames.map((ms) => { sharpness.sample(ms); return sharpness.ease(); }).filter(Boolean).length;
  return { sharpness, eased };
};

it('caps the backing buffer even on large and high-density screens', () => {
  expect(bestRatio(390, 420, 3)).toBe(2.5);
  expect(bestRatio(1440, 900, 1)).toBeGreaterThan(1);
  expect(bestRatio(3840, 2160, 2) ** 2 * 3840 * 2160).toBeLessThanOrEqual(3_600_001);
});

it('keeps the car as sharp in motion as at rest, through stutters and pauses', () => {
  const { sharpness, eased } = run(Array.from({ length: 300 }, (_, i) => (i % 90 === 0 ? 170 : i % 5 === 0 ? 40 : 17)));
  expect(eased).toBe(0);
  expect(sharpness.ratio(1440, 860, 1.25)).toBe(1.6);
});

it('eases a slow device once and never below its own screen', () => {
  const { sharpness, eased } = run(Array(200).fill(40));
  expect(eased).toBe(1);
  expect(run(Array.from({ length: 300 }, (_, i) => (i % 2 ? 33 : 17))).eased).toBe(1);
  expect(sharpness.ratio(1440, 860, 1.25)).toBe(1.25);
  expect(sharpness.ratio(1440, 860, 1)).toBe(1);
  expect(sharpness.ratio(390, 370, 3)).toBe(2);
});

it('aims for 120 pictures a second on a screen that can show them', () => {
  expect(run(Array(200).fill(8.3), 1000 / 120).eased).toBe(0);
  expect(run(Array(200).fill(16.7), 1000 / 120).eased).toBe(1);
  expect(run(Array(200).fill(16.7), 1000 / 60).eased).toBe(0);
  // Beyond 120 the extra frames are not worth the sharpness
  expect(run(Array(200).fill(8.3), 1000 / 240).eased).toBe(0);
});
