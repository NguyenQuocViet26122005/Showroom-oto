import { Document, Logger, NodeIO, Verbosity } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import type { V3 } from './math.ts';
import type { Part } from './mesh.ts';

export interface Node { name: string; parts: Part[]; at?: V3[]; turn?: number[] }

/** How far a normal, or the baked light, may drift, in metres of shape error. */
const NORMAL = 0.02, LIGHT = 0.08;

/** Drops triangles nobody would miss, judged by shape, shading and baked light. Open edges stay put so neighbours still meet. */
function simplify(part: Part, error: number, normal: number, light: number): Part {
  if (part.uv || part.idx.length < 900) return part;
  const look = new Float32Array((part.pos.length / 3) * 4);
  for (let i = 0; i < look.length / 4; i++) look.set([part.nor[i * 3]!, part.nor[i * 3 + 1]!, part.nor[i * 3 + 2]!, part.ao?.[i] ?? 1], i * 4);
  const [idx] = MeshoptSimplifier.simplifyWithAttributes(
    part.idx, part.pos, 3, look, 4, [normal, normal, normal, light], null, 3, error, ['LockBorder', 'ErrorAbsolute'],
  );
  return { ...part, idx: new Uint32Array(idx) };
}

function compact(part: Part): Part {
  const map = new Int32Array(part.pos.length / 3).fill(-1);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], ao: number[] = [];
  const idx = part.idx.map((i) => {
    if (map[i]! < 0) {
      map[i] = pos.length / 3;
      pos.push(part.pos[i * 3]!, part.pos[i * 3 + 1]!, part.pos[i * 3 + 2]!);
      nor.push(part.nor[i * 3]!, part.nor[i * 3 + 1]!, part.nor[i * 3 + 2]!);
      if (part.uv) uv.push(part.uv[i * 2]!, part.uv[i * 2 + 1]!);
      if (part.ao) ao.push(part.ao[i]!);
    }
    return map[i]!;
  });
  return { material: part.material, pos: new Float32Array(pos), nor: new Float32Array(nor), idx, ...(part.uv && { uv: new Float32Array(uv) }), ...(part.ao && { ao: new Float32Array(ao) }) };
}

export async function writeGlb(path: string, nodes: Node[], error = 0.00025) {
  await Promise.all([MeshoptEncoder.ready, MeshoptSimplifier.ready]);
  const doc = new Document();
  const buffer = doc.createBuffer();
  const scene = doc.createScene('car');
  const materials = new Map<string, ReturnType<typeof doc.createMaterial>>();
  let count = 0;
  for (const node of nodes) {
    const mesh = doc.createMesh(node.name);
    for (const raw of node.parts) {
      // Keep reflective panels precise. Dark cavities tolerate a coarser surface.
      const cabin = node.name === 'interior';
      const hull = node.name === 'hull', seat = raw.material.startsWith('seat');
      const tolerance = hull ? 0.006 : cabin ? (seat ? 0.00036 : 0.00045) : node.name !== 'exterior' ? error
        : raw.material === 'liner' || raw.material === 'lining' ? 0.0025
        : raw.material === 'cladding' ? 0.00044
        : raw.material === 'paint' ? 0.00032 : raw.material === 'gloss' ? 0.0004 : error;
      const part = compact(simplify(raw, tolerance, hull ? 0 : raw.material === 'paint' ? 0.32 : cabin && !seat ? NORMAL / 2 : NORMAL, cabin ? LIGHT / (seat ? 1 : 3) : LIGHT));
      if (!part.idx.length) continue;
      count += (part.idx.length / 3) * (node.at?.length ?? 1);
      let material = materials.get(part.material);
      if (!material) materials.set(part.material, (material = doc.createMaterial(part.material)));
      const prim = doc.createPrimitive().setMaterial(material)
        .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(part.pos).setBuffer(buffer))
        .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(part.nor).setBuffer(buffer))
        .setIndices(doc.createAccessor().setType('SCALAR').setArray(part.idx).setBuffer(buffer));
      if (part.uv) prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(part.uv).setBuffer(buffer));
      if (part.ao) prim.setAttribute('_AO', doc.createAccessor().setType('SCALAR').setNormalized(true).setArray(Uint8Array.from(part.ao, (v) => Math.round(v * 255))).setBuffer(buffer));
      mesh.addPrimitive(prim);
    }
    const places = node.at ?? [[0, 0, 0]];
    places.forEach((at, i) => {
      const yaw = node.turn?.[i] ?? 0;
      scene.addChild(doc.createNode(places.length > 1 ? `${node.name}_${i}` : node.name).setMesh(mesh)
        .setTranslation(at).setRotation([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]));
    });
  }
  doc.setLogger(new Logger(Verbosity.WARN));
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium', quantizePosition: 16, quantizeNormal: 12 }));
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  await io.write(path, doc);
  return count;
}
