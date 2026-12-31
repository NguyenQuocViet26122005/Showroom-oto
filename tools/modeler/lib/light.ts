import { cross, normalize, type V3 } from './math.ts';
import type { Field } from './field.ts';
import type { Part } from './mesh.ts';

/** A field sampled once onto a grid, so thousands of rays can read it cheaply. */
export function voxelise(f: Field, min: V3, max: V3, h: number): Field {
  const n = [0, 1, 2].map((a) => Math.ceil((max[a]! - min[a]!) / h) + 2) as V3;
  const [nx, ny, nz] = n;
  const data = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++)
    data[i + nx * (j + ny * k)] = f(min[0] + i * h, min[1] + j * h, min[2] + k * h);
  return (x, y, z) => {
    const u = Math.min(nx - 1.001, Math.max(0, (x - min[0]) / h)), v = Math.min(ny - 1.001, Math.max(0, (y - min[1]) / h)), w = Math.min(nz - 1.001, Math.max(0, (z - min[2]) / h));
    const i = u | 0, j = v | 0, k = w | 0, a = u - i, b = v - j, c = w - k;
    const o = i + nx * (j + ny * k), q = o + nx, r = o + nx * ny, s = r + nx;
    // Written out, as this runs a few hundred million times
    const e = data[o]! + (data[o + 1]! - data[o]!) * a, f = data[q]! + (data[q + 1]! - data[q]!) * a;
    const g = data[r]! + (data[r + 1]! - data[r]!) * a, l = data[s]! + (data[s + 1]! - data[s]!) * a;
    const near = e + (f - e) * b;
    return near + (g + (l - g) * b - near) * c;
  };
}

const RAYS = 64;
/** Cosine-weighted directions on a Fibonacci spiral. */
const directions = Array.from({ length: RAYS }, (_, i): V3 => {
  const r = Math.sqrt((i + 0.5) / RAYS), a = i * 2.399963;
  return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - r * r)];
});

const REACH = 0.021, CELL = REACH / 2;

interface Spot { p: V3; m: V3; count: number; light: number }

/** Points spread evenly over a part, however densely it is meshed, and each vertex's blend of the ones around it. */
function samples({ pos, nor }: Part) {
  const n = pos.length / 3, cells = new Map<number, { at: V3; spots: Map<number, Spot>; vertices: number[] }>();
  const id = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = pos.subarray(i * 3) as unknown as V3, [a, b, c] = nor.subarray(i * 3) as unknown as V3;
    const at: V3 = [Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL)], key = id(...at);
    let home = cells.get(key);
    if (!home) cells.set(key, (home = { at, spots: new Map(), vertices: [] }));
    // Faces that look different ways are kept apart
    const side = (Math.round(a * 1.4) + 1) * 9 + (Math.round(b * 1.4) + 1) * 3 + Math.round(c * 1.4) + 1;
    let spot = home.spots.get(side);
    if (!spot) home.spots.set(side, (spot = { p: [0, 0, 0], m: [0, 0, 0], count: 0, light: 0 }));
    spot.p[0] += x; spot.p[1] += y; spot.p[2] += z; spot.m[0] += a; spot.m[1] += b; spot.m[2] += c;
    spot.count++;
    home.vertices.push(i);
  }
  const spots = [...cells.values()].flatMap((cell) => [...cell.spots.values()]);
  for (const spot of spots) { spot.p = spot.p.map((c) => c / spot.count) as V3; spot.m = normalize(spot.m); }
  const spread = () => {
    const ao = new Float32Array(n);
    let near = new Float64Array(7 * 512);
    for (const { at: [cx, cy, cz], vertices } of cells.values()) {
      let end = 0;
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
        const cell = cells.get(id(cx + i, cy + j, cz + k));
        if (!cell) continue;
        for (const { p, m, light } of cell.spots.values()) {
          if (end + 7 > near.length) { const more = new Float64Array(near.length * 2); more.set(near); near = more; }
          near[end] = p[0]; near[end + 1] = p[1]; near[end + 2] = p[2]; near[end + 3] = m[0]; near[end + 4] = m[1]; near[end + 5] = m[2]; near[end + 6] = light;
          end += 7;
        }
      }
      for (const v of vertices) {
        const x = pos[v * 3]!, y = pos[v * 3 + 1]!, z = pos[v * 3 + 2]!, a = nor[v * 3]!, b = nor[v * 3 + 1]!, c = nor[v * 3 + 2]!;
        let sum = 0, total = 0;
        for (let q = 0; q < end; q += 7) {
          const dx = near[q]! - x, dy = near[q + 1]! - y, dz = near[q + 2]! - z, fall = 1 - (dx * dx + dy * dy + dz * dz) / (REACH * REACH);
          if (fall <= 0) continue;
          const facing = Math.max(0.001, near[q + 3]! * a + near[q + 4]! * b + near[q + 5]! * c), w = fall * fall * facing * facing * facing;
          sum += w * near[q + 6]!; total += w;
        }
        ao[v] = sum / total;
      }
    }
    return ao;
  };
  return { spots, spread };
}

/**
 * Bakes daylight per vertex. Rays that leave through an opening bring in light from
 * that direction; rays that hit something bring back a little bounce.
 */
export function illuminate(part: Part, solid: Field, opening: (p: V3, d: V3) => number): Part {
  const { spots, spread } = samples(part);
  for (const spot of spots) {
    const { p: [x, y, z], m } = spot;
    const t = normalize(cross(Math.abs(m[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], m)), b = cross(m, t);
    let sum = 0;
    for (const [u, v, w] of directions) {
      const d: V3 = [t[0] * u + b[0] * v + m[0] * w, t[1] * u + b[1] * v + m[1] * w, t[2] * u + b[2] * v + m[2] * w];
      let s = 0.018, light = 0;
      for (let step = 0; step < 26; step++) {
        const p: V3 = [x + m[0] * 0.012 + d[0] * s, y + m[1] * 0.012 + d[1] * s, z + m[2] * 0.012 + d[2] * s];
        const gap = solid(p[0], p[1], p[2]);
        if (gap < 0.006) { light = opening(p, d) || 0.1 * Math.min(1, s / 0.35); break; }
        s += Math.max(gap, 0.012);
      }
      sum += light;
    }
    spot.light = Math.min(1, sum / RAYS);
  }
  return { ...part, ao: spread() };
}
