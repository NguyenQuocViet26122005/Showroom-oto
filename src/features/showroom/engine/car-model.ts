import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Car } from '@/data/cars';
import type { Upholstery } from '@/data/upholsteries';
import type { Grains } from './grains';
import { fetchModel } from './model-file';
import { createExteriorMaterials, createInteriorMaterials, tintInterior, type CarPaint } from './materials';
import { createBossBadge, createCentreScreen, createClusterScreen, createPlate, createWheelKeys } from './screens';
import { createGroundShadow } from './studio';
import { mountWheels } from './wheels';

interface Shared { loader: GLTFLoader; paint: CarPaint; grains: Grains; cabinLight: THREE.Texture }

// Large silhouettes remain visible through tinted windows. Small fittings need
// their detailed materials only when the camera is in the cabin.
const throughGlass = new Set(['seat', 'seatTop', 'seatPerf', 'dashTop', 'dashLower', 'door', 'decor', 'screen', 'wheel', 'black', 'mirror', 'carpet']);
const outsideOnly = new Set(['liner', 'grille', 'plate', 'tailLamp', 'lampClear', 'lampAmber', 'drl', 'chrome', 'cladding', 'roofGlass']);
const insideOnly = new Set(['sunroof']);

function dress(root: THREE.Object3D, materials: Record<string, THREE.Material>, hide: (name: string) => boolean) {
  const details: THREE.Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = (o.material as THREE.Material).name;
    const material = materials[name];
    if (!material) throw new Error(`The model uses an unknown material: ${name}`);
    o.material = material;
    if (hide(name)) details.push(o);
  });
  return details;
}

/** One car on the turntable: body, wheels that roll, cabin and contact shadow. */
export class CarModel {
  readonly group = new THREE.Group();
  /** A rough outline of the car for the pointer to land on. */
  readonly solids: THREE.Mesh[] = [];
  private readonly wheels: ReturnType<typeof mountWheels>;
  private readonly shadow: THREE.Mesh;
  private readonly outsideDetails: THREE.Mesh[];
  private readonly insideDetails: THREE.Mesh[] = [];
  private cabinDetails: THREE.Mesh[] = [];
  private inside = false;
  private readonly rearView = new THREE.WebGLRenderTarget(512, 120);
  private mirrorDirty = true;
  private trim = '';
  private cabin: Promise<void> | null = null;
  cabinReady = false;

  private constructor(
    readonly car: Car,
    body: THREE.Object3D,
    private readonly shared: Shared,
    private readonly exterior: Record<string, THREE.Material>,
    private readonly interior: Record<string, THREE.Material>,
  ) {
    body.traverse((o) => { if (o instanceof THREE.Mesh && (o.material as THREE.Material).name === 'hull') { o.visible = false; this.solids.push(o); } });
    body.traverse((o) => { if (o instanceof THREE.Mesh && insideOnly.has((o.material as THREE.Material).name)) this.insideDetails.push(o); });
    this.outsideDetails = dress(body, exterior, (name) => outsideOnly.has(name));
    this.shadow = createGroundShadow(car);
    this.group.add(body, this.shadow);
    this.group.updateMatrixWorld(true);
    this.wheels = mountWheels(body, this.group, exterior.caliper);
  }

  static async load(car: Car, shared: Shared, onProgress: (ratio: number) => void): Promise<CarModel> {
    const gltf = await shared.loader.parseAsync(await fetchModel(car.id, onProgress), '');
    const interior = createInteriorMaterials(
      { main: createCentreScreen(car), cluster: createClusterScreen(), badge: createBossBadge(), ...createWheelKeys() },
      shared.grains, shared.cabinLight, shared.paint.sweep.uCarInverse,
    );
    const exterior = createExteriorMaterials(shared.paint, createPlate(car), interior);
    return new CarModel(car, gltf.scene, shared, exterior, interior);
  }

  /** The cabin is a second file, so the car itself can appear sooner. */
  loadCabin(onProgress: (ratio: number) => void): Promise<void> {
    this.cabin ??= fetchModel(`${this.car.id}-interior`, onProgress).then((file) => this.shared.loader.parseAsync(file, '')).then(({ scene }) => {
      this.cabinDetails = dress(scene, this.interior, (name) => !throughGlass.has(name));
      this.group.add(scene);
      this.setInside(this.inside);
      this.cabinReady = true;
    }).catch((error: unknown) => {
      this.cabin = null; // allow another try
      throw error;
    });
    return this.cabin;
  }

  setUpholstery(upholstery: Upholstery) {
    if (this.trim === upholstery.id) return;
    this.trim = upholstery.id;
    this.mirrorDirty = true;
    tintInterior(this.interior, upholstery, this.car.lining, this.shared.grains);
  }

  /** Gets the view from inside ready without holding up the picture. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene, pause: () => Promise<unknown>) {
    const { inside } = this;
    this.setInside(true); // the glass turns its other face, which is a program of its own
    const screen = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(this.rearView);
    const mirror = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    this.setInside(inside);
    await Promise.all([screen, mirror]);
    // Then the shapes and textures go to the graphics card, one part per frame
    const LAYER = 1, probe = new THREE.PerspectiveCamera();
    probe.layers.set(LAYER);
    const meshes: THREE.Mesh[] = [];
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
    for (const mesh of meshes) {
      await pause();
      const { visible, frustumCulled } = mesh;
      Object.assign(mesh, { visible: true, frustumCulled: false });
      mesh.layers.enable(LAYER);
      renderer.setRenderTarget(this.rearView);
      renderer.render(scene, probe);
      renderer.setRenderTarget(null);
      mesh.layers.disable(LAYER);
      Object.assign(mesh, { visible, frustumCulled });
    }
  }

  /** The mirror sees a fixed rearward view. Refresh only after a cabin change. */
  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    if (!this.inside || !this.cabinReady || !this.mirrorDirty) return;
    const mirror = this.interior.mirror as THREE.MeshBasicMaterial;
    const buffer = this.rearView;
    const camera = new THREE.PerspectiveCamera(14, buffer.width / buffer.height, 0.06, 60);
    const y = this.car.eye[1] + 0.14;
    camera.position.copy(this.group.localToWorld(new THREE.Vector3(-0.17, y, 0)));
    camera.lookAt(this.group.localToWorld(new THREE.Vector3(1.7, y - 0.19, 0)));
    const previous = renderer.getRenderTarget();
    mirror.visible = false;
    try {
      renderer.setRenderTarget(buffer);
      renderer.render(scene, camera);
    } finally {
      renderer.setRenderTarget(previous);
      mirror.visible = true;
    }
    if (!mirror.map) {
      buffer.texture.repeat.x = -1;
      buffer.texture.offset.x = 1;
      mirror.map = buffer.texture;
      mirror.needsUpdate = true;
    }
    this.mirrorDirty = false;
  }

  /** From inside, the windows should be clear and seen from their back faces. */
  setInside(inside: boolean) {
    this.inside = inside;
    for (const detail of this.cabinDetails) detail.visible = inside;
    for (const detail of this.outsideDetails) detail.visible = !inside;
    for (const detail of this.insideDetails) detail.visible = inside;
    this.wheels.show(!inside);
    const glass = this.exterior.glass as THREE.MeshPhysicalMaterial;
    glass.side = inside ? THREE.BackSide : THREE.FrontSide;
    glass.opacity = inside ? 0.05 : 0.59;
    const dark = this.exterior.glassDark as THREE.MeshPhysicalMaterial;
    dark.side = glass.side;
    dark.opacity = inside ? 0.34 : 0.88;
    this.shadow.visible = !inside;
  }

  /** Moves the car along its own length and rolls the wheels to match. */
  drive(x: number) {
    this.group.position.x = x;
    this.wheels.roll(x);
  }

  dispose() {
    this.rearView.dispose();
    const materials = new Set([...Object.values(this.exterior), ...Object.values(this.interior)]);
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    for (const m of materials) {
      if ('map' in m && m.map instanceof THREE.Texture && !m.map.isRenderTargetTexture) m.map.dispose();
      m.dispose();
    }
    const shadow = this.shadow.material as THREE.MeshBasicMaterial;
    shadow.map?.dispose();
    shadow.dispose();
  }
}
