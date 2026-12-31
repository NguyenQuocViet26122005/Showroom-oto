import type { Field } from '../lib/field.ts';
import type { V2 } from '../lib/math.ts';
import type { Part } from '../lib/mesh.ts';
import { fromFront, patch, ribbon, type Projector } from '../lib/project.ts';
import { roundPolygon } from '../lib/shapes2d.ts';

/** Half of an oval ring, thick at the sides and thin at the top like a serif O. */
function halfOval(side: 1 | -1): V2[] {
  const arc = (rx: number, ry: number) => Array.from({ length: 15 }, (_, i): V2 => {
    const a = -Math.PI / 2 + (i / 14) * Math.PI;
    return [side * rx * Math.cos(a), ry * Math.sin(a)];
  });
  return [...arc(0.62, 0.53), ...arc(0.36, 0.45).reverse()];
}

/** Outlines one unit tall, drawn after the wide serif capitals on the car. */
const serif: Record<string, V2[][]> = {
  V: [
    [[-0.72, 0.5], [-0.72, 0.41], [-0.61, 0.38], [-0.08, -0.5], [0.06, -0.5], [0.14, -0.3], [-0.2, 0.36], [-0.1, 0.41], [-0.1, 0.5]],
    [[0.16, 0.5], [0.16, 0.41], [0.36, 0.36], [0.04, -0.29], [0.08, -0.46], [0.55, 0.37], [0.7, 0.41], [0.7, 0.5]],
  ],
  O: [halfOval(1), halfOval(-1)],
  L: [
    [[-0.52, 0.5], [-0.52, 0.41], [-0.38, 0.37], [-0.38, -0.37], [-0.52, -0.41], [-0.52, -0.5], [0.5, -0.5], [0.56, -0.1], [0.46, -0.1], [0.36, -0.39], [-0.1, -0.39], [-0.1, 0.37], [0.06, 0.41], [0.06, 0.5]],
  ],
};

/** VOLVO in spaced serif capitals. Letters read left to right from outside the car. */
export function wordmark(shell: Field, project: Projector, y: number, half: number, tall: number, lift: number): Part[] {
  const mirror = project === fromFront ? 1 : -1;
  const pitch = (half * 2) / (project === fromFront ? 4.95 : 4.4);
  return [...'VOLVO'].flatMap((letter, i) => serif[letter]!.map((outline) =>
    patch(shell, 'chrome', outline.map(([a, b]): V2 => [mirror * ((i - 2) * pitch + a * tall), y + b * tall]), project, { size: 0.012, lift })));
}

/** Square-shouldered strokes of the model badge, one unit tall. */
const strokes: Record<string, V2[][]> = {
  E: [[[0.78, 0.5], [0, 0.5], [0, -0.5], [0.78, -0.5]], [[0, 0], [0.7, 0]]],
  S: [[[0.8, 0.5], [0.12, 0.5], [0, 0.38], [0, 0.12], [0.12, 0], [0.7, 0], [0.82, -0.12], [0.82, -0.38], [0.7, -0.5], [0, -0.5]]],
  X: [[[0, 0.5], [0.85, -0.5]], [[0.85, 0.5], [0, -0.5]]],
  9: [[[0.82, 0.02], [0.12, 0.02], [0, 0.12], [0, 0.38], [0.12, 0.5], [0.7, 0.5], [0.82, 0.38], [0.82, -0.38], [0.7, -0.5], [0.04, -0.5]]],
  0: [[[0.4, 0.5], [0.12, 0.5], [0, 0.38], [0, -0.38], [0.12, -0.5], [0.7, -0.5], [0.82, -0.38], [0.82, 0.38], [0.7, 0.5], [0.4, 0.5]]],
};

/** The model name on the hatch: bright letters, then the number cut into a bright plaque. */
export function badge(shell: Field, project: Projector, id: string, y: number, from: number): Part[] {
  const tall = 0.021, slant = 0.16;
  const [a, b, c, d] = [...id.toUpperCase()] as [string, string, string, string];
  // Seen from behind, left to right runs from +z to -z
  const place = (u: number, v: number): V2 => [from - (u + v * slant) * tall, y + v * tall];
  const write = (letter: string, at: number, material: string, width: number, size = 1, lift = 0.003) =>
    strokes[letter]!.map((line) => ribbon(shell, material, line.map(([u, v]) => place(at + u * size, v * size)), width, project, { step: 0.0025, lift }));
  return [
    ...write(a, 0, 'chrome', 0.0034), ...write(b, 1.12, 'chrome', 0.0034),
    patch(shell, 'chrome', roundPolygon([place(2.3, -0.64), place(4.85, -0.64), place(4.85, 0.64), place(2.3, 0.64)], 0.002), project, { size: 0.012, lift: 0.0026 }),
    ...write(c, 2.72, 'gap', 0.0036, 0.8, 0.0036), ...write(d, 3.72, 'gap', 0.0036, 0.8, 0.0036),
  ];
}
