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
const shadeCabin = (shader: THREE.WebGLProgramParametersWithUniforms) => shadeByOcclusion(shader, '0.05 + 1.05 * pow(_ao, 0.62)');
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
    super({ clearcoat: 1, clearcoatRoughness: 0.035, envMapIntensity: 1 });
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
    s.uToFinish.value.set(paint.metalness, paint.roughness);
  }
}

const standard = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

/** Keyed by the material names the modeler writes into the GLB. */
export function createExteriorMaterials(paint: CarPaint, plate: THREE.Texture): Record<string, THREE.Material> {
  const glass = occluded(new THREE.MeshPhysicalMaterial({ color: 0x0b0d0e, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.72, specularIntensity: 1, envMapIntensity: 1.1, depthWrite: false }));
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
    chrome: standard({ color: 0xd9dadb, roughness: 0.16, metalness: 1 }),
    mirror: standard({ color: 0x9fa6aa, roughness: 0.03, metalness: 1 }),
    drl: new THREE.MeshBasicMaterial({ color: 0xf6f9ff, toneMapped: false }),
    tailLamp: new THREE.MeshBasicMaterial({ color: 0xe3101c, toneMapped: false }),
    plate: standard({ map: plate, roughness: 0.4 }),
    tyre: standard({ color: 0x0c0c0c, roughness: 0.88, envMapIntensity: 0.5 }),
    rimBright: standard({ color: 0xcfd1d3, roughness: 0.24, metalness: 1 }),
    rimDark: new THREE.MeshPhysicalMaterial({ color: 0x0a0a0b, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.1 }),
    disc: standard({ color: 0x77797b, roughness: 0.4, metalness: 0.9 }),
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
    decor: fabric(0.55, { map: grain.wood, size: 0.26, bump: 0.00016, tint: 0.62 }),
    lining: fabric(0.95, { map: grain.weave, size: 0.02, bump: 0.0001, tint: 0.18 }, 0.8),
    carpet: fabric(1, { map: grain.weave, size: 0.03, bump: 0.0006, tint: 0.4 }, 0.5),
    speaker: fabric(0.5, { map: grain.perforation, size: 0.018, bump: 0.0003, tint: 0.85 }),
    wheel: fabric(0.52, leather),
    stitch: plain({ roughness: 0.8 }),
    metal: occluded(standard({ color: 0xc9cacb, roughness: 0.24, metalness: 1, envMapIntensity: 1.5, side: THREE.DoubleSide })),
    crystal: indoors(new THREE.MeshPhysicalMaterial({ envMap, color: 0xb9bec2, roughness: 0.08, metalness: 0.85, clearcoat: 1, flatShading: true })),
    black: indoors(new THREE.MeshPhysicalMaterial({ envMap, color: 0x0a0b0c, roughness: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.12, side: THREE.DoubleSide })),
    gap: plain({ color: 0x030303, roughness: 0.9, envMapIntensity: 0.2 }),
    gapSoft: plain({ color: 0x0c0c0d, roughness: 0.8 }),
    rubber: plain({ color: 0x101112, roughness: 0.85 }),
    mirror: standard({ color: 0x8d9498, roughness: 0.04, metalness: 1 }),
    screen: display(textures.main),
    cluster: display(textures.cluster),
    keysLeft: print(textures.keysLeft),
    keysRight: print(textures.keysRight),
    badge: print(textures.badge),
  };
}

export function tintInterior(materials: Record<string, THREE.Material>, { tones }: Upholstery) {
  const fixed = { wheel: '#232426', speaker: '#2c2d2f' };
  for (const [name, tone] of Object.entries({ ...tones, seatPerf: tones.seat, ...fixed })) (materials[name] as THREE.MeshStandardMaterial).color.set(tone);
}
