import { expect, it } from 'vitest';
import { MotionResolution, stillRatio } from './resolution';

it('caps the backing buffer even on large and high-density screens', () => {
  expect(stillRatio(390, 420, 3)).toBe(2.5);
  expect(stillRatio(1440, 900, 1)).toBeGreaterThan(1);
  expect(stillRatio(3840, 2160, 2) ** 2 * 3840 * 2160).toBeLessThanOrEqual(3_600_001);
});

it('tolerates a stutter, scales down for sustained load and starts fresh after idle', () => {
  const quality = new MotionResolution();
  for (const ms of [170, 17, 40, 17, 17]) expect(quality.sample(ms, 2, 3)).toBe(2);
  for (let i = 0; i < 5; i++) quality.sample(33, 2, 3);
  expect(quality.sample(17, 2, 3)).toBe(1.6);
  for (let i = 0; i < 50; i++) quality.sample(50, 1.35, 1);
  expect(quality.sample(17, 1.35, 1)).toBe(0.75);
  expect(quality.sample(300, 1.35, 1)).toBe(1);
});
