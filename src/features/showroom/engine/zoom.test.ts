import { expect, it } from 'vitest';
import { clampZoom, follow, slide } from './zoom';

it('shows the whole car again at 1, wherever the visitor was looking', () => {
  for (const held of [-400, 0, 250]) expect(slide(held, 120, 900, 1)).toBeCloseTo(0);
  expect(slide(80, -200, 900, 0.8)).toBeCloseTo(0);
});

it('keeps the chosen point in place, up to the edge of the picture', () => {
  expect(slide(100, 260, 900, 3)).toBe(-160);
  expect(slide(0, 5000, 900, 3)).toBe(-900);
  expect(slide(0, -5000, 900, 3)).toBe(900);
});

it('turns the head towards the point being enlarged', () => {
  expect(follow(0, 500, 900)).toBe(0);
  expect(follow(200, 500, 900)).toBeGreaterThan(0);
  expect(follow(200, 500, 900)).toBeCloseTo(-follow(-200, 500, 900));
  // In and out again ends where it started
  expect(follow(200, 500, 900) + follow(200, 900, 500)).toBeCloseTo(0);
});

it('stays within reach of the car', () => {
  expect(clampZoom('exterior', 40)).toBe(6);
  expect(clampZoom('exterior', 0.1)).toBe(0.75);
  expect(clampZoom('interior', 0.5)).toBe(1);
});
