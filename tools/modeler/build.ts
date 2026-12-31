/**
 * Generates public/models/<car>.glb and <car>-interior.glb from the measurements in cars/.
 *   npm run models                     everything, one process per file
 *   npm run models -- es90             one car
 *   npm run models -- es90-interior    one file
 *   npm run models -- --draft          coarse and quick, for shaping work
 */
import { spawn } from 'node:child_process';
import { mkdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { cars as scene } from '../../src/data/cars.ts';
import { es90 } from './cars/es90.ts';
import { ex90 } from './cars/ex90.ts';
import type { CarSpec } from './cars/spec.ts';
import { writeGlb, type Node } from './lib/gltf.ts';
import { polygonise } from './lib/field.ts';
import type { V3 } from './lib/math.ts';
import { finish, merge, type Part } from './lib/mesh.ts';
import { buildExterior } from './parts/exterior.ts';
import { buildInterior } from './parts/interior.ts';
import { buildWheel } from './parts/wheel.ts';

const cars: CarSpec[] = [es90, ex90];
const jobs = new Map(cars.flatMap((car) => [
  [car.id as string, () => exterior(car)] as const,
  [`${car.id}-interior`, (): Node[] => [{ name: 'interior', cuts: around(car), parts: merge(buildInterior(car, draft ? 0.02 : 0.0105)).map(centred(car)) }]] as const,
]));

const args = process.argv.slice(2);
const draft = args.includes('--draft');
const wanted = args.filter((a) => !a.startsWith('--'));
const chosen = wanted.length ? [...jobs.keys()].filter((job) => wanted.includes(job) || wanted.includes(job.replace('-interior', ''))) : [...jobs.keys()];
if (!chosen.length) throw new Error(`Unknown model "${wanted.join(', ')}". Choose from: ${[...jobs.keys()].join(', ')}`);

if (args.includes('--worker')) await run(wanted[0]!);
else {
  const flags = ['--worker', ...(draft ? ['--draft'] : [])];
  const codes = await Promise.all(chosen.map((job) => new Promise<number>((done) =>
    spawn(process.execPath, [fileURLToPath(import.meta.url), job, ...flags], { stdio: 'inherit' }).on('close', (code) => done(code ?? 1)))));
  process.exitCode = Math.max(...codes);
}

/** Cuts the cabin just ahead of the visitor's eyes and just behind them. */
function around({ id }: CarSpec) { return [scene[id].eye[0] - 0.14, scene[id].eye[0] + 0.16]; }

/** The web scene puts the middle of the car at the origin. */
function centred(car: CarSpec) {
  return (p: Part): Part => ({ ...p, pos: p.pos.map((v, i) => (i % 3 === 0 ? v - car.length / 2 : v)) });
}

function exterior(car: CarSpec): Node[] {
  const { parts, shell } = buildExterior(car, draft ? 0.026 : 0.0155, draft);
  const track = car.wheel.face - 0.1225;
  const at = car.axles.flatMap((x): V3[] => [1, -1].map((side) => [x - car.length / 2, car.wheel.radius, side * track]));
  // A rough hull that is never drawn: it tells a pointer which part of the car it is over
  const touch = (x: number, y: number, z: number) => {
    const wheels = car.axles.map((a) => Math.max(Math.hypot(x - a, y - car.wheel.radius) - car.wheel.radius, Math.abs(Math.abs(z) - track) - 0.12));
    return Math.min(shell(x, y, z), ...wheels);
  };
  const hull = finish('hull', polygonise(touch, [-0.1, -0.05, -1.1], [car.length + 0.1, 1.9, 1.1], 0.045), touch);
  return [
    { name: 'hull', parts: [centred(car)(hull)] },
    { name: 'exterior', cuts: [-0.85, 0.85], parts: merge(parts).map(centred(car)) },
    { name: 'wheel', parts: merge(buildWheel(car.wheel)), at, turn: at.map((p) => (p[2] > 0 ? 0 : Math.PI)) },
  ];
}

async function run(job: string) {
  const start = performance.now();
  const folder = new URL('../../public/models/', import.meta.url);
  mkdirSync(folder, { recursive: true });
  const file = fileURLToPath(new URL(`${job}.glb`, folder));
  const triangles = await writeGlb(file, jobs.get(job)!());
  console.log(`${job}: ${Math.round(triangles / 1000)}k triangles, ${(statSync(file).size / 1024).toFixed(0)} KB, ${((performance.now() - start) / 1000).toFixed(1)} s`);
}
