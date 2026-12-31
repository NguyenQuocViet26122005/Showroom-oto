import type { CarSpec } from '../cars/spec.ts';
import { polygonise, type Field } from '../lib/field.ts';
import { curve, smax, smin, smoothstep, type V2, type V3 } from '../lib/math.ts';
import { finish, groupBy, refine, split, type Part } from '../lib/mesh.ts';
import { fromCabin, patch, ribbon, rod, stitches, trace, tube, type Projector } from '../lib/project.ts';
import { circle, polygonDistance, rect, roundPolygon } from '../lib/shapes2d.ts';
import { box, plate, transform } from '../lib/solid.ts';
import { createShell } from './shell.ts';

interface DoorTrim {
  parts: Part[];
  /** The trim and armrests: negative inside them. */
  field: Field;
  /** Armrests alone, by distance from the centreline. */
  rest: Field;
  /** The body without its wheel openings. */
  hull: Field;
}

/** Doors and rear side panels as one carved surface, mirrored to the other side. */
export function buildDoor(spec: CarSpec, { floor, h }: { floor: number; h: number }): DoorTrim {
  const hull = createShell({ ...spec, wheel: { ...spec.wheel, arch: -1 } });
  const end = spec.id === 'ex90' ? 4.55 : 4.3;

  // The top follows the lower edge of the windows
  const glass = spec.glass.side, last = glass.reduce((best, p, i) => (p[0] > glass[best]![0] ? i : best), 0);
  const sill = [glass[0]!, ...glass.slice(last + 1).reverse()].filter(([x, y], i, all) => i < 2 || (y - all[i - 1]![1]) / (x - all[i - 1]![0]) < 0.15);
  const top = curve([[1.2, sill[0]![1]], ...sill, [5.3, sill.at(-1)![1] + 0.025]], 0.05);
  /** Drawing coordinates: along the car, and down from the window. */
  const v = (x: number, y: number) => top(x) - 0.012 - y;
  const on = (x: number, d: number): V2 => [x, top(x) - 0.012 - d];
  const run = (x0: number, x1: number, d: number, n = 14): V2[] => Array.from({ length: n + 1 }, (_, i) => on(x0 + ((x1 - x0) * i) / n, d));
  const outline = (points: V2[], r: number | number[], n = 6) => roundPolygon(points.map(([x, d]) => on(x, d)), r, n);

  // Shut lines: the front door ends at the centre pillar, the rear door ahead of the wheel
  const shut = (line: V2[]) => curve([...line].sort((a, b) => a[1] - b[1]).map(([x, y]): V2 => [y, x]), 0.04);
  const first = shut(spec.doors[1]!), second = shut(spec.doors[2]!);
  const joints = [(y: number) => first(y) - 0.018, (y: number) => first(y) + 0.13, (y: number) => second(y) + 0.01];
  const xs = joints.map((j) => j(top(2.7) - 0.17)) as V3;

  const mesh = [
    outline([[1.79, 0.2], [2.03, 0.197], [2.15, 0.138], [2.172, 0.1165], [1.79, 0.1165]], [0.01, 0.06, 0.03, 0.006, 0.006]),
    outline([[xs[1] + 0.03, 0.197], [xs[1] + 0.13, 0.195], [xs[1] + 0.225, 0.138], [xs[1] + 0.247, 0.1165], [xs[1] + 0.03, 0.1165]], [0.02, 0.05, 0.03, 0.006, 0.006]),
  ];
  const wood = [[1.98, xs[0] - 0.03], [xs[1] + 0.12, xs[2] - 0.05]] as const;
  const bands = wood.map(([a, b]) => [...run(a, b, 0.198), ...run(a, b, 0.124).reverse()]);
  const pockets = [[1.93, xs[0] - 0.07], [xs[1] + 0.08, xs[2] - 0.2]].map(([a, b]) => outline([[a! + 0.05, 0.475], [b! - 0.02, 0.462], [b!, 0.6], [a!, 0.625]], 0.045));
  const distance = (shapes: V2[][]) => { const ds = shapes.map(polygonDistance); return (x: number, y: number) => Math.min(...ds.map((d) => d(x, y))); };
  const inMesh = distance(mesh), inBand = distance(bands), inPocket = distance(pockets);
  const seam = (x: number, y: number) => Math.min(...joints.map((j) => Math.abs(x - j(y))));

  // Padded armrests that climb towards the back
  const rests = ([[xs[0] - 0.285, 0.26], [xs[1] + 0.42, 0.235]] as const).map(([cx, long]) => {
    const [, y0] = on(cx, 0.312);
    const upper = (t: number) => y0 + 0.024 + 0.04 * smoothstep(-0.15, 0.85, t);
    const field: Field = (x, y, z) => {
      const t = (x - cx) / long, high = upper(t), low = y0 - 0.034 + 0.026 * t, inner = 0.728 + 0.034 * smoothstep(0.35, 1, t) + 0.045 * smoothstep(-0.55, -1.05, t);
      return box(x - cx, y - (high + low) / 2, Math.abs(z) - inner - 0.1, long, (high - low) / 2, 0.1, 0.027) * 0.88;
    };
    return { cx, long, field, y0 };
  });
  const rest: Field = (x, y, z) => Math.min(...rests.map((r) => r.field(x, y, z)));

  const field: Field = (x, y, z) => {
    const d = v(x, y);
    let inset = 0.066 + 0.008 * Math.exp(-(((d - 0.05) / 0.05) ** 2)) + 0.017 * smoothstep(0.112, 0.165, d) * smoothstep(0.24, 0.2, d) + 0.03 * smoothstep(0.24, 0.42, d);
    if (d > 0.1 && d < 0.22) inset -= 0.003 * (1 - smoothstep(-0.002, 0.002, Math.min(inBand(x, y), inMesh(x, y))));
    if (d > 0.4 && d < 0.68) inset -= 0.042 * (1 - smoothstep(-0.02, 0.004, inPocket(x, y)));
    // The soft roll on top is a piece of its own
    inset -= 0.0045 * Math.exp(-(((d - 0.112) / 0.0032) ** 2)) + 0.0075 * Math.exp(-((seam(x, y) / 0.0034) ** 2));
    return smax(smin(-(hull(x, y, z) + inset), rest(x, y, z), 0.03), y - top(x) + 0.012, 0.024) * 0.8;
  };

  const regions: Field[] = [
    (x, y) => inMesh(x, y), (x, y) => inBand(x, y), (x, y) => v(x, y) - 0.112, (x, y) => v(x, y) - 0.445,
    (x, y) => Math.max(joints[0]!(y) - x, x - joints[1]!(y)),
    // The rear wheel turns in here, behind a housing of its own
    (x, y) => Math.hypot(x - spec.axles[1], y - spec.wheel.radius) - spec.wheel.arch - 0.03,
    (x, y, z) => hull(x, y, z) + 0.02,
  ];
  let skin = polygonise(field, [1.5, floor - 0.012, 0.5], [end, Math.max(top(end), top(3.7)) + 0.03, 0.965], h * 1.2);
  skin = refine(skin, (x, y) => {
    const d = v(x, y), near = Math.min(Math.abs(inMesh(x, y)), Math.abs(inBand(x, y)), Math.abs(d - 0.112), seam(x, y), Math.abs(inPocket(x, y) + 0.008) * 0.7);
    return h * (0.3 + 1.2 * smoothstep(0.004, 0.024, near));
  }, field, 3);
  for (const region of regions) skin = split(skin, region, field);
  const label = (x: number, y: number, z: number) => {
    if (regions[6]!(x, y, z) > 0 || regions[5]!(x, y, z) < 0) return 'hidden';
    const pillar = regions[4]!(x, y, z) < 0, d = v(x, y);
    if (pillar) return 'dashTop';
    if (inMesh(x, y) < 0) return 'speaker';
    if (inBand(x, y) < 0) return 'decor';
    return d < 0.112 ? 'dashTop' : d < 0.445 ? 'door' : 'dashLower';
  };
  const half: Part[] = [];
  for (const [name, piece] of groupBy(skin, label)) if (name !== 'hidden') half.push(finish(name, piece, field));

  const out = fromCabin(1), line = (points: V2[], lift: number) => trace(field, points, out, lift, 0.012);
  // Satin line and light guide over the wood, satin edge below it
  wood.forEach(([a, b], i) => {
    const from = i ? xs[1] + 0.262 : 2.187;
    half.push(rod('metal', line(run(a + 0.05, b, 0.2015), 0.0012), 0.0026, 8));
    half.push(rod('ambient', line(run(from, b, 0.1205), 0.0006), 0.0014, 6));
  });
  for (const shape of mesh) half.push(ribbon(field, 'metal', shape, 0.0028, out, { closed: true, step: 0.006, lift: 0.0016 }));
  half.push(ribbon(field, 'metal', circle(...on(1.93, 0.157), 0.029, 40), 0.0024, out, { closed: true, step: 0.005, lift: 0.0016 }));
  // Seam along the soft roll
  for (const [a, b] of [[1.95, xs[0] - 0.02], [xs[1] + 0.02, xs[2] - 0.02]] as const) half.push(...stitches('thread', line(run(a, b, 0.1005, 24), 0.0002)));

  // Window switches: a slim black strip edged in silver at the front of each armrest
  for (const { cx, long, field: pad, y0 } of rests) {
    const above: Projector = (x, z) => ({ o: [x, y0 + 0.3, z], d: [0, -1, 0] });
    const x0 = cx - long * 0.9, x1 = x0 + (cx < 2.6 ? 0.19 : 0.11), strip = roundPolygon(rect(x0, 0.768, x1, 0.8), 0.012);
    half.push(patch(pad, 'black', strip, above, { size: 0.012, lift: 0.0018 }));
    half.push(ribbon(pad, 'metal', strip, 0.0026, above, { closed: true, step: 0.005, lift: 0.0024 }));
    const keys = cx < 2.6 ? 4 : 1;
    for (let i = 0; i < keys; i++) {
      const x = x0 + 0.045 + i * 0.033, p = trace(pad, [[x, 0.784], [x, 0.784]], above, 0.0018)[0];
      if (!p) continue;
      const key = plate('black', roundPolygon(rect(-0.0105, -0.0095, 0.0105, 0.0095), 0.003, 4), (_r, u) => 0.0032 + 0.06 * u, 0.006, 0.0012);
      half.push(transform(key, ([a, b, c]) => [a + p[0], c + p[1], b + p[2]], ([a, b, c]) => [a, c, b]));
      half.push(tube('metal', [[p[0] + 0.006, p[1] + 0.0038, p[2] - 0.006], [p[0] + 0.006, p[1] + 0.0038, p[2] + 0.006]], 0.0007, 5));
    }
  }
  return { parts: half.flatMap((p) => [p, transform(p, ([x, y, z]) => [x, y, -z])]), field, rest, hull };
}
