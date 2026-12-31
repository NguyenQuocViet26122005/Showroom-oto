import * as THREE from 'three';
import type { Cover } from './patterns';
import { patterned } from './workshop';

const covers: readonly Cover[] = ['leather', 'perforation', 'wood', 'weave', 'wool', 'webbing'];

export type Grains = Record<Cover, THREE.Texture>;

/** The grain of every cover in the cabin. The textures are empty until `ready`. */
export function createGrains(): { maps: Grains; ready: Promise<unknown> } {
  const maps = {} as Grains;
  const made = covers.map((name) => {
    const { texture, ready } = patterned({ kind: 'cover', name });
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.anisotropy = 2; // read three times per pixel, so more would show in the frame rate first
    maps[name] = texture;
    return ready;
  });
  maps.webbing.anisotropy = 4;
  maps.webbing.repeat.y = 48; // as `REPEAT` in tools/modeler/parts/belt.ts
  return { maps, ready: Promise.all(made) };
}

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
