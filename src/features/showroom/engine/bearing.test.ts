import { expect, it } from 'vitest';
import { bearingFromYaw, sideOf, START_YAW } from './bearing';

it('starts at the front left, like the concept picture', () => {
  expect(bearingFromYaw(START_YAW)).toBe(45);
  expect(sideOf(bearingFromYaw(START_YAW))).toBe('frontLeft');
});

it('stays within one turn however far the car is spun', () => {
  for (const yaw of [-725.4, -270, 89.6, 90, 450, 3690.2]) {
    const b = bearingFromYaw(yaw);
    expect(b).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThan(360);
  }
  expect(sideOf(bearingFromYaw(-90))).toBe('rear');
  expect(sideOf(350)).toBe('front');
});
