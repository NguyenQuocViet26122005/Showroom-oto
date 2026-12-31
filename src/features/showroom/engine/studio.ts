import * as THREE from 'three';
import type { Car } from '@/data/cars';

type RGB = [number, number, number];
interface Panel { size: [number, number]; at: [number, number, number]; level: number; tint?: number }
interface Tent { floor: RGB; wall: RGB; ceiling: RGB; panels: Panel[]; blur: number; studio?: boolean }

/** Renders a lighting set once and keeps only its reflections. */
function bakeTent(renderer: THREE.WebGLRenderer, { floor, wall, ceiling, panels, blur, studio }: Tent): THREE.Texture {
  const tent = new THREE.Scene();
  const tone = (c: RGB) => ({ value: new THREE.Vector3(...c) });
  tent.add(new THREE.Mesh(
    new THREE.SphereGeometry(20, 48, 24),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      defines: studio ? { STUDIO: 1 } : {},
      uniforms: { uFloor: tone(floor), uWall: tone(wall), uCeiling: tone(ceiling) },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vDir; uniform vec3 uFloor, uWall, uCeiling;
        void main(){
          vec3 d = normalize(vDir);
          vec3 c = mix(uWall, uCeiling, smoothstep(0.06, 0.8, d.y));
          c = mix(uFloor, c, smoothstep(-0.31, -0.05, d.y));
          // Dark flags around the walls, with a broad bank of lights above them.
          // Baked into the environment once, including at angles between softboxes.
          #ifdef STUDIO
            float h = d.y + 0.045 * d.x - 0.022 * d.z;
            float strip = smoothstep(0.19, 0.245, h) * (1.0 - smoothstep(0.25, 0.53, h));
            c += vec3(1.0, 0.985, 0.965) * strip * (1.05 + 0.66 * d.x - 0.24 * d.z);
            c *= 1.0 - 0.72 * smoothstep(0.48, 0.98, -d.y);
          #endif
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  ));
  for (const { size, at, level, tint = 0xffffff } of panels) {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(...size),
      // Softboxes fade out at the rim, so highlights on the paint have no hard cut
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uLight: { value: new THREE.Color(tint).multiplyScalar(level) } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `varying vec2 vUv; uniform vec3 uLight;
          void main(){
            vec2 e = smoothstep(vec2(0.0), vec2(0.16, 0.42), min(vUv, 1.0 - vUv));
            gl_FragColor = vec4(uLight, e.x * e.y);
          }`,
      }),
    );
    mesh.position.set(...at);
    mesh.lookAt(0, 0.6, 0);
    tent.add(mesh);
  }
  const pmrem = new THREE.PMREMGenerator(renderer);
  const { texture } = pmrem.fromScene(tent, blur);
  pmrem.dispose();
  tent.traverse((o) => {
    if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); }
  });
  return texture;
}

/** What the paint reflects: a ceiling panel, two long strips that draw the shoulder line, a pale floor. */
export const createStudioEnvironment = (renderer: THREE.WebGLRenderer) =>
  bakeTent(renderer, {
    floor: [0.72, 0.69, 0.66], wall: [0.054, 0.056, 0.062], ceiling: [0.44, 0.46, 0.5], blur: 0.009, studio: true,
    panels: [
      { size: [12, 5], at: [-2, 8, 1.2], level: 2.6 },
      { size: [18, 1.6], at: [0, 4, 9], level: 3.4 },
      { size: [14, 1.7], at: [0, 4.8, -9], level: 2.1 },
      { size: [6, 4], at: [-9, 3.8, 4], level: 3, tint: 0xfff6ee },
      { size: [9, 3.1], at: [9, 3.8, 0], level: 2.15, tint: 0xeaf2ff },
      { size: [1.4, 7], at: [10, 2, 4.5], level: 2.6 },
      { size: [3.5, 6], at: [-8, 2, -6], level: 3.2 },
    ],
  });

/** Daylight as the cabin sees it: bright through every window, brightest through the windscreen. */
export const createCabinEnvironment = (renderer: THREE.WebGLRenderer) =>
  bakeTent(renderer, {
    floor: [0.42, 0.41, 0.4], wall: [1.15, 1.13, 1.12], ceiling: [1.25, 1.24, 1.24], blur: 0.03,
    panels: [
      { size: [9, 3.6], at: [-9, 5, 0], level: 5 },
      { size: [8, 2.2], at: [1, 4, 9], level: 3.4 },
      { size: [8, 2.2], at: [1, 4, -9], level: 3.4 },
    ],
  });

/** Soft contact shadow computed from the footprint; no shadow map to redraw every frame. */
export function createGroundShadow(car: Car): THREE.Mesh {
  const W = 320, H = 192;
  const spanX = car.size.length + 2.6, spanZ = car.size.width + 2.6;
  const data = new Uint8Array(W * H * 4);
  const falloff = (d: number, s: number) => (d <= 0 ? 1 : Math.exp(-(d * d) / (2 * s * s)));
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++) {
      const x = (i / (W - 1) - 0.5) * spanX, z = Math.abs((j / (H - 1) - 0.5) * spanZ);
      const qx = Math.abs(x) - (car.size.length / 2 - 0.55), qz = z - (car.size.width / 2 - 0.42);
      const body = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 0.22;
      let shade = 0.32 * falloff(body, 0.48) + 0.42 * falloff(body + 0.15, 0.18)
        + 0.14 * falloff(body + 0.36, 0.17);
      for (const a of car.axles) {
        const tyre = Math.hypot(Math.max(Math.abs(x - a) - 0.1, 0), Math.max(Math.abs(z - (car.size.width / 2 - 0.15)) - 0.1, 0));
        shade += (1 - shade) * (0.52 * falloff(tyre, 0.16) + 0.48 * falloff(tyre, 0.042));
      }
      data[(j * W + i) * 4 + 3] = Math.round(Math.min(1, shade) * 255);
    }
  const texture = new THREE.DataTexture(data, W, H);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(spanX, spanZ),
    new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, toneMapped: false }),
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0.002;
  mesh.renderOrder = -1;
  return mesh;
}
