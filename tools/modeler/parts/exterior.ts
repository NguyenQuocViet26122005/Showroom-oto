import type { CarSpec } from '../cars/spec.ts';
import { cast, normalAt, polygonise, settle, type Field } from '../lib/field.ts';
import { cross, curve, dot, mix, normalize, smax, smin, smoothstep, sub, type V2, type V3 } from '../lib/math.ts';
import { finish, groupBy, occlude, refine, split, type Part } from '../lib/mesh.ts';
import { fromFront, fromRear, fromSide, fromTop, patch, ribbon, rod, trace, tube, type Projector } from '../lib/project.ts';
import { circle, mirrorX, polygonDistance, rect, roundPolygon, spline } from '../lib/shapes2d.ts';
import { blob, box, transform } from '../lib/solid.ts';
import { buildDetails } from './details.ts';
import { badge, wordmark } from './lettering.ts';
import { createShell } from './shell.ts';

const GAP = 0.0055;
const flipZ = (p: V3): V3 => [p[0], p[1], -p[2]];

export function buildExterior(spec: CarSpec, h: number, draft: boolean): { parts: Part[]; shell: Field } {
  const shell = createShell(spec), body = createShell({ ...spec, spoiler: false });
  const parts: Part[] = [];
  const both = (make: (side: 1 | -1) => Part) => parts.push(make(1), make(-1));
  const rear = fromRear(spec.length);
  const mid = spec.length * 0.5;

  // --- One surface, cut into materials -------------------------------------------------
  const sideGlass = polygonDistance(roundPolygon(spec.glass.side, 0.09, 5));
  const screen = polygonDistance(roundPolygon(spec.glass.screen, 0.03));
  const back = polygonDistance(roundPolygon(spec.glass.back, 0.03));
  const roofGlass = polygonDistance(roundPolygon(spec.glass.roof, 0.09));
  const intake = polygonDistance(roundPolygon(spec.intake, 0.02));
  const pane = polygonDistance(roundPolygon(spec.glass.pane, 0.09));
  const plinth = spec.tail.plinth && polygonDistance(roundPolygon(spec.tail.plinth, 0.025));
  const claddingLine = curve(spec.cladding, 0.04);
  const { axles, wheel } = spec;
  const posts = spec.pillars.map(polygonDistance);

  const regions: Record<string, Field> = {
    well: (x, y, z) => Math.max(Math.min(Math.hypot(x - axles[0], y - wheel.radius), Math.hypot(x - axles[1], y - wheel.radius)) - wheel.arch - 0.004, 0.57 - Math.abs(z)),
    post: (x, y, z) => Math.max(Math.min(...posts.map((d) => d(x, y))), sideGlass(x, y), 0.4 - Math.abs(z)),
    glassTinted: (x, y, z) => Math.max(sideGlass(x, y), 0.4 - Math.abs(z), spec.glass.tintFrom - x),
    glassSide: (x, y, z) => Math.max(sideGlass(x, y), 0.4 - Math.abs(z)),
    glassFront: (x, y, z) => Math.max(screen(z, y), x - mid),
    glassRear: (x, y, z) => Math.max(back(z, y), mid - x),
    roofGlass: (x, y, z) => Math.max(roofGlass(x, z), 1.3 - y),
    intake: (x, y, z) => Math.max(intake(z, y), x - 0.7),
    ...(plinth && { plinth: (x: number, y: number, z: number) => Math.max(plinth(z, y) + 0.028, spec.length - 0.7 - x) }),
    cladding: (x, y) => y - claddingLine(x),
  };
  const material: Record<string, string> = {
    well: 'liner', post: 'gloss', glassTinted: 'glassDark', glassSide: 'glass', glassFront: 'glass', glassRear: 'glassDark', roofGlass: 'roofGlass', intake: 'grille', plinth: 'gloss', cladding: 'cladding',
  };
  let skin = polygonise(shell, [-0.08, 0.1, -1.08], [spec.length + 0.08, 1.85, 1.08], h);
  const archGap = (x: number, y: number) => Math.min(Math.hypot(x - axles[0], y - wheel.radius), Math.hypot(x - axles[1], y - wheel.radius)) - wheel.arch;
  // The pressed edges of nose and tail are only a few millimetres wide
  const pressed = [spec.recess.front, spec.recess.rear].map((list) => list.map(({ shape, soft }) => ({ soft, d: polygonDistance(shape) })));
  const onEdge = (x: number, y: number, z: number) =>
    (x < 0.6 || x > spec.length - 0.6) && pressed[x < 0.6 ? 0 : 1]!.some(({ soft, d }) => Math.abs(d(z, y) + 0.3 * soft) < soft);
  if (!draft) skin = refine(skin, (x, y, z) => {
    if (onEdge(x, y, z)) return 0.005;
    if (Math.abs(archGap(x, y)) < 0.03 && Math.abs(z) > 0.6) return 0.0085;
    if (Math.abs(z) > 0.85 && Math.abs(y - (spec.cabin.belt - 0.22 + 0.03 * (x - 2))) < 0.13) return 0.01;
    if (spec.spoiler && x > 4.5 && y > 1.52) return 0.009;
    return x < 0.3 || x > spec.length - 0.14 ? 0.0105 : 1;
  }, shell, 3);
  for (const d of Object.values(regions)) skin = split(skin, d, shell);
  const groups = groupBy(skin, (x, y, z) => {
    for (const [name, d] of Object.entries(regions)) if (d(x, y, z) < 0) return material[name]!;
    return 'paint';
  });
  for (const [name, mesh] of groups) {
    parts.push(finish(name, mesh, shell));
    if (name === 'paint') {
      // Keep an unbroken return under the windscreen, above the door cards and behind the shelf.
      const lining = groupBy(mesh, (_x, y) => y > 0.61 ? 'inside' : 'hidden');
      const inside = lining.get('inside')!;
      // The roof spoiler hangs outside: from the seats, the roof just runs on down to the tailgate
      if (spec.spoiler) for (let i = 0; i < inside.pos.length; i += 3) {
        const p: V3 = [inside.pos[i]!, inside.pos[i + 1]!, inside.pos[i + 2]!];
        if (p[0] > 4 && p[1] > 1.35) settle(body, p, 9, 0.05).forEach((c, a) => { inside.pos[i + a] = c; });
      }
      parts.push(finish('lining', inside, body, -0.018, true));
    }
    if (name === 'roofGlass') {
      // From the seats: a clear pane in a dark frame
      for (const [part, under] of groupBy(split(mesh, (x, _y, z) => pane(x, z), shell), (x, _y, z) => (pane(x, z) < 0 ? 'sunroof' : 'headliner')))
        parts.push(finish(part, under, shell, -0.018, true));
    }
  }

  // --- Side: pillars, window trim, shut lines, handles ---------------------------------
  both((s) => ribbon(shell, 'gloss', roundPolygon(spec.glass.side, 0.09, 5), 0.02, fromSide(s), { closed: true, lift: 0.002 }));
  // Rubber around every pane closes the gap between the skin and the lining
  both((s) => seal(shell, roundPolygon(spec.glass.side, 0.09, 5), fromSide(s)));
  parts.push(seal(shell, roundPolygon(spec.glass.screen, 0.03), fromFront), seal(shell, roundPolygon(spec.glass.back, 0.03), rear));
  for (const line of spec.doors) both((s) => ribbon(shell, 'gap', spline(line, 8), GAP, fromSide(s), { lift: 0.0024 }));
  for (const [a, b] of spec.handles) {
    const outline = roundPolygon(rect(a[0], b[1], b[0], a[1]), 0.016);
    both((s) => patch(shell, 'gloss', outline, fromSide(s), { lift: 0.002 }));
    both((s) => patch(shell, 'paint', roundPolygon(rect(a[0] + 0.005, b[1] + 0.009, b[0] - 0.005, a[1] - 0.004), 0.012), fromSide(s), { lift: 0.004 }));
    both((s) => ribbon(shell, 'chrome', [[a[0] + 0.02, a[1] - 0.006], [b[0] - 0.02, a[1] - 0.006]], 0.003, fromSide(s), { lift: 0.005 }));
  }
  // The black lower body starts at a crisp joint, with a bright edge where the light catches its lip
  const waist = spec.doors.at(-1)!;
  both((s) => ribbon(shell, 'gloss', spline(waist.map(([x, y]) => [x, y - 0.016]), 8), 0.02, fromSide(s), { lift: 0.0035 }));
  for (const joint of spec.joints) both((s) => ribbon(shell, 'gap', spline(joint, 8), 0.0042, fromSide(s), { lift: 0.002, step: 0.008 }));
  {
    const [a, b] = spec.chargeDoor;
    parts.push(ribbon(shell, 'gap', roundPolygon(rect(a[0], b[1], b[0], a[1]), 0.035), 0.0035, fromSide(1), { closed: true, step: 0.006 }));
  }

  // --- Nose ---------------------------------------------------------------------------
  parts.push(ribbon(shell, 'gap', spline(spec.hoodLine, 10), GAP, fromFront, { step: 0.008 }));
  both((s) => ribbon(shell, 'gap', spline(spec.hoodSide.map(([x, z]): V2 => [x, z * s]), 10), 0.0048, fromTop, { step: 0.01, lift: 0.0018 }));
  for (const flip of [false, true]) {
    const at = (p: V2[]) => (flip ? mirrorX(p) : p);
    parts.push(patch(shell, 'lens', roundPolygon(at(spec.lamps.housing), 0.009), fromFront, { size: 0.012, lift: 0.0018 }));
    for (const bar of spec.lamps.hammer) {
      const vertical = bar === spec.lamps.hammer[0];
      for (const cell of cells(bar, vertical ? 0.019 : 0.053, 0.0025)) parts.push(patch(shell, 'drl', at(cell), fromFront, { size: 0.012, lift: 0.005 }));
    }
    const washer = spec.id === 'es90' ? 0.657 : 0.757;
    parts.push(ribbon(shell, 'gap', roundPolygon(at(rect(0.536, washer - 0.045, 0.628, washer + 0.005)), 0.012), 0.003, fromFront, { closed: true, lift: 0.002 }));
    parts.push(patch(shell, 'lens', roundPolygon(at(grow(spec.lamps.drl, 0.008)), 0.01), fromFront, { size: 0.01, lift: 0.0015 }));
    for (const cell of cells(spec.lamps.drl, spec.id === 'es90' ? 0.019 : 0.03, 0.004)) parts.push(patch(shell, 'drl', at(cell), fromFront, { size: 0.012, lift: 0.004 }));
  }
  parts.push(...ironMark(shell, spec));
  {
    const [bottom, top] = [Math.min(...spec.intake.map((p) => p[1])), Math.max(...spec.intake.map((p) => p[1]))];
    const wide = Math.max(...spec.intake.map((p) => p[0])), narrow = Math.max(...spec.intake.filter((p) => p[1] > (top + bottom) / 2).map((p) => p[0]));
    for (const t of [0.2, 0.4, 0.6, 0.8]) {
      const half = mix(wide, narrow, t) - 0.03;
      parts.push(ribbon(shell, 'gloss', [[-half, mix(bottom, top, t)], [half, mix(bottom, top, t)]], 0.011, fromFront, { step: 0.03, lift: 0.004 }));
    }
  }

  // --- Tail ---------------------------------------------------------------------------
  const { tail } = spec;
  if (spec.id === 'ex90') {
    // Rear wiper at rest, and the shadow line over the raised panel
    parts.push(rod('cladding', trace(shell, spline([[-0.25, 1.302], [0, 1.309], [0.25, 1.302]], 10), rear, 0.01), 0.0062, 8));
    parts.push(rod('cladding', trace(shell, spline([[0.3, 1.288], [0.2, 1.306], [0, 1.318]], 10), rear, 0.021), 0.0085, 10));
    parts.push(ribbon(shell, 'gap', [[-0.68, 1.142], [0.68, 1.142]], 0.006, rear, { lift: 0.002 }));
  } else {
    // The lid overhangs the plate panel, with the camera hidden under its lip
    parts.push(ribbon(shell, 'gap', [[-0.37, 1.041], [0, 1.044], [0.37, 1.041]], 0.009, rear, { lift: 0.002 }));
    parts.push(patch(shell, 'gloss', roundPolygon(rect(-0.024, 1.026, 0.024, 1.043), 0.005), rear, { size: 0.01, lift: 0.005 }));
  }
  for (const flip of [false, true]) {
    const at = (p: V2[]) => (flip ? mirrorX(p) : p);
    parts.push(ribbon(shell, 'tailLamp', at(tail.reflector), 0.014, rear, { lift: 0.003 }));
    parts.push(patch(shell, 'lens', roundPolygon(at(tail.housing), 0.016), rear, { size: 0.007, lift: 0.0034 }));
    if (tail.frame) parts.push(patch(shell, 'lens', roundPolygon(at(tail.frame), 0.008), rear, { size: 0.006, lift: 0.0034 }));
    for (const bar of tail.bars) parts.push(patch(shell, 'tailLamp', roundPolygon(at(bar), 0.003, 2), rear, { size: 0.007, lift: 0.0062 }));
    if (tail.steps) for (const cell of cells(tail.steps, 0.0165, 0.0055)) parts.push(patch(shell, 'tailLamp', at(cell), rear, { size: 0.012, lift: 0.0062 }));
    for (const cell of tail.clear) parts.push(patch(shell, 'lampClear', at(cell), rear, { size: 0.012, lift: 0.0058 }));
    parts.push(patch(shell, 'gloss', roundPolygon(at(tail.slats.housing), 0.008), rear, { size: 0.02, lift: 0.0022 }));
    for (let i = 0; i < tail.slats.count; i++) {
      const t = (i + 0.5) / tail.slats.count, wide = tail.slats.width * mix(0.82, 1.08, t);
      const z = mix(tail.slats.from[0], tail.slats.to[0], t), y = mix(tail.slats.from[1], tail.slats.to[1], t);
      const tall = Math.abs(tail.slats.to[1] - tail.slats.from[1]) / tail.slats.count * 0.31;
      parts.push(patch(shell, 'tailLamp', at(rect(z - wide / 2, y - tall, z + wide / 2, y + tall)), rear, { size: 0.02, lift: 0.0045 }));
    }
  }
  parts.push(ribbon(shell, 'gap', roundPolygon(tail.hatch, 0.03).slice(3, -3), GAP, rear, { step: 0.008 }));
  parts.push(...wordmark(shell, rear, tail.name.y, tail.name.half, 0.027, 0.0035));
  parts.push(...badge(shell, rear, spec.id, tail.badge.y, tail.badge.from));
  parts.push(patch(shell, 'plate', rect(-tail.plate.half, tail.plate.y - tail.plate.tall / 2, tail.plate.half, tail.plate.y + tail.plate.tall / 2), rear, { size: 0.03, lift: 0.006, uv: 'mirrored' }));
  parts.push(frontPlate(shell, tail.plate));

  // --- Bolt-ons -----------------------------------------------------------------------
  parts.push(...buildDetails(spec, shell));
  const m = mirrors(spec, shell);
  parts.push(...m, ...m.map((p) => transform(p, flipZ)));
  if (spec.rails) both((s) => rail(spec, shell, s));
  const scene: Field = (x, y, z) => Math.min(shell(x, y, z), y + 0.02);
  const shaded = new Set(['paint', 'cladding', 'grille', 'liner', 'lens', 'glass', 'glassDark', 'gloss']);
  return { parts: parts.map((p) => (shaded.has(p.material) ? occlude(p, scene) : p)), shell };
}

/** Splits a four-cornered light bar into the pixel cells of the real lamp. */
function cells([a, b, c, d]: V2[], pitch: number, gap: number): V2[][] {
  const long = Math.hypot(b![0] - a![0], b![1] - a![1]) > Math.hypot(d![0] - a![0], d![1] - a![1]);
  const [p, q, r, s] = long ? [a!, b!, c!, d!] : [b!, c!, d!, a!];
  const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
  const n = Math.max(1, Math.round(length / pitch)), g = gap / length / 2;
  const on = (u: V2, v: V2, t: number): V2 => [mix(u[0], v[0], t), mix(u[1], v[1], t)];
  return Array.from({ length: n }, (_, i) => {
    const t0 = i / n + g, t1 = (i + 1) / n - g;
    return [on(p, q, t0), on(p, q, t1), on(s, r, t1), on(s, r, t0)];
  });
}

const grow = (poly: V2[], by: number): V2[] => {
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length, cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  return poly.map(([x, y]) => [x + Math.sign(x - cx) * by, y + Math.sign(y - cy) * by]);
};

/** A flat plate standing just clear of the intake slats. */
function frontPlate(shell: Field, { half, tall, front }: CarSpec['tail']['plate']): Part {
  const x = Math.min(...[-1, 0, 1].map((v) => cast(shell, [-1, front + (v * tall) / 2, 0], [1, 0, 0])?.[0] ?? 0)) - 0.014;
  const corners = [[-half, -1], [half, -1], [half, 1], [-half, 1]] as const;
  return {
    material: 'plate',
    pos: new Float32Array(corners.flatMap(([z, v]) => [x, front + (v * tall) / 2, z])),
    nor: new Float32Array(corners.flatMap(() => [-1, 0, 0])),
    uv: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    idx: new Uint32Array([0, 1, 2, 0, 2, 3]),
  };
}

/** Ring, dark centre and diagonal bar. */
function ironMark(shell: Field, spec: CarSpec): Part[] {
  const { y, r, bar } = spec.emblem;
  const edge = (p: V2): V2 => { const l = Math.hypot(p[0], p[1] - y); return [(p[0] / l) * r, y + ((p[1] - y) / l) * r]; };
  return [
    patch(shell, 'lens', circle(0, y, r), fromFront, { size: 0.015, lift: 0.004 }),
    ribbon(shell, 'chrome', circle(0, y, r - 0.004, 72), 0.013, fromFront, { closed: true, step: 0.005, lift: 0.0075 }),
    ...bar.map((end) => ribbon(shell, 'chrome', [edge(end), end], 0.0135, fromFront, { step: 0.01, lift: 0.005 })),
    ...wordmark(shell, fromFront, y, 0.0575, 0.0135, 0.0065),
  ];
}

/** Door mirror: a rounded wedge on a flat arm that leaves a slot of light under the housing. */
function mirrors(spec: CarSpec, shell: Field): Part[] {
  const [cx, cy, cz] = spec.mirror.at, [a, b, c] = spec.mirror.size;
  const housing: Field = (x, y, z) => {
    const u = (z - cz) / c, v = (y - cy) / b, q = x - cx;
    // The shell bows forward, its top falls away outwards and the outer edge is swept back
    const swept = q - 0.03 * u * u - 0.012 * v * v;
    const tall = b * (1 - 0.13 * smax(u, 0, 0.3) ** 1.6 - 0.05 * u);
    const body = box(swept + 0.012, y - cy + 0.006 * u, z - cz, a * 0.8, tall, c, 0.05);
    return smax(body, q - a * 0.5, 0.012) * 0.8;
  };
  const min: V3 = [cx - a * 1.5, cy - b * 1.35, cz - c * 1.25], max: V3 = [cx + a * 1.1, cy + b * 1.35, cz + c * 1.25];
  const glass = patch(housing, 'mirror', roundPolygon(rect(cz - c * 0.86, cy - b * 0.78, cz + c * 0.86, cy + b * 0.76), 0.04), (z, y) => ({ o: [cx + 0.5, y, z], d: [-1, 0, 0] }), { lift: 0.001 });
  // A slim blade leaves the door just under the window and carries the housing, with the side camera below it
  const level = cy - b - 0.0085, end = cz + c * 0.32, root = (cast(shell, [cx, level, 1.4], [0, 0, -1])?.[2] ?? 0.86) - 0.03;
  const arm: Field = (x, y, z) => {
    const t = smoothstep(root, end, z);
    return box(x - cx - 0.012 * (1 - t), y - level, z - (root + end) / 2, mix(0.052, 0.03, t), mix(0.0125, 0.01, t), (end - root) / 2, 0.0095);
  };
  const neck: Field = (x, y, z) => box(x - cx, y - level - 0.012, z - cz + c * 0.15, 0.03, 0.02, 0.036, 0.012);
  const pod: Field = (x, y, z) => box(x - cx + 0.006, y - level + 0.0215 + 0.12 * (z - cz + c * 0.3), z - cz + c * 0.3, 0.027, 0.0165, 0.034, 0.011);
  const outside: Projector = (x, y) => ({ o: [x, y, cz + 0.4], d: [0, 0, -1] }), eye: V2 = [cx - 0.006, level - 0.0245];
  return [
    blob('gloss', housing, min, max, 0.0065),
    ribbon(housing, 'lampAmber', [[cz + c * 0.05, cy - b * 0.36], [cz + c * 0.5, cy - b * 0.32], [cz + c * 0.9, cy - b * 0.2]], 0.006, fromFront, { step: 0.006, lift: 0.0012 }),
    glass,
    blob('gloss', (x, y, z) => smin(Math.min(arm(x, y, z), neck(x, y, z)), pod(x, y, z), 0.008), [cx - 0.08, level - 0.055, root - 0.01], [cx + 0.09, level + 0.035, end + 0.02], 0.006),
    patch(pod, 'lens', circle(...eye, 0.0095, 24), outside, { size: 0.006, lift: 0.0012 }),
    ribbon(pod, 'chrome', circle(...eye, 0.0095, 28), 0.0016, outside, { closed: true, step: 0.003, lift: 0.0016 }),
  ];
}

/** A dark reveal around a pane, from the outer skin in to the lining. */
function seal(shell: Field, outline: V2[], project: Projector, deep = 0.03): Part {
  const hits = trace(shell, outline, project, 0, 0.012, true), n = hits.length;
  const centre = hits.reduce<V3>((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]);
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  hits.forEach((p, i) => {
    const m = normalAt(shell, p);
    let face = normalize(cross(sub(hits[(i + 1) % n]!, hits[(i + n - 1) % n]!), m));
    if (dot(face, sub(centre, p)) < 0) face = [-face[0], -face[1], -face[2]];
    for (const k of [0.001, -deep]) { pos.push(p[0] + m[0] * k, p[1] + m[1] * k, p[2] + m[2] * k); nor.push(...face); }
    const a = i * 2, b = ((i + 1) % n) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  });
  return { material: 'seal', pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint32Array(idx) };
}

function rail(spec: CarSpec, shell: Field, side: 1 | -1): Part {
  const roof = curve(spec.cabin.roof, 0.075);
  const path: V3[] = [];
  for (let i = 0; i <= 80; i++) {
    const t = i / 80, x = mix(2.33, 4.1, t);
    const hit = cast(shell, [x, 2.4, side * mix(0.562, 0.572, t)], [0, -1, 0]) ?? [x, roof(x), side * 0.57];
    const n = normalAt(shell, hit);
    // Both ends sink into the roof
    const lift = mix(-0.016, 0.022, smoothstep(0, 0.09, Math.min(t, 1 - t)));
    path.push([hit[0] + n[0] * lift, hit[1] + n[1] * lift, hit[2] + n[2] * lift]);
  }
  return tube('gloss', path, 0.0125, 14);
}
