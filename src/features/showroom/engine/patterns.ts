// Pictures worked out pixel by pixel. No imports: patterns.worker.ts does this beside the page.

/** Pixels in RGBA, as a texture takes them. */
export interface Pattern { data: Uint8Array<ArrayBuffer>; width: number; height: number }

/** Small seeded generator, so the leather looks the same on every visit. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A repeating greyscale height map: 0 is a pore, 1 is the surface. */
function heightMap(size: number, height: (x: number, y: number) => number): Pattern {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = Math.round(Math.min(1, Math.max(0, height(x / size, y / size))) * 255), i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v;
    data[i + 3] = 255;
  }
  return { data, width: size, height: size };
}

/** Pebbled leather: the creases between irregular cells. */
function leather() {
  const n = 26, rand = random(7);
  const seeds = Array.from({ length: n * n }, () => [rand(), rand(), rand()] as const);
  return heightMap(384, (u, v) => {
    const x = u * n, y = v * n, cx = Math.floor(x), cy = Math.floor(y);
    let near = 9, next = 9, tone = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const s = seeds[((cy + j + n) % n) * n + ((cx + i + n) % n)]!;
      const d = Math.hypot(cx + i + s[0] - x, cy + j + s[1] - y);
      if (d < near) { next = near; near = d; tone = s[2]; } else if (d < next) next = d;
    }
    return Math.min(1, (next - near) * 3.2) * 0.75 + 0.18 + tone * 0.07;
  });
}

/** Rows of punched holes, every other row shifted by half a step. */
function perforation() {
  const n = 8;
  return heightMap(256, (u, v) => {
    const row = Math.floor(v * n), x = (u * n + (row % 2) * 0.5) % 1;
    const d = Math.hypot(x - 0.5, (v * n) % 1 - 0.5);
    return Math.min(1, Math.max(0, (d - 0.15) * 9));
  });
}

/** Open-pored ash: long fibres along x, in bands of lighter and darker growth. */
function wood() {
  const size = 512, rand = random(21), rows = new Float32Array(size), fibres = new Float32Array(size * size).fill(1);
  const waves = Array.from({ length: 14 }, (_, i) => ({ f: 1 + Math.round(rand() * (4 + i * 5)), p: rand() * 6.283, a: 1 / (1 + i * 0.35) }));
  for (let y = 0; y < size; y++) rows[y] = waves.reduce((s, w) => s + w.a * Math.sin((y / size) * 6.283 * w.f + w.p), 0) * 0.055;
  for (let k = 0; k < 5200; k++) {
    const y = Math.floor(rand() * size), x0 = Math.floor(rand() * size), long = 30 + rand() * 190, depth = 0.12 + rand() * 0.42;
    for (let i = 0; i < long; i++) {
      const o = y * size + ((x0 + i) % size), fade = Math.sin((i / long) * Math.PI);
      fibres[o] = Math.min(fibres[o]!, 1 - depth * fade);
    }
  }
  return heightMap(size, (u, v) => {
    const x = Math.floor(u * size), y = Math.floor(v * size);
    return 0.82 * fibres[y * size + x]! + rows[y]! + 0.06 * Math.sin(u * 6.283 + rows[y]! * 40);
  });
}

function weave() {
  const n = 10;
  return heightMap(128, (u, v) => {
    const x = (u * n) % 1, y = (v * n) % 1, over = (Math.floor(u * n) + Math.floor(v * n)) % 2;
    return 0.3 + 0.7 * Math.sin((over ? x : y) * Math.PI);
  });
}

/** Wool blend: a plain weave in which every thread has its own shade. */
function wool() {
  const n = 32, rand = random(5), shades = Array.from({ length: n * n }, rand);
  return heightMap(256, (u, v) => {
    const i = Math.floor(u * n), j = Math.floor(v * n), over = (i + j) % 2;
    const across = Math.sin(((over ? u : v) * n % 1) * Math.PI), shade = shades[(over ? j : j + 7) % n * n + (over ? i >> 2 : i)]!;
    return (0.45 + 0.55 * across) * (0.42 + 0.58 * shade);
  });
}

/** Seat belt: a fine twill in raised ribs along its length. One repeat is as long as the strap is wide. */
function webbing() {
  return heightMap(128, (u, v) => {
    const rib = 0.5 + 0.5 * Math.cos(u * 6.283 * 5), edge = Math.min(1, Math.min(u, 1 - u) * 18);
    const twill = 0.5 + 0.5 * Math.sin((v * 16 + (Math.floor(u * 10) % 2 ? u : -u) * 10) * 6.283);
    return (0.55 + 0.25 * rib + 0.2 * twill) * (0.72 + 0.28 * edge);
  });
}

const cover = { leather, perforation, wood, weave, wool, webbing };

/** How much wider than the car its shadow is, in metres. */
export const SHADOW_RIM = 2.6;

/** Soft contact shadow computed from the footprint; no shadow map to redraw every frame. */
function shadow(size: { length: number; width: number }, axles: readonly number[]): Pattern {
  const W = 320, H = 192;
  const spanX = size.length + SHADOW_RIM, spanZ = size.width + SHADOW_RIM;
  const data = new Uint8Array(W * H * 4);
  const falloff = (d: number, s: number) => (d <= 0 ? 1 : Math.exp(-(d * d) / (2 * s * s)));
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = (i / (W - 1) - 0.5) * spanX, z = Math.abs((j / (H - 1) - 0.5) * spanZ);
      const qx = Math.abs(x) - (size.length / 2 - 0.55), qz = z - (size.width / 2 - 0.42);
      const body = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 0.22;
      let shade = 0.32 * falloff(body, 0.48) + 0.42 * falloff(body + 0.15, 0.18)
        + 0.14 * falloff(body + 0.36, 0.17);
      for (const a of axles) {
        const tyre = Math.hypot(Math.max(Math.abs(x - a) - 0.1, 0), Math.max(Math.abs(z - (size.width / 2 - 0.15)) - 0.1, 0));
        shade += (1 - shade) * (0.52 * falloff(tyre, 0.16) + 0.48 * falloff(tyre, 0.042));
      }
      data[(j * W + i) * 4 + 3] = Math.round(Math.min(1, shade) * 255);
    }
  return { data, width: W, height: H };
}

export type Cover = keyof typeof cover;
export type Order = { kind: 'cover'; name: Cover } | { kind: 'shadow'; size: { length: number; width: number }; axles: readonly number[] };

export const draw = (order: Order): Pattern => (order.kind === 'cover' ? cover[order.name]() : shadow(order.size, order.axles));
