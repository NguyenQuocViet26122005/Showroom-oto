import * as THREE from 'three';

const flat = (color: number, opacity: number) =>
  new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false });

/** Quads and triangles lying on the floor, given as corner lists in polar form (radius, angle). */
function floorShapes(shapes: [number, number][][]): THREE.BufferGeometry {
  const pos: number[] = [], idx: number[] = [];
  for (const shape of shapes) {
    const start = pos.length / 3;
    for (const [r, a] of shape) pos.push(Math.sin(a) * r, 0.004, Math.cos(a) * r);
    for (let i = 1; i < shape.length - 1; i++) idx.push(start, start + i, start + i + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

const RADIUS = 2.81;

/** Degree marks that turn with the car, like the rim of a real display turntable. */
export function createDial(): THREE.Mesh {
  const marks: [number, number][][] = [];
  for (let d = 0; d < 360; d += 15) {
    const a = THREE.MathUtils.degToRad(d), long = d % 45 === 0;
    const w = (long ? 0.009 : 0.006) / RADIUS, r = long ? RADIUS - 0.1 : RADIUS - 0.05;
    marks.push([[r, a - w], [r, a + w], [RADIUS, a + w], [RADIUS, a - w]]);
  }
  const n = 180;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2, b = ((i + 1) / n) * Math.PI * 2;
    marks.push([[RADIUS, a], [RADIUS + 0.008, a], [RADIUS + 0.008, b], [RADIUS, b]]);
  }
  return new THREE.Mesh(floorShapes(marks), flat(0x3a2b2f, 0.24));
}

/** The two curved arrows either side of the car, from the original concept picture. */
export function createTurnArrows(): THREE.Mesh {
  const shapes: [number, number][][] = [];
  const r = RADIUS + 0.2, n = 28;
  for (const s of [1, -1]) {
    const from = 0.38, to = 0.72;
    for (let i = 0; i < n; i++) {
      const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n, wa = 0.007 + 0.009 * (i / n), wb = 0.007 + 0.009 * ((i + 1) / n);
      shapes.push([[r - wa, s * a], [r + wa, s * a], [r + wb, s * b], [r - wb, s * b]]);
    }
    shapes.push([[r - 0.066, s * to], [r + 0.066, s * to], [r, s * (to + 0.056)]]);
  }
  return new THREE.Mesh(floorShapes(shapes), flat(0x49363b, 0.58));
}
