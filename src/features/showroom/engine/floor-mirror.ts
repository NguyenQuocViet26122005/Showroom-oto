import * as THREE from 'three';
import type { CarModel } from './car-model';

/** The parts of the car that the floor shows are on this layer. */
export const MIRROR_LAYER = 2;

/** Texels per point of the page. The picture is soft, except right at the tyres. */
const DENSITY = 0.8;
const FLIP = new THREE.Matrix4().makeScale(1, -1, 1);

/** The same view from under the floor, upside down so that it stays a proper camera. */
export function lookFromBelow(camera: THREE.PerspectiveCamera, main: THREE.PerspectiveCamera) {
  camera.fov = main.fov;
  camera.matrixWorld.multiplyMatrices(FLIP, main.matrixWorld).multiply(FLIP);
  camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  camera.projectionMatrix.copy(FLIP).multiply(main.projectionMatrix).multiply(FLIP);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
}

/** The car as the polished floor shows it: drawn once more from below the floor, small and without its cabin. */
export class FloorMirror {
  private readonly target = new THREE.WebGLRenderTarget(4, 4, {
    colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
  });
  private readonly camera = new THREE.PerspectiveCamera();
  private readonly clear = new THREE.Color();
  /** For the floor in room.ts. */
  readonly uniforms = {
    uMirror: { value: this.target.texture },
    /** From pixels of the canvas to the picture. */
    uMirrorPixel: { value: new THREE.Vector2() },
    /** Cosine and sine of the turntable, and half the length and width of the car. */
    uMirrorCar: { value: new THREE.Vector4(1, 0, 1, 1) },
    /** Where the turntable stands, how far along it the car is, and texels per unit of slope. */
    uMirrorAt: { value: new THREE.Vector3() },
    /** 0 without a picture, up to 1. */
    uMirrorOn: { value: 0 },
  };
  /** Fades the picture in once its programs are there. */
  strength = 0;

  constructor() {
    this.camera.layers.set(MIRROR_LAYER);
    this.camera.matrixAutoUpdate = this.camera.matrixWorldAutoUpdate = false;
  }

  /** Asks for the programs that `draw` will need. */
  compile(renderer: THREE.WebGLRenderer, scene: THREE.Scene, car: THREE.Object3D): Promise<unknown> {
    renderer.setRenderTarget(this.target);
    const ready = renderer.compileAsync(car, this.camera, scene);
    renderer.setRenderTarget(null);
    return ready;
  }

  /** `width` and `height` are those of the picture in points, `ratio` its pixels per point. */
  draw(renderer: THREE.WebGLRenderer, scene: THREE.Scene, main: THREE.PerspectiveCamera, model: CarModel, turntable: THREE.Object3D, width: number, height: number, ratio: number) {
    const { camera, target, uniforms: u } = this;
    lookFromBelow(camera, main);
    u.uMirrorOn.value = this.strength > 0 && model.fitMirror(camera, height) ? this.strength : 0;
    if (!u.uMirrorOn.value) return;

    const w = Math.ceil(width * DENSITY), h = Math.ceil(height * DENSITY);
    if (target.width !== w || target.height !== h) target.setSize(w, h);
    const { rotation, position } = turntable, { length, width: wide } = model.car.size;
    u.uMirrorPixel.value.set(1 / (width * ratio), 1 / (height * ratio));
    u.uMirrorCar.value.set(Math.cos(rotation.y), Math.sin(rotation.y), length / 2 - 0.25, wide / 2 - 0.12);
    u.uMirrorAt.value.set(position.x, model.group.position.x, (h / 2) * main.projectionMatrix.elements[5]!);

    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clear);
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.clear, alpha);
  }

  dispose() { this.target.dispose(); }
}
