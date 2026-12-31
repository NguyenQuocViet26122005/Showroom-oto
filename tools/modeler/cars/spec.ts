import type { V2 } from '../lib/math.ts';

/** `fade` dissolves the depth between two distances from the centreline. */
export interface Recess { shape: V2[]; depth: number; soft: number; fade?: V2 }

/**
 * Everything that makes one car different from the other, in metres.
 * x runs from the nose (0) to the tail, y up from the ground, z out from the centreline.
 */
export interface CarSpec {
  id: 'es90' | 'ex90';
  length: number;
  axles: [number, number];
  wheel: { radius: number; arch: number; face: number; style: 'blade7' | 'petal5' };
  lower: {
    deck: V2[]; deckCrown: number;
    plan: V2[]; inset: V2[]; shoulder: number;
    nose: V2[]; nosePlan: V2[];
    tail: V2[]; tailPlan: V2[];
    floor: V2[]; flare: number;
  };
  cabin: {
    roof: V2[]; roofCrown: number; belt: number;
    base: V2[]; lean: number; bulge: number; edge: number;
    screenWrap: number; backWrap: number;
  };
  /** Pressed-in areas on the front (z, y) and rear (z, y). */
  recess: { front: Recess[]; rear: Recess[] };
  glass: { side: V2[]; screen: V2[]; back: V2[]; roof: V2[] };
  pillars: V2[][];
  doors: V2[][];
  hoodLine: V2[];
  handles: [V2, V2][];
  chargeDoor: [V2, V2];
  lamps: { housing: V2[]; hammer: V2[][]; drl: V2[] };
  tail: { housing: V2[]; bars: V2[][]; slats: { from: V2; to: V2; width: number; count: number } ; hatch: V2[]; panel: V2[]; name: { y: number; half: number }; plate: { y: number; half: number; tall: number; front: number } };
  emblem: { y: number; r: number; bar: [V2, V2] };
  intake: V2[];
  cladding: V2[];
  mirror: { at: [number, number, number]; size: [number, number, number] };
  /** How far the cabin furniture moves from the ES90 layout. */
  seating: { x: number; y: number };
  rails: boolean;
  spoiler: boolean;
}
