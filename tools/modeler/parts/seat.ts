import { polygonise, type Field } from '../lib/field.ts';
import { smin, smoothstep, type V2 } from '../lib/math.ts';
import { finish, groupBy, refine, split, type Part } from '../lib/mesh.ts';
import { patch, ribbon, rod, stitches, trace, tube, type Projector } from '../lib/project.ts';
import { circle, polygonDistance, roundPolygon, spline } from '../lib/shapes2d.ts';
import { box } from '../lib/solid.ts';

/** One chair, or a bench for three when `bench` gives the middle of its outer places. */
export interface SeatShape {
  half: number; bolster: number; seam: number; bench?: number;
  /** Top of the backrest, measured along it from the hip. */
  top?: number;
  /** Middle of the headrest, its half height and half width. Front ones are perforated. */
  head: { at: number; tall: number; broad: number; perforated?: boolean };
  /** Round covers over the child-seat anchors, at the foot of the backrest. */
  anchors?: boolean;
}

const LEAN = 0.36, LC = Math.cos(LEAN), LS = Math.sin(LEAN);
/** Along (u) and out of (v) the backrest, from the hip point. */
export const onBack = (x: number, y: number): V2 => [(x - 0.13) * LS + (y - 0.02) * LC, -(x - 0.13) * LC + (y - 0.02) * LS];
/** The way back from there. */
export const offBack = (u: number, v: number): V2 => [0.13 + u * LS - v * LC, 0.02 + u * LC + v * LS];
/** Square onto the backrest, drawn in (z, u). Near its top the view tips over, to follow lines across the edge. */
const square = (top: number): Projector => (z, u) => {
  const hinge = Math.min(u, top - 0.055), a = Math.min(1.7, (u - hinge) / 0.05), c = Math.cos(a), s = Math.sin(a);
  const [x, y] = offBack(hinge + 0.3 * s, 0.3 * c), [x0, y0] = offBack(hinge, 0);
  return { o: [x, y, z], d: [(x0 - x) / 0.3, (y0 - y) / 0.3, 0] };
};

const LUMBAR = 0.25, TOP = 0.635;
/** The insert below the headrest, in (w, u). */
const YOKE: V2[] = [[-0.142, 0.76], [-0.118, 0.5], [-0.07, 0.452], [0.07, 0.452], [0.118, 0.5], [0.142, 0.76]];
const yoke = polygonDistance(roundPolygon(YOKE, 0.045));
const ARMREST: V2[] = [[-0.128, 0.07], [0.128, 0.07], [0.128, 0.465], [-0.128, 0.465]];
const armrest = polygonDistance(roundPolygon(ARMREST, 0.03));
/** The curved seam that hangs across the chest from shoulder to shoulder. */
const smile = (w: number) => 0.375 + 0.105 * Math.min(1, w / 0.205) ** 1.9;

/** Hard shell on the back of a front seat, with a pocket for maps, in (z, u). */
const shellPlan = polygonDistance(roundPolygon([[-0.205, 0.02], [0.205, 0.02], [0.2, 0.4], [0.128, 0.575], [-0.128, 0.575], [-0.2, 0.4]], [0.04, 0.04, 0.09, 0.05, 0.05, 0.09]));
const pocket = polygonDistance(roundPolygon([[-0.158, 0.07], [0.158, 0.07], [0.158, 0.285], [-0.158, 0.285]], 0.03));

/** How far the sides draw in over the shoulders. */
const narrow = (bench: number | undefined, c: number) => (bench ? 0.05 : 0.115) * smoothstep(0.46, 0.66, c) ** 1.7;

/** Seams are placed around the middle of a place: `w` is the distance from it. */
function layout({ half, seam, bench, top = TOP }: SeatShape) {
  const wide = bench ? 0.236 : half;
  return {
    wide,
    from: (z: number) => (bench ? Math.abs(Math.abs(z) - bench) : Math.abs(z)),
    /** Lower backrests carry the same pattern, a little further down. */
    chest: (u: number) => u + TOP - top,
    /** Piping between centre panel and bolster: straight at the waist, out to the shoulder and in along its edge. */
    pipe: (u: number) => Math.min(seam + (wide - 0.024 - seam) * smoothstep(0.33, 0.51, u + TOP - top), wide - 0.021 - narrow(bench, u + TOP - top)),
  };
}

/** How far the nearest seam is, on the cushion and on the backrest. */
function seams(shape: SeatShape) {
  const { seam, bench } = shape, { from, pipe, chest } = layout(shape);
  return {
    cushion: (x: number, z: number) => {
      const w = from(z), side = Math.abs(z);
      return Math.min(Math.abs(w - seam), w < seam ? Math.abs(x + 0.25) : 1, bench ? Math.abs(side - 0.18) : 1);
    },
    back: (u: number, z: number) => {
      const w = from(z), side = Math.abs(z), c = chest(u);
      if (bench && side < 0.18) return Math.min(Math.abs(side - 0.18), Math.abs(armrest(z, u)));
      const p = pipe(u);
      return Math.min(Math.abs(w - p) + 0.02 * smoothstep(0.56, 0.61, c), w < p ? Math.abs(c - smile(w)) : 1, w < seam ? Math.abs(u - LUMBAR) : 1, Math.abs(yoke(w, c)), bench ? Math.abs(side - 0.18) : 1);
    },
  };
}

interface Rest { c: number; at: number; tall: number; broad: number; perforated: boolean }
/** Where the headrests stand; the one in the middle of a bench is smaller. */
const headrests = ({ head, bench }: SeatShape): Rest[] =>
  (bench ? [-bench, 0, bench] : [0]).map((c) => ({
    c, perforated: !!head.perforated, at: head.at,
    tall: bench && c === 0 ? head.tall * 0.86 : head.tall, broad: bench && c === 0 ? head.broad * 0.82 : head.broad,
  }));

/** A headrest: a rounded cushion, hollowed a little for the head, with a seam around its front. */
function headrest({ c, at, tall, broad }: Rest) {
  const ROUND = 0.062, EDGE = 0.034, THICK = 0.047;
  /** Distance to the outline seen from the front. */
  const plan = (u: number, w: number) => {
    const a = Math.abs(u) - tall + ROUND, b = w - broad + 0.014 * smoothstep(0.02, -tall, u) + 0.01 * smoothstep(0, tall, u) + ROUND;
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - ROUND;
  };
  const face: Field = (x, y, z) => { const [u, v] = onBack(x, y); return Math.max(plan(u - at, Math.abs(z - c)) + 0.02, 0.015 - v); };
  const field: Field = (x, y, z) => {
    const [u, v] = onBack(x, y), w = Math.abs(z - c), p = plan(u - at, w);
    const q = Math.abs(v - 0.014 + 0.62 * w * w) - THICK;
    const a = Math.max(p + EDGE, 0), b = Math.max(q + EDGE, 0);
    const d = Math.hypot(a, b) + Math.min(Math.max(p, q) + EDGE, 0) - EDGE;
    return (d < 0.02 && v > 0 ? d + 0.0022 * Math.exp(-(((p + 0.02) / 0.0034) ** 2)) : d) * 0.87;
  };
  const size: Field = (x, y, z) => { const [u, v] = onBack(x, y); return v > 0 ? Math.abs(plan(u - at, Math.abs(z - c)) + 0.02) : 1; };
  const outline = roundPolygon([[c - broad + 0.03, at + 0.02 - tall], [c + broad - 0.03, at + 0.02 - tall], [c + broad - 0.026, at + tall - 0.02], [c - broad + 0.026, at + tall - 0.02]], 0.052, 8);
  return { field, size, face, outline };
}

/** The whole seat, for the shade it throws on its surroundings. */
export function seatField(shape: SeatShape): Field {
  const parts = [padding(shape), ...headrests(shape).map((h) => headrest(h).field)];
  return (x, y, z) => { let d = Infinity; for (const part of parts) d = Math.min(d, part(x, y, z)); return d; };
}

/** Cushion and backrest. */
export function padding(shape: SeatShape): Field {
  const { half, bolster, seam, bench, top = TOP } = shape;
  const { wide, from, chest } = layout(shape), sewn = seams(shape);
  const groove = (d: number) => 0.005 * Math.exp(-((d / 0.005) ** 2));
  const mid = (top - 0.035) / 2;
  return (x, y, zSigned) => {
    const z = Math.abs(zSigned), w = from(zSigned);
    const middle = bench ? 1 - smoothstep(0.165, 0.2, z) : 0;
    const side = bolster * (smoothstep(seam * 0.94, wide * 0.95, w) * (1 - middle) + 0.62 * middle);
    const roll = 0.045 * smoothstep(-0.2, -0.36, x);
    const pillow = 0.008 * Math.cos(Math.min(1, w / seam) * Math.PI * 0.5);
    let cushion = box(x + 0.09, y + 0.075 - side * 0.5 + roll - pillow, z, 0.275, 0.088 + side * 0.42, half, 0.052);
    const [u, v] = onBack(x, y), c = chest(u);
    // Bolsters hold the waist and flatten out towards the shoulders
    const hug = side * (1 - 0.6 * smoothstep(0.33, 0.56, c));
    const taper = half - 0.02 * smoothstep(0.14, 0, u) - narrow(bench, c);
    let back = box(u - mid, v - hug * 0.55 + 0.024 + 0.026 * Math.cos(u * 5.2) - pillow, z, mid + 0.035, 0.062 + hug * 0.48, taper, 0.05);
    if (cushion < 0.03) cushion += groove(sewn.cushion(x, zSigned));
    // Seams fade out over the shoulders, where front and back meet
    if (back < 0.03) {
      if (v > -0.025) back += smoothstep(-0.025, 0.015, v) * (groove(sewn.back(u, zSigned)) - (middle < 0.5 ? 0.004 * smoothstep(0.004, -0.016, yoke(w, c)) : 0));
      else if (!bench) back += smoothstep(-0.05, -0.075, v) * (groove(shellPlan(zSigned, u)) + 0.7 * groove(pocket(zSigned, u)) - 0.004 * smoothstep(0.004, -0.02, pocket(zSigned, u)));
    }
    return smin(cushion, back, 0.025) * 0.87;
  };
}

export function buildSeat(shape: SeatShape, h: number): Part[] {
  const field = padding(shape), { half, seam, bench, top = TOP } = shape, { from, pipe, chest } = layout(shape), low = TOP - top;
  /** Where the hide is perforated: the lower back and the seat. */
  const inPanel: Field = (x, y, z) => {
    const [u, v] = onBack(x, y), w = from(z);
    const seat = Math.max(w - seam + 0.006, Math.abs(x + 0.115) - 0.129, -y - 0.03);
    const back = Math.max(w - pipe(u) + 0.006, chest(u) - smile(w) + 0.006, 0.075 - u, -v);
    return Math.max(Math.min(seat, back), bench ? 0.2 - Math.abs(z) : -1);
  };
  /** The insert at the neck, in the lighter hide of the headrests. */
  const inYoke: Field = (x, y, z) => {
    const [u, v] = onBack(x, y);
    return Math.max(yoke(from(z), chest(u)), -v, bench ? 0.2 - Math.abs(z) : -1);
  };
  const wide = half + 0.05;
  // Coarse over the padding, fine along the seams
  const sewn = seams(shape);
  const size: Field = (x, y, z) => {
    const [u, v] = onBack(x, y);
    const near = v < -0.05 ? (bench ? 1 : Math.min(Math.abs(shellPlan(z, u)), Math.abs(pocket(z, u)))) : v < 0.12 && u > 0.05 ? sewn.back(u, z) : sewn.cushion(x, z);
    return h * (0.28 + 1.18 * smoothstep(0.008, 0.028, near));
  };
  let skin = refine(polygonise(field, [-0.42, -0.24, -wide], [0.64, 0.9, wide], h * 1.35), size, field);
  for (const region of [inPanel, inYoke]) skin = split(skin, region, field);
  const label = (x: number, y: number, z: number) => (inPanel(x, y, z) < 0 ? 'seatPerf' : inYoke(x, y, z) < 0 ? 'seatTop' : 'seat');
  const onto = square(top);
  const parts = [...groupBy(skin, label)].map(([name, mesh]) => finish(name, mesh, field));
  for (const place of headrests(shape)) {
    const rest = headrest(place), { c, at, tall, broad, perforated } = place, [x, y] = offBack(at, 0);
    let mesh = polygonise(rest.field, [x - 0.12, y - tall - 0.04, c - broad - 0.02], [x + 0.12, y + tall + 0.04, c + broad + 0.02], h * 1.1);
    mesh = refine(mesh, (px, py, pz) => h * (0.3 + 0.7 * smoothstep(0.005, 0.022, rest.size(px, py, pz))), rest.field);
    if (perforated) mesh = split(mesh, rest.face, rest.field);
    for (const [name, piece] of groupBy(mesh, (px, py, pz) => (perforated && rest.face(px, py, pz) < 0 ? 'seatPerf' : 'seatTop'))) parts.push(finish(name, piece, rest.field));
    parts.push(tube('seatTop', trace(rest.field, rest.outline, square(9), 0.0002, 0.008, true), 0.0017, 6));
    // A short, broad neck in the same hide carries the ones that stand clear
    if (at - tall > top + 0.01) {
      const neck: Field = (px, py, pz) => { const [u, v] = onBack(px, py); return box(u - at + tall, v - 0.004, pz - c, 0.055, 0.0125, broad * 0.36, 0.012) * 0.95; };
      const [nx, ny] = offBack(at - tall, 0);
      parts.push(finish('seatTop', polygonise(neck, [nx - 0.06, ny - 0.07, c - 0.07], [nx + 0.06, ny + 0.07, c + 0.07], 0.008), neck));
    }
  }

  const above: Projector = (x, z) => ({ o: [x, 0.36, z], d: [0, -1, 0] });
  const run = (n: number, at: (t: number) => V2) => Array.from({ length: n + 1 }, (_, i) => at(i / n));
  const cut = (line: V2[], project: Projector, taper = 0.02) => parts.push(ribbon(field, 'seam', line, 0.0015, project, { step: 0.007, lift: 0.0005, taper }));
  for (const c of bench ? [-bench, bench] : [0]) {
    for (const s of [1, -1]) {
      const piping = run(40, (t): V2 => { const u = 0.068 + t * (top - 0.068); return [c + s * pipe(u), u]; });
      parts.push(rod('seatTop', trace(field, piping, onto, 0.0016, 0.009), 0.0021, 7));
      parts.push(...stitches('stitch', trace(field, piping.filter(([, u]) => chest(u) < 0.42).map(([z, u]): V2 => [z + s * 0.0088, u]), onto, 0.0002)));
      cut([[-0.335, c + s * seam], [0.055, c + s * seam]], above);
      parts.push(...stitches('stitch', trace(field, [[-0.325, c + s * (seam + 0.008)], [0.04, c + s * (seam + 0.008)]], above, 0.0002)));
    }
    cut(run(30, (t): V2 => { const w = (t * 2 - 1) * 0.206; return [c + w, smile(Math.abs(w)) - low]; }), onto);
    cut([[c - seam + 0.004, LUMBAR], [c + seam - 0.004, LUMBAR]], onto, 0.012);
    cut([[-0.25, c - seam + 0.004], [-0.25, c + seam - 0.004]], above, 0.012);
    cut(spline([[-0.134, 0.62], [-0.1185, 0.503], [-0.104, 0.476], [-0.0705, 0.4545], [0, 0.452], [0.0705, 0.4545], [0.104, 0.476], [0.1185, 0.503], [0.134, 0.62]], 6).map(([w, u]): V2 => [c + w, u - low]), onto, 0.03);
    if (shape.anchors) for (const s of [1, -1]) {
      const spot = circle(c + s * 0.112, 0.052, 0.0105, 24);
      parts.push(patch(field, 'stitch', spot, onto, { size: 0.01, lift: 0.0022 }));
      parts.push(ribbon(field, 'seam', spot, 0.0022, onto, { closed: true, step: 0.003, lift: 0.0026 }));
    }
  }
  if (bench) {
    for (const s of [1, -1]) {
      cut([[s * 0.18, 0.05], [s * 0.18, top]], onto, 0.02);
      cut([[-0.335, s * 0.18], [0.055, s * 0.18]], above);
    }
    const lid = roundPolygon(ARMREST, 0.03);
    cut([...lid, lid[0]!], onto, 0);
    cut([[-0.122, 0.19], [0.122, 0.19]], onto, 0.012);
  }
  return parts;
}

/** The little flag sewn into the shoulder seam of a front seat, `side` +1 or -1. */
export function flag(shape: SeatShape, side: 1 | -1): Part[] {
  const field = padding(shape), { pipe } = layout(shape), onto = square(shape.top ?? TOP), u = 0.462, z = side * (pipe(u) + 0.012);
  const at = (z0: number, u0: number, z1: number, u1: number): V2[] => [[z + side * z0, u + u0], [z + side * z1, u + u0], [z + side * z1, u + u1], [z + side * z0, u + u1]];
  return [
    patch(field, 'flagBlue', at(0, -0.005, 0.016, 0.005), onto, { size: 0.006, lift: 0.0016 }),
    patch(field, 'flagYellow', at(0.0045, -0.005, 0.0068, 0.005), onto, { size: 0.006, lift: 0.0021 }),
    patch(field, 'flagYellow', at(0, -0.0011, 0.016, 0.0011), onto, { size: 0.006, lift: 0.0021 }),
  ];
}
