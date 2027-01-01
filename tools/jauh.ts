/** Warga jauh: jala 620 segitiga per orang, posisi titik tiap pose dipanggang ke satu berkas. node tools/jauh.ts <gerak mentah> <keluar> */
import { writeFileSync } from 'node:fs';
import { NodeIO, type Accessor, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [moves, out] = process.argv.slice(2), TRI = 620, V = 704, WALK = 12;
const M = ['dadang', 'ujang', 'haji', 'jajang', 'maman', 'cecep', 'rizki', 'iwan', 'pardi', 'dedi', 'yayan', 'satpam', 'agus', 'parkir', 'ojol', 'jek', 'pns', 'kuli', 'polisi'], F = ['neng', 'euis', 'emak', 'rina', 'siti', 'lilis', 'imas', 'wulan', 'lia', 'santi', 'jamu', 'kopi'];
const STILL: [string, number][] = [['idle', 1], ['talk', 2], ['talk', 4.2], ['listen', 3], ['text', 2], ['sit', 1]];
await Promise.all([MeshoptDecoder.ready, MeshoptSimplifier.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const ROWS = WALK + STILL.length, names = [...M, ...F], pos = new Int16Array(names.length * ROWS * V * 3), corner = new Uint8Array(names.length * TRI * 3 * 5);
const el = (a: Accessor, i: number) => a.getElement(i, []) as number[];

for (const [k, name] of names.entries()) {
  const sex = k < M.length ? 'm' : 'f', doc = await io.read(`public/models/warga/${name}.glb`), gerak = await io.read(`${moves}/gerak_${sex}.glb`), root = doc.getRoot();
  const mesh = root.listNodes().find((n) => n.getMesh() && n.getName().endsWith('_lod1'))!, prim = mesh.getMesh()!.listPrimitives()[0], skin = mesh.getSkin()!;
  const P = prim.getAttribute('POSITION')!, U = prim.getAttribute('TEXCOORD_0')!, J = prim.getAttribute('JOINTS_0')!, W = prim.getAttribute('WEIGHTS_0')!, n = P.getCount();
  const world = new Matrix4().fromArray(mesh.getWorldMatrix()), p = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { p.set(new Vector3(...(el(P, i) as [number, number, number])).applyMatrix4(world).toArray(), i * 3); uv.set(el(U, i).slice(0, 2), i * 2); }
  let idx = new Uint32Array(prim.getIndices()!.getArray()!);
  const whole = idx;
  for (const [w, prune] of [[0.6, true], [0.25, true], [0.05, false], [0, false]] as const) { idx = new Uint32Array(MeshoptSimplifier.simplifyWithAttributes(whole, p, 3, uv, 2, [w, w], null, TRI * 3, 1, prune ? ['Permissive', 'Prune'] : ['Permissive'])[0]); if (idx.length <= TRI * 3) break; }
  if (idx.length > TRI * 3) console.warn(name, 'terpotong', idx.length / 3);
  if (idx.length > TRI * 3) idx = idx.slice(0, TRI * 3);
  // Titik kembar di sambungan UV disatukan: letaknya sama, warnanya dibaca per sudut.
  const slot = new Map<string, number>(), used: number[] = [], at = new Map<number, number>();
  for (const v of new Set(idx)) { const key = [0, 1, 2].map((c) => Math.round(p[v * 3 + c] * 4e3)).join(); if (!slot.has(key)) { slot.set(key, used.length); used.push(v); } at.set(v, slot.get(key)!); }
  if (used.length > V) throw new Error(`${name}: ${used.length} titik`);
  // Warna per sudut dari atlas, dirata-ratakan sedikit ke dalam segitiga.
  const tex = sharp(root.listMaterials()[0].getBaseColorTexture()!.getImage()!), { data, info } = await tex.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const colour = (u: number, v: number) => { let r = 0, g = 0, b = 0, s = 0; for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) { const q = (Math.min(Math.max(Math.round(v * info.height) + y, 0), info.height - 1) * info.width + Math.min(Math.max(Math.round(u * info.width) + x, 0), info.width - 1)) * 4, a = data[q + 3] + 1; r += data[q] * a; g += data[q + 1] * a; b += data[q + 2] * a; s += a; } return [r / s, g / s, b / s]; };
  for (let t = 0; t < TRI * 3; t++) {
    const o = (k * TRI * 3 + t) * 5;
    if (t >= idx.length) { corner[o + 3] = corner[o + 4] = 0; continue; }
    const v = idx[t], base = t - (t % 3), cu = (uv[idx[base] * 2] + uv[idx[base + 1] * 2] + uv[idx[base + 2] * 2]) / 3, cv = (uv[idx[base] * 2 + 1] + uv[idx[base + 1] * 2 + 1] + uv[idx[base + 2] * 2 + 1]) / 3;
    const c = colour(uv[v * 2] * 0.65 + cu * 0.35, uv[v * 2 + 1] * 0.65 + cv * 0.35);
    corner.set([...c.map(Math.round), at.get(v)! & 255, at.get(v)! >> 8], o);
  }
  // Rangka
  const joints = skin.listJoints(), inv = skin.getInverseBindMatrices()!, parent = new Map<Node, Node>();
  for (const j of root.listNodes()) for (const c of j.listChildren()) parent.set(c, j);
  const hip = joints[0].getTranslation()[1], anims = new Map(gerak.getRoot().listAnimations().map((a) => [a.getName(), a]));
  const span = (c: string) => Math.max(...anims.get(c)!.listSamplers().map((q) => el(q.getInput()!, q.getInput()!.getCount() - 1)[0]));
  const pose = (clip: string, time: number, row: number) => {
    const rot = new Map<string, Quaternion>(); let at3 = [0, 1, 0];
    for (const c of anims.get(clip)!.listChannels()) { /* Jumlah bingkai tiap tulang berbeda (yang diam diringkas), jadi dicari menurut waktu, bukan nomor bingkai. */ const T = c.getSampler()!.getInput()!, t = time % Math.max(span(clip), 1e-3); let f = 0; while (f < T.getCount() - 1 && el(T, f + 1)[0] <= t + 1e-4) f++; const v = el(c.getSampler()!.getOutput()!, f); if (c.getTargetPath() === 'rotation') rot.set(c.getTargetNode()!.getName(), new Quaternion(...(v as [number, number, number, number])).normalize()); else at3 = v; }
    const mats = new Map<Node, Matrix4>(), get = (j: Node): Matrix4 => {
      let m = mats.get(j);
      if (!m) { const t = j === joints[0] ? new Vector3(at3[0] * hip, at3[1] * hip, at3[2] * hip) : new Vector3(...j.getTranslation()); m = new Matrix4().compose(t, rot.get(j.getName()) ?? new Quaternion(...j.getRotation()), new Vector3(1, 1, 1)); if (j !== joints[0] && parent.has(j)) m.premultiply(get(parent.get(j)!)); mats.set(j, m); }
      return m;
    };
    const skinM = joints.map((j, i) => get(j).clone().multiply(new Matrix4().fromArray(el(inv, i)))), v = new Vector3(), s = new Vector3();
    used.forEach((q, i) => {
      s.set(0, 0, 0); const jj = el(J, q), ww = el(W, q), raw = new Vector3(...(el(P, q) as [number, number, number]));
      let sum = 0; ww.forEach((w, a) => { if (w) { s.addScaledVector(v.copy(raw).applyMatrix4(skinM[jj[a]]), w); sum += w; } });
      s.divideScalar(sum); if (!Number.isFinite(s.x + s.y + s.z)) throw new Error(`${name} ${row}: letak titik rusak`); pos.set([s.x, s.y - 1, s.z].map((q2) => Math.round(Math.min(Math.max(q2 / 1.3, -1), 1) * 32767)), ((k * ROWS + row) * V + i) * 3);
    });
  };
  for (let f = 0; f < WALK; f++) pose('walk', (f / WALK) * span('walk'), f);
  STILL.forEach(([c, t], i) => pose(c, t, WALK + i));
  if (k % 8 === 0) console.log(name, used.length, idx.length / 3);
}
writeFileSync(out, Buffer.concat([Buffer.from(pos.buffer), Buffer.from(corner.buffer)]));
console.log(names.join(), ROWS, 'baris');
