import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { expect, it } from 'vitest';
import type { Grains } from './grains';
import { CarPaint, createExteriorMaterials, createInteriorMaterials } from './materials';

/** The material names stored in a GLB: its first chunk is JSON. */
function materialsIn(file: string): string[] {
  const glb = readFileSync(`public/models/${file}.glb`);
  const { materials } = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12))) as { materials: { name: string }[] };
  return materials.map((m) => m.name);
}

const texture = new THREE.Texture();
const paint = new CarPaint();
const anyTexture = <T extends object>() => new Proxy({} as T, { get: () => texture });
const interior = createInteriorMaterials(anyTexture<Parameters<typeof createInteriorMaterials>[0]>(), anyTexture<Grains>(), texture, paint.sweep.uCarInverse);
const exterior = { ...createExteriorMaterials(paint, texture), lining: interior.lining! };

// One unknown name stops the whole model from loading
it.each([['es90', exterior], ['ex90', exterior], ['es90-interior', interior], ['ex90-interior', interior]])('dresses every part of %s', (file, known) => {
  expect(materialsIn(file).filter((name) => !(name in known))).toEqual([]);
});
