import { normalAt, type Field } from '../lib/field.ts';
import { cross, normalize, sub, type V2, type V3 } from '../lib/math.ts';
import type { Part } from '../lib/mesh.ts';
import { tube } from '../lib/project.ts';
import { rect, roundPolygon } from '../lib/shapes2d.ts';
import { plate, transform } from '../lib/solid.ts';

const WIDTH = 0.047, THICK = 0.0013;
/** Strap widths in the texture's full height, which keeps its coordinates below 1. */
const REPEAT = 48;
const plus = (a: V3, b: V3, k: number): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

/** Webbing pulled tight: every point, which way it faces, and which way is across. */
export interface Run { path: V3[]; out: V3[]; across: V3[] }

/** Pulls a strap taut along `via`, so that it rests on what is in its way and spans every hollow. */
export function pull(around: Field, via: V3[], pieces = 64): Run {
  const lengths = via.slice(1).map((p, i) => Math.hypot(...sub(p, via[i]!))), total = lengths.reduce((a, b) => a + b, 0);
  const on = (s: number): V3 => {
    let i = 0;
    while (i < lengths.length - 1 && s > lengths[i]!) s -= lengths[i++]!;
    return plus(via[i]!, sub(via[i + 1]!, via[i]!), Math.min(1, s / lengths[i]!));
  };
  let path = Array.from({ length: pieces + 1 }, (_, i) => on((i / pieces) * total));
  const frame = () => {
    let out = path.map((p) => normalAt(around, p));
    for (let k = 0; k < 14; k++) out = out.map((_, i) => normalize(plus(plus(out[Math.max(0, i - 1)]!, out[i]!, 1), out[Math.min(pieces, i + 1)]!, 1)));
    const across = path.map((_, i) => normalize(cross(out[i]!, sub(path[Math.min(pieces, i + 1)]!, path[Math.max(0, i - 1)]!))));
    return { out: out.map((_, i) => normalize(cross(sub(path[Math.min(pieces, i + 1)]!, path[Math.max(0, i - 1)]!), across[i]!))), across };
  };
  let { out, across } = frame();
  for (let round = 0; round < 260; round++) {
    if (round % 40 === 0) ({ out, across } = frame());
    path = path.map((p, i) => {
      if (i === 0 || i === pieces) return p;
      const a = path[i - 1]!, b = path[i + 1]!, q: V3 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
      // Both edges have to clear whatever lies underneath
      const gap = Math.min(...[-0.46, 0, 0.46].map((k) => around(...plus(q, across[i]!, k * WIDTH)))) - 0.0022;
      return gap < 0 ? plus(q, out[i]!, -gap) : q;
    });
  }
  return { path, ...frame() };
}

/** Woven strap with real thickness. Its texture runs across (u) and along (v). */
export function webbing({ path, out, across }: Run): Part {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  let along = 0;
  path.forEach((p, i) => {
    if (i) along += Math.hypot(...sub(p, path[i - 1]!)) / WIDTH / REPEAT;
    const side = across[i]!, up = out[i]!, back: V3 = [-up[0], -up[1], -up[2]], away: V3 = [-side[0], -side[1], -side[2]];
    // Front, right edge, back, left edge; every face has corners of its own
    for (const [k, t, n, u] of [[-0.5, 0.5, up, 0], [0.5, 0.5, up, 1], [0.5, 0.5, side, 0.98], [0.5, -0.5, side, 1], [0.5, -0.5, back, 1], [-0.5, -0.5, back, 0], [-0.5, -0.5, away, 0], [-0.5, 0.5, away, 0.02]] as const) {
      pos.push(...plus(plus(p, side, k * WIDTH), up, t * THICK)); nor.push(...n); uv.push(u, along);
    }
    if (i) for (let face = 0; face < 4; face++) {
      const a = (i - 1) * 8 + face * 2, b = a + 1, c = a + 8, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  });
  // `across`, `out` and the path form a right-handed set only one way round
  const [f, g, h] = [idx[0]!, idx[1]!, idx[2]!].map((i): V3 => [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!]) as [V3, V3, V3];
  const n = cross(sub(g, f), sub(h, f));
  if (n[0] * nor[0]! + n[1] * nor[1]! + n[2] * nor[2]! < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2]!, idx[t + 1]!];
  return { material: 'webbing', pos: new Float32Array(pos), nor: new Float32Array(nor), uv: new Float32Array(uv), idx: new Uint32Array(idx) };
}

/** Moves a part drawn in the xy plane, facing +z, to a place with its own axes. */
export function place(part: Part, o: V3, x: V3, y: V3, z: V3): Part {
  const turn = ([a, b, c]: V3): V3 => [x[0] * a + y[0] * b + z[0] * c, x[1] * a + y[1] * b + z[1] * c, x[2] * a + y[2] * b + z[2] * c];
  return transform(part, (p) => plus(o, turn(p), 1), turn);
}

const bar = (material: string, [x0, y0, x1, y1]: [number, number, number, number], r: number, face: number, depth: number, chamfer = 0.0012) =>
  plate(material, roundPolygon(rect(x0, y0, x1, y1), r, 4), () => face, depth, chamfer);

/** Axes at a point of the run: across, up along the strap, out. */
function axes({ path, out, across }: Run, t: number): [V3, V3, V3, V3] {
  const i = Math.round(t * (path.length - 1)), z = out[i]!;
  let x = across[i]!, y = cross(z, x);
  if (y[1] < 0) { x = [-x[0], -x[1], -x[2]]; y = [-y[0], -y[1], -y[2]]; }
  return [path[i]!, x, y, z];
}

/** Steel latch plate with its slot, in a black cap that rides on the strap. */
export function tongue(run: Run, t: number): Part[] {
  const [o, x, y, z] = axes(run, t);
  const parts = [
    bar('black', [-0.031, -0.011, 0.031, 0.017], 0.008, 0.0062, 0.0125, 0.0025),
    bar('metal', [-0.0125, -0.047, -0.0058, -0.006], 0.0018, 0.0012, 0.0024, 0.0006),
    bar('metal', [0.0058, -0.047, 0.0125, -0.006], 0.0018, 0.0012, 0.0024, 0.0006),
    bar('metal', [-0.0125, -0.047, 0.0125, -0.037], 0.0035, 0.0012, 0.0024, 0.0006),
    bar('metal', [-0.0125, -0.022, 0.0125, -0.006], 0.0018, 0.0012, 0.0024, 0.0006),
    // The stop button that keeps it from sliding down
    bar('black', [-0.0045, -0.062, 0.0045, -0.053], 0.0044, 0.0026, 0.0052, 0.0014),
  ];
  return parts.map((p) => place(p, plus(o, z, 0.0032), x, y, z));
}

/** Slotted cover where a strap disappears into the seat or the trim. */
export function outlet(run: Run, t: number): Part[] {
  const [o, x, y, z] = axes(run, t);
  return [place(bar('black', [-0.031, -0.011, 0.031, 0.005], 0.0045, 0.0052, 0.016, 0.0022), o, x, y, z)];
}

/** Loop on the pillar that the strap hangs from, below a tall cover. */
export function guide(run: Run, facing: V3): Part[] {
  const [o, , , ] = axes(run, 0), z = normalize(facing);
  const x = normalize(cross([0, 1, 0], z)), y = cross(z, x);
  const outline = roundPolygon([[-0.034, -0.014], [0.034, -0.014], [0.024, 0.036], [-0.024, 0.036]], [0.013, 0.013, 0.02, 0.02], 5);
  const loop = (points: V2[]): V3[] => [...points, points[0]!, points[1]!].map(([a, b]) => [a, b, 0.006]);
  return [
    place(tube('black', loop(outline), 0.0052, 10), o, x, y, z),
    place(bar('black', [-0.021, 0.014, 0.021, 0.112], 0.018, 0.004, 0.03, 0.006), o, x, y, z),
    place(bar('gapSoft', [-0.0035, 0.034, 0.0035, 0.088], 0.0034, 0.0046, 0.002, 0.0004), o, x, y, z),
  ];
}

/** Buckle standing up from the seat: `up` is where its slot points. */
export function buckle(o: V3, up: V3, facing: V3): Part[] {
  const y = normalize(up), x = normalize(cross(y, facing)), z = cross(x, y);
  return [
    place(bar('black', [-0.0165, -0.06, 0.0165, 0], 0.006, 0.0095, 0.019, 0.003), o, x, y, z),
    place(bar('release', [-0.0125, -0.0215, 0.0125, -0.004], 0.003, 0.0108, 0.002, 0.0008), o, x, y, z),
    place(bar('gapSoft', [-0.0125, -0.0032, 0.0125, -0.0012], 0.0008, 0.0099, 0.002, 0.0002), o, x, y, z),
  ];
}
