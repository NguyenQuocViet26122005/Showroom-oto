import { expect, it } from 'vitest';
import { coast, dragSpeed, glide, mobileFraming } from './motion';

it('keeps the broadside in frame and centres opposite views symmetrically', () => {
  expect(mobileFraming(0).span).toBeGreaterThan(5.28);
  expect(mobileFraming(Math.PI / 4).span).toBeCloseTo(5.33);
  for (let d = 0; d < 360; d++) {
    const yaw = d * Math.PI / 180;
    const { span, offset } = mobileFraming(yaw);
    expect(mobileFraming(-yaw).span).toBeCloseTo(span);
    expect(mobileFraming(-yaw).offset).toBeCloseTo(-offset);
    expect(mobileFraming(yaw + 2 * Math.PI).offset).toBeCloseTo(offset);
  }
});

it('gives the same fling distance at 60 and 120 Hz in either direction', () => {
  function swipe(hz: number, direction: number) {
    const dt = 1000 / hz;
    let speed = 0, distance = 0;
    for (let i = 0; i < hz / 10; i++) speed = dragSpeed(speed, direction * 0.25 * dt, dt);
    for (let i = 0; i < hz; i++) {
      const step = coast(speed, dt);
      distance += step.degrees;
      speed = step.speed;
    }
    return distance;
  }
  expect(swipe(60, 1)).toBeGreaterThan(50);
  expect(swipe(60, 1)).toBeCloseTo(swipe(120, 1), 8);
  expect(swipe(60, 1)).toBeCloseTo(-swipe(120, -1), 8);
  expect(dragSpeed(0, 1000, 10)).toBeLessThanOrEqual(0.35);
});

it('glides to its goal the same way at 60 and 120 Hz, without a jolt when the goal moves', () => {
  const run = (hz: number) => {
    let offset = 1, speed = 0, swiftest = 0;
    const path: number[] = [];
    for (let i = 0; i < hz; i++) {
      if (i === hz / 10) offset += 1; // another notch of the wheel
      const before = speed;
      ({ offset, speed } = glide(offset, speed, 1000 / hz, 15));
      swiftest = Math.max(swiftest, Math.abs(speed - before) * hz);
      path.push(offset);
    }
    return { path, swiftest };
  };
  const slow = run(60), fast = run(120);
  slow.path.forEach((at, i) => expect(at).toBeCloseTo(fast.path[i * 2 + 1]!, 9));
  expect(Math.min(...slow.path)).toBeGreaterThanOrEqual(0);
  expect(slow.path.at(-1)).toBeLessThan(0.001);
  // Speed builds up over several frames instead of starting at full tilt
  expect(slow.swiftest).toBeLessThan(15 * 15 * 2);
});
