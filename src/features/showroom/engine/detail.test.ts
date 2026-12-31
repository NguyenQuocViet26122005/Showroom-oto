import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import { lightest, Piece, Sight, type Level } from './detail';

const levels: Level[] = [[0, 900, 0], [900, 300, 9], [1200, 90, 22]];

it('takes the lightest version that strays no further than allowed', () => {
  expect(lightest(levels, 0.0001)).toBe(levels[0]);
  expect(lightest(levels, 0.001)).toBe(levels[1]);
  expect(lightest(levels, 0.01)).toBe(levels[2]);
});

it('leaves out what is behind the camera and draws the full shape close by', () => {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  geometry.userData.levels = levels;
  const car = new THREE.Group(), mesh = new THREE.Mesh(geometry), piece = new Piece(mesh, car);
  const look = (z: number, towards: number) => {
    const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 50);
    camera.position.set(0, 0, z);
    camera.lookAt(0, 0, z + towards);
    camera.updateMatrixWorld();
    piece.fit(new Sight().from(camera, car, 292)); // 0.32 points stray as far as 0.8 of 730
  };
  look(5, 1);
  expect(mesh.visible).toBe(false);
  look(5, -1);
  expect(mesh.visible).toBe(true);
  expect(geometry.drawRange.count).toBe(90);
  look(0.8, -1);
  expect(geometry.drawRange).toMatchObject({ start: 0, count: 900 });
});

it('leaves out a wide part just behind the visitor who looks down', () => {
  const car = new THREE.Group(), camera = new THREE.PerspectiveCamera(68, 2.1, 0.03, 60);
  camera.position.set(0.6, 1.34, 0);
  camera.lookAt(-0.4, 1.09, 0);
  camera.updateMatrixWorld();
  const sight = new Sight().from(camera, car, 730);
  expect(sight.sees(new THREE.Box3(new THREE.Vector3(0.73, 0.5, -0.65), new THREE.Vector3(2.13, 1.4, 0.65)))).toBe(false);
  expect(sight.sees(new THREE.Box3(new THREE.Vector3(-1, 0.5, -0.9), new THREE.Vector3(0.5, 1.2, 0.9)))).toBe(true);
});

// A list that runs past the end, or into another version, would draw a torn car
it.each(['es90', 'ex90', 'es90-interior', 'ex90-interior'])('%s stores its versions one after the other', async (id) => {
  const file = await readFile(`public/models/${id}.glb`);
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(new Uint8Array(file).buffer, '');
  let layered = 0;
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const list = (o.geometry as THREE.BufferGeometry).userData.levels as Level[] | undefined;
    if (!list) return;
    layered++;
    let next = 0;
    for (const [start, count] of list) {
      expect(start).toBe(next);
      expect(count % 3).toBe(0);
      next += count;
    }
    expect(next).toBe((o.geometry as THREE.BufferGeometry).index!.count);
  });
  expect(layered).toBeGreaterThan(10);
});
