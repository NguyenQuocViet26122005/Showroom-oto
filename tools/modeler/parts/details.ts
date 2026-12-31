import type { CarSpec } from '../cars/spec.ts';
import { cast, type Field } from '../lib/field.ts';
import { blob, box } from '../lib/solid.ts';
import type { V2 } from '../lib/math.ts';
import type { Part } from '../lib/mesh.ts';
import { fromFront, fromRear, patch, ribbon, trace, tube } from '../lib/project.ts';
import { circle, roundPolygon, spline } from '../lib/shapes2d.ts';

/** Small fittings that make the body read as a real car up close: wipers, washer jets, parking sensors, camera. */
export function buildDetails(spec: CarSpec, shell: Field): Part[] {
  const parts: Part[] = [];
  const y0 = Math.min(...spec.glass.screen.map((p) => p[1]));

  // Low sensor pod centred over the windscreen on the LiDAR-equipped cars.
  const roof = cast(shell, [2.37, 2.2, 0], [0, -1, 0]);
  if (roof) {
    const y0 = roof[1];
    const pod: Field = (x, y, z) => box(x - 2.37, y - y0 + 0.007, z, 0.124, 0.055, 0.151, 0.035);
    parts.push(blob('gloss', pod, [2.23, y0 - 0.08, -0.17], [2.51, y0 + 0.07, 0.17], 0.012));
    parts.push(patch(pod, 'lens', roundPolygon([[-0.12, y0 - 0.012], [0.12, y0 - 0.012], [0.107, y0 + 0.035], [-0.107, y0 + 0.035]], 0.01), fromFront, { lift: 0.002 }));
  }

  // Wipers rest along the bottom of the windscreen, one overlapping the other
  for (const [from, to, rise] of [[0.6, -0.06, 0.03], [-0.12, -0.62, 0.022]] as const) {
    const blade = spline([[from, y0 + 0.022], [(from + to) / 2, y0 + 0.032 + rise * 0.6], [to, y0 + 0.03 + rise]] as V2[], 12);
    parts.push(tube('cladding', trace(shell, blade, fromFront, 0.011, 0.012), 0.0065, 8));
    const arm: V2[] = [[from + 0.03, y0 - 0.004], [from - 0.12, y0 + 0.034], [(from + to) / 2, y0 + 0.036 + rise * 0.6]];
    parts.push(tube('cladding', trace(shell, spline(arm, 12), fromFront, 0.022, 0.012), (t) => 0.0085 - 0.004 * t, 8));
  }

  // Parking sensors front and rear, flush with the bumper
  const low = Math.max(...spec.intake.map((p) => p[1])) + 0.035;
  const wide = Math.max(...spec.intake.map((p) => p[0]));
  const dot = (z: number, y: number, project: typeof fromFront) => {
    parts.push(patch(shell, 'gloss', circle(z, y, 0.0105, 20), project, { size: 0.01, lift: 0.0016 }));
    parts.push(ribbon(shell, 'gap', circle(z, y, 0.0125, 28), 0.0022, project, { closed: true, step: 0.004, lift: 0.0018 }));
  };
  for (const s of [1, -1]) {
    dot(s * Math.min(wide + 0.05, 0.7), low - 0.07, fromFront);
    dot(s * 0.34, low, fromFront);
    dot(s * 0.3, spec.tail.plate.y - 0.24, fromRear(spec.length));
    dot(s * 0.66, spec.tail.plate.y - 0.22, fromRear(spec.length));
  }

  // Camera under the badge
  const eye = spec.emblem.y - spec.emblem.r - 0.028;
  parts.push(patch(shell, 'lens', circle(0, eye, 0.011, 24), fromFront, { size: 0.008, lift: 0.002 }));
  parts.push(ribbon(shell, 'chrome', circle(0, eye, 0.0065, 24), 0.0016, fromFront, { closed: true, step: 0.003, lift: 0.003 }));
  return parts;
}
