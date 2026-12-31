import { gsap } from 'gsap';
import * as THREE from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { cabinPictures } from '@/data/cabins';
import { carIds, cars, type CarId } from '@/data/cars';
import type { Configuration } from '@/data/configuration';
import { findPaint, isCustomPaint } from '@/data/paints';
import { findUpholstery, upholsteries } from '@/data/upholsteries';
import { bearingFromYaw, START_YAW } from './bearing';
import { Sharpness } from './resolution';
import { coast, dragSpeed, glide, mobileFraming } from './motion';
import { CarModel } from './car-model';
import { FloorMirror } from './floor-mirror';
import { createGrains } from './grains';
import { CarPaint } from './materials';
import { createRoom } from './room';
import { createCabinEnvironment, createStudioEnvironment } from './studio';
import { createDial, createTurnArrows } from './turntable';
import { clampZoom, follow, slide } from './zoom';

export type View = 'exterior' | 'interior';

export interface ShowroomEvents {
  /** Degrees around the car (0 is head-on), or degrees looked around in the cabin. */
  onTurn: (degrees: number) => void;
  /** 1 is the whole car, or the plain view from the seat. */
  onZoom: (zoom: number) => void;
  onProgress: (ratio: number) => void;
  onReady: () => void;
  onThumbnails: (car: CarId, pictures: Record<string, string>) => void;
  onError: (error: unknown) => void;
}

const START_PITCH = 5;
const LOOK_YAW = 6, LOOK_PITCH = -14;
const DISTANCE = 9.6;
const PAINT_FROM = -3, PAINT_TO = 3.2;
/** How briskly a turn or a zoom settles, per second: a button, the wheel, fingers on a trackpad. */
const EASY = 10, BRISK = 15, TIGHT = 28;
/** Milliseconds between changes of the figures on the page, which would cost the car frames of its own. */
const READOUT = 90;
const cabinOf = (car: CarId) => `${car}-interior`;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const { clamp, degToRad, radToDeg } = THREE.MathUtils;
// Unpacks the models beside the page, so that the second car can arrive while the first one turns
if (import.meta.env.MODE !== 'claude') MeshoptDecoder.useWorkers(2);

/** Owns the 3D scene. React only tells it what was chosen and listens to `events`. */
export class Showroom {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  private readonly turntable = new THREE.Group();
  private readonly dial = createDial();
  private readonly arrows = createTurnArrows();
  private readonly mirror = new FloorMirror();
  private readonly room = createRoom(this.mirror.uniforms);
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
  private readonly pose = { yaw: START_YAW, pitch: START_PITCH, zoom: 1, lookYaw: LOOK_YAW, lookPitch: LOOK_PITCH, lookZoom: 1, push: 0 };
  private spin = 0;
  private lastBearing = -1;
  private lastZoom = 1;
  private frame = 0;
  private lastTime = 0;
  private lastReport = 0;
  private readonly sharpness = new Sharpness();
  private readonly layout = { width: 0, height: 0, area: { x: 0, y: 0, width: 0, height: 0 } };
  private readonly eye = new THREE.Vector3();
  private readonly ahead = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private dragging = false;
  /** Fingers or the mouse on the canvas, measured from the middle of the clear area. */
  private readonly touches = new Map<number, { x: number; y: number }>();
  /** The top left corner of the canvas in the window. Asked for once per touch: the answer can make the browser lay out the page. */
  private readonly corner = { x: 0, y: 0 };
  private readonly press = { time: 0, moved: 0, tap: { time: -1e9, x: 0, y: 0 } };
  /** While zoomed in: a point of the car, and where on the screen it is being held. */
  private focus: { point: THREE.Vector3; x: number; y: number } | null = null;
  /** A zoom on its way, about a point of the screen; `speed` is in doublings by e. */
  private zooming: { goal: number; speed: number; pull: number; x: number; y: number } | null = null;
  private lastWheel = 0;
  private readonly ray = new THREE.Raycaster();
  /** The cars that need no pictures of their cabin (any more). */
  private readonly photographed = new Set(Object.keys(cabinPictures) as CarId[]);
  private travel: gsap.core.Tween | null = null;
  private passage: gsap.core.Timeline | null = null;
  /** The view on screen; `view` is the one asked for, until the picture has dipped. */
  private shown: View = 'exterior';
  /** A button or key turn on its way. Quick presses add up. */
  private turning: { goal: number; speed: number } | null = null;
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
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0xdedad6);
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.scene.environment = createStudioEnvironment(this.renderer);
    this.cabinLight = createCabinEnvironment(this.renderer);
    this.scene.add(...this.room, this.turntable, this.dial, this.arrows);
    this.paint.begin(findPaint(start.paint));

    const { signal } = this.stop;
    canvas.addEventListener('pointerdown', this.grab, { signal });
    canvas.addEventListener('pointermove', this.drag, { signal });
    for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, this.release, { signal });
    canvas.addEventListener('wheel', this.wheel, { signal, passive: false });
    // Two fingers, or one on an enlarged car, belong to the picture and not to the page
    canvas.addEventListener('touchmove', (e) => { if (e.cancelable && (e.touches.length > 1 || this.enlarged)) e.preventDefault(); }, { signal, passive: false });
    canvas.addEventListener('webglcontextlost', () => { this.contextLost = true; this.fail(new Error('The graphics context was lost')); }, { signal });
    this.resizer = new ResizeObserver(() => this.resize());
    this.resizer.observe(canvas.parentElement!);
    this.resizer.observe(clear);
    this.resize();
    this.listen();
    void this.showCar(start.car);
  }

  /** Finds out how fast the screen is while there is nothing to draw yet. */
  private listen() {
    let last = 0, left = 40;
    const beat = (now: number) => {
      if (last) this.sharpness.listen(now - last);
      last = now;
      if (left-- > 0 && !this.stop.signal.aborted) requestAnimationFrame(beat);
    };
    requestAnimationFrame(beat);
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
          // Compile and send it before starting the clock so the first visible wheel turns aren't skipped.
          if (!this.stop.signal.aborted) await this.renderer.compileAsync(car.group, this.camera, this.scene);
          if (this.mirror.strength) { // then the programs are there already, from the first car
            await this.mirror.compile(this.renderer, this.scene, car.group);
            car.mirrorReady = true;
          }
          await car.send(this.renderer, this.scene, () => this.breathe());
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
      await model.warm(this.renderer, this.camera, this.scene, () => this.breathe());
      if (this.stop.signal.aborted) return;
      this.track(file, 1);
      model.setUpholstery(findUpholstery(this.wanted.upholstery));
      await this.mirror.compile(this.renderer, this.scene, model.group);
      if (this.stop.signal.aborted) return;
      model.mirrorReady = true;
      if (!this.mirror.strength) gsap.to(this.mirror, { strength: 1, duration: still() ? 0 : 0.8, onUpdate: this.invalidate });
      this.invalidate();
    }
    this.whenIdle(() => void this.photographCabin(model));
  }

  /** Leaves time for pictures between the steps of work in the background. */
  private breathe(): Promise<unknown> {
    if (!this.current) return Promise.resolve(); // nothing to hold up yet
    return new Promise((next) => setTimeout(next, this.moving() ? 40 : 4));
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
    this.spin = 0;
    this.reportStatus();
    if (view === 'interior' && this.current && !this.current.cabinReady) void this.fetchCabin(this.current);
    const quick = still();
    this.passage?.kill();
    gsap.killTweensOf(this.canvas);
    this.turning = this.zooming = null;
    this.passage = gsap.timeline({ onComplete: () => { this.passage = null; } })
      .to(this.canvas, { opacity: 0, duration: quick ? 0.08 : 0.2, ease: 'power1.in' })
      .to(this.pose, { push: quick ? 0 : 1, duration: 0.2, ease: 'power1.in', onUpdate: this.invalidate }, 0)
      .call(() => this.enter(view))
      .to(this.canvas, { opacity: 1, duration: quick ? 0.1 : 0.32, ease: 'power1.out' })
      .fromTo(this.pose, { push: quick ? 0 : 0.6 }, { push: 0, duration: 0.6, ease: 'power3.out', onUpdate: this.invalidate }, '<');
  }

  private enter(view: View) {
    this.shown = view;
    const inside = view === 'interior';
    Object.assign(this.pose, inside ? { lookYaw: LOOK_YAW, lookPitch: LOOK_PITCH, lookZoom: 1 } : { zoom: 1 });
    this.focus = null;
    this.canvas.style.touchAction = '';
    this.current?.setInside(inside);
    this.dial.visible = this.arrows.visible = !inside;
    this.report();
    this.invalidate();
  }

  // --- Turning ---------------------------------------------------------------------------

  private get turnKey() { return this.shown === 'interior' ? 'lookYaw' as const : 'yaw' as const; }

  turnBy(degrees: number) {
    this.spin = 0;
    const key = this.turnKey, goal = Math.round((this.turning?.goal ?? this.pose[key]) + (key === 'yaw' ? degrees : -degrees));
    if (still()) this.pose[key] = goal;
    else this.turning = { goal, speed: this.turning?.speed ?? 0 };
    this.invalidate();
  }

  // --- Zooming ---------------------------------------------------------------------------

  private get zoomKey() { return this.shown === 'interior' ? 'lookZoom' as const : 'zoom' as const; }
  private get enlarged() { return this.pose[this.zoomKey] > 1.02; }

  /** Steps closer (above 1) or further away, towards the middle of the picture. */
  zoomBy(factor: number) {
    if (!this.zooming) this.aim(0, 0);
    this.zoomTo((this.zooming?.goal ?? this.pose[this.zoomKey]) * factor, 0, 0, EASY);
  }

  resetZoom() { this.zoomTo(1, 0, 0, EASY); }

  private zoomTo(zoom: number, x: number, y: number, pull: number) {
    const goal = clampZoom(this.shown, zoom);
    if (still()) this.setZoom(goal, x, y);
    else this.zooming = { goal, speed: this.zooming?.speed ?? 0, pull, x, y };
    this.invalidate();
  }

  private setZoom(zoom: number, x: number, y: number) {
    const key = this.zoomKey, before = this.pose[key], after = clampZoom(this.shown, zoom);
    this.pose[key] = after;
    if (key === 'lookZoom') {
      const focal = this.cabinFocal();
      this.pose.lookYaw -= follow(x, focal * before, focal * after);
      this.pose.lookPitch = clamp(this.pose.lookPitch - follow(y, focal * before, focal * after), -48, 34);
    }
    this.canvas.style.touchAction = this.enlarged ? 'none' : '';
    this.invalidate();
  }

  /** Takes hold of the part of the car that is drawn at a point of the screen. */
  private aim(x: number, y: number) {
    if (this.shown === 'interior' || !this.current) return;
    const { width, height, area } = this.layout;
    const at = new THREE.Vector2(((area.x + area.width / 2 + x) / width) * 2 - 1, 1 - ((area.y + area.height / 2 + y) / height) * 2);
    this.ray.setFromCamera(at, this.camera);
    const hit = this.ray.intersectObjects(this.current.solids, false)[0]?.point
      // Beside the car: the upright plane through its middle
      ?? this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
    if (hit) this.focus = { point: this.turntable.worldToLocal(hit), x, y };
  }

  /** Pixels per unit of slope in the cabin, before any zoom. */
  private cabinFocal(area: { width: number; height: number } = this.layout.area) {
    return Math.max(area.width / (2 * Math.tan(degToRad(43))), area.height / (2 * Math.tan(degToRad(33))));
  }

  /** Tells the page where the visitor has got to. */
  private report() {
    const zoom = Math.round(this.pose[this.zoomKey] * 10) / 10;
    if (zoom !== this.lastZoom) this.events.onZoom(this.lastZoom = zoom);
    const bearing = this.shown === 'exterior' ? bearingFromYaw(this.pose.yaw) : Math.round(((this.pose.lookYaw % 360) + 360) % 360) % 360;
    if (bearing === this.lastBearing) return;
    this.lastBearing = bearing;
    this.events.onTurn(bearing);
  }

  private locate(e: PointerEvent | WheelEvent) {
    const { corner, layout: { area } } = this;
    if (!this.touches.size) {
      const { left, top } = this.canvas.getBoundingClientRect();
      Object.assign(corner, { x: left, y: top });
    }
    return { x: e.clientX - corner.x - area.x - area.width / 2, y: e.clientY - corner.y - area.y - area.height / 2 };
  }

  private grab = (e: PointerEvent) => {
    if (e.button !== 0 || this.touches.size > 1) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.touches.set(e.pointerId, this.locate(e));
    this.dragging = true;
    this.spin = 0;
    this.turning = this.zooming = null;
    this.press.time = e.timeStamp;
    this.press.moved = this.touches.size > 1 ? Infinity : 0;
    this.hold();
  };

  /** Holds the car by the finger, or by the middle of two. */
  private hold() {
    const [a, b = a] = [...this.touches.values()];
    if (a && b && (a !== b || this.enlarged)) this.aim((a.x + b.x) / 2, (a.y + b.y) / 2);
  }

  private drag = (e: PointerEvent) => {
    const from = this.touches.get(e.pointerId);
    if (!from) return;
    const to = this.locate(e), dt = Math.max(1, e.timeStamp - this.press.time);
    const dx = to.x - from.x, dy = to.y - from.y;
    this.press.time = e.timeStamp;
    this.press.moved += Math.hypot(dx, dy);
    this.touches.set(e.pointerId, to);
    const p = this.pose, inside = this.shown === 'interior', zoom = Math.max(1, p[this.zoomKey]);
    const other = [...this.touches].find(([id]) => id !== e.pointerId)?.[1];
    if (other) {
      // Two fingers: spread to enlarge, move together to look elsewhere
      const gap = Math.hypot(to.x - other.x, to.y - other.y) / Math.max(1, Math.hypot(from.x - other.x, from.y - other.y));
      this.setZoom(p[this.zoomKey] * gap, (to.x + other.x) / 2, (to.y + other.y) / 2);
      if (inside) this.look(dx / 2, dy / 2, zoom);
      else if (this.focus) { this.focus.x += dx / 2; this.focus.y += dy / 2; }
      this.invalidate();
      return;
    }
    const mouse = e.pointerType !== 'touch';
    const free = mouse || this.enlarged; // on touch, vertical moves scroll the page
    let turned: number;
    if (inside) turned = this.look(dx, free ? dy : 0, zoom);
    else {
      // Enlarged, the car follows the finger as well as turning
      turned = (dx * (mouse ? 200 : 175)) / Math.max(320, this.layout.area.width) / zoom;
      p.yaw += turned;
      if (free) p.pitch = clamp(p.pitch + (dy * 0.1) / zoom, 1.5, 32);
      if (this.focus) { this.focus.x += dx; this.focus.y += dy; }
    }
    this.spin = dragSpeed(this.spin, turned, dt);
    this.invalidate();
  };

  private look(dx: number, dy: number, zoom: number) {
    const turned = (dx * 0.14) / zoom;
    this.pose.lookYaw += turned;
    this.pose.lookPitch = clamp(this.pose.lookPitch + (dy * 0.14) / zoom, -48, 34);
    return turned;
  }

  private release = (e: PointerEvent) => {
    const at = this.touches.get(e.pointerId);
    if (!at) return;
    this.touches.delete(e.pointerId);
    if (this.touches.size) { this.spin = 0; this.hold(); return; } // one finger of two is still down
    this.dragging = false;
    const { tap } = this.press;
    if (e.type === 'pointercancel' || still() || e.timeStamp - this.press.time > 60) this.spin = 0;
    if (e.type === 'pointerup' && this.press.moved < 8) {
      // Two quick taps on a detail bring it closer, two more show the whole car
      if (e.timeStamp - tap.time < 350 && Math.hypot(at.x - tap.x, at.y - tap.y) < 32) {
        tap.time = -1e9;
        if (!this.enlarged) this.aim(at.x, at.y);
        this.zoomTo(this.enlarged ? 1 : 2.8, at.x, at.y, EASY);
      } else Object.assign(tap, { time: e.timeStamp, ...at });
    }
    this.invalidate();
  };

  private wheel = (e: WheelEvent) => {
    // A pinch on a trackpad arrives with ctrlKey. A plain wheel only zooms where the page itself does not scroll.
    if (!e.ctrlKey && document.documentElement.scrollHeight > innerHeight + 1) return;
    e.preventDefault();
    const { x, y } = this.locate(e), lines = e.deltaMode === 1 ? 16 : 1;
    if (e.timeStamp - this.lastWheel > 220 || !this.focus || Math.hypot(this.focus.x - x, this.focus.y - y) > 6) this.aim(x, y);
    this.lastWheel = e.timeStamp;
    // Fingers on a trackpad send many small steps, a wheel few large ones
    const fingers = e.ctrlKey && Math.abs(e.deltaY) < 50;
    const factor = Math.exp(-clamp(e.deltaY * lines, -120, 120) * (fingers ? 0.01 : 0.0022));
    this.zoomTo((this.zooming?.goal ?? this.pose[this.zoomKey]) * factor, x, y, fingers ? TIGHT : BRISK);
  };

  // --- Drawing -----------------------------------------------------------------------------

  private invalidate = () => {
    if (!this.frame && !this.stop.signal.aborted) this.frame = requestAnimationFrame(this.tick);
  };

  private tick = (now: number) => {
    this.frame = 0;
    const elapsed = now - this.lastTime;
    this.lastTime = now;
    if (this.moving()) this.sharpness.sample(elapsed);
    this.advance(elapsed > 0 && elapsed < 100 ? Math.min(50, elapsed) : 16); // the first frame after a rest
    const moving = this.moving();
    if (!moving || now - this.lastReport > READOUT) { this.lastReport = now; this.report(); }
    else this.invalidate();
    if (!moving && this.sharpness.ease()) { this.redraw(); return; }
    this.place();
    this.renderer.render(this.scene, this.camera);
  };

  /** Carries on whatever is moving by itself. */
  private advance(ms: number) {
    const { pose, turning, zooming } = this, key = this.turnKey;
    if (!this.dragging && Math.abs(this.spin) > 0.002) {
      const step = coast(this.spin, ms);
      pose[key] += step.degrees;
      this.spin = step.speed;
      this.invalidate();
    }
    if (turning) {
      const { offset, speed } = glide(pose[key] - turning.goal, turning.speed, ms, EASY);
      const there = Math.abs(offset) < 0.03 && Math.abs(speed) < 0.5;
      pose[key] = there ? turning.goal : turning.goal + offset;
      turning.speed = speed;
      if (there) this.turning = null;
      this.invalidate();
    }
    if (zooming) {
      // In proportion, so that every doubling takes as long
      const { offset, speed } = glide(Math.log(pose[this.zoomKey] / zooming.goal), zooming.speed, ms, zooming.pull);
      const there = Math.abs(offset) < 0.0006 && Math.abs(speed) < 0.01;
      this.setZoom(there ? zooming.goal : zooming.goal * Math.exp(offset), zooming.x, zooming.y);
      zooming.speed = speed;
      if (there) this.zooming = null;
    }
  }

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
    const ratio = this.sharpness.ratio(width, height, devicePixelRatio), { canvas, renderer } = this;
    if (renderer.getPixelRatio() !== ratio || canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio))
      renderer.setDrawingBufferSize(width, height, ratio);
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
    let slideX = 0, slideY = 0;
    turntable.rotation.y = degToRad(pose.yaw);
    const mobile = !frame && W < 1000 && this.shown === 'exterior' ? mobileFraming(turntable.rotation.y) : null;
    turntable.position.x = mobile?.offset ?? 0;
    this.dial.rotation.y = turntable.rotation.y;
    // Keep the floor markings centred and at a stable screen size while rotating.
    const floorScale = (mobile?.span ?? 5.94) / 5.94;
    this.dial.scale.setScalar(floorScale);
    this.arrows.scale.setScalar(floorScale);
    this.current?.group.updateWorldMatrix(true, false);

    if (this.shown === 'interior' && this.current) {
      const focal = this.cabinFocal(area) * pose.lookZoom;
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
      if (this.focus && !frame) {
        camera.updateMatrixWorld();
        const { focus } = this, seen = this.target.copy(focus.point).applyMatrix4(turntable.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const pixels = (scale * DISTANCE) / -seen.z, x = seen.x * pixels, y = -seen.y * pixels;
        slideX = slide(focus.x, x, area.width, pose.zoom);
        slideY = slide(focus.y, y, area.height, pose.zoom);
        // At the edge of the picture the finger slips, so that turning back responds at once
        if (this.dragging) { focus.x = slideX + x; focus.y = slideY + y; }
      }
    }
    camera.setViewOffset(W, H, W / 2 - (area.x + area.width / 2) - slideX, H / 2 - (area.y + area.height / 2) - slideY, W, H);
    camera.updateMatrixWorld();
    if (this.current) this.paint.sweep.uCarInverse.value.copy(this.current.group.matrixWorld).invert();
    if (this.shown === 'interior') this.current?.reflect(this.renderer, this.scene);
    if (this.shown === 'exterior' && this.current?.mirrorReady)
      this.mirror.draw(this.renderer, this.scene, camera, this.current, turntable, W, H, this.renderer.getPixelRatio());
    else this.mirror.uniforms.uMirrorOn.value = 0;
    this.current?.fit(camera, H);
  }

  // --- Pictures ------------------------------------------------------------------------------

  /** Draws one frame at another size and hands it over before the browser can show it. */
  private picture(width: number, height: number): HTMLCanvasElement {
    const out = document.createElement('canvas');
    out.width = width;
    out.height = height;
    const { canvas, renderer, layout } = this;
    if (canvas.width < width || canvas.height < height) renderer.setDrawingBufferSize(width, height, 1);
    // A small one fits in the bottom left corner of the canvas, which then need not change its size twice
    const ratio = renderer.getPixelRatio();
    renderer.setViewport(0, 0, width / ratio, height / ratio);
    this.place({ width, height });
    renderer.render(this.scene, this.camera);
    out.getContext('2d')!.drawImage(canvas, 0, canvas.height - height, width, height, 0, 0, width, height);
    renderer.setViewport(0, 0, layout.width, layout.height);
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

  /** Only for a cabin that has changed since its pictures were saved. One finish at a time, while nothing moves. */
  private async photographCabin(model: CarModel) {
    const { id } = model.car;
    if (this.photographed.has(id)) return;
    this.photographed.add(id);
    const pictures: Record<string, string> = {}, form = new FormData();
    for (const upholstery of upholsteries) {
      await new Promise((next) => setTimeout(next, 60));
      await this.until(() => !this.moving());
      if (this.stop.signal.aborted || model !== this.current) { this.photographed.delete(id); return; }
      const shot = this.aside({ lookYaw: LOOK_YAW, lookPitch: LOOK_PITCH - 2, lookZoom: 1 }, 'interior', () => {
        model.setUpholstery(upholstery);
        try {
          return this.picture(600, 396);
        } finally {
          model.setUpholstery(findUpholstery(this.wanted.upholstery));
        }
      });
      const file = await new Promise<Blob | null>((done) => shot.toBlob(done, 'image/webp', 0.86));
      if (!file) continue;
      pictures[upholstery.id] = URL.createObjectURL(file);
      form.append(upholstery.id, file);
    }
    this.events.onThumbnails(id, pictures);
    if (import.meta.env.DEV) void fetch(`/save-cabin/${id}`, { method: 'POST', body: form });
  }

  /** A picture of the configured car for saving and sharing. */
  async photographCar(): Promise<Blob | null> {
    const model = await this.model(this.wanted.car).catch(() => null);
    if (!model) return null;
    await this.until(() => this.current === model && !this.moving());
    if (this.stop.signal.aborted) return null;
    gsap.killTweensOf(this.paint.sweep.uFront);
    this.paint.sweep.uFront.value = PAINT_TO;
    const shot = this.aside({ yaw: START_YAW, pitch: START_PITCH, zoom: 0.98 }, 'exterior', () => this.picture(1920, 1080));
    return new Promise((done) => shot.toBlob(done, 'image/png'));
  }

  private moving() {
    // All of these are cleared when they end; isActive() would still be false before the first frame
    return this.dragging || Math.abs(this.spin) > 0.002 || this.travel !== null || this.passage !== null || this.turning !== null || this.zooming !== null;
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
    gsap.killTweensOf([this.canvas, this.paint.sweep.uFront]);
    for (const model of this.models.values()) void model.then((m) => m.dispose(), () => {});
    for (const mesh of [this.dial, this.arrows, ...this.room]) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); }
    for (const texture of [...Object.values(this.grains.maps), this.cabinLight, this.scene.environment]) texture?.dispose();
    this.passage?.kill();
    this.travel?.kill();
    gsap.killTweensOf(this.mirror);
    this.mirror.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
