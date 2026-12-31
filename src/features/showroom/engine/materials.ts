import * as THREE from 'three';
import type { Paint } from '@/data/paints';
import type { Upholstery } from '@/data/upholsteries';
import { grained, type Grains } from './grains';

/** Feeds the baked `_ao` attribute into every reflection, which stock materials ignore. */
function shadeByOcclusion(shader: THREE.WebGLProgramParametersWithUniforms, lift = '_ao') {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float _ao; varying float vOpen;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>\nvOpen = ${lift};`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vOpen;')
    .replace('#include <aomap_fragment>', `
      reflectedLight.indirectDiffuse *= vOpen;
      reflectedLight.indirectSpecular *= vOpen;
      #ifdef USE_CLEARCOAT
        clearcoatSpecularIndirect *= vOpen;
      #endif`);
}
function occluded<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = (shader) => shadeByOcclusion(shader);
  return material;
}

/** Light bounces around a cabin many times, so its dark corners are lifted a little. */
const shadeCabin = (shader: THREE.WebGLProgramParametersWithUniforms) => shadeByOcclusion(shader, '0.062 + 1.19 * pow(_ao, 0.68)');
function indoors<T extends THREE.Material>(material: T): T {
  material.onBeforeCompile = shadeCabin;
  return material;
}

/** Paint that can change colour as a front travelling from nose to tail. */
export class CarPaint extends THREE.MeshPhysicalMaterial {
  readonly sweep = {
    uFromColor: { value: new THREE.Color() },
    uToColor: { value: new THREE.Color() },
    uFromFinish: { value: new THREE.Vector2(0.5, 0.4) },
    uToFinish: { value: new THREE.Vector2(0.5, 0.4) },
    uFront: { value: 10 },
    uCarInverse: { value: new THREE.Matrix4() },
  };

  constructor() {
    super({ clearcoat: 1, clearcoatRoughness: 0.085, specularIntensity: 0.68 });
    this.onBeforeCompile = (shader) => {
      shadeByOcclusion(shader);
      Object.assign(shader.uniforms, this.sweep);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uCarInverse; varying float vAlong;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvAlong = (uCarInverse * modelMatrix * vec4(transformed, 1.0)).x;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform vec3 uFromColor, uToColor; uniform vec2 uFromFinish, uToFinish; uniform float uFront; varying float vAlong;`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          float swept = 1.0 - smoothstep(uFront - 0.45, uFront, vAlong);
          diffuseColor.rgb = mix(uFromColor, uToColor, swept);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(uFromFinish.y, uToFinish.y, swept);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(uFromFinish.x, uToFinish.x, swept);');
    };
  }

  /** Queues the next colour; `uFront` then runs from -3 to 3.2. */
  begin(paint: Paint) {
    const s = this.sweep;
    s.uFromColor.value.copy(s.uToColor.value);
    s.uFromFinish.value.copy(s.uToFinish.value);
    s.uToColor.value.set(paint.color);
    s.uToFinish.value.set(paint.metalness, paint.roughness * 0.77);
  }
}

const standard = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

/** Diagonal cuts across the shoulders, anchored in wheel space. Fade the
 * grooves below a pixel to avoid flickering when the wheel rolls. */
function tyreRubber() {
  const rubber = standard({ color: 0x2c2b2b, roughness: 0.77 });
  rubber.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTyre;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTyre = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTyre;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float radius = length(vTyre.xy);
        float rib = atan(vTyre.y, vTyre.x) * (64.0 / PI2) + 3.0 * abs(vTyre.z);
        float fade = 1.0 - smoothstep(0.24, 0.65, fwidth(rib));
        float tread = smoothstep(0.88, 0.96, radius) * fade;
        float cut = tread * (1.0 - smoothstep(0.055, 0.17, abs(fract(rib) - 0.5)));
        diffuseColor.rgb *= 1.0 - 0.75 * cut;
        roughnessFactor += 0.2 * cut;`);
  };
  return rubber;
}

/** Keyed by the material names the modeler writes into the GLB. */
export function createExteriorMaterials(paint: CarPaint, plate: THREE.Texture): Record<string, THREE.Material> {
  const glass = occluded(new THREE.MeshPhysicalMaterial({ color: 0x192329, roughness: 0.078, ior: 1.56, transparent: true, opacity: 0.59, depthWrite: false }));
  return {
    paint,
    glass,
    roofGlass: new THREE.MeshPhysicalMaterial({ color: 0x050506, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.02 }),
    gloss: occluded(new THREE.MeshPhysicalMaterial({ color: 0x050505, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide })),
    lens: occluded(new THREE.MeshPhysicalMaterial({ color: 0x060607, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.02 })),
    gap: standard({ color: 0x030303, roughness: 0.9, envMapIntensity: 0.15 }),
    cladding: occluded(standard({ color: 0x0d0d0e, roughness: 0.55, envMapIntensity: 0.7 })),
    grille: occluded(standard({ color: 0x070708, roughness: 0.42, envMapIntensity: 0.6 })),
    liner: occluded(standard({ color: 0x050505, roughness: 1, envMapIntensity: 0.12 })),
    lining: standard({ color: 0x1b1b1c, roughness: 0.95, envMapIntensity: 0.35 }),
    headliner: standard({ color: 0x8b857d, roughness: 0.95, envMapIntensity: 0.35 }),
    chrome: standard({ color: 0xe6e8e9, roughness: 0.22, metalness: 0.73 }),
    mirror: standard({ color: 0x9fa6aa, roughness: 0.03, metalness: 1 }),
    drl: new THREE.MeshBasicMaterial({ color: 0xf6f9ff, toneMapped: false }),
    tailLamp: standard({ color: 0xb00911, emissive: 0xd60612, roughness: 0.18 }),
    plate: standard({ map: plate, roughness: 0.4 }),
    tyre: tyreRubber(),
    rimBright: standard({ color: 0xd8dbde, roughness: 0.205, metalness: 0.97 }),
    rimDark: standard({ color: 0x25262a, roughness: 0.23, metalness: 0.76 }),
    disc: standard({ color: 0x5a5855, roughness: 0.46, metalness: 0.82 }),
    caliper: standard({ color: 0x232425, roughness: 0.5, metalness: 0.3 }),
  };
}

interface CabinTextures { main: THREE.Texture; cluster: THREE.Texture; keysLeft: THREE.Texture; keysRight: THREE.Texture; badge: THREE.Texture }

/** Cabin materials. Only the ones listed in `Upholstery.tones` change with the choice of finish. */
export function createInteriorMaterials(textures: CabinTextures, grain: Grains, envMap: THREE.Texture, carInverse: { value: THREE.Matrix4 }): Record<string, THREE.Material> {
  const fabric = (roughness: number, look: Parameters<typeof grained>[1], env = 1) =>
    grained(standard({ roughness, envMap, envMapIntensity: env, side: THREE.DoubleSide }), look, carInverse, shadeCabin);
  const plain = (p: THREE.MeshStandardMaterialParameters) => indoors(standard({ side: THREE.DoubleSide, envMap, ...p }));
  const display = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, toneMapped: false });
  const print = (map: THREE.Texture) => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const leather = { map: grain.leather, size: 0.075, bump: 0.00022, tint: 0.16 };
  return {
    seat: fabric(0.58, leather),
    seatPerf: fabric(0.62, { map: grain.perforation, size: 0.048, bump: 0.0005, tint: 0.75 }),
    dashTop: fabric(0.66, leather),
    dashLower: fabric(0.66, leather),
    door: fabric(0.64, leather),
    decor: fabric(0.43, { map: grain.wood, size: 0.38, bump: 0.00022, tint: 0.81 }, 1.16),
    lining: fabric(0.95, { map: grain.weave, size: 0.02, bump: 0.0001, tint: 0.18 }, 0.8),
    carpet: fabric(1, { map: grain.weave, size: 0.03, bump: 0.0006, tint: 0.4 }, 0.5),
    speaker: fabric(0.5, { map: grain.perforation, size: 0.018, bump: 0.0003, tint: 0.85 }),
    wheel: fabric(0.52, leather),
    stitch: plain({ roughness: 0.8 }),
    metal: plain({ color: 0xd6d6d2, roughness: 0.26, metalness: 0.86, envMapIntensity: 1.32 }),
    ambient: new THREE.MeshBasicMaterial({ color: 0xffdeb0, toneMapped: false }),
    crystal: indoors(new THREE.MeshPhysicalMaterial({ envMap, color: 0xb9bec2, roughness: 0.08, metalness: 0.85, clearcoat: 1, flatShading: true })),
    black: indoors(new THREE.MeshPhysicalMaterial({ envMap, color: 0x0a0b0c, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.12, side: THREE.DoubleSide })),
    gap: plain({ color: 0x030303, roughness: 0.9, envMapIntensity: 0.2 }),
    gapSoft: plain({ color: 0x0c0c0d, roughness: 0.8 }),
    rubber: plain({ color: 0x101112, roughness: 0.85 }),
    release: plain({ color: 0xa3121b, roughness: 0.45 }),
    mirror: new THREE.MeshBasicMaterial({ color: 0xb5bfc5 }),
    screen: display(textures.main),
    cluster: display(textures.cluster),
    keysLeft: print(textures.keysLeft),
    keysRight: print(textures.keysRight),
    badge: print(textures.badge),
  };
}

export function tintInterior(materials: Record<string, THREE.Material>, { tones }: Upholstery) {
  const fixed = { wheel: '#232426', speaker: '#777a7b' };
  for (const [name, tone] of Object.entries({ ...tones, seatPerf: tones.seat, ...fixed })) (materials[name] as THREE.MeshStandardMaterial).color.set(tone);
}
