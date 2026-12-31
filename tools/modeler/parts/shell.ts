import type { Field } from '../lib/field.ts';
import { curve, mix, smax, smin, smoothstep } from '../lib/math.ts';
import { polygonDistance } from '../lib/shapes2d.ts';
import type { CarSpec, Recess } from '../cars/spec.ts';

const hyp = (s: number) => Math.sqrt(1 + s * s);

/** The whole painted body as one continuous surface. */
export function createShell(spec: CarSpec): Field {
  const { lower, cabin, axles, wheel } = spec;
  const deck = curve(lower.deck, 0.055), deckSlope = deck.slope;
  const plan = curve(lower.plan, 0.16);
  const inset = curve(lower.inset, 0.028);
  const nose = curve(lower.nose, 0.02), nosePlan = curve(lower.nosePlan, 0.05), nosePlanSlope = nosePlan.slope;
  const tail = curve(lower.tail, 0.022), tailPlan = curve(lower.tailPlan, 0.05), tailPlanSlope = tailPlan.slope;
  const floor = curve(lower.floor, 0.12);
  const roof = curve(cabin.roof, 0.075), roofSlope = roof.slope;
  const base = curve(cabin.base, 0.16);
  const press = (list: Recess[]) => {
    const shapes = list.map((r) => ({ ...r, d: polygonDistance(r.shape) }));
    return (z: number, y: number) => shapes.reduce((s, r) => s + r.depth * (1 - smoothstep(-r.soft, r.soft * 0.4, r.d(z, y))) * (r.fade ? 1 - smoothstep(r.fade[0], r.fade[1], Math.abs(z)) : 1), 0);
  };
  const pressFront = press(spec.recess.front), pressRear = press(spec.recess.rear);
  const mid = spec.length * 0.55;

  return (x, y, zSigned) => {
    const z = Math.abs(zSigned), z2 = z * z;
    const ax = x < mid ? x - axles[0] : x - axles[1], ay = y - wheel.radius;
    const r = Math.sqrt(ax * ax + ay * ay);

    const flare = lower.flare * (1 - smoothstep(wheel.arch, wheel.arch + 0.2, r)) * smoothstep(0.22, 0.42, y);
    // The bonnet: a broad centre dome and a crest over each wing, with a scoop between them that deepens towards the windscreen.
    const hood = x < 1.75 ? smoothstep(0.24, 1.42, x) * smoothstep(1.74, 1.5, x)
      * (0.012 * (1 - smoothstep(0.3, 0.47, z)) - 0.02 * Math.exp(-(((z - 0.585) / 0.074) ** 2)) + 0.006 * Math.exp(-(((z - 0.735) / 0.06) ** 2))) : 0;
    const top = (y - deck(x) + lower.deckCrown * z2 - hood) / hyp(deckSlope(x));
    // Sculpt the shoulder and lower door, fading both into the wheel arches.
    const shoulder = y - (cabin.belt - 0.22 + 0.03 * (x - 2));
    const sill = y - (spec.rails ? 0.44 : 0.39) - 0.027 * (x - 1.5);
    const crease = 0.0105 * Math.exp(-((shoulder / 0.082) ** 2)) * smoothstep(0.3, 1.35, x) * smoothstep(4.86, 4.02, x);
    const scallop = 0.018 * Math.exp(-((sill / 0.073) ** 2)) * smoothstep(1.32, 1.84, x) * smoothstep(3.64, 3.05, x);
    const side = z - plan(x) + inset(y) - flare - crease + scallop;
    let d = smax(top, side, lower.shoulder);

    const cx = x < mid ? x - cabin.screenWrap * z2 * (1 - smoothstep(mid - 1.1, mid, x)) : x + cabin.backWrap * z2 * smoothstep(mid, mid + 1.2, x);
    const rise = smax(y - cabin.belt, 0, 0.05);
    const roofD = (y - roof(cx) + cabin.roofCrown * z2) / hyp(roofSlope(cx));
    const wall = (z - base(x) + cabin.lean * rise + cabin.bulge * rise * rise) / 1.13;
    d = smin(d, smax(roofD, wall, cabin.edge), 0.035);

    if (x < 1.2) {
      const push = x < 0.6 ? pressFront(zSigned, y) : 0;
      d = smax(d, (nose(y) + nosePlan(z) + push - x) / hyp(nosePlanSlope(z)), 0.05);
    }
    if (x > spec.length - 1.4) {
      const push = x > spec.length - 0.6 ? pressRear(zSigned, y) : 0;
      d = smax(d, (x - tail(y) + tailPlan(z) + push) / hyp(tailPlanSlope(z)), 0.035);
    }
    if (spec.spoiler && x > 4.05 && y > 1.4) d = smin(d, spoiler(x, y, z), 0.045);
    d = smax(d, floor(x) - y, 0.05);
    return smax(d, Math.min(wheel.arch - r, z - 0.58), 0.022);
  };
}

/** Roof spoiler whose cheeks run down onto the rear pillars. */
function spoiler(x: number, y: number, z: number) {
  const t = Math.max(0, (x - 4.24) / 0.43);
  const top = 1.692 - 0.05 * t - 0.03 * t * t - 0.055 * z * z;
  const under = top - mix(0.07, 0.027, Math.min(1, t)) - 0.045 * smoothstep(0.42, 0.6, z) * (1 - 0.5 * Math.min(1, t));
  let d = smax(y - top, under - y, 0.024);
  d = smax(d, x - 4.672 + 0.1 * z * z, 0.026);
  d = smax(d, z - mix(0.63, 0.6, Math.min(1, t)), 0.075);
  return smax(d, 4.16 - x, 0.02) * 0.85;
}
