import * as THREE from 'three';
import { expect, it } from 'vitest';
import { lookFromBelow } from './floor-mirror';

it('sees each point where the floor would show it, upside down', () => {
  const main = new THREE.PerspectiveCamera(24, 1.8, 0.5, 60), below = new THREE.PerspectiveCamera();
  main.position.set(0.4, 1.9, 13);
  main.lookAt(0, 0.62, 0);
  main.setViewOffset(1536, 730, 240, -30, 1536, 730); // the car is not in the middle of the canvas
  main.updateMatrixWorld();
  lookFromBelow(below, main);
  expect(below.matrixWorld.determinant()).toBeCloseTo(1);
  for (const [x, y, z] of [[2.1, 0.4, 0.9], [-2.4, 1.5, -0.6]] as const) {
    const inFloor = new THREE.Vector3(x, -y, z).project(main), seen = new THREE.Vector3(x, y, z).project(below);
    expect(seen.x).toBeCloseTo(inFloor.x);
    expect(seen.y).toBeCloseTo(-inFloor.y);
    expect(seen.z).toBeCloseTo(inFloor.z);
  }
});
