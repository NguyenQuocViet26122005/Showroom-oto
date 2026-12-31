import type { CarSpec } from '../cars/spec.ts';
import { polygonise, type Field } from '../lib/field.ts';
import { illuminate, voxelise } from '../lib/light.ts';
import { curve, mix, smax, smin, smoothstep, type V2, type V3 } from '../lib/math.ts';
import { finish, groupBy, split, type Part } from '../lib/mesh.ts';
import { fromCabin, patch, ribbon, stitches, trace, tube, type Projector } from '../lib/project.ts';
import { circle, mask, polygonDistance, rect, roundPolygon, spline } from '../lib/shapes2d.ts';
import { blob, box, crease, level, lathe, plate, transform } from '../lib/solid.ts';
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

// --- Seats -----------------------------------------------------------------------------------

interface SeatShape { half: number; bolster: number; heads: number[]; seam: number; /** Height of the headrests along the backrest. */ head: number }
const LEAN = 0.36, LC = Math.cos(LEAN), LS = Math.sin(LEAN);
/** Along (u) and out of (v) the backrest, from the hip point. */
const onBack = (x: number, y: number): V2 => [(x - 0.13) * LS + (y - 0.02) * LC, -(x - 0.13) * LC + (y - 0.02) * LS];

function seatField({ half, bolster, heads, seam, head }: SeatShape): Field {
  const groove = (d: number) => 0.0055 * Math.exp(-((d / 0.0052) ** 2));
  return (x, y, zSigned) => {
    const z = Math.abs(zSigned);
    const bench = heads.length === 3;
    const side = smoothstep(seam * 0.96, half * 0.93, z) * bolster
      + (bench ? 0.038 * smoothstep(0.13, 0.205, Math.abs(z - 0.413)) * smoothstep(0.125, 0.185, z) : 0);
    const roll = 0.045 * smoothstep(-0.2, -0.36, x + 0.0);
    const pillow = 0.007 * Math.cos(Math.min(1, z / seam) * Math.PI * 0.5);
    let cushion = box(x + 0.09, y + 0.075 - side * 0.5 + roll - pillow, z, 0.275, 0.088 + side * 0.42, half, 0.052);
    const [u, v] = onBack(x, y);
    const taper = half - 0.05 * smoothstep(0.36, 0.64, u) - 0.02 * smoothstep(0.14, 0, u);
    let back = box(u - 0.3, v - side * 0.55 + 0.024 + 0.028 * Math.cos(u * 5.2) - pillow, z, 0.335, 0.062 + side * 0.48, taper, 0.048);
    // Sewn channels: centre panel edges, then the cross seams that split cushion and back.
    if (cushion < 0.03) cushion += groove(z - seam) + (z < seam ? groove(x + 0.285) + groove(x + 0.015) : 0);
    if (back < 0.03 && v > -0.05) {
      back += groove(z - seam + 0.02 * smoothstep(0.3, 0.6, u)) + (z < seam ? groove(u - 0.135) + groove(u - 0.5) : 0);
      if (heads.length > 1) back += groove(z - 0.185) * 1.8;
      if (z < seam && u > 0.14 && u < 0.49 && (!bench || z > 0.18)) back += groove(u - 0.34 - (bench ? Math.abs(z - 0.413) : z) * 0.12) * 0.55;
    }
    let d = smin(cushion, back, 0.025);
    for (const h of heads) {
      const w = zSigned - h;
      const center = bench && h === 0;
      d = Math.min(d, box(u - head + (center ? 0.03 : 0), v - 0.012 + 0.6 * w * w, w, center ? 0.072 : 0.088, 0.046, center ? 0.11 : 0.132, 0.042));
    }
    return d * 0.88;
  };
}

function buildSeat(shape: SeatShape, h: number): Part[] {
  const field = seatField(shape);
  const { half, seam, heads, head } = shape;
  const inPanel: Field = (x, y, z) => {
    const [u, v] = onBack(x, y), w = Math.abs(z) - seam + 0.012;
    const onCushion = Math.max(w, Math.abs(x + 0.15) - 0.12, 0.0 - y - 0.03);
    const onBackrest = Math.max(w + 0.02 * smoothstep(0.3, 0.6, u), Math.abs(u - 0.318) - 0.17, -v);
    return Math.max(Math.min(onCushion, onBackrest), heads.length === 3 ? 0.237 - Math.abs(z) : -1);
  };
  const wide = half + 0.05;
  const skin = split(polygonise(field, [-0.42, -0.24, -wide], [0.64, 0.88, wide], h), inPanel, field);
  const parts = [...groupBy(skin, (x, y, z) => (inPanel(x, y, z) < 0 ? 'seatPerf' : 'seat'))].map(([name, mesh]) => finish(name, mesh, field));
  const fromAhead: Projector = (z, y) => ({ o: [-0.9, y, z], d: [1, 0, 0] });
  const above: Projector = (x, z) => ({ o: [x, 0.36, z], d: [0, -1, 0] });
  for (const s of [1, -1]) {
    parts.push(...stitches('stitch', trace(field, [[s * (seam + 0.012), 0.13], [s * (seam + 0.01), 0.3], [s * (seam - 0.008), 0.55]], fromAhead, 0.0004)));
    parts.push(...stitches('stitch', trace(field, [[-0.33, s * (seam + 0.012)], [0.03, s * (seam + 0.012)]], above, 0.0004)));
  }
  const joins = heads.length > 1 ? [-0.185, 0.185] : [];
  for (const seamZ of joins) {
    parts.push(ribbon(field, 'gapSoft', [[seamZ, 0.12], [seamZ, 0.56]], 0.0028, fromAhead, { step: 0.008, lift: 0.002 }));
    parts.push(...stitches('stitch', trace(field, [[seamZ * 1.05, 0.13], [seamZ * 1.05, 0.56]], fromAhead, 0.0007)));
  }
  for (const z of heads) for (const s of [0.05, -0.05]) {
    const post = (u: number): V3 => [0.13 + u * LS - 0.0 * LC, 0.02 + u * LC, z + s];
    parts.push(tube('metal', [post(head - 0.16), post(head - 0.05)], 0.006, 10));
  }
  return parts;
}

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

/** What is left of a side panel [low front, low rear, high rear, high front] once a wheel housing is cut out of it. */
function aroundWheel([a, b, c, d]: V2[], [hx, hy]: V2, radius: number): V2[][] {
  const pieces: V2[][] = [];
  let low: V2[] = [], high: V2[] = [];
  const close = () => { if (low.length > 1) pieces.push([...low, ...high.reverse()]); low = []; high = []; };
  const steps = Math.ceil((b![0] - a![0]) / 0.045);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, x = a![0] + (b![0] - a![0]) * t, u = Math.abs(x - hx);
    const top = d![1] + (c![1] - d![1]) * t, bottom = Math.max(a![1] + (b![1] - a![1]) * t, u < radius ? hy + Math.sqrt(radius ** 2 - u ** 2) : 0);
    if (bottom > top - 0.004) { close(); continue; }
    low.push([x, bottom]);
    high.push([x, top]);
  }
  close();
  return pieces;
}

export function buildInterior(spec: CarSpec, h: number): Part[] {
  const shell = createShell(spec);
  const { x: dx, y: dy } = spec.seating;
  const floor = 0.335 + dy;
  const parts: Part[] = [];
  const both = (make: (side: 1 | -1) => Part | Part[]) => { for (const s of [1, -1] as const) parts.push(...[make(s)].flat()); };
  const at = (x: number, y: number, z: number): V3 => [x + dx, y + dy, z];
  const fromSeats: Projector = (z, y) => ({ o: [3.4 + dx, y + dy, z], d: [-1, 0, 0] });
  const fromAbove: Projector = (x, z) => ({ o: [x + dx, 1.3 + dy, z], d: [0, -1, 0] });

  // --- Dashboard as one carved volume ---
  const bend = (z: number) => 0.13 * Math.abs(z / 0.84) ** 3;
  const face = curve([[0.2, 1.62], [0.34, 1.78], [0.44, 1.89], [0.55, 1.965], [0.66, 2.015], [0.76, 2.052], [0.8, 2.066], [0.83, 2.083], [0.87, 2.088], [0.9, 2.078], [0.94, 2.074], [0.965, 2.088], [0.99, 2.078], [1.02, 2.03], [1.05, 1.95], [1.1, 1.8]], 0.011);
  const topLine = curve([[1.2, 1.02], [1.5, 1.036], [1.7, 1.05], [1.86, 1.05], [2.0, 1.034], [2.1, 1.01], [2.2, 0.98]], 0.05);
  const hud = polygonDistance(roundPolygon([[1.735, DRIVER - 0.13], [1.735, DRIVER + 0.13], [1.9, DRIVER + 0.105], [1.9, DRIVER - 0.105]], 0.016));
  const dash: Field = (X, Y, z) => {
    const x = X - dx - bend(z), y = Y - dy;
    let d = smax((x - face(y)) * 0.86, y - topLine(x), 0.05);
    // Centre stack: swells forward to carry the display, then runs down into the console
    if (Math.abs(z) < 0.42) d = smin(d, smax((x - 2.142 + (y - 0.876) * 0.17 + 0.2 * smoothstep(0.13, 0.4, Math.abs(z)) + 0.42 * smoothstep(0.66, 0.42, y) * smoothstep(0.1, 0.2, Math.abs(z))) * 0.6, y - 0.897, 0.012), 0.05);
    d = smax(smax(d, 1.42 - x, 0.02), 0.31 - y, 0.03);
    d = smax(d, Math.abs(z) - 0.87, 0.02);
    // Air vents: a slot the full width of the car
    d = smax(d, -Math.max(Math.abs(y - 0.921) - 0.0145, 2.02 - x), 0.005);
    // Head-up display well
    if (y > 0.95 && x > 1.68 && x < 1.95) d = smax(d, -Math.max(hud(x, z), 0.985 - y), 0.007);
    return d;
  };
  {
    const cut = [(_: number, y: number) => y - dy - 0.9215, (_: number, y: number) => y - dy - 0.793, (x: number, y: number, z: number) => Math.max(hud(x - dx - bend(z), z) - 0.002, 0.99 + dy - y)] as Field[];
    let skin = polygonise(dash, at(1.36, 0.26, -0.9), at(2.28, 1.12, 0.9), h);
    for (const c of cut) skin = split(skin, c, dash);
    for (const [name, mesh] of groupBy(skin, (x, y, z) => (cut[2]!(x, y, z) < 0 ? 'black' : y - dy > 0.9065 && y - dy < 0.9355 && x - dx - bend(z) < 2.066 ? 'black' : y - dy > 0.9215 ? 'dashTop' : 'dashLower'))) parts.push(finish(name, mesh, dash));
  }
  const across = (y: number, half: number, x: number, n = 60): V3[] => Array.from({ length: n + 1 }, (_, i) => { const z = mix(-half, half, i / n); return [x + dx + bend(z), y + dy, z]; });
  for (const y of [0.9285, 0.9135]) parts.push(tube('black', across(y, 0.82, 2.062), 0.0021, 8));
  parts.push(tube('metal', across(0.921, 0.82, 2.066), 0.0016, 8));
  for (const z of [-0.66, -0.24, 0.24, 0.66]) parts.push(shift(blob('metal', (x, y, w) => box(x, y, w, 0.012, 0.0085, 0.006, 0.004), [-0.02, -0.016, -0.014], [0.02, 0.016, 0.014], 0.003), at(2.068 + bend(z), 0.921, z)));

  // Wood band that drops around the centre display, edged in metal
  const drop = 0.678;
  const wing: V2[] = [[0.845, 0.899], [0.852, 0.86], [0.842, 0.824], [0.5, 0.816], [0.33, 0.814], [0.217, 0.802], [0.164, 0.739], [0.145, drop]];
  const decor: V2[] = [[-0.6, 0.9], [0, 0.9], [0.6, 0.9], ...wing, ...[...wing].reverse().map(([z, y]): V2 => [-z, y])];
  const smoothDecor = roundPolygon(decor, 0.03, 5);
  parts.push(patch(dash, 'decor', smoothDecor, fromSeats, { size: 0.016, lift: 0.0025 }));
  const edge = roundPolygon([[0.8, 0.9], ...wing], 0.035, 8);
  // One unbroken metal edge: under the band, down beside the display and across its foot
  const half = [...edge.slice(9, -9), [0.158, drop + 0.006], [0.135, drop]] as V2[];
  parts.push(tube('metal', trace(dash, [...half, ...[...half].reverse().map(([z, y]): V2 => [-z, y])], fromSeats, 0.0035, 0.008), 0.0036, 10));
  // Recessed light guide and satin rail just below the vent slot.
  parts.push(tube('ambient', trace(dash, [[-0.836, 0.898], [0.836, 0.898]], fromSeats, 0.004, 0.009), 0.00165, 6));
  parts.push(tube('metal', trace(dash, [[-0.84, 0.905], [0.84, 0.905]], fromSeats, 0.003, 0.01), 0.0028, 8));
  parts.push(ribbon(dash, 'gapSoft', roundPolygon([[-0.784, 0.798], [-0.25, 0.789], [-0.236, 0.601], [-0.73, 0.603]], 0.024), 0.0025, fromSeats, { closed: true, lift: 0.0025 }));

  // Sewn seam on the pad, speaker puck
  parts.push(...stitches('stitch', trace(dash, spline([[2.015, -0.8], [1.985, -0.4], [1.985, 0], [1.985, 0.4], [2.015, 0.8]], 14), fromAbove, 0.0002, 0.02)));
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
  const tunnel = curve([[2.0, 0.6], [2.2, 0.648], [2.45, 0.652], [2.75, 0.64], [3.2, 0.62]], 0.05);
  const tray = polygonDistance(roundPolygon(rect(2.215, -0.092, 2.395, 0.092), 0.018));
  const console_: Field = (X, Y, z) => {
    const x = X - dx, y = Y - dy, w = Math.abs(z);
    let d = smax(y - tunnel(x) + 0.12 * z * z, w - 0.148 + 0.06 * smoothstep(0.6, 0.3, y), 0.03);
    d = smax(smax(d, 2.13 + 0.35 * (0.66 - y) - x, 0.04), x - 3.14, 0.05);
    return (y > 0.6 && x > 2.17 && x < 2.44 ? smax(d, -Math.max(tray(x, z), 0.634 - y), 0.006) : d) * 0.92;
  };
  {
    const inTray: Field = (x, y, z) => Math.max(tray(x - dx, z) - 0.001, 0.6 + dy - y);
    const skin = split(polygonise(console_, at(2.06, 0.28, -0.19), at(3.22, 0.72, 0.19), h), inTray, console_);
    for (const [name, mesh] of groupBy(skin, (x, y, z) => (inTray(x, y, z) < 0 ? 'rubber' : 'dashLower'))) parts.push(finish(name, mesh, console_));
  }
  parts.push(patch(console_, 'decor', roundPolygon(rect(2.415, -0.118, 2.77, 0.118), 0.012), fromAbove, { size: 0.03, lift: 0.0022 }));
  parts.push(ribbon(console_, 'gap', [[2.415, 0], [2.6, 0], [2.77, 0]].map(([x]): V2 => [x!, 0.0]), 0.0016, fromAbove, { lift: 0.0028, step: 0.03 }));
  both((s) => tube('metal', trace(console_, spline([[2.17, s * 0.112], [2.2, s * 0.121], [2.45, s * 0.1265], [2.78, s * 0.1265]], 10), fromAbove, 0.002, 0.012), 0.0031, 10));
  parts.push(tube('metal', trace(console_, [[2.406, -0.09], [2.406, 0.09]], fromAbove, 0.0045, 0.02), 0.0055, 12));
  const upright = (part: Part, p: V3) => transform(part, ([a, b, c]) => [a + p[0], c + p[1], b + p[2]], ([a, b, c]) => [a, c, b]);
  // Ribbed charging pad, engraved charge symbol and the central audio control.
  for (let i = -6; i <= 6; i++) {
    parts.push(tube('rubber', [at(2.234, 0.635, i * 0.013), at(2.375, 0.635, i * 0.013)], 0.0018, 6));
  }
  parts.push(upright(plate('metal', [[-0.021, 0.003], [0.002, -0.01], [0.002, -0.002], [0.021, -0.005], [-0.002, 0.01], [-0.002, 0.002]], () => 0, 0.001, 0.0003), at(2.302, 0.637, 0)));
  const knob = at(2.478, 0.652, 0);
  parts.push(upright(lathe('black', [[0.0, 0.0365], [0.007, 0.0365], [0.0085, 0.0345], [0.0085, 0.028]].reverse() as V2[], 64), knob));
  parts.push(upright(lathe('metal', [[0.0085, 0.0315], [0.027, 0.0305], [0.0295, 0.0285], [0.0295, 0.0235]].reverse() as V2[], 64), knob));
  parts.push(upright(lathe('crystal', [[0.0285, 0.0238], [0.0305, 0.02], [0.0318, 0.011], [0.032, 0]].reverse() as V2[], 64), knob));
  for (let i = 0; i < 48; i++) {
    const a = i * Math.PI / 24;
    const edge = (h: number, phase: number): V3 => [knob[0] + 0.031 * Math.sin(a + phase), knob[1] + h, knob[2] + 0.031 * Math.cos(a + phase)];
    parts.push(tube('metal', [edge(0.009, 0), edge(0.026, 0.13)], 0.0009, 5));
  }
  const armrest: Field = (x, y, z) => {
    const u = x - 2.955 - dx, w = Math.abs(z);
    let d = box(u, y - 0.657 - dy + 0.35 * z * z, z, 0.182, 0.046, 0.137, 0.034);
    if (d < 0.03) d += 0.004 * Math.exp(-(((y - 0.652 - dy) / 0.0045) ** 2));
    return Math.max(d, w - 0.14) * 0.9;
  };
  parts.push(blob('seat', armrest, at(2.72, 0.58, -0.17), at(3.18, 0.74, 0.17), h * 0.9));
  both((s) => stitches('stitch', trace(armrest, [[2.81, s * 0.115], [3.1, s * 0.115]], fromAbove, 0.0003)));

  // --- Seats ---
  const low = spec.id === 'es90'; // the saloon's roof falls away over the rear bench
  const frontShape: SeatShape = { half: 0.268, bolster: 0.085, heads: [0], seam: 0.158, head: 0.752 };
  const rearShape: SeatShape = low
    ? { half: 0.665, bolster: 0.054, heads: [-0.42, 0, 0.42], seam: 0.573, head: 0.68 }
    : { half: 0.24, bolster: 0.075, heads: [0], seam: 0.148, head: 0.711 };
  const hipF = at(2.95, 0.655, DRIVER), hipR = low ? at(3.78, 0.635, 0) : at(3.63, 0.639, 0.37);
  for (const p of buildSeat(frontShape, h * 0.95)) { const s = shift(p, hipF); parts.push(s, transform(s, flipZ)); }
  for (const part of buildSeat(rearShape, h)) {
    const seated = shift(part, hipR);
    parts.push(seated);
    if (!low) parts.push(transform(seated, flipZ));
  }
  const front = seatField(frontShape), rear = seatField(rearShape);
  const thirdShape: SeatShape = { half: 0.218, bolster: 0.035, heads: [0], seam: 0.14, head: 0.663 };
  const hipT = at(4.242, 0.574, 0.23);
  const third = seatField(thirdShape);
  if (!low) {
    // Six-seat EX90: captain's chairs with individual armrests and a narrower third row.
    for (const part of buildSeat(thirdShape, h * 1.45)) {
      const seated = shift(part, hipT);
      parts.push(seated, transform(seated, flipZ));
    }
    both((s) => [
      mount(slab('seat', 0.061, 0.063, 0.022, 0.323, 0, 0.006), at(3.79, 0.851, s * 0.11), 0),
      mount(slab('rubber', 0.398, 0.183, 0.035, 0.4, 0, 0.008), at(3.748, 0.426, s * 0.37), 0),
    ]);
  }
  // Webbing over the outside shoulders, metal guides and recessed buckle releases.
  both((s) => {
    const outside = 0.57, buckle = low ? 0.182 : 0.164;
    const seatAt = (x: number, y: number, z: number): V3 => [hipR[0] + x, hipR[1] + y, s * z];
    const belt: V3[] = [seatAt(0.342, 0.626, outside - 0.026), seatAt(0.246, 0.605, outside - 0.026), seatAt(0.11, 0.373, outside), seatAt(0.02, 0.097, outside + 0.018)];
    const strip = { pos: belt.flatMap(([x, y, z]) => [x, y, z - 0.022, x, y, z + 0.022]), idx: [0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6, 6, 5, 7] };
    return [
      crease('rubber', strip),
      mount(slab('black', 0.056, 0.019, 0.005), seatAt(0.041, 0.133, outside + 0.016), Math.PI),
      mount(slab('black', 0.048, 0.056, 0.009, 0.04), seatAt(-0.045, 0.061, buckle), 2.55),
      mount(slab('release', 0.036, 0.014, 0.004, 0.004), seatAt(-0.052, 0.077, buckle), 2.55),
    ];
  });

  // --- Doors ---
  const wall = (inset: number): Field => (x, y, z) => -(shell(x, y, z) + inset);
  const sill = spec.cabin.belt - 0.012;
  const door: Field = (x, y, z) => {
    const v = sill - y;
    const swell = 0.03 * smoothstep(0.115, 0.165, v) * smoothstep(0.24, 0.2, v) + 0.05 * smoothstep(0.24, 0.42, v) + 0.012 * Math.exp(-(((v - 0.05) / 0.05) ** 2));
    return -(shell(x, y, z) + 0.066 + swell * 0.6) * 0.8;
  };
  const end = spec.id === 'ex90' ? 4.55 : 4.3;
  const band = (v0: number, v1: number, x0 = 1.52, x1 = end): V2[] => [[x0, sill - v1], [x1, sill - v1 + 0.03], [x1, sill - v0 + 0.05], [x0, sill - v0]];
  both((s) => patch(door, 'dashTop', band(0, 0.137), fromCabin(s), { size: 0.02, lift: 0.003 }));
  both((s) => stitches('stitch', trace(door, [[1.9, sill - 0.12], [end - 0.2, sill - 0.076]], fromCabin(s), 0.0034)));
  // Lower panels stop at the rear wheel housing, which gets its own trim
  const axle: V2 = [spec.axles[1], spec.wheel.radius], housing = spec.wheel.arch + 0.135; // the door wall already bends inwards this far out
  for (const shape of aroundWheel(band(0.135, 0.44), axle, housing - 0.013)) both((s) => patch(door, 'door', shape, fromCabin(s), { size: 0.026 }));
  for (const shape of aroundWheel([[1.52, floor + 0.02], [end, floor + 0.02], [end, sill - 0.41], [1.52, sill - 0.44]], axle, housing - 0.013)) both((s) => patch(door, 'dashLower', shape, fromCabin(s), { size: 0.05 }));
  const cover: Field = (x, y, z) => smax(Math.hypot(x - axle[0], y - axle[1]) - housing + 0.65 * Math.max(0, 0.72 - Math.abs(z)), 0.55 - Math.abs(z), 0.05) * 0.8;
  both((s) => blob('dashLower', cover, [axle[0] - housing - 0.05, floor - 0.02, s > 0 ? 0.5 : -0.86], [axle[0] + housing + 0.05, axle[1] + housing + 0.05, s > 0 ? 0.86 : -0.5], h * 1.5));
  for (const [x0, x1] of [[1.86, 2.63], [2.82, 3.62]] as const) {
    both((s) => patch(door, 'decor', roundPolygon([[x0, sill - 0.198], [x1, sill - 0.182], [x1, sill - 0.122], [x0, sill - 0.137]], 0.006), fromCabin(s), { size: 0.018, lift: 0.0045 }));
    both((s) => tube('metal', trace(door, [[x0, sill - 0.201], [x1, sill - 0.185]], fromCabin(s), 0.005), 0.0034, 10));
  }
  const grille = roundPolygon([[2.04, sill - 0.118], [2.36, sill - 0.112], [2.28, sill - 0.034], [1.97, sill - 0.04]], 0.024);
  both((s) => [
    patch(door, 'speaker', grille, fromCabin(s), { size: 0.014, lift: 0.006 }),
    ribbon(door, 'metal', grille, 0.003, fromCabin(s), { closed: true, lift: 0.007 }),
    ribbon(door, 'metal', circle(2.275, sill - 0.074, 0.03, 36), 0.003, fromCabin(s), { closed: true, lift: 0.008 }),
    tube('ambient', trace(door, [[2.06, sill - 0.137], [2.63, sill - 0.122]], fromCabin(s), 0.006), 0.0016, 6),
  ]);
  for (const x of [2.405, 3.315]) {
    both((s) => [
      patch(door, 'black', roundPolygon(rect(x, sill - 0.113, x + 0.174, sill - 0.051), 0.022), fromCabin(s), { lift: 0.006 }),
      ribbon(door, 'metal', spline([[x + 0.01, sill - 0.065], [x + 0.046, sill - 0.086], [x + 0.155, sill - 0.09]], 10), 0.015, fromCabin(s), { lift: 0.014 }),
    ]);
  }
  for (const [cx, long] of [[2.42, 0.27], [3.36, 0.22]] as const) {
    both((s) => {
      const z0 = s * 0.8, y0 = sill - 0.305;
      const rest: Field = (x, y, z) => smin(box(x - cx - dx, y - y0 - 0.02 * (x - cx - dx), z - z0, long, 0.03, 0.07, 0.026), box(x - cx - dx + long * 0.55, y - y0 - 0.016, z - z0 + s * 0.058, 0.1, 0.03, 0.013, 0.012), 0.014) * 0.9;
      const top: Projector = (x, z) => ({ o: [x, y0 + 0.2, z], d: [0, -1, 0] });
      const x0 = cx + dx - long * 0.72, zc = z0 + s * 0.008;
      return [
        blob('door', rest, [cx + dx - long - 0.05, y0 - 0.07, z0 - 0.11], [cx + dx + long + 0.05, y0 + 0.08, z0 + 0.11], h),
        patch(rest, 'black', roundPolygon(rect(x0, zc - 0.021, x0 + 0.145, zc + 0.021), 0.01), top, { size: 0.02, lift: 0.0018 }),
        ...[0.03, 0.065, 0.1].map((o) => patch(rest, 'metal', roundPolygon(rect(x0 + o, zc - 0.012, x0 + o + 0.016, zc + 0.012), 0.003), top, { size: 0.02, lift: 0.0045 })),
      ];
    });
  }
  // Map pocket and door-handle recess
  both((s) => tube('metal', trace(door, spline([[1.95, sill - 0.62], [2.12, sill - 0.545], [2.35, sill - 0.51]], 10), fromCabin(s), 0.003), 0.0028, 8));
  both((s) => ribbon(door, 'gap', roundPolygon([[1.95, sill - 0.68], [2.7, sill - 0.66], [2.66, sill - 0.5], [2.3, sill - 0.515]], 0.03), 0.004, fromCabin(s), { closed: true }));

  // --- Pillars, floor, pedals, shelf, mirror ---
  for (const pillar of spec.pillars) {
    const cy = pillar.reduce((s, p) => s + p[1], 0) / 4;
    both((s) => patch(wall(0.03), 'lining', roundPolygon(pillar.map(([x, y]): V2 => [x, y + (y > cy ? 0.03 : -0.03)]), 0.01), fromCabin(s), { size: 0.03 }));
  }
  // Seat belts on the centre pillars
  const post = spec.pillars[0]!.reduce<V2>((s, p) => [s[0] + p[0] / 4, s[1] + p[1] / 4], [0, 0]);
  const webbing: V2[] = [[post[0] + 0.02, post[1] + 0.12], [post[0] - 0.01, spec.cabin.belt - 0.02]];
  both((s) => [
    ribbon(wall(0.036), 'rubber', webbing, 0.047, fromCabin(s), { lift: 0.004, step: 0.03 }),
    patch(wall(0.036), 'black', roundPolygon(rect(post[0] - 0.02, post[1] + 0.1, post[0] + 0.06, post[1] + 0.145), 0.014), fromCabin(s), { size: 0.02, lift: 0.014 }),
  ]);
  // Full width up to the rear wheels, then narrow enough to stay between them
  for (const [x0, x1, w] of [[1.5, spec.axles[1] - 0.46, 0.88], [spec.axles[1] - 0.46, spec.axles[1] + 0.55, 0.55]] as const)
    parts.push(level('carpet', floor, [x0, -w], [x1, w], 0.05));
  both((s) => upright(slab('carpet', 0.69, 0.45, 0.047, 0.008), at(2.345, 0.346, 0.423 * s)));
  for (const [z, w, tall] of [[0.282, 0.024, 0.115], [0.423, 0.049, 0.068], [0.6, 0.036, 0.14]] as const) {
    const lift = z > 0.5 ? 0.44 : 0.47;
    const pedal: Part[] = [plate('metal', roundPolygon(rect(-w, -tall / 2, w, tall / 2), 0.01), () => 0, 0.008)];
    for (let y = -tall / 2 + 0.014; y < tall / 2 - 0.008; y += 0.0145) pedal.push(plate('rubber', roundPolygon(rect(-w + 0.008, y - 0.0035, w - 0.008, y + 0.0035), 0.003, 3), () => 0.0022, 0.004, 0.0008));
    parts.push(tube('rubber', [at(1.79, 0.59, z), at(1.954, 0.55, z), at(1.99, lift - 0.01, z)], 0.012, 8));
    parts.push(...pedal.map((p) => mount(p, at(2.0, lift, z), 0.75)));
  }
  const shelf = spec.cabin.belt - 0.03;
  if (low) parts.push(crease('carpet', { pos: [4.2, shelf, -0.72, 4.85, shelf, -0.6, 4.85, shelf, 0.6, 4.2, shelf, 0.72], idx: [0, 2, 1, 0, 3, 2] }));
  const m = at(2.3, 1.365, 0);
  parts.push(blob('black', (x, y, z) => box(x - m[0], y - m[1], z, 0.016, 0.031, 0.115, 0.015), [m[0] - 0.05, m[1] - 0.06, -0.15], [m[0] + 0.05, m[1] + 0.06, 0.15], 0.007));
  parts.push(mount(panel('mirror', 0.209, 0.048, 0.017), m, 0));
  parts.push(tube('black', [[m[0] - 0.01, m[1] + 0.02, 0], [m[0] - 0.11, m[1] + 0.146, 0]], 0.011));

  // --- Daylight ---
  const furniture: Field = (x, y, z) => {
    const w = Math.abs(z);
    return Math.min(dash(x, y, z), console_(x, y, z), armrest(x, y, z), front(x - hipF[0], y - hipF[1], w - DRIVER), rear(x - hipR[0], y - hipR[1], low ? z : w - hipR[2]),
      low ? 1 : third(x - hipT[0], y - hipT[1], w - hipT[2]),
      box(x - main[0] + 0.01 + (y - main[1]) * 0.17, y - main[1], z, 0.012, 0.175, 0.115, 0.004), box(x - 2.42 - dx, y - sill + 0.305, w - 0.8, 0.27, 0.03, 0.07, 0.02));
  };
  const room: [V3, V3, number] = [[1.3, 0.25, -1.02], [4.95, 1.85, 1.02], 0.022];
  const inside = voxelise(furniture, ...room), walls = voxelise((x, y, z) => Math.min(y - floor, -shell(x, y, z) - 0.03), ...room);
  const solid: Field = (x, y, z) => Math.min(inside(x, y, z), walls(x, y, z));
  const side = mask(spec.glass.side), screen = mask(spec.glass.screen), back = mask(spec.glass.back), roof = mask(spec.glass.roof), pillars = spec.pillars.map((q) => mask(q));
  const sky = (d: V3) => 0.55 + 0.75 * Math.max(0, d[1]);
  const opening = (p: V3, d: V3) => {
    if (inside(p[0], p[1], p[2]) < 0.02 || p[1] < spec.cabin.belt - 0.03) return 0;
    if (p[0] < 2.45 && screen(p[2], p[1])) return sky(d);
    if (side(p[0], p[1]) && Math.abs(p[2]) > 0.45) return pillars.some((q) => q(p[0], p[1])) ? 0 : sky(d);
    if (p[0] > 3.9 && back(p[2], p[1])) return sky(d);
    return roof(p[0], p[2]) ? 0.6 * sky(d) : 0;
  };
  const selfLit = new Set(['screen', 'cluster', 'mirror', 'keysLeft', 'keysRight', 'badge', 'ambient']);
  return parts.map((p) => (selfLit.has(p.material) ? p : illuminate(p, solid, opening)));
}
