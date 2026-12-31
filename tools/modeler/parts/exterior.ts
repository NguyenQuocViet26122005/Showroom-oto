import type { CarSpec } from '../cars/spec.ts';
import { cast, normalAt, polygonise, type Field } from '../lib/field.ts';
import { curve, mix, smax, type V2, type V3 } from '../lib/math.ts';
import { finish, groupBy, occlude, refine, split, type Part } from '../lib/mesh.ts';
import { fromFront, fromRear, fromSide, patch, ribbon, tube, type Projector } from '../lib/project.ts';
import { circle, mirrorX, polygonDistance, rect, roundPolygon, spline } from '../lib/shapes2d.ts';
import { blob, transform } from '../lib/solid.ts';
import { buildDetails } from './details.ts';
import { createShell } from './shell.ts';

const GAP = 0.0055;
const flipZ = (p: V3): V3 => [p[0], p[1], -p[2]];

export function buildExterior(spec: CarSpec, h: number, draft: boolean): { parts: Part[]; shell: Field } {
  const shell = createShell(spec);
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
  const claddingLine = curve(spec.cladding, 0.1);
  const { axles, wheel } = spec;

  const regions: Record<string, Field> = {
    well: (x, y, z) => Math.max(Math.min(Math.hypot(x - axles[0], y - wheel.radius), Math.hypot(x - axles[1], y - wheel.radius)) - wheel.arch - 0.004, 0.57 - Math.abs(z)),
    glassSide: (x, y, z) => Math.max(sideGlass(x, y), 0.4 - Math.abs(z)),
    glassFront: (x, y, z) => Math.max(screen(z, y), x - mid),
    glassRear: (x, y, z) => Math.max(back(z, y), mid - x),
    roofGlass: (x, y, z) => Math.max(roofGlass(x, z), 1.3 - y),
    intake: (x, y, z) => Math.max(intake(z, y), x - 0.7),
    cladding: (x, y) => y - claddingLine(x),
  };
  const material: Record<string, string> = {
    well: 'liner', glassSide: 'glass', glassFront: 'glass', glassRear: 'glass', roofGlass: 'roofGlass', intake: 'grille', cladding: 'cladding',
  };
  let skin = polygonise(shell, [-0.08, 0.1, -1.08], [spec.length + 0.08, 1.85, 1.08], h);
  const archGap = (x: number, y: number) => Math.min(Math.hypot(x - axles[0], y - wheel.radius), Math.hypot(x - axles[1], y - wheel.radius)) - wheel.arch;
  if (!draft) skin = refine(skin, (x, y, z) => {
    if (Math.abs(archGap(x, y)) < 0.03 && Math.abs(z) > 0.6) return 0.0085;
    if (Math.abs(z) > 0.85 && Math.abs(y - (spec.cabin.belt - 0.22 + 0.03 * (x - 2))) < 0.085) return 0.009;
    if (spec.spoiler && x > 4.5 && y > 1.52) return 0.009;
    return x < 0.3 || x > spec.length - 0.14 ? 0.0105 : 1;
  }, shell, 2);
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
      parts.push(finish('lining', lining.get('inside')!, shell, -0.018, true));
    }
    if (name === 'roofGlass') parts.push(finish('headliner', mesh, shell, -0.018, true));
  }

  // --- Side: pillars, window trim, shut lines, handles ---------------------------------
  both((s) => ribbon(shell, 'gloss', roundPolygon(spec.glass.side, 0.09, 5), 0.02, fromSide(s), { closed: true, lift: 0.002 }));
  for (const pillar of spec.pillars) both((s) => patch(shell, 'gloss', pillar, fromSide(s), { lift: 0.0015, size: 0.03 }));
  for (const line of spec.doors) both((s) => ribbon(shell, 'gap', spline(line, 8), GAP, fromSide(s), { lift: 0.0024 }));
  for (const [a, b] of spec.handles) {
    const outline = roundPolygon(rect(a[0], b[1], b[0], a[1]), 0.016);
    both((s) => patch(shell, 'gloss', outline, fromSide(s), { lift: 0.002 }));
    both((s) => patch(shell, 'paint', roundPolygon(rect(a[0] + 0.005, b[1] + 0.009, b[0] - 0.005, a[1] - 0.004), 0.012), fromSide(s), { lift: 0.004 }));
    both((s) => ribbon(shell, 'chrome', [[a[0] + 0.02, a[1] - 0.006], [b[0] - 0.02, a[1] - 0.006]], 0.003, fromSide(s), { lift: 0.005 }));
  }
  const sill = spec.doors.at(-1)!;
  // Narrow bands conform to the concave rocker without cutting through the paint.
  for (const drop of [0.023, 0.04, 0.057])
    both((s) => ribbon(shell, 'gloss', spline(sill.map(([x, y]) => [x, y - drop]), 8), 0.019, fromSide(s), { lift: 0.003 }));
  both((s) => ribbon(shell, 'chrome', spline(sill.map(([x, y]) => [x, y - 0.023]), 8), 0.008, fromSide(s), { lift: 0.005 }));
  {
    const [a, b] = spec.chargeDoor;
    parts.push(ribbon(shell, 'gap', roundPolygon(rect(a[0], b[1], b[0], a[1]), 0.035), 0.0035, fromSide(1), { closed: true, step: 0.006 }));
  }

  // --- Nose ---------------------------------------------------------------------------
  parts.push(ribbon(shell, 'gap', spline(spec.hoodLine, 10), GAP, fromFront, { step: 0.008 }));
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
    parts.push(patch(shell, 'gloss', rect(-0.67, 1.145, 0.67, 1.195), rear, { size: 0.028, lift: 0.002 }));
    parts.push(patch(shell, 'gloss', roundPolygon([[-0.44, 0.71], [0.44, 0.71], [0.6, 0.494], [-0.6, 0.494]], 0.025), rear, { size: 0.023, lift: 0.002 }));
    parts.push(ribbon(shell, 'cladding', [[-0.2, 1.326], [0.2, 1.326], [0.33, 1.31]], 0.025, rear, { lift: 0.014 }));
  } else {
    parts.push(patch(shell, 'gloss', roundPolygon(tail.panel, 0.016), rear, { size: 0.024, lift: 0.002 }));
  }
  for (const flip of [false, true]) {
    const at = (p: V2[]) => (flip ? mirrorX(p) : p);
    const reflectorY = spec.id === 'ex90' ? 0.716 : 0.429;
    parts.push(ribbon(shell, 'tailLamp', at([[0.576, reflectorY], [0.78, reflectorY + 0.008]]), 0.013, rear, { lift: 0.003 }));
    parts.push(patch(shell, 'lens', roundPolygon(at(tail.housing), 0.016), rear, { size: 0.014, lift: 0.0015 }));
    for (const bar of tail.bars) {
      const tall = Math.max(...bar.map((p) => p[1])) - Math.min(...bar.map((p) => p[1]));
      for (const cell of tall > 0.1 && spec.id === 'es90' ? cells(bar, 0.0195, 0.003) : [bar]) parts.push(patch(shell, 'tailLamp', at(cell), rear, { size: 0.012, lift: 0.004 }));
    }
    for (let i = 0; i < tail.slats.count; i++) {
      const t = (i + 0.5) / tail.slats.count;
      const z = mix(tail.slats.from[0], tail.slats.to[0], t), y = mix(tail.slats.from[1], tail.slats.to[1], t);
      const tall = Math.abs(tail.slats.to[1] - tail.slats.from[1]) / tail.slats.count * 0.3;
      parts.push(patch(shell, 'tailLamp', at(rect(z - tail.slats.width / 2, y - tall, z + tail.slats.width / 2, y + tall)), rear, { size: 0.02, lift: 0.002 }));
    }
  }
  parts.push(ribbon(shell, 'gap', roundPolygon(tail.hatch, 0.03).slice(3, -3), GAP, rear, { step: 0.008 }));
  parts.push(...wordmark(shell, rear, tail.name.y, tail.name.half));
  parts.push(patch(shell, 'plate', rect(-tail.plate.half, tail.plate.y - tail.plate.tall / 2, tail.plate.half, tail.plate.y + tail.plate.tall / 2), rear, { size: 0.03, lift: 0.006, uv: 'mirrored' }));
  parts.push(frontPlate(shell, tail.plate));

  // --- Bolt-ons -----------------------------------------------------------------------
  parts.push(...buildDetails(spec, shell));
  const m = mirrors(spec, shell);
  parts.push(...m, ...m.map((p) => transform(p, flipZ)));
  if (spec.rails) both((s) => rail(spec, shell, s));
  const scene: Field = (x, y, z) => Math.min(shell(x, y, z), y + 0.02);
  const shaded = new Set(['paint', 'cladding', 'grille', 'liner', 'lens', 'glass', 'gloss']);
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
    ...wordmark(shell, fromFront, y, 0.059, 0.0048, 0.0085),
  ];
}

/** VOLVO in drawn strokes. Letters read left to right from outside the car. */
function wordmark(shell: Field, project: Projector, y: number, half: number, stroke = 0.0095, lift = 0.003): Part[] {
  const mirrored = project !== fromFront;
  const pitch = (half * 2) / 4.6, w = pitch * (mirrored ? 0.22 : 0.31), t = w * 1.04;
  const letters: Record<string, V2[][]> = {
    V: [[[-w, t], [0, -t], [w, t]]],
    O: [[...circle(0, 0, 1, 28), [1, 0] as V2].map(([a, b]): V2 => [a * w * 0.9, b * t])],
    L: [[[-w * 0.6, t], [-w * 0.6, -t], [w * 0.7, -t]]],
  };
  return [...'VOLVO'].flatMap((c, i) => letters[c]!.map((line) =>
    ribbon(shell, 'chrome', line.map(([a, b]): V2 => {
      const u = (i - 2) * pitch + a;
      return [mirrored ? -u : u, y + b];
    }), stroke, project, { step: 0.004, lift })));
}

function mirrors(spec: CarSpec, shell: Field): Part[] {
  const [cx, cy, cz] = spec.mirror.at, [a, b, c] = spec.mirror.size;
  const housing: Field = (x, y, z) => {
    const u = (z - cz) / c, q = x - cx;
    const taper = 1 - 0.16 * u - 0.1 * u * u;
    const front = smax(-q / a / (0.92 - 0.35 * u * u) - 0.2, q / a - 0.55, 0.25);
    const e = Math.hypot((y - cy - 0.012 * u) / (b * taper), u * 0.98) ** 2.6;
    return (smax(Math.cbrt(e + Math.max(front + 0.35, 0) ** 3) - 1, q / a - 0.62, 0.16)) * Math.min(a, b) * 0.62;
  };
  const min: V3 = [cx - a * 1.7, cy - b * 1.5, cz - c * 1.4], max: V3 = [cx + a * 1.5, cy + b * 1.5, cz + c * 1.4];
  const root = cast(shell, [cx - 0.01, cy - b * 1.25, 1.4], [0, 0, -1]) ?? [cx, cy - b, 0.9];
  const glass = patch(housing, 'mirror', roundPolygon(rect(cz - c * 0.78, cy - b * 0.68, cz + c * 0.74, cy + b * 0.7), 0.035), (z, y) => ({ o: [cx + 0.5, y, z], d: [-1, 0, 0] }), { lift: 0.001 });
  return [
    blob('gloss', housing, min, max, 0.009),
    ribbon(housing, 'lens', [[cz - c * 0.1, cy - b * 0.12], [cz + c * 0.5, cy - b * 0.08], [cz + c * 0.86, cy + b * 0.02]], 0.011, fromFront, { step: 0.006, lift: 0.0015 }),
    glass,
    tube('gloss', [[root[0], root[1], root[2] - 0.03], [cx - 0.005, cy - b * 1.12, cz - c * 0.75], [cx, cy - b * 0.86, cz - c * 0.35]], (t) => 0.02 - 0.004 * t),
  ];
}

function rail(spec: CarSpec, shell: Field, side: 1 | -1): Part {
  const roof = curve(spec.cabin.roof, 0.075);
  const path: V3[] = [];
  for (let i = 0; i <= 60; i++) {
    const t = i / 60, x = mix(2.36, 4.3, t);
    const hit = cast(shell, [x, 2.4, side * mix(0.565, 0.575, t)], [0, -1, 0]) ?? [x, roof(x), side * 0.57];
    const n = normalAt(shell, hit);
    const lift = 0.024 * Math.min(1, Math.sin(Math.PI * t) * 5);
    path.push([hit[0] + n[0] * lift, hit[1] + n[1] * lift, hit[2] + n[2] * lift]);
  }
  return tube('gloss', path, 0.013);
}
