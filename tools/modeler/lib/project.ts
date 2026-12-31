import { ShapeUtils, Vector2 } from 'three';
import { cast, normalAt, settle, type Field } from './field.ts';
import { cross, dot, normalize, sub, type V2, type V3 } from './math.ts';
import { refine, type Mesh, type Part } from './mesh.ts';

/** Maps a flat drawing coordinate to a ray that hits the body. */
export type Projector = (u: number, v: number) => { o: V3; d: V3 };
export const fromSide = (sign: 1 | -1): Projector => (x, y) => ({ o: [x, y, sign * 1.4], d: [0, 0, -sign] });
/** From the centreline outwards, for door cards and pillar trims. */
export const fromCabin = (sign: 1 | -1): Projector => (x, y) => ({ o: [x, y, 0], d: [0, 0, sign] });
export const fromFront: Projector = (z, y) => ({ o: [-0.6, y, z], d: [1, 0, 0] });
export const fromRear = (length: number): Projector => (z, y) => ({ o: [length + 0.6, y, z], d: [-1, 0, 0] });
export const fromTop: Projector = (x, z) => ({ o: [x, 2.4, z], d: [0, -1, 0] });

/** Flips shared edges until every triangle in the plane is as plump as its corners allow. */
function relax(mesh: Mesh): Mesh {
  const { pos } = mesh, idx = mesh.idx.slice();
  const turn = (a: number, b: number, c: number) =>
    (pos[b * 3]! - pos[a * 3]!) * (pos[c * 3 + 1]! - pos[a * 3 + 1]!) - (pos[b * 3 + 1]! - pos[a * 3 + 1]!) * (pos[c * 3]! - pos[a * 3]!);
  /** Cotangent of the corner at c, facing the edge ab. */
  const cot = (a: number, b: number, c: number) => {
    const ux = pos[a * 3]! - pos[c * 3]!, uy = pos[a * 3 + 1]! - pos[c * 3 + 1]!, vx = pos[b * 3]! - pos[c * 3]!, vy = pos[b * 3 + 1]! - pos[c * 3 + 1]!;
    return (ux * vx + uy * vy) / Math.max(1e-12, Math.abs(ux * vy - uy * vx));
  };
  for (let t = 0; t < idx.length; t += 3) if (turn(idx[t]!, idx[t + 1]!, idx[t + 2]!) < 0) [idx[t + 1], idx[t + 2]] = [idx[t + 2]!, idx[t + 1]!];
  for (let sweep = 0; sweep < 24; sweep++) {
    const open = new Map<number, number>(), moved = new Uint8Array(idx.length / 3);
    let flips = 0;
    for (let t = 0; t < idx.length; t += 3) for (let k = 0; k < 3; k++) {
      const a = idx[t + k]!, b = idx[t + ((k + 1) % 3)]!, other = open.get(b * 4194304 + a);
      if (other === undefined) { open.set(a * 4194304 + b, t); continue; }
      if (moved[t / 3] || moved[other / 3]) continue;
      const c = idx[t + ((k + 2) % 3)]!, d = [0, 1, 2].map((i) => idx[other + i]!).find((i) => i !== a && i !== b)!;
      if (cot(a, b, c) + cot(a, b, d) > -1e-6 || turn(c, a, d) <= 1e-12 || turn(c, d, b) <= 1e-12) continue;
      idx[t] = c; idx[t + 1] = a; idx[t + 2] = d;
      idx[other] = c; idx[other + 1] = d; idx[other + 2] = b;
      moved[t / 3] = moved[other / 3] = 1;
      flips++;
      break;
    }
    if (!flips) break;
  }
  return { pos, idx };
}

export function triangulate(poly: V2[], size: number): Mesh {
  const faces = ShapeUtils.triangulateShape(poly.map(([x, y]) => new Vector2(x, y)), []);
  let flat: Mesh = relax({ pos: poly.flatMap(([x, y]) => [x, y, 0]), idx: faces.flat() });
  for (let pass = 0; pass < 7; pass++) {
    const finer = refine(flat, () => size, (_x, _y, z) => z, 1);
    if (finer.pos.length === flat.pos.length) break;
    flat = relax(finer);
  }
  return flat;
}

interface PatchOptions { size?: number; lift?: number; uv?: 'plain' | 'mirrored' }

/** Lays a flat outline onto the body as its own thin skin. */
export function patch(surface: Field, material: string, poly: V2[], project: Projector, options: PatchOptions = {}): Part {
  const { size = 0.02, lift = 0.0012, uv } = options;
  const flat = triangulate(poly, size);
  const n = flat.pos.length / 3;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uvs = new Float32Array(n * 2);
  const ok = new Uint8Array(n);
  const us = poly.map((p) => p[0]), vs = poly.map((p) => p[1]);
  const [u0, u1, v0, v1] = [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs)];
  for (let i = 0; i < n; i++) {
    const u = flat.pos[i * 3]!, v = flat.pos[i * 3 + 1]!;
    const ray = project(u, v);
    const hit = cast(surface, ray.o, ray.d);
    if (!hit) continue;
    ok[i] = 1;
    const m = normalAt(surface, hit);
    for (let a = 0; a < 3; a++) { pos[i * 3 + a] = hit[a]! + m[a]! * lift; nor[i * 3 + a] = m[a]!; }
    uvs[i * 2] = uv === 'mirrored' ? (u1 - u) / (u1 - u0) : (u - u0) / (u1 - u0);
    uvs[i * 2 + 1] = (v - v0) / (v1 - v0);
  }
  const idx: number[] = [];
  const at = (arr: Float32Array, i: number): V3 => [arr[i * 3]!, arr[i * 3 + 1]!, arr[i * 3 + 2]!];
  for (let t = 0; t < flat.idx.length; t += 3) {
    const [a, b, c] = [flat.idx[t]!, flat.idx[t + 1]!, flat.idx[t + 2]!];
    if (!ok[a] || !ok[b] || !ok[c]) continue;
    const face = cross(sub(at(pos, b), at(pos, a)), sub(at(pos, c), at(pos, a)));
    if (dot(face, at(nor, a)) >= 0) idx.push(a, b, c);
    else idx.push(a, c, b);
  }
  return { material, pos, nor, idx: new Uint32Array(idx), ...(uv ? { uv: uvs } : {}) };
}

function resample(line: V2[], step: number, closed: boolean): V2[] {
  const pts = closed ? [...line, line[0]!] : line;
  const out: V2[] = [];
  let carry = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i]!, [bx, by] = pts[i + 1]!;
    const len = Math.hypot(bx - ax, by - ay);
    let s = carry;
    for (; s < len; s += step) out.push([ax + ((bx - ax) * s) / len, ay + ((by - ay) * s) / len]);
    carry = s - len;
  }
  if (!closed) out.push(pts[pts.length - 1]!);
  return out;
}

/** `taper` lets an open strip run out to nothing over this distance at both ends. */
interface RibbonOptions { lift?: number; step?: number; closed?: boolean; taper?: number }

/** A strip of constant width that follows a line drawn on the body: shut lines, trims, badges. */
export function ribbon(surface: Field, material: string, line: V2[], width: number, project: Projector, options: RibbonOptions = {}): Part {
  const { lift = 0.0009, step = 0.01, closed = false, taper = 0 } = options;
  const hits = resample(line, step, closed)
    .map(([u, v]) => { const r = project(u, v); return cast(surface, r.o, r.d); })
    .filter((p): p is V3 => p !== null);
  const n = hits.length;
  const pos = new Float32Array(n * 6), nor = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    const before = hits[closed ? (i + n - 1) % n : Math.max(0, i - 1)]!;
    const after = hits[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]!;
    const m = normalAt(surface, hits[i]!);
    const across = normalize(cross(m, normalize(sub(after, before))));
    const ends = taper && !closed ? Math.min(1, (Math.min(i, n - 1 - i) * step) / taper) : 1;
    for (const s of [0, 1]) {
      const k = (s ? 0.5 : -0.5) * width * (0.12 + 0.88 * ends);
      const p = settle(surface, [hits[i]![0] + across[0] * k, hits[i]![1] + across[1] * k, hits[i]![2] + across[2] * k], 3, 0.004);
      const pn = normalAt(surface, p);
      for (let a = 0; a < 3; a++) { pos[(i * 2 + s) * 3 + a] = p[a]! + pn[a]! * lift; nor[(i * 2 + s) * 3 + a] = pn[a]!; }
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = i * 2, b = a + 1, c = ((i + 1) % n) * 2, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  return { material, pos, nor, idx: new Uint32Array(idx) };
}

/** The 3D points a drawn line lands on, lifted off the surface. */
export function trace(surface: Field, line: V2[], project: Projector, lift = 0, step = 0.012, closed = false): V3[] {
  return resample(line, step, closed).flatMap(([u, v]) => {
    const r = project(u, v), hit = cast(surface, r.o, r.d);
    if (!hit) return [];
    const m = normalAt(surface, hit);
    return [[hit[0] + m[0] * lift, hit[1] + m[1] * lift, hit[2] + m[2] * lift] as V3];
  });
}

/** Thread: short raised stitches along a path. */
export function stitches(material: string, path: V3[], length = 0.0052, gap = 0.0021, radius = 0.00058): Part[] {
  const out: Part[] = [];
  let from = path[0]!, carry = 0;
  for (let i = 1; i < path.length; i++) {
    const to = path[i]!, l = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
    if (l < 1e-6) continue;
    const on = (s: number): V3 => [from[0] + ((to[0] - from[0]) * s) / l, from[1] + ((to[1] - from[1]) * s) / l, from[2] + ((to[2] - from[2]) * s) / l];
    let s = carry;
    for (; s + length < l; s += length + gap) out.push(tube(material, [on(s), on(s + length * 0.5), on(s + length)], (t) => radius * (t === 0.5 ? 1.2 : 0.6), 4));
    carry = Math.max(0, s - l);
    from = to;
  }
  return out;
}

/** A tube with rounded ends, for piping and rods that stop in the open. */
export function rod(material: string, path: V3[], radius: number, sides = 8): Part {
  const beyond = (a: V3, b: V3, by: number): V3 => { const d = normalize(sub(a, b)); return [a[0] + d[0] * by, a[1] + d[1] * by, a[2] + d[2] * by]; };
  const [a, b, y, z] = [path[0]!, path[1]!, path.at(-2)!, path.at(-1)!];
  const caps = [0.98, 0.7] as const, n = path.length + 4;
  return tube(material, [beyond(a, b, radius * caps[0]), beyond(a, b, radius * caps[1]), ...path, beyond(z, y, radius * caps[1]), beyond(z, y, radius * caps[0])],
    (t) => { const i = Math.round(t * (n - 1)), k = Math.min(i, n - 1 - i); return radius * (k === 0 ? 0.15 : k === 1 ? 0.71 : 1); }, sides);
}

/** A round bar swept along a 3D path. */
export function tube(material: string, path: V3[], radius: number | ((t: number) => number), sides = 12): Part {
  const n = path.length;
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  let up: V3 = [0, 1, 0];
  for (let i = 0; i < n; i++) {
    const t = normalize(sub(path[Math.min(n - 1, i + 1)]!, path[Math.max(0, i - 1)]!));
    if (Math.abs(dot(t, up)) > 0.95) up = [0, 0, 1];
    const b = normalize(cross(t, up));
    const m = cross(b, t);
    const r = typeof radius === 'number' ? radius : radius(i / (n - 1));
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const v: V3 = [m[0] * c + b[0] * s, m[1] * c + b[1] * s, m[2] * c + b[2] * s];
      nor.push(...v);
      pos.push(path[i]![0] + v[0] * r, path[i]![1] + v[1] * r, path[i]![2] + v[2] * r);
      if (i < n - 1) {
        const p = i * sides + k, q = i * sides + ((k + 1) % sides);
        idx.push(p, q, p + sides, q, q + sides, p + sides);
      }
    }
  }
  const part: Part = { material, pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx) };
  const f = part.idx, P = (i: number): V3 => [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
  if (dot(cross(sub(P(f[1]!), P(f[0]!)), sub(P(f[2]!), P(f[0]!))), [nor[f[0]! * 3]!, nor[f[0]! * 3 + 1]!, nor[f[0]! * 3 + 2]!]) < 0)
    for (let t = 0; t < f.length; t += 3) [f[t + 1], f[t + 2]] = [f[t + 2]!, f[t + 1]!];
  return part;
}
