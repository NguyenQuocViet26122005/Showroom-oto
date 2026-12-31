import * as THREE from 'three';

/**
 * One version of a part, as `layered` in tools/modeler/lib/gltf.ts stores it: where its triangles
 * start in the list, how many corners they have, and how far they stray from the full shape in 0.1 mm.
 */
export type Level = readonly [start: number, count: number, stray: number];

/** The lightest version that stays within `metres` of the full shape. The first one is that shape. */
export function lightest(levels: readonly Level[], metres: number): Level {
  let best = levels[0]!;
  for (const level of levels) if (level[2] / 1e4 <= metres && level[1] < best[1]) best = level;
  return best;
}

/** How far a part may stray, in points of the page: seen openly, through tinted glass, where it mirrors the room, and in the floor. */
export const OPEN = 0.32, TINTED = 0.65, GLOSSY = 0.22, SOFT = 2;

/** What a camera sees, in the car's own space. */
export class Sight {
  readonly eye = new THREE.Vector3();
  /** How many points of the page a metre takes up at a distance of one metre. */
  points = 1;
  private readonly frustum = new THREE.Frustum();
  private readonly around = new THREE.Box3();
  private readonly matrix = new THREE.Matrix4();
  private readonly corner = new THREE.Vector3();

  /** `height` is that of the picture in points. */
  from(camera: THREE.PerspectiveCamera, car: THREE.Object3D, height: number) {
    this.points = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(car.matrixWorld));
    this.matrix.invert();
    this.around.makeEmpty();
    for (let i = 0; i < 8; i++) this.around.expandByPoint(this.corner.set(i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1).applyMatrix4(this.matrix));
    this.eye.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(this.matrix.copy(car.matrixWorld).invert());
    return this;
  }

  /** The planes alone would keep a large box beside or behind the visitor, whose corners lie outside one plane each. */
  sees(box: THREE.Box3) { return this.around.intersectsBox(box) && this.frustum.intersectsBox(box); }
}

/** A part of a car that is drawn in no more detail than the screen can show, and only when in view. */
export class Piece {
  /** Wanted in the present view, whether or not the camera is turned to it. */
  shown = true;
  slack = OPEN;
  /** The nearest that any of it can be seen from, in metres. */
  nearest = 0.35;
  /** Left out while a metre takes up fewer points than this. */
  from = 0;
  private readonly box = new THREE.Box3();
  private readonly levels: readonly Level[] | undefined;

  constructor(readonly mesh: THREE.Mesh, car: THREE.Object3D) {
    this.levels = mesh.geometry.userData.levels as Level[] | undefined;
    if (this.levels) mesh.geometry.setDrawRange(this.levels[0]![0], this.levels[0]![1]); // never all versions at once
    mesh.geometry.computeBoundingBox();
    this.box.copy(mesh.geometry.boundingBox!).applyMatrix4(new THREE.Matrix4().copy(car.matrixWorld).invert().multiply(mesh.matrixWorld));
    mesh.frustumCulled = false; // `fit` does it with boxes, which leave out far more than balls around these long parts
  }

  /** Says whether it shows. */
  fit(sight: Sight, slack = this.slack): boolean {
    const away = Math.max(this.nearest, this.box.distanceToPoint(sight.eye));
    this.mesh.visible = this.shown && sight.points >= this.from * away && sight.sees(this.box);
    if (!this.mesh.visible || !this.levels) return this.mesh.visible;
    const [start, count] = lightest(this.levels, (slack * away) / sight.points);
    this.mesh.geometry.setDrawRange(start, count);
    return true;
  }
}
