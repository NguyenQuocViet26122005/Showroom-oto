import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Car } from '@/data/cars';
import type { Upholstery } from '@/data/upholsteries';
import { GLOSSY, OPEN, Piece, Sight, SOFT, TINTED } from './detail';
import { MIRROR_LAYER } from './floor-mirror';
import type { Grains } from './grains';
import { fetchModel } from './model-file';
import { createExteriorMaterials, createInteriorMaterials, tintInterior, type CarPaint } from './materials';
import { createBossBadge, createCentreScreen, createClusterScreen, createPlate, createWheelKeys } from './screens';
import { createGroundShadow } from './studio';
import { mountWheels } from './wheels';

interface Shared { loader: GLTFLoader; paint: CarPaint; grains: { maps: Grains; ready: Promise<unknown> }; cabinLight: THREE.Texture }
type Pause = () => Promise<unknown>;

// Large silhouettes remain visible through tinted windows, and small fittings from close by.
const throughGlass = new Set(['seat', 'seatTop', 'seatPerf', 'dashTop', 'dashLower', 'door', 'decor', 'screen', 'wheel', 'black', 'mirror', 'carpet']);
const throughGlassNear = new Set(['stitch', 'seam', 'thread', 'metal', 'webbing', 'headliner', 'lining', 'cluster', 'badge', 'crystal', 'rubber', 'speaker', 'release']);
/** Points of the page per metre from which they can be told apart. */
const NEAR = 240;
const outsideOnly = new Set(['lens', 'liner', 'grille', 'plate', 'tailLamp', 'lampClear', 'lampAmber', 'drl', 'chrome', 'cladding', 'roofGlass']);
const insideOnly = new Set(['sunroof']);
const glossy = new Set(['paint', 'gloss']);
/** What the soft picture in the floor needs to look right. */
const inFloor = new Set(['paint', 'gloss', 'cladding', 'glass', 'glassDark', 'grille', 'lens', 'drl', 'tailLamp', 'plate', 'tyre', 'rimBright', 'rimDark']);
/** Solid cabin parts from the nearest to the furthest, so that hidden pixels are not worked out first. */
const nearFirst = ['wheel', 'black', 'seatTop', 'seat', 'seatPerf', 'dashTop', 'decor', 'door', 'dashLower'];

function dress(root: THREE.Object3D, materials: Record<string, THREE.Material>, each: (mesh: THREE.Mesh, name: string) => void) {
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = (o.material as THREE.Material).name;
    const material = materials[name];
    if (!material) throw new Error(`The model uses an unknown material: ${name}`);
    o.material = material;
    each(o, name);
  });
}

/** The same shape in the graphics card's memory, of which another part can be drawn. */
function ownRange(shape: THREE.BufferGeometry): THREE.BufferGeometry {
  const own = new THREE.BufferGeometry().setIndex(shape.index);
  for (const [name, attribute] of Object.entries(shape.attributes)) own.setAttribute(name, attribute);
  own.userData = shape.userData;
  return own;
}

/** Parts that stay where they are need no new matrix for every picture. */
function freeze(root: THREE.Object3D) {
  root.traverse((o) => { o.updateMatrix(); o.matrixAutoUpdate = false; });
}

/** One car on the turntable: body, wheels that roll, cabin and contact shadow. */
export class CarModel {
  readonly group = new THREE.Group();
  /** A rough outline of the car for the pointer to land on. */
  readonly solids: THREE.Mesh[] = [];
  private readonly wheels: ReturnType<typeof mountWheels>;
  private readonly shadow: THREE.Mesh;
  /** Everything but the wheels, by the name of its material. */
  private readonly pieces: { piece: Piece; name: string; cabin: boolean }[] = [];
  private readonly rims: Piece[] = [];
  private readonly mirrored: Piece[] = [];
  private readonly sight = new Sight();
  private inside = false;
  private readonly rearView = new THREE.WebGLRenderTarget(512, 120);
  private mirrorDirty = true;
  private trim = '';
  private cabin: Promise<void> | null = null;
  cabinReady = false;
  /** The floor can show it without having to wait for its programs. */
  mirrorReady = false;

  private constructor(
    readonly car: Car,
    body: THREE.Object3D,
    private readonly shared: Shared,
    private readonly exterior: Record<string, THREE.Material>,
    private readonly interior: Record<string, THREE.Material>,
    shadow: THREE.Mesh,
  ) {
    dress(body, exterior, () => {});
    this.shadow = shadow;
    this.group.add(body, this.shadow);
    this.group.updateMatrixWorld(true);
    this.wheels = mountWheels(body, this.group, exterior.caliper!);
    this.group.updateMatrixWorld(true);
    const names = new Map(Object.entries(exterior).map(([name, material]) => [material, name]));
    this.group.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o === this.shadow) return;
      const name = names.get(o.material as THREE.Material)!;
      if (name === 'hull') { o.visible = false; this.solids.push(o); return; }
      let root: THREE.Object3D = o;
      while (root.parent !== this.group) root = root.parent!;
      // The four wheels share their shapes, but each chooses its own version
      if (root !== body) o.geometry = ownRange(o.geometry as THREE.BufferGeometry);
      const piece = new Piece(o, this.group);
      if (root === body) this.pieces.push({ piece, name, cabin: false });
      else this.rims.push(piece);
      if (inFloor.has(name)) { this.mirrored.push(piece); o.layers.enable(MIRROR_LAYER); }
    });
    freeze(body);
    this.setInside(false);
  }

  static async load(car: Car, shared: Shared, onProgress: (ratio: number) => void): Promise<CarModel> {
    const shadow = createGroundShadow(car);
    const [gltf] = await Promise.all([fetchModel(car.id, onProgress).then((file) => shared.loader.parseAsync(file, '')), shadow.ready]);
    const interior = createInteriorMaterials(
      { main: createCentreScreen(car), cluster: createClusterScreen(), badge: createBossBadge(), ...createWheelKeys() },
      shared.grains.maps, shared.cabinLight, shared.paint.sweep.uCarInverse,
    );
    const exterior = createExteriorMaterials(shared.paint, createPlate(car), interior);
    return new CarModel(car, gltf.scene, shared, exterior, interior, shadow.mesh);
  }

  /** The cabin is a second file, so the car itself can appear sooner. */
  loadCabin(onProgress: (ratio: number) => void): Promise<void> {
    const file = () => fetchModel(`${this.car.id}-interior`, onProgress).then((data) => this.shared.loader.parseAsync(data, ''));
    this.cabin ??= Promise.all([file(), this.shared.grains.ready]).then(([{ scene }]) => {
      this.group.add(scene);
      this.group.updateMatrixWorld(true);
      dress(scene, this.interior, (mesh, name) => this.pieces.push({ piece: new Piece(mesh, this.group), name, cabin: true }));
      freeze(scene);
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
    tintInterior(this.interior, upholstery, this.car.lining, this.shared.grains.maps);
  }

  /** Gets the view from inside ready without holding up the picture. */
  async warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene, pause: Pause) {
    const { inside } = this;
    this.setInside(true); // the glass turns its other face, which is a program of its own
    const screen = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(this.rearView);
    const mirror = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    this.setInside(inside);
    await Promise.all([screen, mirror]);
    await this.send(renderer, scene, pause);
  }

  /** Sends shapes, and with the cabin its textures, to the graphics card: one part per pause, so that no picture has to wait for all of them. */
  async send(renderer: THREE.WebGLRenderer, scene: THREE.Scene, pause: Pause) {
    const LAYER = 1, probe = new THREE.PerspectiveCamera(), aside = new THREE.WebGLRenderTarget(1, 1);
    probe.layers.set(LAYER);
    // Before the cabin is there, a plain material does: the real ones have no program for drawing aside yet
    const plain = this.cabinReady ? null : new THREE.MeshBasicMaterial();
    const meshes: THREE.Mesh[] = [];
    this.group.traverse((o) => { if (o instanceof THREE.Mesh && !this.solids.includes(o)) meshes.push(o); });
    for (const mesh of meshes) {
      await pause();
      const { visible } = mesh, { overrideMaterial } = scene, waiting = !this.group.parent;
      if (waiting) scene.add(this.group);
      mesh.visible = true;
      mesh.layers.enable(LAYER);
      scene.overrideMaterial = plain;
      renderer.setRenderTarget(aside);
      renderer.render(scene, probe);
      renderer.setRenderTarget(null);
      scene.overrideMaterial = overrideMaterial;
      mesh.layers.disable(LAYER);
      mesh.visible = visible;
      if (waiting) scene.remove(this.group);
    }
    aside.dispose();
    plain?.dispose();
  }

  /** The mirror sees a fixed rearward view. Refresh only after a cabin change, and before `fit` for the main view. */
  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene) {
    if (!this.inside || !this.cabinReady || !this.mirrorDirty) return;
    const mirror = this.interior.mirror as THREE.MeshBasicMaterial;
    const buffer = this.rearView;
    const camera = new THREE.PerspectiveCamera(14, buffer.width / buffer.height, 0.06, 60);
    const y = this.car.eye[1] + 0.14;
    camera.position.copy(this.group.localToWorld(new THREE.Vector3(-0.17, y, 0)));
    camera.lookAt(this.group.localToWorld(new THREE.Vector3(1.7, y - 0.19, 0)));
    camera.updateMatrixWorld();
    this.fit(camera, buffer.height * 2); // the mirror itself is drawn larger when zoomed in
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

  setInside(inside: boolean) {
    this.inside = inside;
    for (const { piece, name, cabin } of this.pieces) {
      piece.shown = inside ? cabin || !outsideOnly.has(name) : cabin ? throughGlass.has(name) || throughGlassNear.has(name) : !insideOnly.has(name);
      piece.from = cabin && !inside && !throughGlass.has(name) ? NEAR : 0;
      // From the seat, little of the body shows: the mirrors, the sills and the bonnet, through the windows
      piece.slack = cabin === inside ? (glossy.has(name) ? GLOSSY : OPEN) : inside ? OPEN * 2 : TINTED;
      piece.nearest = inside && !cabin ? 0.7 : 0.35;
      const { mesh } = piece, near = nearFirst.indexOf(name);
      mesh.visible = piece.shown;
      if (!(mesh.material as THREE.Material).transparent) mesh.renderOrder = cabin !== inside ? 0.5 : inside ? 0.01 * (near < 0 ? nearFirst.length : near) : 0;
    }
    this.wheels.show(!inside);
    // From inside, the windows should be clear and seen from their back faces
    const glass = this.exterior.glass as THREE.MeshPhysicalMaterial;
    glass.side = inside ? THREE.BackSide : THREE.FrontSide;
    glass.opacity = inside ? 0.05 : 0.59;
    const dark = this.exterior.glassDark as THREE.MeshPhysicalMaterial;
    dark.side = glass.side;
    dark.opacity = inside ? 0.34 : 0.88;
    this.shadow.visible = !inside;
  }

  /** Leaves out what this camera cannot see, and draws the rest no finer than it can show. `height` is that of the picture in points. */
  fit(camera: THREE.PerspectiveCamera, height: number) {
    const sight = this.sight.from(camera, this.group, height);
    for (const { piece } of this.pieces) piece.fit(sight);
    if (!this.inside) for (const rim of this.rims) rim.fit(sight);
  }

  /** The same for the picture in the floor. Says whether there is anything in it. */
  fitMirror(camera: THREE.PerspectiveCamera, height: number): boolean {
    const sight = this.sight.from(camera, this.group, height);
    let any = false;
    for (const piece of this.mirrored) if (piece.fit(sight, SOFT)) any = true;
    return any;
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
