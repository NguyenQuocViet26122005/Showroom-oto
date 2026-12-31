import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Car } from '@/data/cars';
import type { Upholstery } from '@/data/upholsteries';
import type { Grains } from './grains';
import { fetchModel } from './model-file';
import { createExteriorMaterials, createInteriorMaterials, tintInterior, type CarPaint } from './materials';
import { createBossBadge, createCentreScreen, createClusterScreen, createPlate, createWheelKeys } from './screens';
import { createGroundShadow } from './studio';

interface Shared { loader: GLTFLoader; paint: CarPaint; grains: Grains; cabinLight: THREE.Texture }

function dress(root: THREE.Object3D, materials: Record<string, THREE.Material>) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = (o.material as THREE.Material).name;
    const material = materials[name];
    if (!material) throw new Error(`The model uses an unknown material: ${name}`);
    o.material = material;
  });
}

/** One car on the turntable: body, wheels that roll, cabin and contact shadow. */
export class CarModel {
  readonly group = new THREE.Group();
  private readonly wheels: THREE.Group[] = [];
  private readonly radius: number;
  private readonly shadow: THREE.Mesh;
  private cabin: Promise<void> | null = null;
  cabinReady = false;

  private constructor(
    readonly car: Car,
    body: THREE.Object3D,
    private readonly shared: Shared,
    private readonly exterior: Record<string, THREE.Material>,
    private readonly interior: Record<string, THREE.Material>,
  ) {
    dress(body, exterior);
    this.shadow = createGroundShadow(car);
    this.group.add(body, this.shadow);
    this.group.updateMatrixWorld(true);
    let radius = 0.35;
    for (const wheel of [0, 1, 2, 3].map((i) => body.getObjectByName(`wheel_${i}`))) {
      if (!wheel) continue;
      const box = new THREE.Box3().setFromObject(wheel), hub = new THREE.Group();
      box.getCenter(hub.position);
      radius = (box.max.y - box.min.y) / 2;
      this.group.add(hub);
      hub.updateMatrixWorld(true);
      hub.attach(wheel);
      this.wheels.push(hub);
    }
    this.radius = radius;
  }

  static async load(car: Car, shared: Shared, onProgress: (ratio: number) => void): Promise<CarModel> {
    const gltf = await shared.loader.parseAsync(await fetchModel(car.id, onProgress), '');
    const exterior = createExteriorMaterials(shared.paint, createPlate(car));
    const interior = createInteriorMaterials(
      { main: createCentreScreen(car), cluster: createClusterScreen(), badge: createBossBadge(car), ...createWheelKeys() },
      shared.grains, shared.cabinLight, shared.paint.sweep.uCarInverse,
    );
    exterior.lining = interior.lining!;
    return new CarModel(car, gltf.scene, shared, exterior, interior);
  }

  /** The cabin is a second file, so the car itself can appear sooner. */
  loadCabin(onProgress: (ratio: number) => void): Promise<void> {
    this.cabin ??= fetchModel(`${this.car.id}-interior`, onProgress).then((file) => this.shared.loader.parseAsync(file, '')).then(({ scene }) => {
      dress(scene, this.interior);
      this.group.add(scene);
      this.cabinReady = true;
    }).catch((error: unknown) => {
      this.cabin = null; // allow another try
      throw error;
    });
    return this.cabin;
  }

  setUpholstery(upholstery: Upholstery) {
    tintInterior(this.interior, upholstery);
  }

  /** From inside, the windows should be clear and seen from their back faces. */
  setInside(inside: boolean) {
    const glass = this.exterior.glass as THREE.MeshPhysicalMaterial;
    glass.side = inside ? THREE.BackSide : THREE.FrontSide;
    glass.opacity = inside ? 0.1 : 0.72;
    this.shadow.visible = !inside;
  }

  /** Moves the car along its own length and rolls the wheels to match. */
  drive(x: number) {
    this.group.position.x = x;
    for (const hub of this.wheels) hub.rotation.z = -x / this.radius;
  }

  dispose() {
    const materials = new Set([...Object.values(this.exterior), ...Object.values(this.interior)]);
    this.group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
    for (const m of materials) {
      if ('map' in m && m.map instanceof THREE.Texture) m.map.dispose();
      m.dispose();
    }
    (this.shadow.material as THREE.Material).dispose();
  }
}
