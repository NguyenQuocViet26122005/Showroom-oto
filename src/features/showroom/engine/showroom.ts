import { gsap } from 'gsap';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { carIds, cars, type CarId } from '@/data/cars';
import type { Configuration } from '@/data/configuration';
import { findPaint, isCustomPaint } from '@/data/paints';
import { findUpholstery, upholsteries } from '@/data/upholsteries';
import { bearingFromYaw, START_YAW } from './bearing';
import { Sharpness } from './resolution';
import { coast, dragSpeed, mobileFraming } from './motion';
import { CarModel } from './car-model';
import { createGrains } from './grains';
import { CarPaint } from './materials';
import { createCabinEnvironment, createStudioEnvironment } from './studio';
import { createDial, createTurnArrows } from './turntable';

export type View = 'exterior' | 'interior';

export interface ShowroomEvents {
  /** Degrees around the car (0 is head-on), or degrees looked around in the cabin. */
  onTurn: (degrees: number) => void;
  onProgress: (ratio: number) => void;
  onReady: () => void;
  onThumbnails: (car: CarId, pictures: Record<string, string>) => void;
  onError: (error: unknown) => void;
}

const START_PITCH = 5;
const LOOK_YAW = 6, LOOK_PITCH = -14;
const DISTANCE = 9.6;
const PAINT_FROM = -3, PAINT_TO = 3.2;
const cabinOf = (car: CarId) => `${car}-interior`;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const { clamp, degToRad, radToDeg } = THREE.MathUtils;

/** Owns the 3D scene. React only tells it what was chosen and listens to `events`. */
export class Showroom {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  private readonly turntable = new THREE.Group();
  private readonly dial = createDial();
  private readonly arrows = createTurnArrows();
  private readonly landscape = new THREE.Mesh(
    new THREE.SphereGeometry(30, 64, 32),
    new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, toneMapped: false }),
  );
  private loadingLandscape = false;
  private readonly paint = new CarPaint();
  private readonly loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  private readonly grains = createGrains();
  private readonly cabinLight: THREE.Texture;
  private readonly models = new Map<CarId, Promise<CarModel>>();
  /** Share of each model file that has arrived, 0 to 1. */
  private readonly progress = new Map<string, number>();
  private readonly stop = new AbortController();
  private readonly resizer: ResizeObserver;

  private current: CarModel | null = null;
  private wanted: Configuration;
  private view: View = 'exterior';
  private readonly pose = { yaw: START_YAW, pitch: START_PITCH, zoom: 1, lookYaw: LOOK_YAW, lookPitch: LOOK_PITCH, push: 0 };
  private spin = 0;
  private lastBearing = -1;
  private frame = 0;
  private lastTime = 0;
  private readonly sharpness = new Sharpness();
  private readonly layout = { width: 0, height: 0, area: { x: 0, y: 0, width: 0, height: 0 } };
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private dragging = false;
  private readonly photographed = new Set<CarId>();
  private travel: gsap.core.Tween | null = null;
  private passage: gsap.core.Timeline | null = null;
  /** The view on screen; `view` is the one asked for, until the picture has dipped. */
  private shown: View = 'exterior';
  /** Where a running button or key turn will end, so that quick presses add up. */
  private goal: number | null = null;
  private failed = false;
  private contextLost = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** The part of the canvas that no panel covers; the car is centred in it. */
    private readonly clear: HTMLElement,
    start: Configuration,
    private readonly events: ShowroomEvents,
  ) {
    this.wanted = start;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.scene.environment = createStudioEnvironment(this.renderer);
    this.cabinLight = createCabinEnvironment(this.renderer);
    this.scene.add(this.turntable, this.dial, this.arrows);
    this.landscape.visible = false;
    this.landscape.rotation.y = Math.PI * 0.55;
    this.landscape.renderOrder = 2;
    this.turntable.add(this.landscape);
    this.paint.begin(findPaint(start.paint));

    const { signal } = this.stop;
    canvas.addEventListener('pointerdown', this.grab, { signal });
    canvas.addEventListener('wheel', this.wheel, { signal, passive: false });
    canvas.addEventListener('webglcontextlost', () => { this.contextLost = true; this.fail(new Error('The graphics context was lost')); }, { signal });
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(canvas.parentElement!);
    this.resizer.observe(clear);
    this.resize();
    void this.showCar(start.car);
  }

  // --- Choices ---------------------------------------------------------------------------

  apply(next: Configuration) {
    const { car, paint, upholstery } = this.wanted;
    this.wanted = next;
    if (next.paint !== paint) this.repaint(next.paint, isCustomPaint(next.paint) && isCustomPaint(paint));
    if (next.upholstery !== upholstery) {
      this.current?.setUpholstery(findUpholstery(next.upholstery));
      this.invalidate();
    }
    if (next.car !== car) void this.showCar(next.car);
  }

  /** The new colour travels along the car from nose to tail. */
  private repaint(id: string, mixing: boolean) {
    const front = this.paint.sweep.uFront;
    gsap.killTweensOf(front);
    this.paint.begin(findPaint(id));
    // While a custom colour is being mixed, follow the picker directly
    if (mixing || still() || this.view === 'interior') front.value = PAINT_TO;
    else gsap.fromTo(front, { value: PAINT_FROM }, { value: PAINT_TO, duration: 0.95, ease: 'power2.inOut', onUpdate: this.invalidate });
    this.invalidate();
  }

  private model(id: CarId): Promise<CarModel> {
    let model = this.models.get(id);
    if (!model) {
      model = CarModel.load(cars[id], { loader: this.loader, paint: this.paint, grains: this.grains, cabinLight: this.cabinLight }, (ratio) => this.track(id, ratio))
        .then(async (car) => {
          // Compile before starting the clock so the first visible wheel turns aren't skipped.
          if (!this.stop.signal.aborted) await this.renderer.compileAsync(car.group, this.camera, this.scene);
          return car;
        });
      model.then(() => this.track(id, 1), () => { this.models.delete(id); this.progress.delete(id); });
      this.models.set(id, model);
    }
    return model;
  }

  private async showCar(id: CarId) {
    this.failed = false;
    this.reportStatus();
    try {
      const leaving = this.current;
      const [next] = await Promise.all([this.model(id), leaving && this.view === 'exterior' ? this.driveOut(leaving) : null]);
      if (this.stop.signal.aborted || this.wanted.car !== id) return;
      if (this.current) this.turntable.remove(this.current.group);
      next.setUpholstery(findUpholstery(this.wanted.upholstery));
      next.setInside(this.shown === 'interior');
      this.current = next;
      this.turntable.add(next.group);
      if (this.view === 'exterior') void this.driveIn(next);
      else next.drive(0);
      this.invalidate();
      await this.fetchCabin(next);
      await this.until(() => !this.moving());
      this.whenIdle(() => { for (const other of carIds) void this.model(other).catch(() => {}); });
    } catch (error) {
      this.fail(error);
    }
  }

  /** The cabin comes second. If that fails, it only matters to someone who is going inside. */
  private async fetchCabin(model: CarModel) {
    const file = cabinOf(model.car.id);
    if (!model.cabinReady) {
      try {
        await model.loadCabin((ratio) => this.track(file, ratio));
      } catch (error) {
        this.progress.delete(file);
        if (model === this.current && this.view === 'interior') this.fail(error);
        return;
      }
      if (this.stop.signal.aborted) return;
      this.track(file, 1);
      model.setUpholstery(findUpholstery(this.wanted.upholstery));
      this.invalidate();
    }
    this.whenIdle(() => void this.photographCabin(model));
  }

  // --- What is still on its way --------------------------------------------------------------

  private track(file: string, ratio: number) {
    this.progress.set(file, ratio);
    this.reportStatus();
  }

  private reportStatus() {
    if (this.failed || this.stop.signal.aborted) return;
    const { car } = this.wanted;
    const files = this.view === 'interior' ? [car, cabinOf(car)] : [car];
    const ratio = files.reduce((sum, file) => sum + (this.progress.get(file) ?? 0), 0) / files.length;
    if (ratio < 1) this.events.onProgress(ratio);
    else this.events.onReady();
  }

  private fail(error: unknown) {
    if (this.stop.signal.aborted) return;
    this.failed = true;
    this.events.onError(error);
  }

  retry() {
    // A lost graphics context takes every texture with it; the address keeps the configuration
    if (this.contextLost) location.reload();
    else void this.showCar(this.wanted.car);
  }

  // --- Driving ---------------------------------------------------------------------------------

  private driveIn(model: CarModel) {
    // Keep the front axle in shot as the car brakes to a stop.
    return this.travelTo(model, 4.6, 0, { duration: 2.1, ease: 'power1.out' });
  }

  private driveOut(model: CarModel) {
    return this.travelTo(model, model.group.position.x, -8, { duration: 0.9, ease: 'power1.in' });
  }

  /** Only one car moves at a time: a new trip ends the one before it. */
  private travelTo(model: CarModel, from: number, to: number, how: { duration: number; ease: string }): Promise<void> {
    this.travel?.kill();
    model.drive(still() ? 0 : from);
    if (still()) return Promise.resolve();
    const at = { x: from };
    return new Promise((done) => {
      this.travel = gsap.to(at, { x: to, ...how, onUpdate: () => { model.drive(at.x); this.invalidate(); }, onComplete: () => { this.travel = null; done(); }, onInterrupt: done });
    });
  }

  /** Steps in or out behind a short dip of the picture. */
  setView(view: View) {
    if (view === this.view) return;
    this.view = view;
    if (view === 'interior') this.loadLandscape();
    this.spin = 0;
    this.reportStatus();
    if (view === 'interior' && this.current && !this.current.cabinReady) void this.fetchCabin(this.current);
    const quick = still();
    this.passage?.kill();
    gsap.killTweensOf([this.canvas, this.pose]);
    this.goal = null;
    this.passage = gsap.timeline({ onComplete: () => { this.passage = null; } })
      .to(this.canvas, { opacity: 0, duration: quick ? 0.08 : 0.2, ease: 'power1.in' })
      .to(this.pose, { push: quick ? 0 : 1, duration: 0.2, ease: 'power1.in', onUpdate: this.invalidate }, 0)
      .call(() => this.enter(view))
      .to(this.canvas, { opacity: 1, duration: quick ? 0.1 : 0.32, ease: 'power1.out' })
      .fromTo(this.pose, { push: quick ? 0 : 0.6 }, { push: 0, duration: 0.6, ease: 'power3.out', onUpdate: this.invalidate }, '<');
  }

  /** CC0 panorama from https://polyhaven.com/a/cloudy_cliffside_road.
   * Delay the download until the first cabin view. The studio is the fallback. */
  private loadLandscape() {
    if (this.loadingLandscape || this.landscape.material.map) return;
    this.loadingLandscape = true;
    new THREE.TextureLoader().load('cloudy-cliffside-road.webp', (map) => {
      this.loadingLandscape = false;
      if (this.stop.signal.aborted) { map.dispose(); return; }
      map.colorSpace = THREE.SRGBColorSpace;
      this.landscape.material.map = map;
      this.landscape.material.needsUpdate = true;
      this.invalidate();
    }, undefined, () => { this.loadingLandscape = false; });
  }

  private enter(view: View) {
    this.shown = view;
    const inside = view === 'interior';
    Object.assign(this.pose, inside ? { lookYaw: LOOK_YAW, lookPitch: LOOK_PITCH } : { zoom: 1 });
    this.current?.setInside(inside);
    this.dial.visible = this.arrows.visible = !inside;
    this.report();
    this.invalidate();
  }

  // --- Turning ---------------------------------------------------------------------------

  turnBy(degrees: number) {
    this.spin = 0;
    const key = this.view === 'exterior' ? 'yaw' : 'lookYaw';
    const to = Math.round((this.goal ?? this.pose[key]) + (key === 'yaw' ? degrees : -degrees));
    this.goal = to;
    gsap.to(this.pose, { [key]: to, duration: still() ? 0 : 0.5, ease: 'power3.out', overwrite: 'auto', onUpdate: this.invalidate, onComplete: () => { this.goal = null; } });
  }

  zoomBy(step: number) {
    this.pose.zoom = clamp(this.pose.zoom * (1 + step), 0.85, 1.9);
    this.invalidate();
  }

  private report() {
    const bearing = this.shown === 'exterior' ? bearingFromYaw(this.pose.yaw) : Math.round(((this.pose.lookYaw % 360) + 360) % 360) % 360;
    if (bearing === this.lastBearing) return;
    this.lastBearing = bearing;
    this.events.onTurn(bearing);
  }

  private grab = (down: PointerEvent) => {
    if (down.button !== 0 || this.dragging) return;
    this.dragging = true;
    this.spin = 0;
    this.goal = null;
    gsap.killTweensOf(this.pose, 'yaw,lookYaw');
    this.canvas.setPointerCapture(down.pointerId);
    let { clientX: x, clientY: y, timeStamp: t } = down;
    const free = down.pointerType !== 'touch'; // on touch, vertical moves scroll the page
    const release = new AbortController();
    const { signal } = release;
    this.canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId !== down.pointerId) return;
      const dx = e.clientX - x, dy = e.clientY - y, dt = Math.max(1, e.timeStamp - t);
      ({ clientX: x, clientY: y, timeStamp: t } = e);
      const p = this.pose, inside = this.shown === 'interior';
      const perPixel = inside ? 0.14 : (free ? 200 : 175) / Math.max(320, this.layout.area.width);
      if (inside) {
        p.lookYaw += dx * perPixel;
        if (free) p.lookPitch = clamp(p.lookPitch + dy * perPixel, -48, 34);
      } else {
        p.yaw += dx * perPixel;
        if (free) p.pitch = clamp(p.pitch + dy * 0.1, 1.5, 32);
      }
      this.spin = dragSpeed(this.spin, dx * perPixel, dt);
      this.invalidate();
    }, { signal });
    const end = (e: PointerEvent) => {
      if (e.pointerId !== down.pointerId) return;
      release.abort();
      this.dragging = false;
      if (e.type === 'pointercancel' || still() || e.timeStamp - t > 60) this.spin = 0;
      this.invalidate();
    };
    for (const type of ['pointerup', 'pointercancel'] as const) this.canvas.addEventListener(type, end, { signal });
  };

  private wheel = (e: WheelEvent) => {
    // Only where the page itself does not scroll
    if (this.shown === 'interior' || document.documentElement.scrollHeight > innerHeight + 1) return;
    e.preventDefault();
    this.zoomBy(-clamp(e.deltaY, -60, 60) * 0.0012);
  };

  // --- Drawing -----------------------------------------------------------------------------

  private invalidate = () => {
    if (!this.frame && !this.stop.signal.aborted) this.frame = requestAnimationFrame(this.tick);
  };

  private tick = (now: number) => {
    this.frame = 0;
    const elapsed = now - this.lastTime;
    const dt = Math.min(50, elapsed || 16);
    this.lastTime = now;
    if (!this.dragging && Math.abs(this.spin) > 0.002) {
      const step = coast(this.spin, dt);
      this.pose[this.shown === 'interior' ? 'lookYaw' : 'yaw'] += step.degrees;
      this.spin = step.speed;
      this.invalidate();
    }
    this.report();
    if (this.moving() && this.sharpness.sample(elapsed)) { this.redraw(); return; }
    this.place();
    this.renderer.render(this.scene, this.camera);
  };

  private resize() {
    const { clientWidth: w, clientHeight: h } = this.canvas.parentElement!;
    if (!w || !h) return;
    const outer = this.canvas.getBoundingClientRect(), inner = this.clear.getBoundingClientRect();
    Object.assign(this.layout, { width: w, height: h });
    Object.assign(this.layout.area, { x: inner.left - outer.left, y: inner.top - outer.top, width: inner.width, height: inner.height });
    this.redraw();
  }

  /** Sets the canvas size again and draws. A plain new frame only needs `invalidate`. */
  private redraw() {
    const { width, height } = this.layout;
    if (!width || !height || this.contextLost) return;
    this.renderer.setDrawingBufferSize(width, height, this.sharpness.ratio(width, height, devicePixelRatio));
    // Resizing clears the canvas, so draw in the same task
    this.place();
    this.renderer.render(this.scene, this.camera);
  }

  /** Puts the camera where the pose says, framed inside the uncovered part of the canvas. */
  private place(frame?: { width: number; height: number }) {
    const { camera, pose, turntable } = this;
    const W = frame?.width ?? this.layout.width, H = frame?.height ?? this.layout.height;
    const area = frame ? { x: 0, y: 0, width: W, height: H } : this.layout.area;
    if (!W || !H || !area.width) return;
    camera.aspect = W / H;
    camera.setViewOffset(W, H, W / 2 - (area.x + area.width / 2), H / 2 - (area.y + area.height / 2), W, H);
    turntable.rotation.y = degToRad(pose.yaw);
    this.landscape.visible = this.shown === 'interior' && !frame && !!this.landscape.material.map;
    const mobile = !frame && W < 1000 && this.shown === 'exterior' ? mobileFraming(turntable.rotation.y) : null;
    turntable.position.x = mobile?.offset ?? 0;
    this.dial.rotation.y = turntable.rotation.y;
    // Keep the floor markings centred and at a stable screen size while rotating.
    const floorScale = (mobile?.span ?? 5.94) / 5.94;
    this.dial.scale.setScalar(floorScale);
    this.arrows.scale.setScalar(floorScale);
    this.current?.group.updateWorldMatrix(true, false);

    if (this.shown === 'interior' && this.current) {
      const focal = Math.max(area.width / (2 * Math.tan(degToRad(43))), area.height / (2 * Math.tan(degToRad(33))));
      camera.fov = 2 * radToDeg(Math.atan(H / (2 * focal)));
      camera.near = 0.03;
      const [x, y, z] = this.current.car.eye, a = degToRad(pose.lookYaw), b = degToRad(pose.lookPitch);
      const ahead = this.ahead.set(-Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
      // Turning round, the visitor leans between the front seats to see the back row
      const lean = THREE.MathUtils.smoothstep(Math.abs(gsap.utils.wrap(-180, 180, pose.lookYaw)), 50, 125);
      const eye = this.eye.set(x + 0.1 * lean, y + 0.03 * lean, z * (1 - lean)).addScaledVector(ahead, -0.12 * pose.push);
      const target = this.target.copy(eye).add(ahead);
      camera.position.copy(this.current.group.localToWorld(eye)); // changes `eye` in place
      camera.lookAt(this.current.group.localToWorld(target));
    } else {
      const scale = Math.min(area.width / (mobile?.span ?? 5.94), area.height / (mobile ? 2.48 : 2.65)) * pose.zoom;
      camera.fov = 2 * radToDeg(Math.atan(H / (2 * scale * DISTANCE)));
      camera.near = 0.5;
      const b = degToRad(pose.pitch), far = DISTANCE * (1 - 0.22 * pose.push);
      camera.position.set(0, 0.62 + Math.sin(b) * far, Math.cos(b) * far);
      camera.lookAt(0, 0.62, 0);
    }
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    if (this.current) this.paint.sweep.uCarInverse.value.copy(this.current.group.matrixWorld).invert();
    if (this.landscape.visible) this.current?.reflect(this.renderer, this.scene);
  }

  // --- Pictures ------------------------------------------------------------------------------

  /** Draws one frame at another size and hands it over before the browser can show it. */
  private picture(width: number, height: number, paintBackground: (g: CanvasRenderingContext2D) => void): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    if (this.canvas.width !== width || this.canvas.height !== height || this.renderer.getPixelRatio() !== 1)
      this.renderer.setDrawingBufferSize(width, height, 1);
    this.place({ width, height });
    this.renderer.render(this.scene, this.camera);
    const g = out.getContext('2d')!;
    paintBackground(g);
    g.drawImage(this.canvas, 0, 0);
    return out;
  }

  /** Temporarily shows the scene in another state, then puts everything back. */
  private aside<T>(pose: Partial<typeof this.pose>, view: View, work: () => T): T {
    const before = { pose: { ...this.pose }, shown: this.shown, dial: this.dial.visible };
    Object.assign(this.pose, pose, { push: 0 });
    this.shown = view;
    this.current?.setInside(view === 'interior');
    this.dial.visible = this.arrows.visible = false;
    try {
      return work();
    } finally {
      Object.assign(this.pose, before.pose);
      this.shown = before.shown;
      this.current?.setInside(before.shown === 'interior');
      this.dial.visible = this.arrows.visible = before.dial;
      this.redraw();
    }
  }

  private async photographCabin(model: CarModel) {
    const { id } = model.car;
    if (this.photographed.has(id) || model !== this.current) return;
    await this.until(() => !this.moving());
    if (this.stop.signal.aborted || model !== this.current) return;
    await this.renderer.compileAsync(model.group, this.camera, this.scene);
    await this.until(() => !this.moving());
    if (this.stop.signal.aborted || this.photographed.has(id) || model !== this.current) return;
    this.photographed.add(id);
    const pictures = this.aside({ lookYaw: LOOK_YAW, lookPitch: LOOK_PITCH - 2 }, 'interior', () => {
      try {
        return Object.fromEntries(upholsteries.map((u) => {
          model.setUpholstery(u);
          return [u.id, this.picture(400, 264, (g) => { g.fillStyle = '#dcd5d3'; g.fillRect(0, 0, 400, 264); }).toDataURL('image/jpeg', 0.9)];
        }));
      } finally {
        model.setUpholstery(findUpholstery(this.wanted.upholstery));
      }
    });
    this.events.onThumbnails(id, pictures);
  }

  /** A picture of the configured car for saving and sharing. */
  async photographCar(): Promise<Blob | null> {
    const model = await this.model(this.wanted.car).catch(() => null);
    if (!model) return null;
    await this.until(() => this.current === model && !this.moving());
    if (this.stop.signal.aborted) return null;
    gsap.killTweensOf(this.paint.sweep.uFront);
    this.paint.sweep.uFront.value = PAINT_TO;
    const shot = this.aside({ yaw: START_YAW, pitch: START_PITCH, zoom: 0.98 }, 'exterior', () => this.picture(1920, 1080, (g) => {
      const wall = g.createLinearGradient(0, 0, 0, g.canvas.height);
      for (const [stop, colour] of [[0, '#e4dfdb'], [0.48, '#f8f6f3'], [0.57, '#d8d4d0'], [0.74, '#eeeae7'], [1, '#d8d4d0']] as const) wall.addColorStop(stop, colour);
      g.fillStyle = wall;
      g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    }));
    return new Promise((done) => shot.toBlob(done, 'image/png'));
  }

  private moving() {
    // Both are cleared when they end; isActive() would still be false before the first frame
    return this.dragging || Math.abs(this.spin) > 0.002 || this.travel !== null || this.passage !== null || gsap.isTweening(this.pose);
  }

  private async until(ready: () => boolean) {
    while (!this.stop.signal.aborted && !ready()) await new Promise((next) => setTimeout(next, 120));
  }

  private whenIdle(work: () => void) {
    const run = () => { if (!this.stop.signal.aborted) work(); };
    if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 2500 });
    else setTimeout(run, 1800);
  }

  dispose() {
    this.stop.abort();
    this.resizer.disconnect();
    cancelAnimationFrame(this.frame);
    gsap.killTweensOf([this.pose, this.canvas, this.paint.sweep.uFront]);
    for (const model of this.models.values()) void model.then((m) => m.dispose(), () => {});
    for (const mesh of [this.dial, this.arrows]) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }
    this.landscape.geometry.dispose();
    this.landscape.material.map?.dispose();
    this.landscape.material.dispose();
    for (const texture of [...Object.values(this.grains), this.cabinLight, this.scene.environment]) texture?.dispose();
    this.passage?.kill();
    this.travel?.kill();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
