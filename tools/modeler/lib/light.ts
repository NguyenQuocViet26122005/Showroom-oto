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
    const o = i + nx * (j + ny * k), sy = nx, sz = nx * ny;
    const row = (q: number) => data[q]! + (data[q + 1]! - data[q]!) * a;
    const p0 = row(o) + (row(o + sy) - row(o)) * b, p1 = row(o + sz) + (row(o + sz + sy) - row(o + sz)) * b;
    return p0 + (p1 - p0) * c;
  };
}

const RAYS = 40;
/** Cosine-weighted directions on a Fibonacci spiral. */
const directions = Array.from({ length: RAYS }, (_, i): V3 => {
  const r = Math.sqrt((i + 0.5) / RAYS), a = i * 2.399963;
  return [Math.cos(a) * r, Math.sin(a) * r, Math.sqrt(1 - r * r)];
});

/**
 * Bakes daylight per vertex. Rays that leave through an opening bring in light from
 * that direction; rays that hit something bring back a little bounce.
 */
export function illuminate(part: Part, solid: Field, opening: (p: V3, d: V3) => number): Part {
  const n = part.pos.length / 3;
  const ao = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const m: V3 = [part.nor[i * 3]!, part.nor[i * 3 + 1]!, part.nor[i * 3 + 2]!];
    const t = normalize(cross(Math.abs(m[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], m)), b = cross(m, t);
    let sum = 0;
    for (const [u, v, w] of directions) {
      const d: V3 = [t[0] * u + b[0] * v + m[0] * w, t[1] * u + b[1] * v + m[1] * w, t[2] * u + b[2] * v + m[2] * w];
      let s = 0.018, light = 0;
      for (let step = 0; step < 26; step++) {
        const p: V3 = [part.pos[i * 3]! + m[0] * 0.012 + d[0] * s, part.pos[i * 3 + 1]! + m[1] * 0.012 + d[1] * s, part.pos[i * 3 + 2]! + m[2] * 0.012 + d[2] * s];
        const gap = solid(p[0], p[1], p[2]);
        if (gap < 0.006) { light = opening(p, d) || 0.1 * Math.min(1, s / 0.35); break; }
        s += Math.max(gap, 0.012);
      }
      sum += light;
    }
    ao[i] = Math.min(1, sum / RAYS);
  }
  return { ...part, ao };
}
