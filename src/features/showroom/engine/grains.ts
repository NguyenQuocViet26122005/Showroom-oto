import * as THREE from 'three';

/** Small seeded generator, so the leather looks the same on every visit. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A repeating greyscale height map: 0 is a pore, 1 is the surface. */
function heightMap(size: number, height: (x: number, y: number) => number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const v = Math.round(Math.min(1, Math.max(0, height(x / size, y / size))) * 255), i = (y * size + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v;
    data[i + 3] = 255;
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 2; // read three times per pixel, so more would show in the frame rate first
  texture.needsUpdate = true;
  return texture;
}

/** Pebbled leather: the creases between irregular cells. */
function leather() {
  const n = 26, rand = random(7);
  const seeds = Array.from({ length: n * n }, () => [rand(), rand(), rand()] as const);
  return heightMap(384, (u, v) => {
    const x = u * n, y = v * n, cx = Math.floor(x), cy = Math.floor(y);
    let near = 9, next = 9, tone = 0;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const s = seeds[((cy + j + n) % n) * n + ((cx + i + n) % n)]!;
      const d = Math.hypot(cx + i + s[0] - x, cy + j + s[1] - y);
      if (d < near) { next = near; near = d; tone = s[2]; } else if (d < next) next = d;
    }
    return Math.min(1, (next - near) * 3.2) * 0.75 + 0.18 + tone * 0.07;
  });
}

/** Rows of punched holes, every other row shifted by half a step. */
function perforation() {
  const n = 8;
  return heightMap(256, (u, v) => {
    const row = Math.floor(v * n), x = (u * n + (row % 2) * 0.5) % 1;
    const d = Math.hypot(x - 0.5, (v * n) % 1 - 0.5);
    return Math.min(1, Math.max(0, (d - 0.15) * 9));
  });
}

/** Open-pored ash: long fibres along x, in bands of lighter and darker growth. */
function wood() {
  const size = 512, rand = random(21), rows = new Float32Array(size), fibres = new Float32Array(size * size).fill(1);
  const waves = Array.from({ length: 14 }, (_, i) => ({ f: 1 + Math.round(rand() * (4 + i * 5)), p: rand() * 6.283, a: 1 / (1 + i * 0.35) }));
  for (let y = 0; y < size; y++) rows[y] = waves.reduce((s, w) => s + w.a * Math.sin((y / size) * 6.283 * w.f + w.p), 0) * 0.055;
  for (let k = 0; k < 5200; k++) {
    const y = Math.floor(rand() * size), x0 = Math.floor(rand() * size), long = 30 + rand() * 190, depth = 0.12 + rand() * 0.42;
    for (let i = 0; i < long; i++) {
      const o = y * size + ((x0 + i) % size), fade = Math.sin((i / long) * Math.PI);
      fibres[o] = Math.min(fibres[o]!, 1 - depth * fade);
    }
  }
  return heightMap(size, (u, v) => {
    const x = Math.floor(u * size), y = Math.floor(v * size);
    return 0.82 * fibres[y * size + x]! + rows[y]! + 0.06 * Math.sin(u * 6.283 + rows[y]! * 40);
  });
}

function weave() {
  const n = 10;
  return heightMap(128, (u, v) => {
    const x = (u * n) % 1, y = (v * n) % 1, over = (Math.floor(u * n) + Math.floor(v * n)) % 2;
    return 0.3 + 0.7 * Math.sin((over ? x : y) * Math.PI);
  });
}

/** Wool blend: a plain weave in which every thread has its own shade. */
function wool() {
  const n = 32, rand = random(5), shades = Array.from({ length: n * n }, rand);
  return heightMap(256, (u, v) => {
    const i = Math.floor(u * n), j = Math.floor(v * n), over = (i + j) % 2;
    const across = Math.sin(((over ? u : v) * n % 1) * Math.PI), shade = shades[(over ? j : j + 7) % n * n + (over ? i >> 2 : i)]!;
    return (0.45 + 0.55 * across) * (0.42 + 0.58 * shade);
  });
}

/** Seat belt: a fine twill in raised ribs along its length. One repeat is as long as the strap is wide. */
function webbing() {
  const texture = heightMap(128, (u, v) => {
    const rib = 0.5 + 0.5 * Math.cos(u * 6.283 * 5), edge = Math.min(1, Math.min(u, 1 - u) * 18);
    const twill = 0.5 + 0.5 * Math.sin((v * 16 + (Math.floor(u * 10) % 2 ? u : -u) * 10) * 6.283);
    return (0.55 + 0.25 * rib + 0.2 * twill) * (0.72 + 0.28 * edge);
  });
  texture.anisotropy = 4;
  texture.repeat.y = 48; // as `REPEAT` in tools/modeler/parts/belt.ts
  return texture;
}

export const createGrains = () => ({ leather: leather(), perforation: perforation(), wood: wood(), weave: weave(), wool: wool(), webbing: webbing() });

export type Grains = ReturnType<typeof createGrains>;

export interface Grain {
  map: THREE.Texture;
  /** Width of one repeat, in metres on the car. */
  size: number;
  /** Depth of the pores in metres. */
  bump: number;
  /** How much darker the pores are, 0 to 1. */
  tint: number;
}

const look = ({ size, bump, tint }: Grain) => new THREE.Vector3(1 / size, bump, tint);

/** Changes the grain of a material made by `grained`. */
export function regrain(material: THREE.Material, grain: Grain) {
  const uniforms = material.userData.grain as { uGrain: { value: THREE.Texture }; uGrainLook: { value: THREE.Vector3 } };
  uniforms.uGrain.value = grain.map;
  uniforms.uGrainLook.value.copy(look(grain));
}

/**
 * Lays a grain over a part from three sides, in car coordinates. The generated parts have
 * no texture coordinates, and this way the grain keeps its real size everywhere.
 */
export function grained<T extends THREE.MeshStandardMaterial>(
  material: T, grain: Grain, carInverse: { value: THREE.Matrix4 }, then: (shader: THREE.WebGLProgramParametersWithUniforms) => void,
): T {
  const uniforms = { uGrain: { value: grain.map }, uGrainLook: { value: look(grain) }, uCarInverse: carInverse };
  material.userData.grain = uniforms;
  material.onBeforeCompile = (shader) => {
    then(shader);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uCarInverse; varying vec3 vGrainAt, vGrainFace;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vGrainAt = (uCarInverse * modelMatrix * vec4(transformed, 1.0)).xyz;
        vGrainFace = mat3(uCarInverse) * mat3(modelMatrix) * objectNormal;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uGrain; uniform vec3 uGrainLook; varying vec3 vGrainAt, vGrainFace;
        float grainHeight() {
          vec3 w = pow(abs(normalize(vGrainFace)), vec3(6.0)); w /= w.x + w.y + w.z;
          vec3 p = vGrainAt * uGrainLook.x;
          return texture2D(uGrain, p.zy).r * w.x + texture2D(uGrain, p.xz).r * w.y + texture2D(uGrain, p.xy).r * w.z;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float grainAt = grainHeight();
        diffuseColor.rgb *= 1.0 - uGrainLook.z * (1.0 - grainAt);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          float h = grainAt * uGrainLook.y;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
        }`);
  };
  return material;
}
