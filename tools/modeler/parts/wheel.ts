import type { V2 } from '../lib/math.ts';
import type { Part } from '../lib/mesh.ts';
import { circle, roundPolygon } from '../lib/shapes2d.ts';
import { lathe, plate } from '../lib/solid.ts';

/** One wheel around the z axis, outer face towards +z, centred on the tyre. */
export function buildWheel(style: 'blade7' | 'petal5', radius: number): Part[] {
  const half = 0.1225, R = radius, rim = 0.262;
  const groove = (z: number): V2[] => [[z - 0.006, R - 0.001], [z - 0.005, R - 0.007], [z + 0.005, R - 0.007], [z + 0.006, R - 0.001]];
  const tyre: V2[] = [
    [half - 0.02, rim - 0.004], [half - 0.006, rim + 0.008], [half, rim + 0.035], [half - 0.001, rim + 0.06], [half - 0.008, R - 0.022], [half - 0.02, R - 0.008], [half - 0.036, R - 0.002],
    ...[0.058, 0.02, -0.02, -0.058].flatMap((z) => groove(z).reverse()),
    [-half + 0.036, R - 0.002], [-half + 0.02, R - 0.008], [-half + 0.008, R - 0.022], [-half + 0.001, rim + 0.06], [-half, rim + 0.035], [-half + 0.006, rim + 0.008], [-half + 0.02, rim - 0.004],
  ];
  const lip: V2[] = [[half - 0.024, rim], [half - 0.014, rim - 0.001], [half - 0.013, rim - 0.006], [half - 0.02, rim - 0.012]];
  const barrel: V2[] = [[half - 0.02, rim - 0.011], [half - 0.05, rim - 0.022], [0, rim - 0.034], [-half + 0.02, rim - 0.022], [-half + 0.018, rim]];
  const parts: Part[] = [
    lathe('tyre', tyre, 96),
    lathe('rimBright', lip.reverse(), 96),
    lathe('rimDark', barrel.reverse(), 72),
    lathe('disc', [[0.005, 0.07], [0.005, 0.185], [-0.022, 0.185], [-0.022, 0.07]], 64),
    lathe('rimDark', [[0.03, 0.0], [0.03, 0.075], [-0.03, 0.085]], 40),
    plate('caliper', roundPolygon([[-0.2, -0.075], [-0.13, -0.07], [-0.13, 0.07], [-0.2, 0.075]], 0.012), () => 0.026, 0.07, 0.004),
  ];
  const dish = (r: number) => 0.074 + 0.024 * (r / 0.25) ** 2;
  const turn = (points: V2[], a: number): V2[] => points.map(([r, t]) => [Math.cos(a) * r - Math.sin(a) * t, Math.sin(a) * r + Math.cos(a) * t]);

  if (style === 'blade7') {
    const under: V2[] = [[0.03, -0.022], [0.14, -0.034], [0.244, -0.058], [0.25, 0.0], [0.238, 0.082], [0.13, 0.048], [0.03, 0.022]];
    const bright: V2[] = [[0.06, -0.007], [0.15, -0.024], [0.243, -0.05], [0.25, -0.004], [0.247, 0.026], [0.15, 0.004], [0.06, 0.006]];
    const bright2: V2[] = [[0.115, 0.012], [0.246, 0.034], [0.239, 0.075], [0.135, 0.042]];
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.3;
      parts.push(plate('rimDark', turn(roundPolygon(under, 0.008, 3), a), (r) => dish(r) - 0.004, 0.034, 0.003));
      parts.push(plate('rimBright', turn(roundPolygon(bright, 0.004, 2), a), dish, 0.005, 0.0015));
      parts.push(plate('rimBright', turn(roundPolygon(bright2, 0.004, 2), a), dish, 0.005, 0.0015));
    }
  } else {
    const under: V2[] = [[0.03, -0.05], [0.12, -0.072], [0.236, -0.082], [0.25, 0.0], [0.222, 0.115], [0.12, 0.062], [0.03, 0.05]];
    const petal: V2[] = [[0.075, -0.004], [0.14, -0.042], [0.243, -0.056], [0.25, 0.0], [0.246, 0.042], [0.155, 0.03], [0.085, 0.022]];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.32;
      parts.push(plate('rimDark', turn(roundPolygon(under, 0.012, 3), a), (r) => dish(r) - 0.004, 0.034, 0.003));
      parts.push(plate('rimBright', turn(roundPolygon(petal, 0.008, 3), a), dish, 0.005, 0.0015));
    }
  }
  parts.push(plate('rimDark', circle(0, 0, 0.034, 40), () => 0.084, 0.03, 0.003));
  parts.push(lathe('rimBright', [[0.0842, 0.0205], [0.0854, 0.0212], [0.0854, 0.0238], [0.0842, 0.0245]], 40));
  return parts;
}
