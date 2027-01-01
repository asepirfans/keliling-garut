/**
 * Kendaraan dan benda dari pustaka chalidade menjadi model ringan.
 *   node tools/chalidade/benda.ts motor <masuk.glb> <keluar.glb> [segitiga]   : satu atlas, roda dan setang terpisah
 *   node tools/chalidade/benda.ts mobil <masuk.glb> <keluar.glb> [segitiga]   : seperti motor; kaca dipisah, warna trayek angkot bisa diganti
 *   node tools/chalidade/benda.ts polos <masuk.glb> <keluar.glb> [segitiga]   : warna per titik (dipasang berulang di kota)
 * Lambang dan tulisan instansi sengaja tidak dibawa.
 */
import { Document, type Material, type Node } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, quantize, reorder, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix3, Matrix4, Vector3 } from 'three';
import { io } from './rangka.ts';

const [mode, input, output, budget] = process.argv.slice(2), doc = await io.read(input), root = doc.getRoot();
const car = mode === 'mobil', SKIP = car ? /^(Lens|Lencana|Polisi|Seam|Word|Route|Sticker|Stripe|Tulisan|Emblem|Logo.*|Radio|Jam)$/ : /^(Leaves|Bark|Lens|Screen|Lencana|Polisi|Seam|Kertas|Jam|Plastik|Glass|Kaca)$/;
interface Piece { group: string; mat: Material; pos: Float32Array; nor: Float32Array; uv: Float32Array; idx: Uint32Array; area: number }
const pieces: Piece[] = [], chain = (n: Node): string => { for (let o: Node | null = n; o; o = o.getParentNode()) { const k = o.getName(); const w = /^Wheel(Front|Rear)([LR])(_|$)/.exec(k); if (car && w) return `roda_${w[1] === 'Front' ? 'd' : 'b'}_${w[2] === 'L' ? 'ki' : 'ka'}`; if (/^WheelFront/.test(k)) return 'roda_d'; if (/^WheelRear|^WheelBack/.test(k)) return 'roda_b'; if (!car && /^Steer/.test(k)) return 'stang'; } return 'bodi'; };
for (const node of root.listNodes()) for (const p of node.getMesh()?.listPrimitives() ?? []) {
  const mat = p.getMaterial()!; const glass = car && /^Glass/.test(mat.getName());
  if (SKIP.test(mat.getName()) || (mat.getAlphaMode() === 'BLEND' && !glass && !/^(Fuel|Water|Tea)/.test(mat.getName()))) continue;
  const P = p.getAttribute('POSITION')!, N = p.getAttribute('NORMAL')!, U = p.getAttribute('TEXCOORD_0'), n = P.getCount(), m = new Matrix4().fromArray(node.getWorldMatrix()), nm = new Matrix3().getNormalMatrix(m), e: number[] = [], v = new Vector3();
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2), idx = new Uint32Array(p.getIndices()!.getArray()!);
  for (let i = 0; i < n; i++) { v.fromArray(P.getElement(i, e)).applyMatrix4(m).toArray(pos, i * 3); v.fromArray(N.getElement(i, e)).applyMatrix3(nm).normalize().toArray(nor, i * 3); if (U) { U.getElement(i, e); uv.set([e[0], e[1]], i * 2); } }
  // Gerobak: bangku pelanggan tidak dibawa (menjorok ke jalan), ukurannya dikecilkan sedikit.
  let kept = idx; if (process.env.GEROBAK) { kept = idx.filter((_, i) => { const t = i - (i % 3), z = (pos[idx[t] * 3 + 2] + pos[idx[t + 1] * 3 + 2] + pos[idx[t + 2] * 3 + 2]) / 3, x = (pos[idx[t] * 3] + pos[idx[t + 1] * 3] + pos[idx[t + 2] * 3]) / 3, y = pos[idx[t] * 3 + 1]; return !(y < 0.56 && (z > 0.5 || x < -0.93 || (x > 0.7 && z > 0.4))); }); for (let i = 0; i < pos.length; i++) pos[i] *= 0.9; if (!kept.length) continue; }
  let area = 0; const a = new Vector3(), b = new Vector3(), c = new Vector3(); for (let t = 0; t < kept.length; t += 3) { a.fromArray(pos, kept[t] * 3); b.fromArray(pos, kept[t + 1] * 3).sub(a); c.fromArray(pos, kept[t + 2] * 3).sub(a); area += b.cross(c).length() / 2; }
  pieces.push({ group: glass ? 'kaca' : mode === 'polos' ? 'bodi' : chain(node), mat, pos, nor, uv, idx: kept, area });
}
const simplify = (p: Piece, target: number, hard: boolean): Uint32Array => {
  if (p.idx.length / 3 <= target) return p.idx;
  const n = p.pos.length / 3, a = new Float32Array(n * 5); for (let i = 0; i < n; i++) { a.set(p.nor.subarray(i * 3, i * 3 + 3), i * 5); a.set(p.uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  const w = p.mat.getBaseColorTexture() ? 0.6 : 0;
  let out = MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, a, 5, [0.35, 0.35, 0.35, w, w], null, Math.max(Math.round(target), 4) * 3, hard ? 0.6 : 0.12, hard ? ['Permissive', 'Prune'] : [])[0];
  if (out.length / 3 > target * 1.6) out = MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, a, 5, [0.1, 0.1, 0.1, w, w], null, Math.max(Math.round(target * (hard ? 1 : 1.5)), 4) * 3, 1, hard ? ['Permissive', 'Prune'] : ['Permissive'])[0];
  return new Uint32Array(out);
};
const NEAR = Number(budget ?? 9000), FAR = Math.round(NEAR * (car ? 0.19 : 0.16)), share = (p: Piece) => Math.sqrt(p.area) * (!car ? 1 : p.group.startsWith('roda') ? 1.5 : /^(Paint|Merah|Lamp|Housing|Chrome|Red|Amber)$/.test(p.mat.getName()) ? 1.9 : /^(Light|Seat|Dark|Black)$/.test(p.mat.getName()) ? 0.55 : 1), sum = pieces.reduce((s, p) => s + share(p), 0), near = pieces.map((p) => simplify(p, (NEAR * share(p)) / sum, false)), inside = (p: Piece) => car && (/^(Seat|Light|Gauges|Under)$/.test(p.mat.getName()) && !/boks|bak/.test(output)), farSum = pieces.reduce((s, p) => s + (inside(p) ? 0 : share(p)), 0);
// Jauh: isi kabin dibuang (kacanya gelap), jatahnya untuk bodi dan roda.
const far = pieces.map((p) => (p.area < 0.01 || inside(p) ? new Uint32Array() : simplify(p, (FAR * share(p)) / farSum, true)));
/** Bahan yang ikut warna cat atau warna trayek. */
const PAINT = car ? /^(Paint|Merah|Yellow|Hijau|Biru|Bawah)$/ : /^Paint$/;
const toS = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055), out = new Document(), buf = out.createBuffer(), scene = out.createScene('benda');
const acc = (type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', a: Float32Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => out.createAccessor().setType(type).setArray(a).setBuffer(buf);

/** Pelat Garut (Z): hitam di atas putih untuk pribadi, hitam di atas kuning untuk angkutan umum. Nomornya rekaan. */
const PLAT = ['1702 DG', '1945 FA', '8821 DM', '7043 DB', '1364 EK', '9018 GR', '1577 DH', '8206 FC'], seed = [...output].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const plate = (name: string) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="88"><rect width="256" height="88" rx="8" fill="${name === 'PlateY' ? '#e9b512' : '#f2f1ec'}"/><rect x="4" y="4" width="248" height="80" rx="6" fill="none" stroke="#111" stroke-width="3"/><text x="128" y="58" font-family="DejaVu Sans Condensed, sans-serif" font-weight="700" font-size="44" text-anchor="middle" textLength="224" lengthAdjust="spacingAndGlyphs" fill="#111">Z ${PLAT[seed % PLAT.length]}</text><text x="128" y="78" font-family="sans-serif" font-size="14" text-anchor="middle" fill="#111">12.29</text></svg>`)).png().toBuffer();
if (mode !== 'polos') {
  // Atlas: tiap bahan polos satu kotak warna; bahan bergambar ditempel utuh.
  const S = 512, mats = [...new Set(pieces.map((p) => p.mat))], base = Buffer.alloc(S * S * 4, 0), nrm = Buffer.alloc(S * S * 3, 128), at = new Map<Material, { x: number; y: number; w: number; h: number; u: number[] }>(); let x = 0, y = 0, row = 0;
  for (const m of mats.sort((a, b) => Number(!!b.getBaseColorTexture()) - Number(!!a.getBaseColorTexture()))) {
    const isPlate = /^Plate/.test(m.getName()), tex = m.getBaseColorTexture(), w = isPlate ? 256 : tex ? 128 : 24, h = isPlate ? 88 : tex ? 64 : 24; if (x + w > S) { x = 0; y += row; row = 0; } row = Math.max(row, h);
    const name = m.getName(), glass = /^Glass/.test(name), f = glass ? [0.012, 0.016, 0.018, 1] : m.getBaseColorFactor(), paint = PAINT.test(name), img = tex ? await sharp(isPlate ? await plate(name) : tex.getImage()!).resize(w, h, { fit: 'fill' }).removeAlpha().raw().toBuffer() : null, rough = Math.round(255 * Math.min(Math.max(m.getRoughnessFactor(), 0.18), 1) * (m.getMetallicFactor() > 0.5 ? 0.85 : 1));
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const o = (y + j) * S + x + i, q = (j * w + i) * 3; for (let c = 0; c < 3; c++) base[o * 4 + c] = paint ? 184 : Math.round((img ? img[q + c] : 255) * toS(Math.max(f[c], 0.012))); base[o * 4 + 3] = paint ? 255 : 128; nrm[o * 3 + 2] = paint ? 70 : rough; }
    at.set(m, { x, y, w, h, u: [0, 0] }); x += w;
  }
  const png = (d: Buffer, ch: 3 | 4) => sharp(d, { raw: { width: S, height: S, channels: ch } }).png().toBuffer();
  const mat = out.createMaterial('motor').setBaseColorTexture(out.createTexture('warna').setImage(new Uint8Array(await png(base, 4))).setMimeType('image/png')).setNormalTexture(out.createTexture('detail').setImage(new Uint8Array(await png(nrm, 3))).setMimeType('image/png'));
  const info = root.listNodes().find((n) => n.getName() === 'Vehicle')!.getExtras() as Record<string, unknown>, where = (k: RegExp) => root.listNodes().find((n) => k.test(n.getName()))!.getWorldTranslation();
  for (const g of car ? ['bodi', 'kaca', 'roda_b_ka', 'roda_b_ki', 'roda_d_ka', 'roda_d_ki'] : ['bodi', 'roda_b', 'roda_d', 'stang']) for (const [lod, sets] of [['', near], ['_lod1', far]] as const) {
    if (g === 'kaca' && lod) continue; // di kejauhan kacanya menyatu dengan bodi
    const P: number[] = [], N: number[] = [], U: number[] = [], F: number[] = [], I: number[] = [];
    pieces.forEach((p, k) => { if (p.group !== g && !(lod && g === 'bodi' && p.group === 'kaca')) return; const map = new Map<number, number>(), a = at.get(p.mat)!, tex = !!p.mat.getBaseColorTexture(), name = p.mat.getName(), lamp = /Headlight|Reflector|^Lamp$/.test(name) ? 0.5 : /Taillight|^Red$/.test(name) ? 1 : 0;
      for (const i of sets[k]) { let v = map.get(i); if (v === undefined) { map.set(i, v = P.length / 3); P.push(...p.pos.subarray(i * 3, i * 3 + 3)); N.push(...p.nor.subarray(i * 3, i * 3 + 3)); const c = (t: number) => Math.min(Math.max(t, 0), 1); U.push((a.x + (tex ? 2 + c(p.uv[i * 2]) * (a.w - 4) : a.w / 2)) / S, (a.y + (tex ? 2 + c(p.uv[i * 2 + 1]) * (a.h - 4) : a.h / 2)) / S); F.push(PAINT.test(name) || /^Glass/.test(name) ? 1 : 0, lamp); } I.push(v); } });
    if (!I.length) { console.warn('kosong', g, lod); continue; }
    const prim = out.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint32Array(I))).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U))).setAttribute('TEXCOORD_1', acc('VEC2', new Float32Array(F)));
    const node = out.createNode(g + lod).setMesh(out.createMesh(g + lod).addPrimitive(prim)); scene.addChild(node);
    const wheel = /^roda_([db])_(ki|ka)$/.exec(g); if (wheel) node.setExtras({ poros: where(new RegExp(`^Wheel${wheel[1] === 'd' ? 'Front' : 'Rear'}${wheel[2] === 'ki' ? 'L' : 'R'}$`)) });
    if (g === 'roda_b') node.setExtras({ poros: where(/^WheelRear$/) }); if (g === 'roda_d') node.setExtras({ poros: where(/^WheelFront$/) });
    if (car && g === 'bodi' && !lod) {
      const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const p of pieces) if (p.mat.getName() !== 'Mirror' && p.group === 'bodi') for (let i = 0; i < p.pos.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p.pos[i]); hi[i % 3] = Math.max(hi[i % 3], p.pos[i]); }
      node.setExtras({ setang: [0, 0, 0], roda: info.wheelRadius, base: info.wheelbase, duduk: info.seat, bonceng: info.seat, pegang: (info.grips as number[][])[0], pijak: [0, 0, 0], panjang: (hi[2] - lo[2]) / 2, tinggi: hi[1], poros: [0, 0, 0] });
      console.log('  ukuran', lo.map((v) => v.toFixed(2)).join(), hi.map((v) => v.toFixed(2)).join());
    } else if (g === 'bodi' && !lod) node.setExtras({ setang: where(/^Steer(ing)?$/), roda: (info.wheelRadius as number[])[0], duduk: info.seat, bonceng: info.pillion, pegang: (info.grips as number[][])[0], pijak: (info.feet as number[][])[0], poros: [0, 0, 0] });
    if (g === 'bodi') console.log(output.split('/').pop(), lod || 'dekat', I.length / 3);
  }
  await out.transform(textureCompress({ encoder: sharp, targetFormat: 'webp', quality: 90 }));
} else {
  for (const [lod, sets] of [['', near], ['_lod1', far]] as const) {
    const P: number[] = [], N: number[] = [], C: number[] = [], S: number[] = [], F: number[] = [], I: number[] = [];
    for (const [k, p] of pieces.entries()) {
      const tex = p.mat.getBaseColorTexture(), f = p.mat.getBaseColorFactor(), img = tex ? await sharp(tex.getImage()!).resize(256, 256, { fit: 'fill' }).blur(2).removeAlpha().raw().toBuffer() : null, map = new Map<number, number>();
      for (const i of sets[k]) { let v = map.get(i); if (v === undefined) { map.set(i, v = P.length / 3); P.push(...p.pos.subarray(i * 3, i * 3 + 3)); N.push(...p.nor.subarray(i * 3, i * 3 + 3)); const w = (t: number) => Math.min(Math.floor((t - Math.floor(t)) * 256), 255), q = img ? (w(p.uv[i * 2 + 1]) * 256 + w(p.uv[i * 2])) * 3 : 0; C.push(...[0, 1, 2].map((c) => f[c] * (img ? (img[q + c] / 255) ** 2.2 : 1)), 1); S.push(Math.max(p.mat.getRoughnessFactor(), 0.25), p.mat.getMetallicFactor() > 0.5 ? 0.7 : 0); F.push(0, 0); } I.push(v); }
    }
    const prim = out.createPrimitive().setIndices(acc('SCALAR', new Uint32Array(I))).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('COLOR_0', acc('VEC4', new Float32Array(C))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(S))).setAttribute('TEXCOORD_1', acc('VEC2', new Float32Array(F)));
    scene.addChild(out.createNode(`benda${lod}`).setMesh(out.createMesh(`benda${lod}`).addPrimitive(prim))); console.log(output.split('/').pop(), lod || 'dekat', I.length / 3);
  }
}
await out.transform(prune({ keepAttributes: true, keepSolidTextures: true, keepExtras: true }), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeTexcoord: 14, quantizeNormal: 8 }));
out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
await io.write(output, out);
