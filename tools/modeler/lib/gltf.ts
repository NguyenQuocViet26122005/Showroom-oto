import { Document, Logger, NodeIO, Verbosity } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { quantize } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import type { V3 } from './math.ts';
import type { Part } from './mesh.ts';

export interface Node {
  name: string; parts: Part[]; at?: V3[]; turn?: number[];
  /** Where along the car to cut its large parts, so that a view can leave out what lies outside it. */
  cuts?: number[];
}

/** How far a normal, or the baked light, may drift, in metres of shape error. */
const NORMAL = 0.02, LIGHT = 0.08;

type Flags = ('ErrorAbsolute' | 'LockBorder' | 'Prune')[];

/** Drops triangles nobody would miss, judged by shape, shading and baked light. */
function thin(part: Part, error: number, normal: number, light: number, flags: Flags): Uint32Array<ArrayBuffer> {
  const look = new Float32Array((part.pos.length / 3) * 4);
  for (let i = 0; i < look.length / 4; i++) look.set([part.nor[i * 3]!, part.nor[i * 3 + 1]!, part.nor[i * 3 + 2]!, part.ao?.[i] ?? 1], i * 4);
  const all: Flags = ['ErrorAbsolute', ...flags];
  return new Uint32Array(MeshoptSimplifier.simplifyWithAttributes(part.idx, part.pos, 3, look, 4, [normal, normal, normal, light], null, 3, error, all)[0]);
}

/** Open edges stay put so neighbours still meet. */
const simplify = (part: Part, error: number, normal: number, light: number): Part =>
  part.uv || part.idx.length < 900 ? part : { ...part, idx: thin(part, error, normal, light, ['LockBorder']) };

/** A part in pieces along the car, or across it with `axis` 2. */
function divide(part: Part, cuts: number[], atLeast: number, axis: 0 | 2 = 0): Part[] {
  if (!cuts.length || part.idx.length < atLeast * 3) return [part];
  const pieces: number[][] = [[], ...cuts.map(() => [])];
  for (let t = 0; t < part.idx.length; t += 3) {
    const [a, b, c] = [part.idx[t]!, part.idx[t + 1]!, part.idx[t + 2]!], x = (part.pos[a * 3 + axis]! + part.pos[b * 3 + axis]! + part.pos[c * 3 + axis]!) / 3;
    pieces[cuts.filter((cut) => x > cut).length]!.push(a, b, c);
  }
  return pieces.filter((p) => p.length).map((idx) => compact({ ...part, idx: new Uint32Array(idx) }));
}

/** Coarser versions of a part, for when it is small on screen: how far its shape may stray in metres, and how much its shading counts. */
interface Step { error: number; normal: number; flags?: Flags }

/**
 * Puts the triangles of every version in one list, the full one first, over one set of vertices.
 * `levels` says where each begins, how long it is, and how far it strays in tenths of a millimetre.
 */
function layered(part: Part, steps: Step[], light: number): { part: Part; levels: [number, number, number][] } {
  const lists = [{ idx: part.idx.slice(), error: 0 }];
  if (!part.uv && part.idx.length > 900) for (const { error, normal, flags = ['LockBorder'] as Flags } of steps) {
    const idx = thin(part, error, normal, light, flags);
    if (idx.length && idx.length < lists.at(-1)!.idx.length * 0.8) lists.push({ idx, error });
  }
  // In an order that suits the graphics card's memory, and compresses well
  const [place, count] = MeshoptEncoder.reorderMesh(lists[0]!.idx, true, true);
  for (const list of lists.slice(1)) {
    const own = list.idx.map((v) => place[v]!), [moved] = MeshoptEncoder.reorderMesh(own, true, true), back = new Uint32Array(count);
    moved.forEach((to, from) => { if (to < count) back[to] = from; });
    list.idx = own.map((v) => back[v]!);
  }
  const sorted = (from: Float32Array, k: number) => {
    const to = new Float32Array(count * k);
    place.forEach((v, i) => { if (v < count) for (let c = 0; c < k; c++) to[v * k + c] = from[i * k + c]!; });
    return to;
  };
  const idx = new Uint32Array(lists.reduce((sum, l) => sum + l.idx.length, 0));
  let start = 0;
  const levels = lists.map((l): [number, number, number] => {
    idx.set(l.idx, start);
    start += l.idx.length;
    return [start - l.idx.length, l.idx.length, Math.round(l.error * 1e4)];
  });
  return { levels, part: { material: part.material, pos: sorted(part.pos, 3), nor: sorted(part.nor, 3), idx, ...(part.uv && { uv: sorted(part.uv, 2) }), ...(part.ao && { ao: sorted(part.ao, 1) }) } };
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
  const add = (mesh: ReturnType<typeof doc.createMesh>, node: Node, piece: Part, steps: Step[], light: number) => {
    if (!piece.idx.length) return;
    count += (piece.idx.length / 3) * (node.at?.length ?? 1);
    const { part, levels } = layered(piece, steps, light);
    let material = materials.get(part.material);
    if (!material) materials.set(part.material, (material = doc.createMaterial(part.material)));
    const prim = doc.createPrimitive().setMaterial(material)
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(part.pos).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(part.nor).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(part.idx).setBuffer(buffer));
    if (part.uv) prim.setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(part.uv).setBuffer(buffer));
    if (part.ao) prim.setAttribute('_AO', doc.createAccessor().setType('SCALAR').setNormalized(true).setArray(Uint8Array.from(part.ao, (v) => Math.round(v * 255))).setBuffer(buffer));
    if (levels.length > 1) prim.setExtras({ levels });
    mesh.addPrimitive(prim);
  };
  for (const node of nodes) {
    const mesh = doc.createMesh(node.name);
    const cabin = node.name === 'interior', hull = node.name === 'hull';
    for (const raw of node.parts) {
      // Keep reflective panels precise. Dark cavities tolerate a coarser surface.
      const seat = raw.material.startsWith('seat'), paint = raw.material === 'paint';
      const tolerance = hull ? 0.006 : cabin ? (seat ? 0.00036 : 0.00045) : node.name !== 'exterior' ? error
        : raw.material === 'liner' || raw.material === 'lining' ? 0.0025
        : raw.material === 'cladding' ? 0.00044
        : paint ? 0.00032 : raw.material === 'gloss' ? 0.0004 : error;
      const light = cabin ? LIGHT / (seat ? 1 : 3) : LIGHT;
      const full = compact(simplify(raw, tolerance, hull ? 0 : paint ? 0.32 : cabin && !seat ? NORMAL / 2 : NORMAL, light));
      const steps: Step[] = hull || full.idx.length * (node.at?.length ?? 1) < 9000 ? [] // too small to matter
        // The last one is for looking in through the windows from outside
        : cabin ? [{ error: 0.0007, normal: NORMAL }, { error: 0.0015, normal: NORMAL, flags: ['Prune'] }, { error: 0.0035, normal: NORMAL, flags: ['Prune'] }]
        // Reflections show the smallest dent, so these keep closer to the full shape
        : paint || raw.material === 'gloss' ? [{ error: 0.0005, normal: 1 }]
        // Lamps lie just in front of these
        : raw.material === 'lens' ? [{ error: 0.0002, normal: 0.1 }]
        : [{ error: 0.0009, normal: NORMAL }, { error: 0.0022, normal: NORMAL }];
      const pieces = divide(full, node.cuts ?? [], cabin ? 4000 : 12000).flatMap((piece) => (cabin ? divide(piece, [0], 10000, 2) : [piece]));
      for (const piece of pieces) add(mesh, node, piece, steps, light);
    }
    const places = node.at ?? [[0, 0, 0]];
    places.forEach((at, i) => {
      const yaw = node.turn?.[i] ?? 0;
      scene.addChild(doc.createNode(places.length > 1 ? `${node.name}_${i}` : node.name).setMesh(mesh)
        .setTranslation(at).setRotation([0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)]));
    });
  }
  doc.setLogger(new Logger(Verbosity.WARN));
  await doc.transform(quantize({ pattern: /.*/, patternTargets: /.*/, quantizePosition: 16, quantizeNormal: 12 }));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
  await io.write(path, doc);
  return count;
}
