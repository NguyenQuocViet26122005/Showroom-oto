import { mix, type V2 } from '../lib/math.ts';
import type { Part } from '../lib/mesh.ts';
import { circle, roundPolygon } from '../lib/shapes2d.ts';
import { lathe, plate } from '../lib/solid.ts';

export interface WheelSpec { radius: number; rim: number; arch: number; face: number; style: 'spoke5' | 'turbine5' }

const polar = (r: number, degrees: number): V2 => [r * Math.cos((degrees * Math.PI) / 180), r * Math.sin((degrees * Math.PI) / 180)];

/** A strip of constant width along a bent line, as an outline. */
function strip(line: V2[], width: number): V2[] {
  const side = (sign: number) => line.map((p, i): V2 => {
    const a = line[Math.max(0, i - 1)]!, b = line[Math.min(line.length - 1, i + 1)]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [p[0] - ((b[1] - a[1]) / l) * sign * width * 0.5, p[1] + ((b[0] - a[0]) / l) * sign * width * 0.5];
  });
  return [...side(1), ...side(-1).reverse()];
}

/** The arc of the rim between two angles, so a facet ends flush with the lip. */
const arc = (r: number, from: number, to: number, n = 6) => Array.from({ length: n + 1 }, (_, i) => polar(r, mix(from, to, i / n)));

/** One wheel around the z axis, outer face towards +z, centred on the tyre. */
export function buildWheel({ style, radius: R, rim }: WheelSpec): Part[] {
  const half = 0.1225;
  const groove = (z: number): V2[] => [[z - 0.006, R - 0.001], [z - 0.005, R - 0.007], [z + 0.005, R - 0.007], [z + 0.006, R - 0.001]];
  const wall = R - rim;
  const tyre: V2[] = [
    [half - 0.021, rim - 0.004], [half - 0.008, rim + 0.004], [half - 0.001, rim + wall * 0.26], [half, rim + wall * 0.5], [half - 0.004, rim + wall * 0.74], [half - 0.014, R - 0.01], [half - 0.026, R - 0.003],
    ...[0.058, 0.02, -0.02, -0.058].flatMap((z) => groove(z).reverse()),
    [-half + 0.026, R - 0.003], [-half + 0.014, R - 0.01], [-half + 0.004, rim + wall * 0.74], [-half, rim + wall * 0.5], [-half + 0.001, rim + wall * 0.26], [-half + 0.008, rim + 0.004], [-half + 0.021, rim - 0.004],
  ];
  const lip: V2[] = [[half - 0.026, rim + 0.001], [half - 0.0165, rim], [half - 0.0155, rim - 0.0045], [half - 0.021, rim - 0.008]];
  const barrel: V2[] = [[half - 0.021, rim - 0.007], [half - 0.05, rim - 0.02], [0, rim - 0.034], [-half + 0.02, rim - 0.022], [-half + 0.018, rim]];
  const parts: Part[] = [
    lathe('tyre', tyre, 112),
    // Raised rings that frame the lettering band on the sidewall
    lathe('tyre', [[half - 0.004, rim + wall * 0.18], [half + 0.0015, rim + wall * 0.21], [half + 0.0015, rim + wall * 0.25], [half - 0.003, rim + wall * 0.28]], 96),
    lathe('tyre', [[half - 0.005, rim + wall * 0.7], [half - 0.0005, rim + wall * 0.72], [half - 0.0015, rim + wall * 0.76], [half - 0.008, rim + wall * 0.79]], 96),
    lathe('rimBright', lip.reverse(), 112),
    lathe('rimDark', barrel.reverse(), 72),
    // Vented disc with its bell, and the drum of the hub behind the spokes
    lathe('disc', [[0.006, 0.082], [0.006, 0.196], [0.001, 0.198], [-0.021, 0.198], [-0.026, 0.196], [-0.026, 0.082]], 64),
    lathe('rimDark', [[0.034, 0.0], [0.034, 0.078], [-0.03, 0.09]], 40),
    plate('caliper', roundPolygon([[-0.222, -0.09], [-0.142, -0.082], [-0.142, 0.082], [-0.222, 0.09]], 0.018), () => 0.03, 0.074, 0.005),
  ];

  const edge = rim - 0.0075;
  /** Spoke faces fall gently from the lip to the hub. */
  const dish = (r: number) => 0.0785 + 0.0245 * Math.min(1, r / edge) ** 1.7;
  const spin = (points: V2[], a: number): V2[] => points.map(([x, y]) => [Math.cos(a) * x - Math.sin(a) * y, Math.sin(a) * x + Math.cos(a) * y]);
  const at = (r: number, degrees: number) => polar(r * edge, degrees);
  // Machined facets lean a little, so the reflection moves across them as the wheel rolls.
  const facet = (a: number, tilt: number) => (r: number, x: number, y: number) => dish(r) + 0.0012 + tilt * (x * Math.cos(a) + y * Math.sin(a));

  if (style === 'spoke5') {
    // ES90: a slim black spoke edged in silver, carrying a bright wedge that opens towards the rim
    const lineA: V2[] = [at(1, 110), at(0.09, 106)];
    const lineB: V2[] = [at(1, 75.6), at(0.285, 99), at(0.085, 101)];
    const face: V2[] = [...arc(edge, 111, 74.6), at(0.28, 96), at(0.1, 84), at(0.1, 118)];
    const wedge: V2[] = [...arc(edge, 97, 79), at(0.56, 86.5)];
    const flap: V2[] = [...arc(edge, 74, 53), at(0.3, 84)];
    const web: V2[] = [...arc(edge, 116, 109), at(0.12, 112)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      parts.push(
        plate('rimDark', spin(face, a), (r) => dish(r) - 0.0035, 0.03, 0.002),
        plate('rimDark', spin(flap, a), (r) => dish(r) - 0.021, 0.012, 0.002),
        plate('rimDark', spin(web, a), (r) => dish(r) - 0.018, 0.012, 0.0015),
        plate('rimBright', spin(strip(lineA, 0.0048), a), (r) => dish(r) + 0.001, 0.012, 0.0008),
        plate('rimBright', spin(strip(lineB, 0.0048), a), (r) => dish(r) + 0.001, 0.012, 0.0008),
        plate('rimBright', spin(wedge, a), facet(a, -0.05), 0.012, 0.0012),
      );
    }
  } else {
    // EX90: broad blades that sweep round like a turbine, each with a fine double line down to the hub
    const line = (shift: number): V2[] => [at(1, 104 + shift), at(0.5, 107.5 + shift * 1.7), at(0.12, 100 + shift * 3)];
    const face: V2[] = [...arc(edge, 109, 66), at(0.4, 101), at(0.11, 70), at(0.11, 125), at(0.5, 115)];
    const blade: V2[] = [...arc(edge, 100.5, 75.5), at(0.47, 104)];
    const band: V2[] = [...arc(edge, 74, 67.5), at(0.41, 104.5), at(0.445, 105.5)];
    const flap: V2[] = [...arc(edge, 66, 45), at(0.35, 88)];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      parts.push(
        plate('rimDark', spin(face, a), (r) => dish(r) - 0.0035, 0.03, 0.002),
        plate('rimDark', spin(flap, a), (r) => dish(r) - 0.02, 0.012, 0.002),
        plate('rimBright', spin(strip(line(0), 0.0042), a), (r) => dish(r) + 0.001, 0.012, 0.0008),
        plate('rimBright', spin(strip(line(3.4), 0.0036), a), (r) => dish(r) + 0.001, 0.012, 0.0008),
        plate('rimBright', spin(blade, a), facet(a, -0.05), 0.012, 0.0012),
        plate('rimBright', spin(band, a), facet(a, 0.04), 0.012, 0.001),
      );
    }
  }
  // Centre cap
  parts.push(plate('rimDark', circle(0, 0, 0.037, 40), () => 0.0835, 0.04, 0.003));
  parts.push(lathe('rimBright', [[0.0836, 0.0235], [0.0846, 0.0242], [0.0846, 0.0258], [0.0836, 0.0265]], 40));
  return parts;
}
