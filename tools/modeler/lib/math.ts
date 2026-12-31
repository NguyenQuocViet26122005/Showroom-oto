export type V2 = [number, number];
export type V3 = [number, number, number];

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (lo: number, hi: number, v: number) => {
  const t = clamp((v - lo) / (hi - lo), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Cubic smooth maximum: C2 continuous, so reflections flow across the blend. */
export function smax(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * h * k) / 6;
}
export const smin = (a: number, b: number, k: number) => -smax(-a, -b, k);

export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export function normalize(a: V3): V3 {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}

function piecewise(knots: V2[], t: number) {
  let i = 0;
  while (i < knots.length - 2 && t > knots[i + 1]![0]) i++;
  const [x0, y0] = knots[i]!;
  const [x1, y1] = knots[i + 1]!;
  return y0 + ((y1 - y0) * (t - x0)) / (x1 - x0);
}

type Curve = ((t: number) => number) & { slope: (t: number) => number };

function lookup(table: Float64Array, lo: number, step: number): (t: number) => number {
  const last = table.length - 3.001, inverse = 1 / step;
  return (t) => {
    let u = (t - lo) * inverse;
    u = u < 1 ? 1 : u > last ? last : u;
    const i = u | 0, f = u - i;
    const a = table[i - 1]!, b = table[i]!, c = table[i + 1]!, d = table[i + 2]!;
    return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  };
}

/**
 * A measured polyline smoothed by a Gaussian of width `sigma`. The result is
 * infinitely smooth and never overshoots its knots, which is what body panels need.
 */
export function curve(knots: V2[], sigma: number): Curve {
  const lo = knots[0]![0] - 5 * sigma, hi = knots[knots.length - 1]![0] + 5 * sigma;
  const step = sigma / 5, n = Math.ceil((hi - lo) / step) + 1, reach = 20;
  const weights = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-0.5 * ((i - reach) / 5) ** 2));
  const total = weights.reduce((a, b) => a + b, 0);
  const table = new Float64Array(n), slopes = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let j = -reach; j <= reach; j++) sum += weights[j + reach]! * piecewise(knots, lo + (i + j) * step);
    table[i] = sum / total;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
    slopes[i] = (table[b]! - table[a]!) / ((b - a) * step);
  }
  return Object.assign(lookup(table, lo, step), { slope: lookup(slopes, lo, step) });
}
