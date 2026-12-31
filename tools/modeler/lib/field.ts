import { normalize, type V3 } from './math.ts';
import type { Mesh } from './mesh.ts';

/** Signed distance (approximate): negative inside the solid. */
export type Field = (x: number, y: number, z: number) => number;

const E = 6e-4;
export function gradient(f: Field, x: number, y: number, z: number, e = E): V3 {
  return [
    (f(x + e, y, z) - f(x - e, y, z)) / (2 * e),
    (f(x, y + e, z) - f(x, y - e, z)) / (2 * e),
    (f(x, y, z + e) - f(x, y, z - e)) / (2 * e),
  ];
}
export const normalAt = (f: Field, p: V3, e = 1.5e-3): V3 => normalize(gradient(f, p[0], p[1], p[2], e));

/** Newton steps onto the zero surface. */
export function settle(f: Field, p: V3, steps = 5, limit = 0.02): V3 {
  let [x, y, z] = p;
  for (let i = 0; i < steps; i++) {
    const v = f(x, y, z);
    if (Math.abs(v) < 4e-6) break;
    const e = 4e-4;
    const g: V3 = [(f(x + e, y, z) - v) / e, (f(x, y + e, z) - v) / e, (f(x, y, z + e) - v) / e];
    const g2 = g[0] * g[0] + g[1] * g[1] + g[2] * g[2] || 1;
    const s = Math.max(-limit, Math.min(limit, v / Math.sqrt(g2))) / Math.sqrt(g2);
    x -= g[0] * s; y -= g[1] * s; z -= g[2] * s;
  }
  return [x, y, z];
}

/** Sphere-traces from `o` along `d` to the first surface hit. */
export function cast(f: Field, o: V3, d: V3, reach = 6): V3 | null {
  let t = 0;
  for (let i = 0; i < 600 && t < reach; i++) {
    const v = f(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
    if (v < 4e-5) return [o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t];
    t += Math.max(v * 0.72, 3e-5);
  }
  return null;
}

/** Naive surface nets on a sparse grid, then every vertex is settled onto the field. */
export function polygonise(f: Field, min: V3, max: V3, h: number): Mesh {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1;
  const ny = Math.ceil((max[1] - min[1]) / h) + 1;
  const nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const sy = nx, sz = nx * ny;
  const values = new Float32Array(nx * ny * nz);
  const B = 6;
  const skip = h * B * 0.87 * 1.7;
  for (let bz = 0; bz < nz; bz += B)
    for (let by = 0; by < ny; by += B)
      for (let bx = 0; bx < nx; bx += B) {
        const c = f(min[0] + (bx + (B - 1) / 2) * h, min[1] + (by + (B - 1) / 2) * h, min[2] + (bz + (B - 1) / 2) * h);
        const far = Math.abs(c) > skip;
        for (let k = bz; k < Math.min(nz, bz + B); k++)
          for (let j = by; j < Math.min(ny, by + B); j++)
            for (let i = bx; i < Math.min(nx, bx + B); i++)
              values[i + j * sy + k * sz] = far ? c : f(min[0] + i * h, min[1] + j * h, min[2] + k * h);
      }

  const cell = new Int32Array(values.length).fill(-1);
  const pos: number[] = [];
  const idx: number[] = [];
  const corner = [0, 1, sy, sy + 1, sz, sz + 1, sz + sy, sz + sy + 1];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const o = i + j * sy + k * sz;
        let mask = 0;
        for (let c = 0; c < 8; c++) if (values[o + corner[c]!]! < 0) mask |= 1 << c;
        if (mask === 0 || mask === 255) continue;
        let x = 0, y = 0, z = 0, n = 0;
        for (const [a, b] of edges) {
          if (((mask >> a) & 1) === ((mask >> b) & 1)) continue;
          const va = values[o + corner[a]!]!, vb = values[o + corner[b]!]!;
          const t = va / (va - vb);
          x += (a & 1) + ((b & 1) - (a & 1)) * t;
          y += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
          z += ((a >> 2) & 1) + (((b >> 2) & 1) - ((a >> 2) & 1)) * t;
          n++;
        }
        cell[o] = pos.length / 3;
        pos.push(...settle(f, [min[0] + (i + x / n) * h, min[1] + (j + y / n) * h, min[2] + (k + z / n) * h], 5, h * 0.6));
      }

  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const D = (p: number, q: number) =>
      (pos[p * 3]! - pos[q * 3]!) ** 2 + (pos[p * 3 + 1]! - pos[q * 3 + 1]!) ** 2 + (pos[p * 3 + 2]! - pos[q * 3 + 2]!) ** 2;
    if (flip) [b, d] = [d, b];
    if (D(a, c) < D(b, d)) idx.push(a, b, c, a, c, d);
    else idx.push(a, b, d, b, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const o = i + j * sy + k * sz;
        const v = values[o]! < 0;
        if (v !== values[o + 1]! < 0) quad(cell[o - sy - sz]!, cell[o - sz]!, cell[o]!, cell[o - sy]!, !v);
        if (v !== values[o + sy]! < 0) quad(cell[o - 1 - sz]!, cell[o - 1]!, cell[o]!, cell[o - sz]!, !v);
        if (v !== values[o + sz]! < 0) quad(cell[o - 1 - sy]!, cell[o - sy]!, cell[o]!, cell[o - 1]!, !v);
      }
  return { pos, idx };
}
