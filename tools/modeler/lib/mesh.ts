import { normalAt, settle, type Field } from './field.ts';
import type { V3 } from './math.ts';

export interface Mesh { pos: number[]; idx: number[] }

/** Final, renderable geometry for one material. */
export interface Part {
  material: string;
  pos: Float32Array<ArrayBuffer>;
  nor: Float32Array<ArrayBuffer>;
  uv?: Float32Array<ArrayBuffer>;
  /** Baked ambient occlusion, 0 (hidden) to 1 (open). */
  ao?: Float32Array<ArrayBuffer>;
  idx: Uint32Array<ArrayBuffer>;
}

export const vertex = (m: Mesh, i: number): V3 => [m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!];

/** Cuts triangles exactly along d = 0, so each side can take its own material. */
export function split(mesh: Mesh, d: Field, surface: Field): Mesh {
  const count = mesh.pos.length / 3;
  const value = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    const v = d(mesh.pos[i * 3]!, mesh.pos[i * 3 + 1]!, mesh.pos[i * 3 + 2]!);
    value[i] = Math.abs(v) < 2e-4 ? 0 : v;
  }
  const pos = mesh.pos.slice();
  const idx: number[] = [];
  const cache = new Map<number, number>();
  const cutEdge = (a: number, b: number) => {
    const key = a < b ? a * 4194304 + b : b * 4194304 + a;
    const known = cache.get(key);
    if (known !== undefined) return known;
    const p = vertex(mesh, a), q = vertex(mesh, b);
    let lo = 0, hi = 1;
    const sign = value[a]! < 0;
    for (let i = 0; i < 12; i++) {
      const t = (lo + hi) / 2;
      if (d(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t) < 0 === sign) lo = t;
      else hi = t;
    }
    const t = (lo + hi) / 2;
    const r = settle(surface, [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t], 3, 0.004);
    const id = pos.length / 3;
    pos.push(...r);
    cache.set(key, id);
    return id;
  };
  for (let t = 0; t < mesh.idx.length; t += 3) {
    let [a, b, c] = [mesh.idx[t]!, mesh.idx[t + 1]!, mesh.idx[t + 2]!];
    const s = [a, b, c].map((i) => Math.sign(value[i]!));
    if (!(s.includes(1) && s.includes(-1))) { idx.push(a, b, c); continue; }
    const zero = s.indexOf(0);
    if (zero >= 0) {
      if (zero === 1) [a, b, c] = [b, c, a];
      else if (zero === 2) [a, b, c] = [c, a, b];
      const m = cutEdge(b, c);
      idx.push(a, b, m, a, m, c);
      continue;
    }
    if (s[1] !== s[0] && s[1] !== s[2]) [a, b, c] = [b, c, a];
    else if (s[2] !== s[0] && s[2] !== s[1]) [a, b, c] = [c, a, b];
    const m = cutEdge(a, b), n = cutEdge(a, c);
    idx.push(a, m, n, m, b, c, m, c, n);
  }
  return { pos, idx };
}

/** Conforming subdivision until edges near `size(x,y,z)` are short enough. */
export function refine(mesh: Mesh, size: Field, surface: Field, passes = 3): Mesh {
  let current = mesh;
  for (let pass = 0; pass < passes; pass++) {
    const pos = current.pos.slice();
    const idx: number[] = [];
    const cache = new Map<number, number>();
    const source = current;
    const mid = (a: number, b: number) => {
      const key = a < b ? a * 4194304 + b : b * 4194304 + a;
      const known = cache.get(key);
      if (known !== undefined) return known;
      const p = vertex(source, a), q = vertex(source, b);
      const m: V3 = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
      const long = Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) > size(m[0], m[1], m[2]);
      const id = long ? pos.length / 3 : -1;
      if (long) pos.push(...settle(surface, m, 3, 0.004));
      cache.set(key, id);
      return id;
    };
    for (let t = 0; t < source.idx.length; t += 3) {
      const [a, b, c] = [source.idx[t]!, source.idx[t + 1]!, source.idx[t + 2]!];
      const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      const n = +(ab >= 0) + +(bc >= 0) + +(ca >= 0);
      if (n === 0) idx.push(a, b, c);
      else if (n === 3) idx.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
      else if (n === 1) {
        if (ab >= 0) idx.push(a, ab, c, ab, b, c);
        else if (bc >= 0) idx.push(a, b, bc, a, bc, c);
        else idx.push(a, b, ca, ca, b, c);
      } else if (ab < 0) idx.push(c, ca, bc, ca, a, b, ca, b, bc);
      else if (bc < 0) idx.push(a, ab, ca, ab, b, c, ab, c, ca);
      else idx.push(b, bc, ab, bc, c, a, bc, a, ab);
    }
    const grew = pos.length !== source.pos.length;
    current = { pos, idx };
    if (!grew) break;
  }
  return current;
}

/** Splits one mesh into a compact mesh per label. */
export function groupBy(mesh: Mesh, label: (x: number, y: number, z: number) => string): Map<string, Mesh> {
  const groups = new Map<string, { mesh: Mesh; map: Map<number, number> }>();
  for (let t = 0; t < mesh.idx.length; t += 3) {
    const tri = [mesh.idx[t]!, mesh.idx[t + 1]!, mesh.idx[t + 2]!];
    const [p, q, r] = tri.map((i) => vertex(mesh, i)) as [V3, V3, V3];
    const name = label((p[0] + q[0] + r[0]) / 3, (p[1] + q[1] + r[1]) / 3, (p[2] + q[2] + r[2]) / 3);
    let g = groups.get(name);
    if (!g) groups.set(name, (g = { mesh: { pos: [], idx: [] }, map: new Map() }));
    for (const i of tri) {
      let id = g.map.get(i);
      if (id === undefined) {
        id = g.mesh.pos.length / 3;
        g.map.set(i, id);
        g.mesh.pos.push(...vertex(mesh, i));
      }
      g.mesh.idx.push(id);
    }
  }
  return new Map([...groups].map(([k, v]) => [k, v.mesh]));
}

/** Normals come from the field itself, so shading stays smooth at any density. */
export function finish(material: string, mesh: Mesh, surface: Field, offset = 0, flip = false): Part {
  const n = mesh.pos.length / 3;
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const p = vertex(mesh, i);
    const m = normalAt(surface, p);
    for (let a = 0; a < 3; a++) {
      pos[i * 3 + a] = p[a]! + m[a]! * offset;
      nor[i * 3 + a] = flip ? -m[a]! : m[a]!;
    }
  }
  const idx = new Uint32Array(mesh.idx);
  if (flip) for (let t = 0; t < idx.length; t += 3) [idx[t + 1], idx[t + 2]] = [idx[t + 2]!, idx[t + 1]!];
  return { material, pos, nor, idx };
}

export function merge(parts: Part[]): Part[] {
  const byMaterial = Map.groupBy(parts, (p) => p.material);
  return [...byMaterial].map(([material, list]) => {
    const verts = list.reduce((s, p) => s + p.pos.length, 0);
    const pos = new Float32Array(verts), nor = new Float32Array(verts);
    const withUv = list.some((p) => p.uv);
    const uv = withUv ? new Float32Array((verts / 3) * 2) : undefined;
    const ao = list.some((p) => p.ao) ? new Float32Array(verts / 3).fill(1) : undefined;
    const idx = new Uint32Array(list.reduce((s, p) => s + p.idx.length, 0));
    let v = 0, i = 0;
    for (const p of list) {
      pos.set(p.pos, v); nor.set(p.nor, v);
      if (uv && p.uv) uv.set(p.uv, (v / 3) * 2);
      if (ao && p.ao) ao.set(p.ao, v / 3);
      for (let k = 0; k < p.idx.length; k++) idx[i + k] = p.idx[k]! + v / 3;
      v += p.pos.length; i += p.idx.length;
    }
    return { material, pos, nor, idx, ...(uv && { uv }), ...(ao && { ao }) };
  });
}

/** Bakes how much of the studio each vertex can see, from the field plus the floor. */
export function occlude(part: Part, scene: Field, reaches = [0.03, 0.09, 0.24, 0.55], strength = 0.95): Part {
  const n = part.pos.length / 3;
  const ao = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = vertex(part as unknown as Mesh, i);
    const m: V3 = [part.nor[i * 3]!, part.nor[i * 3 + 1]!, part.nor[i * 3 + 2]!];
    let hidden = 0, weight = 0.5;
    for (const r of reaches) {
      hidden += weight * Math.max(0, 1 - Math.max(0, scene(p[0] + m[0] * r, p[1] + m[1] * r, p[2] + m[2] * r)) / r);
      weight *= 0.78;
    }
    ao[i] = Math.max(1 - strength, 1 - hidden * strength);
  }
  return { ...part, ao };
}

export const triangles = (parts: Part[]) => parts.reduce((s, p) => s + p.idx.length / 3, 0);
