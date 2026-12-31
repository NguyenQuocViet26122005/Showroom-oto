import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { mountWheels } from './wheels';

it.each(['es90', 'ex90'])('%s rolls all four rims and tyres without spinning the calipers', async (id) => {
  const file = await readFile(`public/models/${id}.glb`);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(file).buffer, '');
  const car = new THREE.Group().add(scene);
  const wheels = scene.children.filter((part) => part.name.startsWith('wheel_'));
  const find = (wheel: THREE.Object3D, name: string) =>
    wheel.children.find((p) => p instanceof THREE.Mesh && p.material.name === name) as THREE.Mesh;
  const parts = wheels.map((wheel) => ({
    tyre: find(wheel, 'tyre'), rim: find(wheel, 'rimBright'), brake: find(wheel, 'caliper'),
    radius: wheel.position.y,
  }));
  const mounted = mountWheels(scene, car, parts[0].brake.material as THREE.Material);
  car.updateMatrixWorld();
  const up = (mesh: THREE.Mesh) => new THREE.Vector3(0, 1, 0).transformDirection(mesh.matrixWorld);
  const before = parts.map(({ brake }) => brake.matrixWorld.clone());
  mounted.roll(-Math.PI * parts[0].radius / 2);
  car.updateMatrixWorld();
  expect(parts).toHaveLength(4);
  parts.forEach(({ tyre, rim, brake }, i) => {
    expect(up(tyre).x).toBeCloseTo(-1, 3);
    expect(up(rim).x).toBeCloseTo(-1, 3);
    expect(brake.matrixWorld.equals(before[i])).toBe(true);
  });
  mounted.roll(0);
  car.updateMatrixWorld();
  for (const { rim } of parts) expect(up(rim).y).toBeCloseTo(1);
});
