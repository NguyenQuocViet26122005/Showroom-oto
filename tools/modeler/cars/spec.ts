import type { V2 } from '../lib/math.ts';
import type { WheelSpec } from '../parts/wheel.ts';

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
  wheel: WheelSpec;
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
  glass: {
    side: V2[]; screen: V2[]; back: V2[];
    /** Black glass roof seen from above, and the clear pane inside it. */
    roof: V2[]; pane: V2[];
    /** Privacy tint starts behind this point. */
    tintFrom: number;
  };
  pillars: V2[][];
  doors: V2[][];
  /** Bonnet shut line: across the nose (z, y) and back along each wing (x, z). */
  hoodLine: V2[];
  hoodSide: V2[];
  /** Bumper joints on the flank (x, y). */
  joints: V2[][];
  handles: [V2, V2][];
  chargeDoor: [V2, V2];
  lamps: { housing: V2[]; hammer: V2[][]; drl: V2[] };
  tail: {
    /** Lamp glass on the body, the frame that carries it onto the hatch, and what glows in them. */
    housing: V2[]; frame?: V2[]; bars: V2[][]; steps?: V2[]; clear: V2[][];
    slats: { from: V2; to: V2; width: number; count: number; housing: V2[] };
    hatch: V2[]; plinth?: V2[]; reflector: V2[];
    name: { y: number; half: number }; badge: { y: number; from: number };
    plate: { y: number; half: number; tall: number; front: number };
  };
  emblem: { y: number; r: number; bar: [V2, V2] };
  intake: V2[];
  cladding: V2[];
  mirror: { at: [number, number, number]; size: [number, number, number] };
  /** How far the cabin furniture moves from the ES90 layout. */
  seating: { x: number; y: number };
  rails: boolean;
  spoiler: boolean;
}
