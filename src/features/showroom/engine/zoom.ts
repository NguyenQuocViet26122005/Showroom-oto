import type { View } from './showroom';

/** 1 is the whole car, or the view from the seat. Below that there is more floor around the car. */
const LIMITS: Record<View, readonly [number, number]> = { exterior: [0.75, 6], interior: [1, 4] };

export const clampZoom = (view: View, zoom: number) => Math.min(LIMITS[view][1], Math.max(LIMITS[view][0], zoom));

/** How far to slide the enlarged picture, in pixels, so that a point of the car which would be
 * drawn at `drawn` appears at `held`. The picture never slides past the edge of the whole view. */
export function slide(held: number, drawn: number, frame: number, zoom: number) {
  const room = Math.max(0, (frame / 2) * (zoom - 1));
  return Math.min(room, Math.max(-room, held - drawn));
}

/** Degrees to turn the head so that what is `offset` pixels off centre stays there as the lens changes. */
export const follow = (offset: number, before: number, after: number) =>
  ((Math.atan(offset / before) - Math.atan(offset / after)) * 180) / Math.PI;
