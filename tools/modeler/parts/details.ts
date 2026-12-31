import type { CarSpec } from '../cars/spec.ts';
import { cast, type Field } from '../lib/field.ts';
import { curve, type V2 } from '../lib/math.ts';
import type { Part } from '../lib/mesh.ts';
import { fromFront, fromRear, fromTop, patch, ribbon, rod, trace, tube } from '../lib/project.ts';
import { circle, roundPolygon, spline } from '../lib/shapes2d.ts';

/** Small fittings that make the body read as a real car up close: wipers, washer jets, parking sensors, camera. */
export function buildDetails(spec: CarSpec, shell: Field): Part[] {
  const parts: Part[] = [];

  // Black scuttle between the bonnet and the windscreen
  const [p0, p1, p2] = spec.glass.screen as [V2, V2, V2];
  const foot = curve([[-0.95, p2[1]], [-p2[0], p2[1]], [-p1[0], p1[1]], p0, p1, p2, [0.95, p2[1]]], 0.05);
  const inPlan = (gap: number, wide: number): V2[] => Array.from({ length: 41 }, (_, i): V2 => {
    const z = (i / 20 - 1) * wide, hit = cast(shell, [-0.6, foot(z) + 0.014, z], [1, 0, 0]);
    return [(hit?.[0] ?? 1.5) - gap, z];
  });
  parts.push(ribbon(shell, 'cladding', inPlan(0.016, p2[0] - 0.012), 0.036, fromTop, { step: 0.016, lift: 0.0028 }));
  parts.push(ribbon(shell, 'gap', [[spec.hoodSide.at(-1)![0], -spec.hoodSide.at(-1)![1]], ...inPlan(0.036, 0.72), spec.hoodSide.at(-1)!], 0.0048, fromTop, { step: 0.01, lift: 0.0018 }));

  // Wipers rest low along the windscreen, one after the other, on arms that rise from the scuttle
  for (const [from, to] of [[0.64, -0.03], [-0.09, -0.64]] as const) {
    const on = (t: number, up: number): V2 => { const z = from + (to - from) * t; return [z, foot(z) + up]; };
    parts.push(rod('cladding', trace(shell, spline([on(0, 0.017), on(0.3, 0.023), on(0.65, 0.029), on(1, 0.033)], 10), fromFront, 0.0095, 0.012), 0.0062, 8));
    parts.push(tube('cladding', trace(shell, spline([on(0.03, 0.0065), on(0.14, 0.022), on(0.3, 0.031), on(0.52, 0.031)], 10), fromFront, 0.02, 0.012), (t) => 0.0088 - 0.0042 * t, 10));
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
    dot(s * 0.3, Math.max(...spec.cladding.map((p) => p[1])) - 0.05, fromRear(spec.length));
    dot(s * 0.6, Math.max(...spec.cladding.map((p) => p[1])) - 0.06, fromRear(spec.length));
  }

  // Camera under the badge
  const eye = spec.emblem.y - spec.emblem.r - 0.028;
  parts.push(patch(shell, 'lens', circle(0, eye, 0.011, 24), fromFront, { size: 0.008, lift: 0.002 }));
  parts.push(ribbon(shell, 'chrome', circle(0, eye, 0.0065, 24), 0.0016, fromFront, { closed: true, step: 0.003, lift: 0.003 }));
  return parts;
}
