import { polygonise, type Field } from '../lib/field.ts';
import { curve, smax, smoothstep, type V2, type V3 } from '../lib/math.ts';
import { finish, groupBy, split, type Part } from '../lib/mesh.ts';
import { patch, ribbon, stitches, trace, tube, type Projector } from '../lib/project.ts';
import { polygonDistance, rect, roundPolygon, spline } from '../lib/shapes2d.ts';
import { blob, box, lathe, plate } from '../lib/solid.ts';

interface Place {
  /** Cabin coordinates to car coordinates. */
  at: (x: number, y: number, z: number) => V3;
  h: number;
  dx: number;
  dy: number;
  fromAbove: Projector;
  /** Stands a part drawn in the xy plane on its back at a point. */
  upright: (part: Part, p: V3) => Part;
}
interface Console { console_: Field; armrest: Field; parts: Part[] }
type Sided = (s: 1 | -1) => Part | Part[];
const bothSides = (parts: Part[]) => (make: Sided) => { for (const s of [1, -1] as const) parts.push(...[make(s)].flat()); };

/** Volume control: a satin collar around a cut crystal. */
function crystalDial(p: V3, scale: number, upright: Place['upright']): Part[] {
  const ring = (material: string, profile: V2[]) => upright(lathe(material, profile.map(([h, r]): V2 => [h * scale, r * scale]).reverse(), 48), p);
  const parts = [
    ring('black', [[0, 0.0365], [0.007, 0.0365], [0.0085, 0.0345], [0.0085, 0.028]]),
    ring('metal', [[0.0085, 0.0315], [0.027, 0.0305], [0.0295, 0.0285], [0.0295, 0.0235]]),
    ring('crystal', [[0.0285, 0.0238], [0.0305, 0.02], [0.0318, 0.011], [0.032, 0]]),
  ];
  for (let i = 0; i < 36; i++) {
    const a = i * Math.PI / 18;
    const edge = (h: number, phase: number): V3 => [p[0] + 0.031 * scale * Math.sin(a + phase), p[1] + h * scale, p[2] + 0.031 * scale * Math.cos(a + phase)];
    parts.push(tube('metal', [edge(0.009, 0), edge(0.026, 0.13)], 0.0009 * scale, 4));
  }
  return parts;
}

/** Ribbed mat with the wireless-charging mark. */
function chargingMat([x, y, z]: V3, upright: Place['upright']): Part[] {
  const parts: Part[] = [];
  for (let i = -6; i <= 6; i++) parts.push(tube('rubber', [[x - 0.07, y, z + i * 0.013], [x + 0.07, y, z + i * 0.013]], 0.0018, 6));
  parts.push(upright(plate('metal', [[-0.021, 0.003], [0.002, -0.01], [0.002, -0.002], [0.021, -0.005], [-0.002, 0.01], [-0.002, 0.002]], () => 0, 0.001, 0.0003), [x, y + 0.002, z]));
  return parts;
}

/** ES90: a wooden shelf floats under the display, over a low console with raised sides. */
export function buildShelfConsole({ at, h, dx, dy, fromAbove, upright }: Place): Console {
  const parts: Part[] = [], both = bothSides(parts);

  const lip = roundPolygon([[1.95, -0.172], [2.268, -0.172], [2.268, 0.172], [1.95, 0.172]], [0.004, 0.062, 0.062, 0.004], 10);
  const plan = polygonDistance(lip), top = 0.704;
  const ledge: Field = (x, y, z) => smax(plan(x - dx, z), Math.abs(y - dy - top + 0.0135) - 0.0135, 0.006) * 0.95;
  {
    const wood: Field = (x, y, z) => Math.max(plan(x - dx, z) + 0.006, top - 0.004 + dy - y);
    const skin = split(polygonise(ledge, at(1.93, 0.66, -0.19), at(2.29, 0.72, 0.19), 0.0075), wood, ledge);
    for (const [name, mesh] of groupBy(skin, (x, y, z) => (wood(x, y, z) < 0 ? 'decor' : 'dashLower'))) parts.push(finish(name, mesh, ledge));
  }
  const edge = lip.filter(([x]) => x > 2.0).sort((a, b) => a[1] - b[1]).map(([x, z]) => at(x, top - 0.0085, z));
  parts.push(tube('metal', [at(2.0, top - 0.0085, -0.172), ...edge, at(2.0, top - 0.0085, 0.172)], 0.0046, 10));
  parts.push(...crystalDial(at(2.234, top, 0), 0.62, upright));
  both((s) => upright(plate('black', roundPolygon(rect(-0.009, -0.021, 0.009, 0.021), 0.006), () => 0.0015, 0.004, 0.001), at(2.238, top, s * 0.066)));

  // Sides slope up from the lid to the dashboard; the tray lies between them
  const rim = curve([[1.9, 0.662], [2.1, 0.655], [2.3, 0.632], [2.46, 0.612], [2.78, 0.61], [2.84, 0.585], [3.2, 0.575]], 0.03);
  const bed = curve([[1.9, 0.475], [2.15, 0.49], [2.4, 0.52], [2.5, 0.53]], 0.03);
  const base: Field = (X, Y, z) => {
    const x = X - dx, y = Y - dy, w = Math.abs(z);
    let d = smax(y - rim(x) + 0.1 * z * z, w - 0.15 + 0.05 * smoothstep(0.56, 0.3, y), 0.016);
    d = smax(smax(d, 1.94 - x, 0.02), x - 3.14, 0.04);
    if (x < 2.52) d = smax(d, -smax(smax(w - 0.127, x - 2.462, 0.022), bed(x) - y, 0.014), 0.007);
    return d * 0.92;
  };
  {
    const mat: Field = (x, y, z) => Math.max(Math.abs(x - dx - 2.33) - 0.1, Math.abs(z) - 0.098, y - dy - bed(x - dx) - 0.012);
    const skin = split(polygonise(base, at(1.9, 0.28, -0.18), at(3.2, 0.7, 0.18), h), mat, base);
    for (const [name, mesh] of groupBy(skin, (x, y, z) => (mat(x, y, z) < 0 ? 'rubber' : 'dashLower'))) parts.push(finish(name, mesh, base));
  }
  parts.push(...chargingMat(at(2.33, bed(2.33) + 0.0015, 0), upright));
  both((s) => tube('metal', trace(base, [[2.03, s * 0.139], [2.3, s * 0.139], [2.77, s * 0.139]], fromAbove, 0.0012, 0.014), 0.0026, 8));

  // Lidded box, opened by the bar along its front edge
  parts.push(patch(base, 'decor', roundPolygon(rect(2.482, -0.124, 2.762, 0.124), 0.012), fromAbove, { size: 0.03, lift: 0.0022 }));
  parts.push(ribbon(base, 'gap', [[2.482, 0], [2.6, 0], [2.762, 0]], 0.0016, fromAbove, { lift: 0.0028, step: 0.03 }));
  parts.push(tube('metal', trace(base, [[2.476, -0.118], [2.476, 0.118]], fromAbove, 0.005, 0.02), 0.0052, 12));

  // Wide cushion in two halves, standing on a satin foot
  parts.push(blob('metal', (x, y, z) => box(x - 2.985 - dx, y - 0.6 - dy, z, 0.13, 0.03, 0.085, 0.012), at(2.83, 0.555, -0.11), at(3.14, 0.645, 0.11), 0.011));
  const armrest: Field = (x, y, z) => {
    const u = x - 2.985 - dx, v = y - 0.662 - dy, w = Math.abs(z);
    let d = box(u, v + 0.25 * z * z - 0.004 * Math.cos(Math.min(1, w / 0.15) * 1.57), z, 0.2, 0.043, 0.158, 0.036);
    if (d < 0.03) d += 0.005 * Math.exp(-((v / 0.0045) ** 2)) + 0.006 * Math.exp(-((z / 0.0042) ** 2)) * smoothstep(0, 0.02, v);
    return d * 0.88;
  };
  parts.push(blob('door', armrest, at(2.76, 0.58, -0.18), at(3.21, 0.735, 0.18), h * 0.9));
  both((s) => stitches('stitch', trace(armrest, [[2.83, s * 0.011], [3.15, s * 0.011]], fromAbove, 0.0003)));
  return { console_: (x, y, z) => Math.min(base(x, y, z), ledge(x, y, z)), armrest, parts };
}

/** EX90: the dashboard flows down into a high console with an open tray and a rotary dial. */
export function buildHighConsole({ at, h, dx, dy, fromAbove, upright }: Place): Console {
  const parts: Part[] = [], both = bothSides(parts);
  const tunnel = curve([[2.0, 0.6], [2.2, 0.648], [2.45, 0.652], [2.75, 0.64], [3.2, 0.62]], 0.05);
  const tray = polygonDistance(roundPolygon(rect(2.215, -0.092, 2.395, 0.092), 0.018));
  const console_: Field = (X, Y, z) => {
    const x = X - dx, y = Y - dy, w = Math.abs(z);
    let d = smax(y - tunnel(x) + 0.12 * z * z, w - 0.148 + 0.06 * smoothstep(0.6, 0.3, y), 0.03);
    d = smax(smax(d, 2.13 + 0.35 * (0.66 - y) - x, 0.04), x - 3.14, 0.05);
    return (y > 0.6 && x > 2.17 && x < 2.44 ? smax(d, -Math.max(tray(x, z), 0.634 - y), 0.006) : d) * 0.92;
  };
  {
    const inTray: Field = (x, y, z) => Math.max(tray(x - dx, z) - 0.001, 0.6 + dy - y);
    const skin = split(polygonise(console_, at(2.06, 0.28, -0.19), at(3.22, 0.72, 0.19), h), inTray, console_);
    for (const [name, mesh] of groupBy(skin, (x, y, z) => (inTray(x, y, z) < 0 ? 'rubber' : 'dashLower'))) parts.push(finish(name, mesh, console_));
  }
  parts.push(patch(console_, 'decor', roundPolygon(rect(2.415, -0.118, 2.77, 0.118), 0.012), fromAbove, { size: 0.03, lift: 0.0022 }));
  parts.push(ribbon(console_, 'gap', [[2.415, 0], [2.6, 0], [2.77, 0]].map(([x]): V2 => [x!, 0.0]), 0.0016, fromAbove, { lift: 0.0028, step: 0.03 }));
  both((s) => tube('metal', trace(console_, spline([[2.17, s * 0.112], [2.2, s * 0.121], [2.45, s * 0.1265], [2.78, s * 0.1265]], 10), fromAbove, 0.002, 0.012), 0.0031, 10));
  parts.push(tube('metal', trace(console_, [[2.406, -0.09], [2.406, 0.09]], fromAbove, 0.0045, 0.02), 0.0055, 12));
  parts.push(...chargingMat(at(2.305, 0.635, 0), upright));
  parts.push(...crystalDial(at(2.478, 0.652, 0), 1, upright));
  const armrest: Field = (x, y, z) => {
    const u = x - 2.955 - dx, w = Math.abs(z);
    let d = box(u, y - 0.657 - dy + 0.35 * z * z, z, 0.182, 0.046, 0.137, 0.034);
    if (d < 0.03) d += 0.004 * Math.exp(-(((y - 0.652 - dy) / 0.0045) ** 2));
    return Math.max(d, w - 0.14) * 0.9;
  };
  parts.push(blob('door', armrest, at(2.72, 0.58, -0.17), at(3.18, 0.74, 0.17), h * 0.9));
  both((s) => stitches('stitch', trace(armrest, [[2.81, s * 0.115], [3.1, s * 0.115]], fromAbove, 0.0003)));
  return { console_, armrest, parts };
}
