import type { V2 } from './math.ts';

/** Signed distance to a closed polygon; negative inside. */
export function polygonDistance(poly: V2[]): (x: number, y: number) => number {
  // One flat row per edge (start, direction, 1/length²): this runs millions of times per build.
  const n = poly.length, e = new Float64Array(n * 5);
  poly.forEach(([ax, ay], i) => {
    const [bx, by] = poly[(i + n - 1) % n]!, ex = bx - ax, ey = by - ay;
    e.set([ax, ay, ex, ey, 1 / (ex * ex + ey * ey || 1)], i * 5);
  });
  return (x, y) => {
    let best = Infinity;
    let inside = false;
    for (let i = 0; i < e.length; i += 5) {
      const px = x - e[i]!, py = y - e[i + 1]!, ex = e[i + 2]!, ey = e[i + 3]!;
      let t = (px * ex + py * ey) * e[i + 4]!;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - ex * t, dy = py - ey * t, d = dx * dx + dy * dy;
      if (d < best) best = d;
      if (py < 0 !== py - ey < 0 && px < (ex * py) / ey) inside = !inside;
    }
    return inside ? -Math.sqrt(best) : Math.sqrt(best);
  };
}

/** Inside test for a closed polygon, looked up from a fine grid drawn once. */
export function mask(poly: V2[], cell = 0.008): (x: number, y: number) => boolean {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  const x0 = Math.min(...xs), y0 = Math.min(...ys);
  const w = Math.ceil((Math.max(...xs) - x0) / cell) + 1, h = Math.ceil((Math.max(...ys) - y0) / cell) + 1;
  const d = polygonDistance(poly), bits = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) bits[j * w + i] = d(x0 + (i + 0.5) * cell, y0 + (j + 0.5) * cell) < 0 ? 1 : 0;
  return (x, y) => {
    const i = Math.floor((x - x0) / cell), j = Math.floor((y - y0) / cell);
    return i >= 0 && j >= 0 && i < w && j < h && bits[j * w + i] === 1;
  };
}

/** Rounds every corner; `radius` may be one value or one per corner. */
export function roundPolygon(points: V2[], radius: number | number[], segments = 6): V2[] {
  const out: V2[] = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i]!;
    const a = points[(i + n - 1) % n]!;
    const b = points[(i + 1) % n]!;
    const r = typeof radius === 'number' ? radius : radius[i]!;
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]);
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const cut = Math.min(r, la * 0.48, lb * 0.48);
    if (cut < 1e-5) { out.push(p); continue; }
    const s: V2 = [p[0] + ((a[0] - p[0]) / la) * cut, p[1] + ((a[1] - p[1]) / la) * cut];
    const e: V2 = [p[0] + ((b[0] - p[0]) / lb) * cut, p[1] + ((b[1] - p[1]) / lb) * cut];
    for (let k = 0; k <= segments; k++) {
      const t = k / segments, u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * p[0] + t * t * e[0], u * u * s[1] + 2 * u * t * p[1] + t * t * e[1]]);
    }
  }
  return out;
}

/** Catmull-Rom through the points, sampled evenly enough for ribbons and outlines. */
export function spline(points: V2[], perSegment = 8, closed = false): V2[] {
  const n = points.length;
  const at = (i: number): V2 => (closed ? points[(i + n) % n]! : points[Math.min(n - 1, Math.max(0, i))]!);
  const out: V2[] = [];
  const segments = closed ? n : n - 1;
  for (let i = 0; i < segments; i++) {
    const p0 = at(i - 1), p1 = at(i), p2 = at(i + 1), p3 = at(i + 2);
    for (let k = 0; k < perSegment; k++) {
      const t = k / perSegment;
      const c = (a: number, b: number, c2: number, d: number) =>
        b + 0.5 * t * (c2 - a + t * (2 * a - 5 * b + 4 * c2 - d + t * (3 * (b - c2) + d - a)));
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  if (!closed) out.push(points[n - 1]!);
  return out;
}

export function circle(cx: number, cy: number, r: number, n = 48): V2[] {
  return Array.from({ length: n }, (_, i): V2 => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  });
}

export const rect = (x0: number, y0: number, x1: number, y1: number): V2[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const mirrorX = (poly: V2[]): V2[] => poly.map(([x, y]): V2 => [-x, y]);
