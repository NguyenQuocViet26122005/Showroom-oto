import { BufferAttribute, BufferGeometry } from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { finish, type Mesh, type Part } from './mesh.ts';
import { polygonise, type Field } from './field.ts';
import { triangulate } from './project.ts';
import type { V2, V3 } from './math.ts';

/** Turns a loose mesh into a part with hard edges above `angle` degrees. */
export function crease(material: string, mesh: Mesh, angle = 32): Part {
  let g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(mesh.pos), 3));
  g.setIndex(mesh.idx);
  g = mergeVertices(toCreasedNormals(g, (angle * Math.PI) / 180), 1e-5);
  return {
    material,
    pos: new Float32Array(g.getAttribute('position').array),
    nor: new Float32Array(g.getAttribute('normal').array),
    idx: new Uint32Array(g.getIndex()!.array),
  };
}

/** A level sheet facing up, in tiles small enough to carry baked light. */
export function level(material: string, y: number, [x0, z0]: V2, [x1, z1]: V2, tile: number): Part {
  const nx = Math.ceil((x1 - x0) / tile), nz = Math.ceil((z1 - z0) / tile);
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let i = 0; i <= nx; i++) for (let k = 0; k <= nz; k++) {
    pos.push(x0 + ((x1 - x0) * i) / nx, y, z0 + ((z1 - z0) * k) / nz);
    nor.push(0, 1, 0);
    if (i < nx && k < nz) {
      const a = i * (nz + 1) + k, b = a + nz + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  return { material, pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx) };
}

/** Revolves an (axial, radius) profile around the z axis. Faces point left of the profile's direction. */
export function lathe(material: string, profile: V2[], segments = 72, angle = 32): Part {
  const pos: number[] = [], idx: number[] = [];
  const m = profile.length;
  for (let s = 0; s < segments; s++) {
    const a = (s / segments) * Math.PI * 2;
    for (const [z, r] of profile) pos.push(Math.cos(a) * r, Math.sin(a) * r, z);
    for (let i = 0; i < m - 1; i++) {
      const p = s * m + i, q = ((s + 1) % segments) * m + i;
      idx.push(p, p + 1, q, q, p + 1, q + 1);
    }
  }
  return crease(material, { pos, idx }, angle);
}

/** A plate cut to `outline` in the xy plane, dished by `face(r)`, with a chamfered rim. */
export function plate(material: string, outline: V2[], face: (r: number, x: number, y: number) => number, depth: number, chamfer = 0.0025): Part {
  const n = outline.length;
  const area = outline.reduce((s, [x, y], i) => { const [u, v] = outline[(i + 1) % n]!; return s + x * v - u * y; }, 0);
  const loop = area > 0 ? outline : [...outline].reverse();
  const inset = loop.map(([x, y], i): V2 => {
    const [ax, ay] = loop[(i + n - 1) % n]!, [bx, by] = loop[(i + 1) % n]!;
    const tx = bx - ax, ty = by - ay, l = Math.hypot(tx, ty) || 1;
    return [x - (ty / l) * chamfer, y + (tx / l) * chamfer];
  });
  const flat = triangulate(inset, 0.03);
  const pos: number[] = [], idx: number[] = [...flat.idx];
  for (let i = 0; i < flat.pos.length; i += 3) {
    const x = flat.pos[i]!, y = flat.pos[i + 1]!;
    pos.push(x, y, face(Math.hypot(x, y), x, y));
  }
  const ring = (points: V2[], drop: number) => {
    const start = pos.length / 3;
    for (const [x, y] of points) pos.push(x, y, face(Math.hypot(x, y), x, y) - drop);
    return start;
  };
  const a = ring(inset, 0), b = ring(loop, chamfer), c = ring(loop, depth);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    for (const [u, v] of [[a, b], [b, c]] as const) idx.push(u + i, v + i, u + j, v + i, v + j, u + j);
  }
  return crease(material, { pos, idx }, 24);
}

/** Meshes a standalone distance field (mirrors, seats, dashboard...). */
export const blob = (material: string, f: Field, min: V3, max: V3, h: number): Part => finish(material, polygonise(f, min, max, h), f);

/** Rounded box distance, with optional Euler-free yaw handled by the caller. */
export const box = (x: number, y: number, z: number, hx: number, hy: number, hz: number, r: number) => {
  const qx = Math.abs(x) - hx + r, qy = Math.abs(y) - hy + r, qz = Math.abs(z) - hz + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
};

export function transform(part: Part, map: (p: V3) => V3, turn: (n: V3) => V3 = map): Part {
  const pos = part.pos.slice(), nor = part.nor.slice(), idx = part.idx.slice();
  const e = [map([1, 0, 0]), map([0, 1, 0]), map([0, 0, 1])] as const;
  const o = map([0, 0, 0]);
  const c = e.map((v) => [v[0] - o[0], v[1] - o[1], v[2] - o[2]]) as [V3, V3, V3];
  const det = c[0][0] * (c[1][1] * c[2][2] - c[1][2] * c[2][1]) - c[0][1] * (c[1][0] * c[2][2] - c[1][2] * c[2][0]) + c[0][2] * (c[1][0] * c[2][1] - c[1][1] * c[2][0]);
  for (let i = 0; i < pos.length; i += 3) {
    pos.set(map([pos[i]!, pos[i + 1]!, pos[i + 2]!]), i);
    nor.set(turn([nor[i]!, nor[i + 1]!, nor[i + 2]!]), i);
  }
  if (det < 0) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2]!, idx[t + 1]!];
  return { ...part, pos, nor, idx };
}
