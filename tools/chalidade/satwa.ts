/**
 * Hewan dari pustaka chalidade: jala ringan per jenis, letak titik dan arah permukaannya tiap pose dipanggang ke satu berkas,
 * supaya semua hewan bisa digambar dalam satu kali gambar.
 * node tools/chalidade/satwa.ts <folder glb mentah> : public/models/satwa.bin, public/textures/satwa.webp, src/world/satwa.json
 */
import { writeFileSync } from 'node:fs';
import type { Material, Node } from '@gltf-transform/core';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Matrix3, Matrix4, Quaternion, Vector3 } from 'three';
import { io } from './rangka.ts';

const raw = process.argv[2], TRI = 1150, TILE = 384, COLS = 5;
const KINDS = [['kucing', 'kucing-oren'], ['jago', 'ayam-jago'], ['betina', 'ayam-betina'], ['anak', 'anak-ayam-kuning'], ['bebek', 'bebek-jawa'], ['kambing', 'kambing-kacang'], ['sapi', 'sapi-po'], ['burung', 'burung-gereja'], ['domba', 'kambing-kacang']] as const;
/** Pose yang dipanggang: klip, jumlah bingkai, berulang. */
const SETS: [string, string, number, boolean][] = [['jalan', 'Walk', 8, true], ['lari', 'Run', 8, true], ['diam', 'Idle', 4, true], ['makan', 'Eat', 8, true], ['duduk', 'SitIdle', 1, true], ['terbang', 'Float', 6, true]];
/** Gerakan tarung, hanya untuk domba di gelanggang. */
const LAGA: typeof SETS = [['seruduk', 'Punch', 14, false], ['jatuh', 'Fall', 10, false], ['bangun', 'GetUp', 8, false], ['lompat', 'Jump', 9, false]];
/** Tanda tiap sudut segitiga domba: 0-100 seberapa ikut kepala, 101-177 tanduk kiri dari pangkal ke ujung, 178-254 tanduk kanan. */
const tanda = new Uint8Array(TRI * 3);
const SKIP = /^(Lid|Whiskers|Beard)/;
interface Part { mat: Material; P: Float32Array; N: Float32Array; U: Float32Array; J: Float32Array; W: Float32Array; idx: Uint32Array; area: number }
/**
 * Domba Garut jantan, diubah dari kambing kacang: bulu badan ditebalkan dan digumpalkan, warnanya dibagi putih (badan) dan
 * hitam (kepala dan kaki), tali dilepas, dan tanduknya diganti tanduk besar yang melingkar ke belakang lalu ke depan.
 */
async function garut(doc: Awaited<ReturnType<typeof io.read>>, list: Part[], joints: Node[], area: (P: Float32Array, idx: ArrayLike<number>) => number, paint: Map<Material, Buffer>): Promise<void> {
  const id = (n: string) => joints.findIndex((j) => j.getName() === n), TRUNK = new Set(['Hips', 'Spine', 'Chest', 'Neck', 'Tail0', 'Tail1'].map(id)), body = list.find((p) => p.mat.getName() === 'Fur')!, n = body.P.length / 3, thick = new Float32Array(n);
  const seen = new Map<string, number>();
  // Titik kembar di jahitan tekstur harus didorong ke arah yang sama, kalau tidak bulunya sobek.
  const spot = (i: number) => `${body.P[i * 3].toFixed(4)},${body.P[i * 3 + 1].toFixed(4)},${body.P[i * 3 + 2].toFixed(4)}`, twin = new Map<string, Vector3>(), keyOf = Array.from({ length: n }, (_, i) => spot(i)), was = body.P.slice();
  for (let i = 0; i < n; i++) { const q = twin.get(keyOf[i]) ?? new Vector3(); q.x += body.N[i * 3]; q.y += body.N[i * 3 + 1]; q.z += body.N[i * 3 + 2]; twin.set(keyOf[i], q); }
  for (const q of twin.values()) q.normalize();
  for (let i = 0; i < n; i++) {
    let t = 0; for (let c = 0; c < 4; c++) if (TRUNK.has(body.J[i * 4 + c])) t += body.W[i * 4 + c];
    const [x, y, z] = body.P.subarray(i * 3, i * 3 + 3), lump = Math.sin(x * 95 + 1) * Math.sin(y * 88) * Math.sin(z * 82);
    thick[i] = Math.max(t - 0.35, 0) / 0.65 * (y > 0.6 ? Math.max(1 - (y - 0.6) * 9, 0) : 1); seen.set(`${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`, i);
    const out = twin.get(keyOf[i])!.toArray(); for (let c = 0; c < 3; c++) body.P[i * 3 + c] = was[i * 3 + c] + out[c] * thick[i] * (0.034 + lump * 0.012);
  }
  // Satukan jahitan: titik kembar jadi satu, dan tekstur bulunya dipasang menurut letak (samping), jadi tidak ada sambungan yang bisa sobek saat disederhanakan.
  const first = new Map<string, number>(); for (let i = 0; i < n; i++) { if (!first.has(keyOf[i])) first.set(keyOf[i], i); const o = twin.get(keyOf[i])!; o.toArray(body.N, i * 3); body.U[i * 2] = (was[i * 3 + 2] + 0.6) / 1.2; body.U[i * 2 + 1] = 1 - was[i * 3 + 1] / 0.9; }
  body.idx = body.idx.map((i) => first.get(keyOf[i])!);
  const wool: number[] = [], dark: number[] = [];
  for (let t = 0; t < body.idx.length; t += 3) (thick[body.idx[t]] + thick[body.idx[t + 1]] + thick[body.idx[t + 2]] > 0.9 ? wool : dark).push(...body.idx.subarray(t, t + 3));
  const image = body.mat.getBaseColorTexture()!.getImage()!, shade = async (lo: number, hi: number, tone: [number, number, number]) => { const { data, info: k } = await sharp(image).greyscale().normalise().blur(0.6).raw().toBuffer({ resolveWithObject: true }), o = Buffer.alloc(k.width * k.height * 3); for (let i = 0; i < k.width * k.height; i++) { const v = lo + (hi - lo) * (data[i * k.channels] / 255); for (let c = 0; c < 3; c++) o[i * 3 + c] = v * tone[c]; } return sharp(o, { raw: { width: k.width, height: k.height, channels: 3 } }).png().toBuffer(); };
  const mk = async (name: string, lo: number, hi: number, tone: [number, number, number]) => { const m = doc.createMaterial(name); paint.set(m, await shade(lo, hi, tone)); return m; };
  // Wol: gumpalan keriting kecil, dibuat sendiri supaya gambar kulit kambing aslinya (mata, belang) tidak ikut tercetak di badan.
  const wool256 = Buffer.alloc(256 * 256 * 3), dots = Array.from({ length: 900 }, (_, i) => { const h = (k: number) => { const q = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return q - Math.floor(q); }; return [h(1) * 256, h(2) * 256, h(3)]; });
  for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) { let a = 99, b = 99, t = 0; for (const [u, w, q] of dots) { const dx = Math.min(Math.abs(x - u), 256 - Math.abs(x - u)), dy = Math.min(Math.abs(y - w), 256 - Math.abs(y - w)); if (dx > 22 || dy > 22) continue; const d = Math.hypot(dx, dy); if (d < a) { b = a; a = d; t = q; } else if (d < b) b = d; } const v = 168 + Math.min((b - a) * 7, 34) + t * 26 - a * 1.6; [1, 0.965, 0.9].forEach((c, k) => { wool256[(y * 256 + x) * 3 + k] = Math.min(Math.max(v * c, 0), 255); }); }
  const white = doc.createMaterial('FurPutih'); paint.set(white, await sharp(wool256, { raw: { width: 256, height: 256, channels: 3 } }).png().toBuffer());
  const black = await mk('FurHitam', 22, 62, [1, 0.93, 0.88]);
  const half = (mat: Material, idx: number[]): Part => ({ ...body, mat, idx: new Uint32Array(idx), area: area(body.P, idx) });
  // Tanduk: batang berpilin dengan ruas-ruas; ikut tulang kepala.
  const horn = doc.createMaterial('Tanduk'), H = id('Head'), P: number[] = [], N: number[] = [], U: number[] = [], I: number[] = [], R = 30, K = 8;
  { const o = Buffer.alloc(64 * 256 * 3); for (let y = 0; y < 256; y++) for (let x = 0; x < 64; x++) { const k = 0.84 + 0.16 * Math.sin(y * 0.55) + Math.sin(x * 7 + y) * 0.03; for (let c = 0; c < 3; c++) o[(y * 64 + x) * 3 + c] = Math.min([150, 122, 88][c] * k, 255); } paint.set(horn, await sharp(o, { raw: { width: 64, height: 256, channels: 3 } }).png().toBuffer()); }
  for (const s of [1, -1]) {
    const at = (t: number) => { const a = 0.95 + t * 5.7, r = 0.088 - t * 0.03; return new Vector3(s * (0.03 + Math.sin(Math.min(t * 1.5, 1) * 1.57) * 0.052 + t * 0.03), 0.692 + Math.sin(a) * r, 0.352 + Math.cos(a) * r); }, base = P.length / 3;
    for (let i = 0; i <= R; i++) { const t = i / R, c = at(t), d = at(Math.min(t + 0.01, 1)).sub(at(Math.max(t - 0.01, 0))).normalize(), u = new Vector3(s, 0, 0).addScaledVector(d, -d.x * s).normalize(), v = new Vector3().crossVectors(d, u), w = (0.031 * (1 - t) ** 0.75 + 0.004) * (1 + 0.07 * Math.sin(i * 2.6)); for (let k = 0; k <= K; k++) { const a = (k / K) * 6.28319, q = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a)); P.push(c.x + q.x * w, c.y + q.y * w, c.z + q.z * w); N.push(q.x, q.y, q.z); U.push(k / K, t); } }
    for (let i = 0; i < R; i++) for (let k = 0; k < K; k++) { const a = base + i * (K + 1) + k, b = a + K + 1, q = [a, a + 1, b, a + 1, b + 1, b]; I.push(...q); }
  }
  // Arah segitiga diperiksa terhadap arah permukaannya.
  { const a = new Vector3(), b = new Vector3(), c = new Vector3(), m = new Vector3(); for (let t = 0; t < I.length; t += 3) { a.fromArray(P, I[t] * 3); b.fromArray(P, I[t + 1] * 3).sub(a); c.fromArray(P, I[t + 2] * 3).sub(a); if (b.cross(c).dot(m.fromArray(N, I[t] * 3)) < 0) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]]; } }
  const count = P.length / 3, J = new Float32Array(count * 4), W = new Float32Array(count * 4); for (let i = 0; i < count; i++) { J[i * 4] = H; W[i * 4] = 1; }
  const keep = list.filter((p) => p !== body && !/^(Horn|Rope|Beard|Bell)/.test(p.mat.getName()));
  for (const p of keep) if (/^Ear/.test(p.mat.getName())) p.mat = black;
  list.splice(0, list.length, half(white, wool), half(black, dark), ...keep, { mat: horn, P: new Float32Array(P), N: new Float32Array(N), U: new Float32Array(U), J, W, idx: new Uint32Array(I), area: area(new Float32Array(P), I) });
}
interface Out { name: string; verts: number; tris: number; rows: Record<string, [number, number, number, number]>; size: number }
const info: Out[] = [], pos: number[][] = [], nor: number[][] = [], corner: number[][] = [], tiles: { input: Buffer; left: number; top: number }[] = [];
let row = 0;
for (const [k, [name, asset]] of KINDS.entries()) {
  const doc = await io.read(`${raw}/${asset}.glb`), root = doc.getRoot(), skin = root.listSkins()[0], joints = skin.listJoints(), inv = skin.getInverseBindMatrices()!, ox = (k % COLS) * TILE, oy = Math.floor(k / COLS) * TILE;
  const parts = root.listNodes().filter((n) => n.getMesh() && n.getSkin() && !SKIP.test(n.getName())).flatMap((n) => n.getMesh()!.listPrimitives().map((prim) => ({ prim, mat: prim.getMaterial()! })));
  const area = (P: Float32Array, idx: ArrayLike<number>) => { let s = 0; const a = new Vector3(), b = new Vector3(), c = new Vector3(); for (let t = 0; t < idx.length; t += 3) { a.fromArray(P, idx[t] * 3); b.fromArray(P, idx[t + 1] * 3).sub(a); c.fromArray(P, idx[t + 2] * 3).sub(a); s += b.cross(c).length() / 2; } return s; };
  const list = parts.map(({ prim, mat }) => { const get = (n: string, s: number) => { const a = prim.getAttribute(n), m = prim.getAttribute('POSITION')!.getCount(), o = new Float32Array(m * s), e: number[] = []; if (a) for (let i = 0; i < m; i++) { a.getElement(i, e); for (let c = 0; c < s; c++) o[i * s + c] = e[c]; } return o; }; const P = get('POSITION', 3), idx = new Uint32Array(prim.getIndices()!.getArray()!); return { mat, P, N: get('NORMAL', 3), U: get('TEXCOORD_0', 2), J: get('JOINTS_0', 4), W: get('WEIGHTS_0', 4), idx, area: area(P, idx) }; });
  const paint = new Map<Material, Buffer>();
  if (name === 'domba') await garut(doc, list, joints, area, paint);
  // Tekstur: yang terbesar mengisi sebagian besar ubin, sisanya kotak kecil di kanan.
  const mats = [...new Set(list.map((p) => p.mat))].sort((a, b) => list.filter((p) => p.mat === b).reduce((s, p) => s + p.area, 0) - list.filter((p) => p.mat === a).reduce((s, p) => s + p.area, 0)), cell = new Map<Material, [number, number, number, number]>(), big = 288, small = (TILE - big) / 2, high0 = Math.min(Math.floor(TILE / Math.max(Math.ceil((mats.length - 1) / 2), 1)), 96);
  for (const [i, m] of mats.entries()) {
    const r: [number, number, number, number] = i ? [big + ((i - 1) % 2) * small, Math.floor((i - 1) / 2) * high0, small, high0] : [0, 0, big, TILE], f = m.getBaseColorFactor(), toS = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)), tex = m.getBaseColorTexture(), own = paint.get(m) ?? tex?.getImage();
    if (r[1] + r[3] > TILE) throw new Error(`${name}: ubin penuh`);
    cell.set(m, r); tiles.push({ input: own ? await sharp(own).resize(r[2], r[3], { fit: 'fill' }).removeAlpha().png().toBuffer() : await sharp({ create: { width: r[2], height: r[3], channels: 3, background: { r: toS(f[0]), g: toS(f[1]), b: toS(f[2]) } } }).png().toBuffer(), left: ox + r[0], top: oy + r[1] });
  }
  const share = (p: (typeof list)[number]) => Math.sqrt(p.area) * (/^(Fur|Feathers)/.test(p.mat.getName()) ? 1.3 : p.mat.getName() === 'Tanduk' ? 2.1 : 1), sum = list.reduce((s, p) => s + share(p), 0);
  const verts: { p: (typeof list)[number]; i: number }[] = [], tri: number[] = [];
  for (let scale = 1; ; scale *= 0.92) {
    verts.length = tri.length = 0;
    for (const p of list) {
      const n = p.P.length / 3, a = new Float32Array(n * 5); for (let i = 0; i < n; i++) { a.set(p.N.subarray(i * 3, i * 3 + 3), i * 5); a.set(p.U.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
      const want = Math.max(Math.round((TRI * share(p) * scale) / sum), 8) * 3, tight = MeshoptSimplifier.simplifyWithAttributes(p.idx, p.P, 3, a, 5, [0.2, 0.2, 0.2, 0.5, 0.5], null, want, 0.3, [])[0], idx = tight.length > want * 1.4 ? MeshoptSimplifier.simplifyWithAttributes(p.idx, p.P, 3, a, 5, [0.1, 0.1, 0.1, 0.4, 0.4], null, want, 1, ['Permissive'])[0] : tight, map = new Map<number, number>();
      for (const i of idx) { let v = map.get(i); if (v === undefined) { map.set(i, v = verts.length); verts.push({ p, i }); } tri.push(v); }
    }
    if (tri.length <= TRI * 3) break;
  }
  const parent = new Map<Node, Node>(); for (const n of root.listNodes()) for (const c of n.listChildren()) parent.set(c, n);
  const C: number[] = []; for (const v of tri) { const { p, i } = verts[v], r = cell.get(p.mat)!, u = Math.min(Math.max(p.U[i * 2], 0), 1), w = Math.min(Math.max(p.U[i * 2 + 1], 0), 1); C.push(v, (ox + r[0] + 1.5 + u * (r[2] - 3)) / (TILE * COLS), (oy + r[1] + 1.5 + w * (r[3] - 3)) / (TILE * Math.ceil(KINDS.length / COLS))); } corner.push(C);
  if (name === 'domba') {
    const neck = joints.findIndex((j) => j.getName() === 'Neck'), head = new Set(['Head', 'EarL', 'EarR'].map((q) => joints.findIndex((j) => j.getName() === q)));
    tri.forEach((v, n) => { const { p, i } = verts[v]; if (p.mat.getName() === 'Tanduk') { tanda[n] = (p.P[i * 3] > 0 ? 101 : 178) + Math.round(Math.min(Math.max(p.U[i * 2 + 1], 0), 1) * 76); return; } let w = 0; for (let c = 0; c < 4; c++) { const j = p.J[i * 4 + c]; w += p.W[i * 4 + c] * (head.has(j) ? 1 : j === neck ? 0.45 : 0); } tanda[n] = Math.round(Math.min(w, 1) * 100); });
  }
  const rows: Out['rows'] = {}; let high = 0;
  for (const [pose, clip, frames, loop] of name === 'domba' ? [...SETS, ...LAGA] : SETS) {
    const anim = root.listAnimations().find((a) => a.getName() === clip); if (!anim) continue;
    const ex = anim.getExtras() as { duration: number; speed?: number }; rows[pose] = [row, frames, ex.duration, ex.speed ?? 0];
    for (let f = 0; f < frames; f++, row++) {
      const t = (loop ? f / frames : f / (frames - 1)) * ex.duration, local = new Map<Node, { t: Vector3; r: Quaternion; s: Vector3 }>(), of = (n: Node) => { let l = local.get(n); if (!l) local.set(n, l = { t: new Vector3(...n.getTranslation()), r: new Quaternion(...n.getRotation()), s: new Vector3(...n.getScale()) }); return l; };
      for (const c of anim.listChannels()) {
        const s = c.getSampler()!, T = s.getInput()!.getArray()!, o = s.getOutput()!, path = c.getTargetPath(); if (path === 'weights') continue;
        let i = 0; while (i < T.length - 2 && T[i + 1] < t) i++; const q = T.length < 2 ? 0 : Math.min(Math.max((t - T[i]) / (T[i + 1] - T[i]), 0), 1), a = o.getElement(i, []) as number[], b = o.getElement(Math.min(i + 1, T.length - 1), []) as number[], l = of(c.getTargetNode()!);
        if (path === 'rotation') l.r.fromArray(a).slerp(new Quaternion().fromArray(b), q); else (path === 'scale' ? l.s : l.t).fromArray(a).lerp(new Vector3().fromArray(b), q);
      }
      const world = new Map<Node, Matrix4>(), get = (n: Node): Matrix4 => { let m = world.get(n); if (!m) { const l = of(n); m = new Matrix4().compose(l.t, l.r, l.s); const p = parent.get(n); if (p) m.premultiply(get(p)); world.set(n, m); } return m; };
      const M = joints.map((j, i) => get(j).clone().multiply(new Matrix4().fromArray(inv.getElement(i, []) as number[]))), M3 = M.map((m) => new Matrix3().setFromMatrix4(m)), P: number[] = [], N: number[] = [], v = new Vector3(), s = new Vector3(), n = new Vector3();
      for (const { p, i } of verts) { s.set(0, 0, 0); n.set(0, 0, 0); let w = 0; for (let c = 0; c < 4; c++) { const x = p.W[i * 4 + c]; if (!x) continue; const j = p.J[i * 4 + c]; s.addScaledVector(v.fromArray(p.P, i * 3).applyMatrix4(M[j]), x); n.addScaledVector(v.fromArray(p.N, i * 3).applyMatrix3(M3[j]), x); w += x; } s.divideScalar(w || 1); n.normalize(); P.push(s.x, s.y, s.z); N.push(n.x, n.y, n.z); high = Math.max(high, Math.abs(s.x), Math.abs(s.y), Math.abs(s.z)); }
      pos.push(P); nor.push(N);
    }
  }
  info.push({ name, verts: verts.length, tris: tri.length / 3, rows, size: Math.ceil(high * 100) / 100 });
}
const V = Math.max(...info.map((i) => i.verts)), A = new Int16Array(row * V * 3), B = new Int8Array(row * V * 3), D = new Uint16Array(info.length * TRI * 3 * 3); let r = 0;
info.forEach((q, k) => { for (const [, n] of Object.values(q.rows)) for (let f = 0; f < n; f++, r++) { pos[r].forEach((v, i) => { A[r * V * 3 + i] = Math.round((v / q.size) * 32767); }); nor[r].forEach((v, i) => { B[r * V * 3 + i] = Math.round(v * 127); }); } corner[k].forEach((v, i) => { D[k * TRI * 9 + i] = i % 3 ? Math.round(v * 65535) : v; }); });
writeFileSync('public/models/satwa.bin', Buffer.concat([Buffer.from(D.buffer), Buffer.from(A.buffer), Buffer.from(B.buffer), Buffer.from(tanda.buffer)]));
await sharp({ create: { width: TILE * COLS, height: TILE * Math.ceil(KINDS.length / COLS), channels: 3, background: '#777' } }).composite(tiles).webp({ quality: 86 }).toFile('public/textures/satwa.webp');
writeFileSync('src/world/satwa.json', JSON.stringify({ tri: TRI, v: V, rows: row, kinds: info }));
console.log(info.map((i) => `${i.name} ${i.verts}/${i.tris} ukuran ${i.size} ${Object.keys(i.rows).join()}`).join('\n'), 'V', V, 'baris', row);
