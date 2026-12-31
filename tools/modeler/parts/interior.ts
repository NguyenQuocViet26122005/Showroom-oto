import { cars } from '../../../src/data/cars.ts';
import type { CarSpec } from '../cars/spec.ts';
import { cast, normalAt, polygonise, type Field } from '../lib/field.ts';
import { illuminate, voxelise } from '../lib/light.ts';
import { curve, mix, smax, smin, smoothstep, type V2, type V3 } from '../lib/math.ts';
import { finish, groupBy, refine, split, type Part } from '../lib/mesh.ts';
import { fromCabin, patch, ribbon, rod, stitches, trace, tube, type Projector } from '../lib/project.ts';
import { circle, mask, polygonDistance, rect, roundPolygon, spline } from '../lib/shapes2d.ts';
import { blob, box, crease, level, lathe, plate, transform } from '../lib/solid.ts';
import { buckle, guide, outlet, pull, tongue, webbing } from './belt.ts';
import { buildHighConsole, buildShelfConsole } from './console.ts';
import { buildDoor } from './door.ts';
import { buildSeat, flag, offBack, onBack, seatField, type SeatShape } from './seat.ts';
import { createShell } from './shell.ts';

const flipZ = (p: V3): V3 => [p[0], p[1], -p[2]];
const DRIVER = 0.385;

/** Tilts a part built in the xy plane so its face (+z) looks back at the seats. */
function mount(part: Part, at: V3, tilt: number): Part {
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const turn = ([u, v, w]: V3): V3 => [w * c - v * s, v * c + w * s, -u];
  return transform(part, (p) => { const q = turn(p); return [q[0] + at[0], q[1] + at[1], q[2] + at[2]]; }, turn);
}
const shift = (part: Part, [x, y, z]: V3): Part => transform(part, (p) => [p[0] + x, p[1] + y, p[2] + z], (n) => n);

/** Flat panel with 0..1 texture coordinates, for screens and button icons. */
function panel(material: string, w: number, h: number, depth: number): Part {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const n = 4;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    pos.push((i / n - 0.5) * w, (j / n - 0.5) * h, depth); nor.push(0, 0, 1); uv.push(i / n, j / n);
    if (i < n && j < n) { const a = j * (n + 1) + i; idx.push(a, a + 1, a + n + 1, a + 1, a + n + 2, a + n + 1); }
  }
  return { material, pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx: new Uint32Array(idx) };
}
const slab = (material: string, w: number, h: number, r: number, depth = 0.012, face = 0, chamfer = 0.0025) =>
  plate(material, roundPolygon(rect(-w / 2, -h / 2, w / 2, h / 2), r), () => face, depth, chamfer);
const mirrored = (poly: V2[], s: number): V2[] => poly.map(([x, y]) => [x * s, y]);

// --- Steering wheel, drawn flat in the xy plane -------------------------------------------------

function buildSteeringWheel(): Part[] {
  const parts: Part[] = [];
  const R = 0.183;
  const rimAt = (a: number): V3 => [Math.cos(a) * R * 1.02, smax(Math.sin(a) * R, -0.169, 0.03), 0];
  const rim = Array.from({ length: 145 }, (_, i) => rimAt((i / 144) * Math.PI * 2));
  parts.push(tube('wheel', rim, (t) => {
    const a = t * Math.PI * 2, grip = Math.exp(-(((a - 0.6) / 0.22) ** 2)) + Math.exp(-(((a - Math.PI + 0.6) / 0.22) ** 2));
    return 0.0172 + 0.0022 * grip;
  }, 18));
  for (const a of [0.34, 1.12, Math.PI - 1.12, Math.PI - 0.34, Math.PI + 0.7, -0.7]) {
    const p = rimAt(a), q = rimAt(a + 0.004);
    parts.push(tube('gapSoft', [p, q], 0.0183, 18));
  }
  const inner = Array.from({ length: 200 }, (_, i): V3 => { const p = rimAt((i / 199) * Math.PI * 2); const l = Math.hypot(p[0], p[1]); return [p[0] * (1 - 0.0162 / l), p[1] * (1 - 0.0162 / l), 0.0065]; });
  parts.push(...stitches('stitch', inner, 0.006, 0.0032, 0.0009));

  // Airbag cushion with its badge
  const cushion: Field = (x, y, z) => {
    const w = 0.082 + 0.1 * Math.max(-0.02, y * 0.35);
    return smax(box(x, y - 0.004, z + 0.016 - 0.012 * (1 - (x / 0.1) ** 2) * (1 - (y / 0.08) ** 2), w, 0.062, 0.03, 0.028), Math.abs(x) * 0.94 - y * 0.34 - 0.094, 0.03) * 0.86;
  };
  parts.push(blob('wheel', cushion, [-0.125, -0.085, -0.06], [0.125, 0.085, 0.045], 0.0055));
  const face = 0.0268;
  parts.push(lathe('black', [[face, 0], [face, 0.0215], [face - 0.006, 0.0225]], 44));
  parts.push(lathe('metal', [[face, 0.0185], [face + 0.0022, 0.0195], [face + 0.0022, 0.0222], [face - 0.004, 0.0236]], 56));
  parts.push(plate('metal', [[0.0142, 0.0126], [0.0166, 0.0102], [0.0268, 0.0194], [0.0244, 0.0218]], () => face + 0.0018, 0.003, 0.0004));
  parts.push(plate('metal', [[0.0178, 0.0216], [0.0282, 0.0232], [0.0268, 0.0128], [0.0246, 0.0126], [0.0254, 0.0206], [0.018, 0.0194]], () => face + 0.0018, 0.003, 0.0004));
  parts.push(shift({ ...panel('badge', 0.036, 0.0092, 0), material: 'badge' }, [0, 0, face + 0.0009]));

  // Button pods and the metal frame that runs from the rim to the lower spoke
  for (const s of [1, -1]) {
    parts.push(plate('black', roundPolygon(mirrored([[0.083, 0.041], [0.128, 0.036], [0.171, 0.026], [0.171, -0.014], [0.132, -0.034], [0.09, -0.044]], s), 0.009), (r) => 0.009 - 0.03 * (r - 0.08), 0.02, 0.0025));
    parts.push(shift(panel(s > 0 ? 'keysRight' : 'keysLeft', 0.062, 0.05, 0), [s * 0.127, 0.0, 0.0094]));
    const frame: V2[] = [[0.172, 0.034], [0.178, 0.03], [0.1755, -0.022], [0.137, -0.0445], [0.096, -0.058], [0.062, -0.082], [0.047, -0.12], [0.037, -0.17], [0.0235, -0.17], [0.0325, -0.118], [0.046, -0.08], [0.079, -0.053], [0.093, -0.046], [0.133, -0.036], [0.1695, -0.0165]];
    parts.push(plate('metal', roundPolygon(mirrored(frame, s), 0.006, 3), (r) => 0.0105 - 0.05 * Math.max(0, r - 0.1), 0.014, 0.002));
  }
  for (const s of [-1, 1]) {
    parts.push(plate('wheel', roundPolygon(mirrored([[0.022, -0.052], [0.075, -0.04], [0.045, -0.11], [0.032, -0.17], [0.018, -0.17]], s), 0.009), () => -0.003, 0.015));
    parts.push(shift(slab('metal', 0.016, 0.005, 0.002, 0.003), [s * 0.127, 0, 0.012]));
  }
  return parts;
}

// --- Whole cabin -------------------------------------------------------------------------------

/** Closed fittings that show only from the seat. Whatever is seen through the windows stays whole. */
const turnsAway = new Set(['door', 'dashLower', 'stitch', 'thread', 'seam', 'decor', 'metal', 'gapSoft', 'speaker', 'crystal', 'release', 'webbing']);

/** Drops the triangles that point away from the eye, with room for the view to lean and drift. */
function facing(part: Part, eye: V3): Part {
  const seen = (i: number) => {
    const d = [0, 1, 2].map((a) => eye[a]! - part.pos[i * 3 + a]!), far = Math.hypot(...d);
    return d.reduce((s, v, a) => s + v * part.nor[i * 3 + a]!, 0) / far > -0.1 - 0.18 / far;
  };
  const idx: number[] = [];
  for (let t = 0; t < part.idx.length; t += 3) {
    const tri = [part.idx[t]!, part.idx[t + 1]!, part.idx[t + 2]!];
    if (tri.some(seen)) idx.push(...tri);
  }
  const used = [...new Set(idx)], place = new Map(used.map((old, i) => [old, i]));
  const pick = (source: Float32Array, n: number) => Float32Array.from({ length: used.length * n }, (_, k) => source[used[Math.floor(k / n)]! * n + (k % n)]!);
  return { material: part.material, pos: pick(part.pos, 3), nor: pick(part.nor, 3), idx: Uint32Array.from(idx, (i) => place.get(i)!), ...(part.uv && { uv: pick(part.uv, 2) }) };
}

export function buildInterior(spec: CarSpec, h: number): Part[] {
  const shell = createShell({ ...spec, spoiler: false }); // the roof ends under it
  const { x: dx, y: dy } = spec.seating;
  const floor = 0.335 + dy;
  const parts: Part[] = [];
  const both = (make: (side: 1 | -1) => Part | Part[]) => { for (const s of [1, -1] as const) parts.push(...[make(s)].flat()); };
  const at = (x: number, y: number, z: number): V3 => [x + dx, y + dy, z];
  const fromSeats: Projector = (z, y) => ({ o: [3.4 + dx, y + dy, z], d: [-1, 0, 0] });
  const fromAbove: Projector = (x, z) => ({ o: [x + dx, 1.3 + dy, z], d: [0, -1, 0] });
  /** The ES90 has a floating shelf over a low console; in the EX90 the dashboard flows down into a high one. */
  const shelf = spec.id === 'es90';

  // --- Dashboard as one carved volume ---
  const bend = (z: number) => 0.13 * Math.abs(z / 0.84) ** 3;
  const face = curve([[0.2, 1.62], [0.34, 1.78], [0.44, 1.89], [0.55, 1.965], [0.66, 2.015], [0.76, 2.052], [0.8, 2.066], [0.83, 2.083], [0.87, 2.088], [0.9, 2.078], [0.94, 2.074], [0.965, 2.088], [0.99, 2.078], [1.02, 2.03], [1.05, 1.95], [1.1, 1.8]], 0.011);
  const topLine = curve([[1.2, 1.02], [1.5, 1.036], [1.7, 1.05], [1.86, 1.05], [2.0, 1.034], [2.1, 1.01], [2.2, 0.98]], 0.05);
  const hud = polygonDistance(roundPolygon([[1.735, DRIVER - 0.13], [1.735, DRIVER + 0.13], [1.9, DRIVER + 0.105], [1.9, DRIVER - 0.105]], 0.016));
  // Wood band that drops around the centre display, edged in metal
  const drop = 0.678;
  const wing: V2[] = shelf ? [[0.845, 0.904], [0.852, 0.86], [0.842, 0.822], [0.5, 0.806], [0.1, 0.8]]
    : [[0.845, 0.904], [0.852, 0.86], [0.842, 0.824], [0.5, 0.816], [0.33, 0.814], [0.217, 0.802], [0.164, 0.739], [0.145, drop]];
  const decor = polygonDistance(roundPolygon([[-0.6, 0.905], [0, 0.905], [0.6, 0.905], ...wing, ...[...wing].reverse().map(([z, y]): V2 => [-z, y])], 0.03, 5));
  const inDecor: Field = (x, y, z) => Math.max(decor(z, y - dy), 1.75 + dx - x);
  const dash: Field = (X, Y, z) => {
    const x = X - dx - bend(z), y = Y - dy;
    let d = smax((x - face(y)) * 0.86, y - topLine(x), 0.05);
    // Centre stack: swells forward to carry the display, then runs down into the console
    if (!shelf && Math.abs(z) < 0.42) d = smin(d, smax((x - 2.142 + (y - 0.876) * 0.17 + 0.2 * smoothstep(0.13, 0.4, Math.abs(z)) + 0.42 * smoothstep(0.66, 0.42, y) * smoothstep(0.1, 0.2, Math.abs(z))) * 0.6, y - 0.897, 0.012), 0.05);
    d = smax(smax(d, 1.42 - x, 0.02), 0.31 - y, 0.03);
    d = smax(d, Math.abs(z) - 0.87, 0.02);
    // Its corners stay under the shoulders of the body
    if (d < 0.05 && Math.abs(z) > 0.7) d = smax(d, shell(X, Y, z) + 0.03, 0.015);
    // Air vents: a slot the full width of the car
    d = smax(d, -Math.max(Math.abs(y - 0.921) - 0.0145, 2.02 - x), 0.005);
    // Head-up display well
    if (y > 0.95 && x > 1.68 && x < 1.95) d = smax(d, -Math.max(hud(x, z), 0.985 - y), 0.007);
    return d;
  };
  {
    const cut = [(_: number, y: number) => y - dy - 0.9215, (_: number, y: number) => y - dy - 0.793, (x: number, y: number, z: number) => Math.max(hud(x - dx - bend(z), z) - 0.002, 0.99 + dy - y)] as Field[];
    let skin = polygonise(dash, at(1.36, 0.26, -0.9), at(2.28, 1.12, 0.9), h);
    // Crisp rims around the head-up display and along the vents
    skin = refine(skin, (x, y, z) => {
      const rim = y - dy > 0.96 ? Math.abs(hud(x - dx - bend(z), z)) : Math.min(Math.abs(Math.abs(y - dy - 0.921) - 0.0145), Math.abs(inDecor(x, y, z)));
      return h * (0.32 + 1.1 * smoothstep(0.004, 0.022, rim));
    }, dash, 3);
    for (const c of [inDecor, ...cut]) skin = split(skin, c, dash);
    for (const [name, mesh] of groupBy(skin, (x, y, z) => (cut[2]!(x, y, z) < 0 ? 'black' : inDecor(x, y, z) < 0 ? 'decor' : y - dy > 0.9065 && y - dy < 0.9355 && x - dx - bend(z) < 2.066 ? 'black' : y - dy > 0.9215 ? 'dashTop' : 'dashLower'))) parts.push(finish(name, mesh, dash));
  }
  const across = (y: number, half: number, x: number, n = 60): V3[] => Array.from({ length: n + 1 }, (_, i) => { const z = mix(-half, half, i / n); return [x + dx + bend(z), y + dy, z]; });
  for (const y of [0.9285, 0.9135]) parts.push(tube('black', across(y, 0.82, 2.062), 0.0021, 8));
  parts.push(tube('metal', across(0.921, 0.82, 2.066), 0.0016, 8));
  for (const z of [-0.66, -0.24, 0.24, 0.66]) parts.push(shift(blob('metal', (x, y, w) => box(x, y, w, 0.012, 0.0085, 0.006, 0.004), [-0.02, -0.016, -0.014], [0.02, 0.016, 0.014], 0.003), at(2.068 + bend(z), 0.921, z)));

  // Edge of the wood band
  const edge = roundPolygon([[0.8, 0.9], ...wing], 0.035, 8);
  // One unbroken metal edge: under the band, down beside the display and across its foot
  const half = [...edge.slice(9, -9), ...(shelf ? [[0.1, 0.8]] : [[0.158, drop + 0.006], [0.135, drop]])] as V2[];
  parts.push(tube('metal', trace(dash, [...half, ...[...half].reverse().map(([z, y]): V2 => [-z, y])], fromSeats, 0.0035, 0.008), 0.0036, 10));
  // Recessed light guide and satin rail just below the vent slot.
  parts.push(tube('ambient', trace(dash, [[-0.836, 0.898], [0.836, 0.898]], fromSeats, 0.004, 0.009), 0.00165, 6));
  parts.push(tube('metal', trace(dash, [[-0.84, 0.905], [0.84, 0.905]], fromSeats, 0.003, 0.01), 0.0028, 8));
  parts.push(ribbon(dash, 'gapSoft', roundPolygon([[-0.784, 0.798], [-0.25, 0.789], [-0.236, 0.601], [-0.73, 0.603]], 0.024), 0.0025, fromSeats, { closed: true, lift: 0.0025 }));

  // Sewn seam on the pad, speaker puck
  parts.push(...stitches('thread', trace(dash, spline([[2.015, -0.8], [1.985, -0.4], [1.985, 0], [1.985, 0.4], [2.015, 0.8]], 14), fromAbove, 0.0002, 0.02)));
  const puck: Field = (x, y, z) => smax(box(x - 1.72 - dx, y - 1.05 - dy, z, 0.085, 0.034, 0.105, 0.012), Math.abs(z) * 0.8 + (x - 1.72 - dx) * 0.36 - 0.092, 0.012) * 0.9;
  const puckSkin = split(polygonise(puck, at(1.6, 0.99, -0.14), at(1.84, 1.11, 0.14), 0.006), (_x, y) => 1.0775 + dy - y, puck);
  for (const [name, mesh] of groupBy(puckSkin, (_x, y) => (y > 1.0775 + dy ? 'speaker' : 'black'))) parts.push(finish(name, mesh, puck));
  const tweeter = at(1.806, 1.093, 0);
  parts.push(mount(lathe('black', [[0, 0.032], [-0.06, 0.031], [-0.102, 0.02], [-0.128, 0]], 40), tweeter, 0.12));
  parts.push(mount(lathe('metal', [[0, 0.026], [0.005, 0.027], [0.005, 0.031], [-0.006, 0.032]], 40), tweeter, 0.12));
  parts.push(mount(lathe('speaker', [[0.008, 0], [0.006, 0.018], [0.004, 0.027]], 36), tweeter, 0.12));

  // --- Displays ---
  const main = at(2.165, 0.876, 0), tilt = 0.17;
  parts.push(...[slab('metal', 0.218, 0.33, 0.015, 0.015, -0.002, 0.002), slab('black', 0.215, 0.327, 0.014, 0.005, 0, 0.002), panel('screen', 0.198, 0.311, 0.001)].map((p) => mount(p, main, tilt)));
  const cluster = at(2.128, 0.972, DRIVER);
  parts.push(...[slab('black', 0.244, 0.1, 0.014, 0.012), panel('cluster', 0.23, 0.084, 0.0009)].map((p) => mount(p, cluster, 0.14)));
  parts.push(tube('black', [at(2.115, 0.95, DRIVER), at(2.05, 0.9, DRIVER)], 0.02, 14));

  // --- Steering wheel, column, stalks ---
  const hub = at(2.345, 0.897, DRIVER), rake = 0.4;
  parts.push(...buildSteeringWheel().map((p) => mount(p, hub, rake)));
  const column: Field = (x, y, z) => {
    const u = x - hub[0], v = y - hub[1], along = u * Math.cos(rake) + v * Math.sin(rake), over = v * Math.cos(rake) - u * Math.sin(rake);
    return box(along + 0.16, over + 0.012, z - hub[2], 0.115, 0.046, 0.05, 0.026);
  };
  parts.push(blob('black', column, [hub[0] - 0.32, hub[1] - 0.2, hub[2] - 0.08], [hub[0] + 0.01, hub[1] + 0.09, hub[2] + 0.08], 0.008));
  for (const s of [1, -1]) {
    const root: V3 = [hub[0] - 0.085, hub[1] + 0.0, hub[2] + s * 0.04], tip: V3 = [hub[0] - 0.045, hub[1] + 0.028, hub[2] + s * 0.205];
    const on = (t: number): V3 => [mix(root[0], tip[0], t), mix(root[1], tip[1], t), mix(root[2], tip[2], t)];
    parts.push(tube('black', [on(0), on(0.45), on(0.86)], (t) => 0.0085 + 0.0035 * t, 16));
    parts.push(tube('metal', [on(0.84), on(0.87)], 0.0148, 24), tube('black', [on(0.87), on(1), on(1.004)], (t) => (t === 1 ? 0.001 : 0.0145), 24));
  }

  // --- Centre console ---
  const upright = (part: Part, p: V3) => transform(part, ([a, b, c]) => [a + p[0], c + p[1], b + p[2]], ([a, b, c]) => [a, c, b]);
  const { console_, armrest, parts: middle } = (shelf ? buildShelfConsole : buildHighConsole)({ at, h, dx, dy, fromAbove, upright });
  parts.push(...middle);

  // --- Seats ---
  const sill = spec.cabin.belt - 0.012;
  const low = spec.id === 'es90'; // the saloon's roof falls away over the rear bench
  const frontShape: SeatShape = { half: 0.268, bolster: 0.09, seam: 0.156, head: { at: 0.77, tall: 0.098, broad: 0.13, perforated: true } };
  const rearShape: SeatShape = low
    ? { half: 0.665, bolster: 0.058, seam: 0.148, bench: 0.42, top: 0.6, head: { at: 0.64, tall: 0.062, broad: 0.13 }, anchors: true }
    : { half: 0.24, bolster: 0.078, seam: 0.142, head: { at: 0.75, tall: 0.09, broad: 0.126 }, anchors: true };
  const hipF = at(2.95, 0.655, DRIVER), hipR = low ? at(3.755, 0.625, 0) : at(3.63, 0.639, 0.37);
  for (const p of buildSeat(frontShape, h * 0.95)) { const s = shift(p, hipF); parts.push(s, transform(s, flipZ)); }
  both((s) => flag(frontShape, s).map((p) => shift(p, [hipF[0], hipF[1], s * hipF[2]])));
  for (const part of buildSeat(rearShape, h * 1.25)) {
    const seated = shift(part, hipR);
    parts.push(seated);
    if (!low) parts.push(transform(seated, flipZ));
  }
  const front = seatField(frontShape), rear = seatField(rearShape);
  const thirdShape: SeatShape = { half: 0.222, bolster: 0.045, seam: 0.134, top: 0.6, head: { at: 0.7, tall: 0.074, broad: 0.118 } };
  const hipT = at(4.242, 0.574, 0.23);
  const third = seatField(thirdShape);
  if (!low) {
    // Six-seat EX90: captain's chairs with individual armrests and a narrower third row.
    for (const part of buildSeat(thirdShape, h * 2)) {
      const seated = shift(part, hipT);
      parts.push(seated, transform(seated, flipZ));
    }
    both((s) => {
      const pad: Field = (x, y, z) => box(x - 3.735 - dx, y - 0.853 - dy - 0.05 * (x - 3.735 - dx) - 0.012 * Math.cos((x - 3.735 - dx) * 7), z - s * 0.108, 0.172, 0.031, 0.0335, 0.03) * 0.95;
      return [
        blob('seat', pad, at(3.53, 0.8, s * 0.108 - 0.05), at(3.94, 0.91, s * 0.108 + 0.05), 0.008),
        ribbon(pad, 'seam', [[3.58, s * 0.108], [3.89, s * 0.108]].map(([x, z]): V2 => [x!, z!]), 0.0014, fromAbove, { taper: 0.02, step: 0.008 }),
        blob('rubber', (x, y, z) => box(x - 3.74 - dx, y - 0.43 - dy, z - s * 0.37, 0.19, 0.09, 0.19, 0.03), at(3.5, 0.32, s * 0.37 - 0.22), at(3.97, 0.54, s * 0.37 + 0.22), 0.016),
      ];
    });
  }

  // --- Doors ---
  const wall = (inset: number): Field => (x, y, z) => -(shell(x, y, z) + inset);
  const door = buildDoor(spec, { floor, h });
  parts.push(...door.parts);
  // Rear wheel housings. In the saloon the bench wraps around them and fills the corner up to the door
  const axle: V2 = [spec.axles[1], spec.wheel.radius], housing = spec.wheel.arch + 0.036;
  const dome: Field = (x, y, z) => smax(Math.hypot(x - axle[0], y - axle[1]) - housing, 0.55 - Math.abs(z), 0.045);
  const corner: Field = (x, y, z) => {
    if (!low) return dome(x, y, z);
    const w = Math.abs(z), [u, v] = onBack(x - hipR[0], y - hipR[1]);
    const wing = box(u - 0.25, v + 0.105 - 0.22 * Math.max(0, w - 0.63), w - 0.75, 0.3, 0.1, 0.125, 0.045);
    return smax(smin(wing, dome(x, y, z), 0.09), door.hull(x, y, z) + 0.035, 0.02) * 0.9;
  };
  both((s) => blob(low ? 'seat' : 'dashLower', corner, [axle[0] - housing - 0.12, floor - 0.02, s > 0 ? 0.5 : -0.87], [axle[0] + housing + 0.05, low ? 1.24 : axle[1] + housing + 0.05, s > 0 ? 0.87 : -0.5], h * 1.25));

  // --- Seat belts ---
  const behind = (x: number, y: number, z: number) => Math.min(rear(x - hipR[0], y - hipR[1], low ? z : Math.abs(z) - hipR[2]), corner(x, y, z), door.field(x, y, z));
  /** `loop`: the strap hangs from a guide on the pillar. */
  const hung = (around: Field, via: V3[], latch: number, loop = false) => {
    const run = pull(around, via);
    parts.push(webbing(run), ...tongue(run, latch), ...outlet(run, 0.97), ...(loop ? guide(run, normalAt(wall(0.05), via[0]!)) : []));
  };
  /** A point in front of (v) the rear backrest. */
  const lean = (u: number, v: number, z: number): V3 => { const [x, y] = offBack(u, v); return [x + hipR[0], y + hipR[1], z]; };
  const onPillar = ([a, b, c, d]: V2[], y: number, s: number, inset: number): V3 => {
    const t = (y - b![1]) / (a![1] - b![1]), x = (mix(b![0], a![0], t) + mix(c![0], d![0], t)) / 2;
    return cast(wall(inset), [x, y, 0], [0, 0, s]) ?? [x, y, s * 0.7];
  };
  both((s) => {
    const y = spec.cabin.belt + (low ? 0.27 : 0.34), top = onPillar(spec.pillars[0]!, y, s, 0.052);
    const foot: V3 = [top[0] - 0.03, floor + 0.13, s * 0.75];
    hung((x, y1, z) => Math.min(door.field(x, y1, z), wall(0.034)(x, y1, z)), [top, [foot[0], sill + 0.02, s * 0.76], foot], 0.44, true);
    return [];
  });
  both((s) => {
    if (low) {
      // Out of the shelf, over the outer shoulder and down the edge of the backrest
      hung(behind, [lean(0.56, -0.13, s * 0.505), lean(0.655, -0.05, s * 0.512), lean(0.6, 0.1, s * 0.53), lean(0.3, 0.14, s * 0.572), lean(0.07, 0.115, s * 0.598)], 0.5);
    } else {
      const top = onPillar(spec.pillars[1]!, spec.cabin.belt + 0.31, s, 0.052);
      hung(behind, [top, [hipR[0] + 0.02, sill, s * 0.72], [hipR[0] + 0.03, 0.79, s * 0.665]], 0.5, true);
      const last = cast(wall(0.045), [4.36, 1.47, 0], [0, 0, s]) ?? [4.36, 1.47, s * 0.6];
      hung((x, y, z) => Math.min(third(x - hipT[0], y - hipT[1], Math.abs(z) - hipT[2]), wall(0.04)(x, y, z), dome(x, y, z)), [last, [hipT[0] + 0.06, 1.0, s * 0.52], [hipT[0] + 0.02, 0.8, s * 0.5]], 0.45, true);
    }
    const root = low ? lean(0.055, 0.115, s * 0.2) : lean(0.06, 0.13, s * 0.176);
    return buckle(root, [-0.62, 0.78, s * 0.06], [-0.78, -0.62, 0]);
  });
  // The middle place has a strap of its own
  if (low) hung(behind, [lean(0.55, -0.13, 0.154), lean(0.65, -0.05, 0.154), lean(0.58, 0.09, 0.154), lean(0.3, 0.12, 0.154), lean(0.04, 0.1, 0.156)], 0.55);

  // --- Pillars, floor, pedals, shelf, mirror ---
  for (const pillar of spec.pillars) {
    const cy = pillar.reduce((s, p) => s + p[1], 0) / 4;
    both((s) => patch(wall(0.03), 'lining', roundPolygon(pillar.map(([x, y]): V2 => [x, y - (y > cy ? 0 : 0.03)]), 0.01), fromCabin(s), { size: 0.03 }));
  }
  // Full width up to the rear wheels, then narrow enough to stay between them
  for (const [x0, x1, w] of [[1.5, spec.axles[1] - 0.46, 0.88], [spec.axles[1] - 0.46, 4.64, 0.55]] as const)
    parts.push(level('carpet', floor, [x0, -w], [x1, w], 0.05));
  both((s) => upright(slab('carpet', 0.69, 0.45, 0.047, 0.008), at(2.345, 0.346, 0.423 * s)));
  for (const [z, w, tall] of [[0.282, 0.024, 0.115], [0.423, 0.049, 0.068], [0.6, 0.036, 0.14]] as const) {
    const lift = z > 0.5 ? 0.44 : 0.47;
    const pedal: Part[] = [plate('metal', roundPolygon(rect(-w, -tall / 2, w, tall / 2), 0.01), () => 0, 0.008)];
    for (let y = -tall / 2 + 0.014; y < tall / 2 - 0.008; y += 0.0145) pedal.push(plate('rubber', roundPolygon(rect(-w + 0.008, y - 0.0035, w - 0.008, y + 0.0035), 0.003, 3), () => 0.0022, 0.004, 0.0008));
    parts.push(tube('rubber', [at(1.79, 0.59, z), at(1.954, 0.55, z), at(1.99, lift - 0.01, z)], 0.012, 8));
    parts.push(...pedal.map((p) => mount(p, at(2.0, lift, z), 0.75)));
  }
  const ledge = spec.cabin.belt - 0.03;
  // Behind the third row the load floor rises to the tailgate
  if (!low) parts.push(crease('carpet', { pos: [4.6, floor, 0.62, 4.6, floor, -0.62, 4.68, 0.98, -0.62, 4.68, 0.98, 0.62], idx: [0, 2, 1, 0, 3, 2] }));
  if (low) parts.push(crease('carpet', { pos: [4.2, ledge, -0.72, 4.85, ledge, -0.6, 4.85, ledge, 0.6, 4.2, ledge, 0.72], idx: [0, 2, 1, 0, 3, 2] }));

  // --- Overhead: mirror under its sensor pod, lamps, visors ---
  const fromBelow: Projector = (x, z) => ({ o: [x, spec.cabin.belt + 0.1, z], d: [0, 1, 0] });
  const ceiling = (x: number, inset: number) => cast(wall(inset), [x, spec.cabin.belt + 0.1, 0], [0, 1, 0])![1];
  const m = at(2.3, 1.365, 0);
  parts.push(blob('black', (x, y, z) => box(x - m[0], y - m[1], z, 0.016, 0.033, 0.122, 0.015), [m[0] - 0.05, m[1] - 0.06, -0.16], [m[0] + 0.05, m[1] + 0.06, 0.16], 0.007));
  parts.push(mount(panel('mirror', 0.226, 0.054, 0.017), m, 0));
  const podX = m[0] - 0.045, podY = ceiling(podX, 0.02), slope = (ceiling(podX + 0.05, 0.02) - ceiling(podX - 0.05, 0.02)) / 0.1;
  const pod: Field = (x, y, z) => smax(box(x - podX, y - podY + 0.012 - slope * (x - podX), z, 0.092, 0.032, 0.072 - 0.18 * (podX - x), 0.022), shell(x, y, z) + 0.012, 0.006) * 0.85;
  parts.push(blob('black', pod, [podX - 0.12, podY - 0.12, -0.12], [podX + 0.12, podY + 0.09, 0.12], 0.008));
  parts.push(tube('black', [[m[0] - 0.012, m[1] + 0.02, 0], [podX, podY - 0.03, 0]], 0.0105, 10));
  const lampX = m[0] + 0.17, lampY = ceiling(lampX, 0.02);
  const lampSlope = (ceiling(lampX + 0.05, 0.02) - ceiling(lampX - 0.05, 0.02)) / 0.1;
  const overhead: Field = (x, y, z) => box(x - lampX, y - lampY + 0.004 - lampSlope * (x - lampX), z, 0.105, 0.021, 0.098, 0.018) * 0.95;
  parts.push(blob('headliner', overhead, [lampX - 0.13, lampY - 0.06, -0.12], [lampX + 0.13, lampY + 0.05, 0.12], 0.009));
  parts.push(patch(overhead, 'black', roundPolygon(rect(lampX - 0.07, -0.05, lampX + 0.03, 0.05), 0.012), fromBelow, { size: 0.03, lift: 0.0015 }));
  both((s) => patch(overhead, 'lamp', roundPolygon(rect(lampX - 0.055, Math.min(s * 0.058, s * 0.086), lampX + 0.02, Math.max(s * 0.058, s * 0.086)), 0.008), fromBelow, { size: 0.03, lift: 0.002 }));
  both((s) => {
    const plan = roundPolygon([[m[0] + 0.03, s * 0.145], [m[0] + 0.185, s * 0.13], [m[0] + 0.196, s * 0.475], [m[0] + 0.07, s * 0.492]], 0.026, 8), outline = polygonDistance(plan);
    // A padded board that lies against the headliner, sewn around its edge
    const visor: Field = (x, y, z) => {
      const d = outline(x, z), q = Math.abs(-shell(x, y, z) - 0.034) - 0.0135, a = Math.max(d + 0.0125, 0), b = Math.max(q + 0.0125, 0);
      return (Math.hypot(a, b) + Math.min(Math.max(d, q) + 0.0125, 0) - 0.0125) * 0.85;
    };
    const inner = roundPolygon([[m[0] + 0.0415, s * 0.158], [m[0] + 0.1735, s * 0.145], [m[0] + 0.183, s * 0.462], [m[0] + 0.0795, s * 0.4775]], 0.018, 6);
    const mirror = roundPolygon([[m[0] + 0.092, s * 0.225], [m[0] + 0.157, s * 0.222], [m[0] + 0.161, s * 0.372], [m[0] + 0.098, s * 0.38]], 0.008, 4);
    const pin = [0.505, 0.53].map((z) => cast(wall(0.03), [m[0] + 0.083, spec.cabin.belt + 0.1, s * z], [0, 1, 0])).filter((p): p is V3 => !!p);
    return [
      blob('headliner', visor, [m[0], m[1] - 0.12, s > 0 ? 0.11 : -0.51], [m[0] + 0.22, m[1] + 0.3, s > 0 ? 0.51 : -0.11], 0.0075),
      ribbon(visor, 'gapSoft', inner, 0.0012, fromBelow, { closed: true, step: 0.01, lift: 0.0008 }),
      ribbon(visor, 'gapSoft', mirror, 0.0016, fromBelow, { closed: true, step: 0.008, lift: 0.0009 }),
      ...(pin.length > 1 ? [rod('black', pin, 0.0065, 10)] : []),
    ];
  });

  // --- Daylight ---
  const furniture: Field = (x, y, z) => {
    const w = Math.abs(z);
    return Math.min(dash(x, y, z), console_(x, y, z), armrest(x, y, z), front(x - hipF[0], y - hipF[1], w - DRIVER), rear(x - hipR[0], y - hipR[1], low ? z : w - hipR[2]),
      low ? 1 : third(x - hipT[0], y - hipT[1], w - hipT[2]),
      box(x - main[0] + 0.01 + (y - main[1]) * 0.17, y - main[1], z, 0.012, 0.175, 0.115, 0.004), door.rest(x, y, w), corner(x, y, z));
  };
  const room: [V3, V3, number] = [[1.3, 0.25, -1.02], [4.95, 1.85, 1.02], 0.022];
  const inside = voxelise(furniture, ...room), solid = voxelise((x, y, z) => Math.min(inside(x, y, z), y - floor, -shell(x, y, z) - 0.03), ...room);
  const side = mask(spec.glass.side), screen = mask(spec.glass.screen), back = mask(spec.glass.back), roof = mask(spec.glass.roof), pillars = spec.pillars.map((q) => mask(q));
  const sky = (d: V3) => 0.55 + 0.75 * Math.max(0, d[1]);
  const opening = (p: V3, d: V3) => {
    if (inside(p[0], p[1], p[2]) < 0.02 || p[1] < spec.cabin.belt - 0.03) return 0;
    if (p[0] < 2.45 && screen(p[2], p[1])) return sky(d);
    if (side(p[0], p[1]) && Math.abs(p[2]) > 0.45) return pillars.some((q) => q(p[0], p[1])) ? 0 : sky(d);
    if (p[0] > 3.9 && back(p[2], p[1])) return sky(d);
    return roof(p[0], p[2]) ? 0.6 * sky(d) : 0;
  };
  const selfLit = new Set(['lamp', 'headliner', 'screen', 'cluster', 'mirror', 'keysLeft', 'keysRight', 'badge', 'ambient']);
  const [ex, ey, ez] = cars[spec.id].eye, eye: V3 = [ex + spec.length / 2, ey, ez];
  return parts.map((p) => (turnsAway.has(p.material) ? facing(p, eye) : p)).filter((p) => p.idx.length)
    .map((p) => (selfLit.has(p.material) ? p : illuminate(p, solid, opening)));
}
