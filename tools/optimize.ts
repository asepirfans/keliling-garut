/**
 * Kecilkan GLB: sederhanakan mesh (LOD), tekstur WebP, kuantisasi + Meshopt.
 * node tools/optimize.ts <masuk.glb> <keluar.glb> --tris 9000 --lod 2200 --tex 1024 --normal 512
 */
import { parseArgs } from 'node:util';
import { NodeIO, type Primitive, type Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import { compactPrimitive, dedup, prune, quantize, resample, textureCompress, reorder } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: { tris: { type: 'string' }, lod: { type: 'string' }, tex: { type: 'string', default: '1024' }, normal: { type: 'string', default: '512' }, quality: { type: 'string', default: '82' } },
});
const [input, output] = positionals;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(input);

/** Indeks baru dengan jumlah segitiga mendekati target; UV dan normal ikut diperhitungkan supaya wajah tidak rusak. */
function simplified(prim: Primitive, target: number, lock: Uint8Array | null = null, error = 0.2, flags: ('Permissive' | 'Prune')[] = []): Uint32Array<ArrayBuffer> {
  const pos = prim.getAttribute('POSITION')!, uv = prim.getAttribute('TEXCOORD_0'), nor = prim.getAttribute('NORMAL')!;
  const n = pos.getCount();
  const p = new Float32Array(pos.getArray()!);
  const attrs = new Float32Array(n * 5);
  const el: number[] = [];
  for (let i = 0; i < n; i++) {
    nor.getElement(i, el);
    attrs.set([el[0], el[1], el[2]], i * 5);
    if (uv) { uv.getElement(i, el); attrs.set([el[0], el[1]], i * 5 + 3); }
  }
  const idx = new Uint32Array(prim.getIndices()!.getArray()!);
  if (idx.length / 3 <= target) return idx;
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, p, 3, attrs, 5, [0.3, 0.3, 0.3, 0.6, 0.6], lock as never, Math.round(target) * 3, error, flags);
  return new Uint32Array(out);
}
/** Tepi kain yang menggantung (kerudung, kerah) dikunci supaya kelimannya tetap mulus. */
function hem(prim: Primitive, lock: Uint8Array): void {
  const pos = prim.getAttribute('POSITION')!, idx = prim.getIndices()!.getArray()!, weld = new Map<string, number>(), id = new Int32Array(pos.getCount()), edges = new Map<string, number>(), v = [0, 0, 0];
  for (let i = 0; i < id.length; i++) { pos.getElement(i, v); const k = v.map((q) => Math.round(q * 2e4)).join(); if (!weld.has(k)) weld.set(k, weld.size); id[i] = weld.get(k)!; }
  const key = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`);
  for (let t = 0; t < idx.length; t += 3) for (let e = 0; e < 3; e++) { const k = key(id[idx[t + e]], id[idx[t + ((e + 1) % 3)]]); edges.set(k, (edges.get(k) ?? 0) + 1); }
  const open = new Set<number>();
  for (const [k, n] of edges) if (n === 1) for (const q of k.split(',')) open.add(Number(q));
  for (let i = 0; i < id.length; i++) if (open.has(id[i])) lock[i] = 1;
}
/** Kulit wajah tidak boleh disederhanakan di LOD terdekat: di sanalah pemain melihat. */
function faceLock(prim: Primitive, head: number): Uint8Array | null {
  const info = prim.getAttribute('TEXCOORD_1'), joints = prim.getAttribute('JOINTS_0'), pos = prim.getAttribute('POSITION')!;
  if (!info || !joints || head < 0) return null;
  const out = new Uint8Array(pos.getCount());
  const el: number[] = [], p: number[] = [];
  let zMax = -Infinity;
  for (let i = 0; i < out.length; i++) if (info.getElement(i, el)[1] > 0.9 && joints.getElement(i, el)[0] === head) zMax = Math.max(zMax, pos.getElement(i, p)[2]);
  for (let i = 0; i < out.length; i++) {
    if (info.getElement(i, el)[1] > 0.9 && joints.getElement(i, el)[0] === head && pos.getElement(i, p)[2] > zMax - 0.085) out[i] = 1;
  }
  hem(prim, out);
  return out;
}
const tris = (p: Primitive): number => p.getIndices()!.getCount() / 3;

function process(d: Document): void {
  for (const mesh of d.getRoot().listMeshes()) {
    const total = mesh.listPrimitives().reduce((s, p) => s + tris(p), 0);
    const small = mesh.getName().startsWith('roda') ? 0.2 : mesh.getName() === 'stang' ? 0.35 : 1; // roda cukup kasar di kejauhan
    for (const prim of mesh.listPrimitives()) {
      const share = (tris(prim) / total) * small;
      if (o.tris) {
        prim.getIndices()!.setArray(simplified(prim, Number(o.tris) * share, faceLock(prim, (d.getRoot().listSkins()[0]?.listJoints() ?? []).findIndex((q) => q.getName() === 'Head'))));
        compactPrimitive(prim);
      }
      if (o.lod) {
        const low = prim.clone();
        low.setIndices(d.createAccessor().setType('SCALAR').setArray(simplified(prim, Number(o.lod) * share, null, 0.5, ['Permissive', 'Prune'])).setBuffer(d.getRoot().listBuffers()[0]));
        const name = `${mesh.getName()}_lod1`;
        let m = d.getRoot().listMeshes().find((q) => q.getName() === name);
        if (!m) {
          m = d.createMesh(name).setExtras(mesh.getExtras()).setWeights(mesh.getWeights());
          for (const node of d.getRoot().listNodes().filter((q) => q.getMesh() === mesh)) {
            const twin = d.createNode(`${node.getName()}_lod1`).setMesh(m).setSkin(node.getSkin()).setMatrix(node.getMatrix());
            const parent = node.getParentNode();
            if (parent) parent.addChild(twin); else d.getRoot().getDefaultScene()!.addChild(twin);
          }
        }
        m.addPrimitive(low);
      }
    }
  }
}
if (o.tris || o.lod) process(doc);
await doc.transform(
  dedup(),
  resample(),
  textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(?!normalTexture)/, resize: [+o.tex, +o.tex], quality: +o.quality }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /normalTexture/, resize: [+o.normal, +o.normal], quality: 84 }),
  prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }),
  reorder({ encoder: MeshoptEncoder }),
  quantize({ quantizePosition: 14, quantizeTexcoord: 13, quantizeWeight: 8, quantizeNormal: 8 }),
);
doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(output, doc);
const done = await io.read(output);
console.log(output.split('/').pop(), done.getRoot().listMeshes().map((m) => `${m.getName()}: ${m.listPrimitives().reduce((s, p) => s + tris(p), 0)}`).join(', '));
