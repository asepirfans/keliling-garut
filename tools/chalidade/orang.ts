/**
 * Karakter dari pustaka chalidade/character-3d menjadi warga game: satu atlas, dua tingkat rinci, rangka game.
 * node tools/chalidade/orang.ts <folder glb mentah> <nama game>=<id aset>[:pria|wanita] ...
 */
import { Document, type Primitive } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { prune, quantize, reorder, textureCompress } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
import { Vector3 } from 'three';
import { fit, io, rigOf } from './rangka.ts';

const [raw, ...jobs] = process.argv.slice(2), W = 2048, H = 1024, PAD = 3;
const NEAR = 30000, FAR = 2100;
/** Benda di tangan (gerakan game membawa bendanya sendiri), kaca bening, dan pernik di bawah satu sentimeter. */
const SKIP = /^(Bawaan_|Prop_|Cane|Cigar|Ember|Notebook|Spiral|Pen$|Tongue|Tongkat|Lilitan|Papan jepit|Kertas|Tulisan|Jepit$|Kopi|Susu|Gelas|Tutup gelas|Sedotan|Cap gelas|Wrench|Driver0|Tape|Pliers|Chisel|Dompet|Uang|Radio|Antenna|Holster|Key|Rivets|Lenses|Visor|Hinge|PocketPhone|PhoneLens|BagPull|\w+Stud$|Stone|Ring[LR]|PassClip|Truncheon|Keris)/;
/** Urutannya sama dengan FACE di src/actor/raut.ts. */
const MORPH: [string[], number][] = [[['blinkL', 'blinkR'], 1], ...['mouthOpen', 'smile', 'mouthWide', 'pucker', 'frown', 'browUp', 'browInnerUp', 'browDown', 'squint', 'eyesWide', 'sneer'].map((n): [string[], number] => [[n], 1])];

interface Part { name: string; n: number; pos: Float32Array; nor: Float32Array; uv: Float32Array; joint: Uint16Array; weight: Float32Array; morph: Float32Array[] | null; idx: Uint32Array; mat: number; kind: 'kulit' | 'rambut' | 'kain' | 'mata' | 'gigi' | 'bulu'; area: number; island: Int32Array; head: Uint8Array; near: Uint32Array; far: Uint32Array }
const kindOf = (n: string): Part['kind'] => (n === 'Body' ? 'kulit' : /^(Hair|HairCap|Locks|Beard|Bun|Curl|Braid|Pony|Mustache|Moustache|Brow|Fringe|Tail)/.test(n) ? 'rambut' : n === 'Eyes' ? 'mata' : n === 'Teeth' ? 'gigi' : n === 'Lashes' ? 'bulu' : 'kain');

function simplify(p: Part, target: number, lock: Uint8Array | null, error: number, flags: ('Permissive' | 'Prune')[]): Uint32Array {
  if (p.idx.length / 3 <= target) return p.idx;
  const a = new Float32Array(p.n * 5);
  for (let i = 0; i < p.n; i++) { a.set(p.nor.subarray(i * 3, i * 3 + 3), i * 5); a.set(p.uv.subarray(i * 2, i * 2 + 2), i * 5 + 3); }
  return new Uint32Array(MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, a, 5, [0.3, 0.3, 0.3, 0.8, 0.8], lock as never, Math.max(Math.round(target), 8) * 3, error, flags)[0]);
}

/** Buang segitiga yang seluruhnya tertutup lapisan di atasnya (kulit di balik baju, kaus di balik celemek): hemat, dan tidak bisa menembus. */
function hide(parts: Part[]): [string, number][] {
  const CELL = 0.03, REACH = 0.045, grid = new Map<number, number[]>(), key = (x: number, y: number, z: number) => (x + 100) * 1e6 + (y + 100) * 1e3 + z + 100, tri: { p: Part; o: number }[] = [], c = (v: number) => Math.floor(v / CELL);
  for (const p of parts) if (p.kind === 'kain' || p.name === 'Locks') for (let o = 0; o < p.idx.length; o += 3) {
    const q = [0, 1, 2].map((k) => p.idx[o + k] * 3), lo = [0, 1, 2].map((a) => c(Math.min(...q.map((i) => p.pos[i + a])))), hi = [0, 1, 2].map((a) => c(Math.max(...q.map((i) => p.pos[i + a])))), id = tri.push({ p, o }) - 1;
    for (let x = lo[0]; x <= hi[0]; x++) for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) { const k = key(x, y, z), l = grid.get(k); if (l) l.push(id); else grid.set(k, [id]); }
  }
  const A = new Vector3(), E = new Vector3(), F = new Vector3(), P = new Vector3(), T = new Vector3(), Q = new Vector3();
  const covered = (own: Part, at: Vector3, n: Vector3): boolean => {
    const seen = new Set<number>();
    for (let s = 0; s <= REACH + CELL * 0.5; s += CELL * 0.5) for (const id of grid.get(key(c(at.x + n.x * s), c(at.y + n.y * s), c(at.z + n.z * s))) ?? []) {
      if (seen.has(id)) continue; seen.add(id);
      const { p, o } = tri[id]; if (p === own) continue;
      A.fromArray(p.pos, p.idx[o] * 3); E.fromArray(p.pos, p.idx[o + 1] * 3).sub(A); F.fromArray(p.pos, p.idx[o + 2] * 3).sub(A);
      P.crossVectors(n, F); const d = E.dot(P); if (Math.abs(d) < 1e-12) continue;
      T.subVectors(at, A); const u = T.dot(P) / d; if (u < -0.02 || u > 1.02) continue;
      Q.crossVectors(T, E); const v = n.dot(Q) / d; if (v < -0.02 || u + v > 1.02) continue;
      const t = F.dot(Q) / d; if (t > 0.0004 && t < REACH && E.clone().cross(F).dot(n) > 0) return true;
    }
    return false;
  };
  const out: [string, number][] = [], keep = new Map<Part, Uint32Array>();
  for (const p of parts) {
    if (p.kind !== 'kain' && p.kind !== 'kulit') continue;
    const hid = new Uint8Array(p.n), at = new Vector3(), n = new Vector3(), used = new Set(p.idx);
    for (const i of used) { at.fromArray(p.pos, i * 3); n.fromArray(p.nor, i * 3).normalize(); if (covered(p, at, n)) hid[i] = 1; }
    // Sisakan satu baris di tepi supaya tidak ada celah saat bergerak. Titik kembar di sambungan UV disamakan dulu.
    const same = new Map<string, number>(), id = new Int32Array(p.n), open = new Set<number>();
    for (const i of used) { const k = `${Math.round(p.pos[i * 3] * 5e3)},${Math.round(p.pos[i * 3 + 1] * 5e3)},${Math.round(p.pos[i * 3 + 2] * 5e3)}`; if (!same.has(k)) same.set(k, i); id[i] = same.get(k)!; if (!hid[i]) open.add(id[i]); }
    const grow = (from: Set<number>) => { const out = new Set(from); for (let o = 0; o < p.idx.length; o += 3) { const q = [id[p.idx[o]], id[p.idx[o + 1]], id[p.idx[o + 2]]]; if (q.some((i) => from.has(i))) q.forEach((i) => out.add(i)); } return out; };
    // Baris pertama di bawah tepi tetap di tempatnya (tepinya mulus), baris kedua ditarik masuk.
    const rim = grow(open), next = grow(rim);
    const idx: number[] = []; for (let o = 0; o < p.idx.length; o += 3) if ([0, 1, 2].some((k) => next.has(id[p.idx[o + k]]))) idx.push(p.idx[o], p.idx[o + 1], p.idx[o + 2]);
    // Yang tersisa tetapi tertutup ditarik masuk 8 mm, supaya tidak menembus saat lutut atau siku menekuk.
    for (const i of used) if (hid[i] && !rim.has(id[i])) for (let a = 0; a < 3; a++) p.pos[i * 3 + a] -= p.nor[i * 3 + a] * (p.kind === 'kulit' ? 0.006 : 0.008);
    out.push([p.name, (p.idx.length - idx.length) / 3]); keep.set(p, new Uint32Array(idx));
  }
  for (const [p, idx] of keep) { p.idx = idx; let area = 0; for (let o = 0; o < idx.length; o += 3) { A.fromArray(p.pos, idx[o] * 3); E.fromArray(p.pos, idx[o + 1] * 3).sub(A); F.fromArray(p.pos, idx[o + 2] * 3).sub(A); area += E.cross(F).length() / 2; } p.area = area; }
  for (let i = parts.length - 1; i >= 0; i--) if (!parts[i].idx.length) parts.splice(i, 1);
  return out;
}

async function convert(name: string, asset: string, female: boolean): Promise<void> {
  const doc = await io.read(`${raw}/${asset}.glb`), root = doc.getRoot(), src = rigOf(doc), ref = rigOf(await io.read(`${process.env.RANGKA ?? 'tools/chalidade/rangka'}/${female ? 'f' : 'm'}.glb`));
  const joints = root.listSkins()[0].listJoints().map((j) => j.getName()), names = [...ref.keys()], slot = new Map(names.map((n, i) => [n, i]));
  const mats = root.listMaterials(), parts: Part[] = [], eyeAt: Record<string, Vector3> = {}; let culled = 0;
  const read = (p: Primitive, k: string, s: number): Float32Array => { const a = p.getAttribute(k), n = p.getAttribute('POSITION')!.getCount(), out = new Float32Array(n * s), e: number[] = []; if (a) for (let i = 0; i < n; i++) { a.getElement(i, e); for (let c = 0; c < s; c++) out[i * s + c] = e[c]; } return out; };
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(); if (!mesh || !node.getSkin() || SKIP.test(node.getName())) continue;
    for (const prim of mesh.listPrimitives()) {
      const n = prim.getAttribute('POSITION')!.getCount(), kind = kindOf(node.getName()), js = read(prim, 'JOINTS_0', 4), pos = read(prim, 'POSITION', 3), idx = new Uint32Array(prim.getIndices()!.getArray()!);
      const joint = Uint16Array.from(js, (j) => slot.get(joints[j]) ?? 0), weight = read(prim, 'WEIGHTS_0', 4), head = new Uint8Array(n);
      for (let i = 0; i < n; i++) { let w = 0; for (let c = 0; c < 4; c++) if (/^(Head|Neck)$/.test(names[joint[i * 4 + c]])) w += weight[i * 4 + c]; head[i] = w > 0.5 ? 1 : 0; }
      if (kind === 'mata') {
        for (const s of ['Left', 'Right']) { const c = new Vector3(), v = new Vector3(); let m = 0; const lo = new Vector3(9, 9, 9), hi = lo.clone().negate(); for (let i = 0; i < n; i++) if (pos[i * 3] > 0 === (s === 'Left')) { v.fromArray(pos, i * 3); lo.min(v); hi.max(v); m++; } if (m) eyeAt[`${s}Eye`] = c.addVectors(lo, hi).multiplyScalar(0.5); }
        for (let i = 0; i < n; i++) { joint.set([slot.get(pos[i * 3] > 0 ? 'LeftEye' : 'RightEye')!, 0, 0, 0], i * 4); weight.set([1, 0, 0, 0], i * 4); }
      }
      const targets = prim.listTargets(), tn = (mesh.getExtras().targetNames as string[] | undefined) ?? [];
      const morph = targets.length ? MORPH.map(([list, k]) => { const out = new Float32Array(n * 3), e: number[] = []; for (const t of list) { const a = targets[tn.indexOf(t)]?.getAttribute('POSITION'); if (!a) { if (kind === 'kulit') throw new Error(`${asset}: bentuk wajah ${t} tidak ada (${tn.join()})`); continue; } for (let i = 0; i < n; i++) { a.getElement(i, e); for (let c = 0; c < 3; c++) out[i * 3 + c] += e[c] * k; } } return out; }) : null;
      // Pulau UV
      const up = Int32Array.from({ length: n }, (_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
      for (let t = 0; t < idx.length; t += 3) { up[find(idx[t])] = find(idx[t + 1]); up[find(idx[t + 1])] = find(idx[t + 2]); }
      const island = Int32Array.from(up, (_, i) => find(i));
      let area = 0; const a = new Vector3(), b = new Vector3(), c = new Vector3();
      for (let t = 0; t < idx.length; t += 3) { a.fromArray(pos, idx[t] * 3); b.fromArray(pos, idx[t + 1] * 3).sub(a); c.fromArray(pos, idx[t + 2] * 3).sub(a); area += b.cross(c).length() / 2; }
      parts.push({ name: node.getName(), n, pos, nor: read(prim, 'NORMAL', 3), uv: read(prim, 'TEXCOORD_0', 2), joint, weight, morph, idx, mat: mats.indexOf(prim.getMaterial()!), kind, area, island, head, near: idx, far: idx });
    }
  }
  if (!eyeAt.LeftEye) throw new Error(`${asset}: mata tidak ada`);
  for (const [n, gone] of hide(parts)) culled += gone + (n ? 0 : 0);
  // --- Tingkat rinci: wajah dikunci, sisanya dibagi menurut luas.
  const face = parts.find((p) => p.name === 'Body')!, headAt = src.get('Head')!.p; let front = -9;
  for (let i = 0; i < face.n; i++) if (face.head[i]) front = Math.max(front, face.pos[i * 3 + 2]);
  const lock = new Uint8Array(face.n); let locked = 0;
  for (let i = 0; i < face.n; i++) if (face.head[i] && face.pos[i * 3 + 2] > front - 0.095 && face.pos[i * 3 + 1] > headAt.y - 0.03) lock[i] = 1;
  for (let t = 0; t < face.idx.length; t += 3) if (lock[face.idx[t]] && lock[face.idx[t + 1]] && lock[face.idx[t + 2]]) locked++;
  const FIX: Partial<Record<Part['kind'], [number, number]>> = { mata: [260, 24], gigi: [1100, 0], bulu: [180, 0] };
  const rest = parts.filter((p) => !FIX[p.kind]), share = (p: Part) => Math.sqrt(p.area) * (/^(Skirt|Robe|Tunic)$/.test(p.name) ? 1.7 : p.name === 'Locks' ? 2.2 : p.kind === 'rambut' ? 1.5 : p.kind === 'kulit' ? 0.85 : 1), sum = rest.reduce((s, p) => s + share(p), 0);
  const halus = (p: Part, k: number, tiny: boolean, loose: number) => simplify(p, (p === face ? locked : 0) + Math.max(((NEAR - locked) * k * 0.3) / loose, tiny ? 24 : 90), p === face ? lock : null, /^(Hijab|Locks|Hair|Cap|Helmet)/.test(p.name) ? 0.0015 * Math.sqrt(loose) : (tiny ? 0.012 : 0.0032) * loose, []);
  for (const p of parts) {
    const f = FIX[p.kind], k = share(p) / sum, tiny = p.area < 0.012;
    // Dekat: hanya dibuang yang tidak kelihatan (selisih bentuk di bawah kira-kira 1 mm); kerudung dan rambut paling halus.
    p.near = f ? simplify(p, f[0], null, p.kind === 'gigi' ? 0.02 : 0.15, []) : halus(p, k, tiny, 1);
    p.far = f && !f[1] ? new Uint32Array() : simplify(p, f ? f[1] : Math.max((FAR - 24) * k * (p === face ? 2.6 : 0.85), 6), null, 0.6, ['Prune']);
    if (!f && p.far.length / 3 > FAR * k * (p === face ? 3.4 : 1.9)) p.far = simplify(p, Math.max(FAR * k * (p === face ? 2.6 : 0.85), 6), null, 0.5, ['Permissive', 'Prune']);
    if (!f && !tiny && p.far.length / 3 < FAR * k * 0.45) p.far = simplify(p, Math.max(FAR * k * 0.9, 12), null, 1, ['Permissive']);
    if (process.env.RINCI) console.log('  ', p.name, p.kind, p.area.toFixed(3), p.idx.length / 3, '->', p.near.length / 3, p.far.length / 3);
    if (tiny && !f) p.far = p.far.length / 3 > 40 ? new Uint32Array() : p.far;
  }
  // Pernak-pernik (tali sandal, kalung, saku) bisa sangat rapat; dilonggarkan sampai masuk anggaran.
  for (let loose = 1.5; loose < 9 && parts.reduce((n, p) => n + p.near.length / 3, 0) > 23000; loose *= 1.5) for (const p of parts) if (!FIX[p.kind] && p.near.length > 300 * 3 || p.area < 0.05 && !FIX[p.kind]) p.near = halus(p, share(p) / sum, p.area < 0.012, loose);
  // --- Atlas: pulau UV dikemas ulang menurut ukuran nyatanya; wajah paling tajam.
  interface Chart { p: Part; u0: number; v0: number; u1: number; v1: number; world: number; face: number; solid: boolean; w: number; h: number; x: number; y: number; k: number; tris: number }
  const charts = new Map<string, Chart>(), key = (p: Part, t: Uint32Array, o: number): string => {
    if (mats[p.mat].getBaseColorTexture() === null) return `${p.mat}:polos`;
    const v = [t[o], t[o + 1], t[o + 2]]; let zone = '';
    if (p.kind === 'kulit') { const h = v.filter((i) => p.head[i]).length > 1; zone = !h ? (Math.abs(v.reduce((s, i) => s + p.pos[i * 3], 0) / 3) > 0.02 ? (p.pos[v[0] * 3] > 0 ? 'ki' : 'ka') : 'te') + (v.reduce((s, i) => s + p.pos[i * 3 + 1], 0) / 3 > src.get('Hips')!.p.y - 0.02 ? 'atas' : 'bawah') : v.every((i) => p.pos[i * 3 + 2] > front - 0.12) ? 'muka' : 'tengkuk'; }
    return `${parts.indexOf(p)}:${p.island[v[0]]}:${zone}`;
  };
  for (const p of parts) for (const t of [p.near, p.far]) for (let o = 0; o < t.length; o += 3) {
    const k = key(p, t, o); let c = charts.get(k);
    if (!c) charts.set(k, c = { p, u0: 9, v0: 9, u1: -9, v1: -9, world: 0, face: k.endsWith('muka') ? 1 : 0, solid: k.endsWith('polos'), w: 0, h: 0, x: 0, y: 0, k: 1, tris: 0 });
    for (let q = 0; q < 3; q++) { const u = p.uv[t[o + q] * 2], v = p.uv[t[o + q] * 2 + 1]; c.u0 = Math.min(c.u0, u); c.v0 = Math.min(c.v0, v); c.u1 = Math.max(c.u1, u); c.v1 = Math.max(c.v1, v); }
    if (t === p.near) {
      const a = new Vector3().fromArray(p.pos, t[o] * 3), b = new Vector3().fromArray(p.pos, t[o + 1] * 3).sub(a), d = new Vector3().fromArray(p.pos, t[o + 2] * 3).sub(a), ua = Math.abs((p.uv[t[o + 1] * 2] - p.uv[t[o] * 2]) * (p.uv[t[o + 2] * 2 + 1] - p.uv[t[o] * 2 + 1]) - (p.uv[t[o + 2] * 2] - p.uv[t[o] * 2]) * (p.uv[t[o + 1] * 2 + 1] - p.uv[t[o] * 2 + 1])) / 2;
      c.world += b.cross(d).length() / 2; c.tris += ua;
    }
  }
  // Pulau yang kotaknya bertumpuk (kartu rambut) memakai gambar yang sama.
  const list: Chart[] = [], share2 = new Map<Chart, Chart>();
  for (const c of [...charts.values()].sort((a, b) => (b.u1 - b.u0) * (b.v1 - b.v0) - (a.u1 - a.u0) * (a.v1 - a.v0))) {
    const host = c.solid ? undefined : list.find((q) => !q.solid && !q.face && !c.face && q.p.mat === c.p.mat && c.u0 >= q.u0 - 0.004 && c.v0 >= q.v0 - 0.004 && c.u1 <= q.u1 + 0.004 && c.v1 <= q.v1 + 0.004);
    if (host) { share2.set(c, host); host.world = Math.max(host.world, 0); } else list.push(c);
  }
  const size = mats.map((m) => m.getBaseColorTexture()?.getSize() ?? [8, 8]);
  const dens = (c: Chart): number => { const px = Math.sqrt(c.world / Math.max(c.tris, 1e-7)); return px * (c.face ? 2.7 : c.p.name === 'Locks' ? 1.5 : c.p.name === 'Hijab' ? 1.35 : c.p.name === 'Beard' ? 2.6 : c.p.kind === 'mata' ? 4.2 : c.p.kind === 'gigi' ? 0.7 : c.p.kind === 'bulu' ? 2.6 : c.p.kind === 'rambut' ? 0.8 : c.p.kind === 'kulit' ? 0.8 : 1); };
  for (const c of list) c.k = c.solid ? 0 : Math.min(dens(c), 60);
  const pack = (s: number): boolean => {
    for (const c of list) { if (c.solid) { c.w = c.h = 8; continue; } const [iw, ih] = size[c.p.mat], lim = Math.min(iw, ih) * 1.15; const d = Math.min(c.k * s, lim); c.w = Math.max(Math.ceil((c.u1 - c.u0) * d) + PAD * 2, 6); c.h = Math.max(Math.ceil((c.v1 - c.v0) * d) + PAD * 2, 6); if (c.w > W || c.h > H) return false; }
    // Garis langit
    const sky: [number, number, number][] = [[0, 0, W]];
    for (const c of [...list].sort((a, b) => b.h - a.h || b.w - a.w)) {
      let best = -1, by = 1e9;
      for (let i = 0; i < sky.length; i++) { const x = sky[i][0]; if (x + c.w > W) break; let y = 0; for (let j = i; j < sky.length && sky[j][0] < x + c.w; j++) y = Math.max(y, sky[j][1]); if (y + c.h <= H && y < by) { by = y; best = i; } }
      if (best < 0) return false;
      const x = sky[best][0]; c.x = x; c.y = by;
      const next: [number, number, number][] = [];
      for (const [sx, sy, sw] of sky) { if (sx + sw <= x || sx >= x + c.w) next.push([sx, sy, sw]); else { if (sx < x) next.push([sx, sy, x - sx]); if (sx + sw > x + c.w) next.push([x + c.w, sy, sx + sw - x - c.w]); } }
      next.push([x, by + c.h, c.w]); next.sort((a, b) => a[0] - b[0]);
      sky.splice(0, sky.length, ...next);
    }
    return true;
  };
  let lo = 40, hi = 6000; for (let i = 0; i < 18; i++) { const m = Math.sqrt(lo * hi); if (pack(m)) lo = m; else hi = m; } pack(lo);
  // --- Gambar atlas
  const base = Buffer.alloc(W * H * 4), nrm = Buffer.alloc(W * H * 3); for (let i = 0; i < W * H; i++) nrm.set([128, 128, 200], i * 3);
  const cache = new Map<string, { data: Buffer; w: number; h: number; c: number }>(), image = async (k: string, tex: { getImage(): Uint8Array | null } | null, channels: 3 | 4) => { if (!tex) return null; let e = cache.get(k); if (!e) { const { data, info } = await (channels === 4 ? sharp(tex.getImage()!).ensureAlpha() : sharp(tex.getImage()!).removeAlpha().toColourspace('srgb')).raw().toBuffer({ resolveWithObject: true }); cache.set(k, e = { data, w: info.width, h: info.height, c: info.channels }); } return e; };
  const s8 = (v: number) => Math.min(Math.max(Math.round(v), 0), 255), toS = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
  for (const c of list) {
    const m = mats[c.p.mat], f = m.getBaseColorFactor(), b = await image(`b${c.p.mat}`, m.getBaseColorTexture(), 4), n = await image(`n${c.p.mat}`, m.getNormalTexture(), 3), r = await image(`r${c.p.mat}`, m.getMetallicRoughnessTexture(), 3), ao = await image(`o${c.p.mat}`, m.getOcclusionTexture(), 3);
    const rf = m.getRoughnessFactor(), sx = (c.u1 - c.u0) / Math.max(c.w - PAD * 2, 1), sy = (c.v1 - c.v0) / Math.max(c.h - PAD * 2, 1);
    // Rata-rata kotak saat mengecil, supaya tidak berkedip.
    const pick = (im: { data: Buffer; w: number; h: number; c: number }, u: number, v: number, out: number[]): void => {
      const rx = Math.max((sx * im.w) / 2, 0.5), ry = Math.max((sy * im.h) / 2, 0.5), cx = u * im.w, cy = v * im.h; let sum = 0; out.fill(0);
      for (let y = Math.floor(cy - ry); y < Math.ceil(cy + ry); y++) for (let x = Math.floor(cx - rx); x < Math.ceil(cx + rx); x++) {
        const wx = Math.min(x + 1, cx + rx) - Math.max(x, cx - rx), wy = Math.min(y + 1, cy + ry) - Math.max(y, cy - ry); if (wx <= 0 || wy <= 0) continue;
        const o = ((((y % im.h) + im.h) % im.h) * im.w + (((x % im.w) + im.w) % im.w)) * im.c, a = im.c === 4 ? im.data[o + 3] / 255 + 0.004 : 1, w = wx * wy;
        for (let q = 0; q < 3; q++) out[q] += im.data[o + q] * w * a; out[3] += (im.c === 4 ? im.data[o + 3] : 255) * w; out[4] += w * a; sum += w;
      }
      for (let q = 0; q < 3; q++) out[q] /= out[4] || 1; out[3] /= sum || 1;
    };
    const px = [0, 0, 0, 0, 0], q = [0, 0, 0, 0, 0], opaque = m.getAlphaMode() === 'OPAQUE';
    for (let y = 0; y < c.h; y++) for (let x = 0; x < c.w; x++) {
      const u = c.u0 + (x + 0.5 - PAD) * sx, v = c.v0 + (y + 0.5 - PAD) * sy, i = (c.y + y) * W + c.x + x;
      if (b) pick(b, u, v, px); else { px[0] = px[1] = px[2] = 255; px[3] = 255; }
      let shade = 1; if (ao) { pick(ao, u, v, q); shade = 1 - (1 - q[0] / 255) * 0.55; }
      for (let k = 0; k < 3; k++) base[i * 4 + k] = b ? s8(px[k] * toS(f[k]) / 255 * shade) : s8(toS(f[k]));
      base[i * 4 + 3] = opaque ? 255 : s8(px[3] * f[3] * (c.p.kind === 'bulu' ? 1.25 : 1));
      if (n) { pick(n, u, v, q); nrm[i * 3] = s8(q[0]); nrm[i * 3 + 1] = s8(q[1]); }
      let rough = rf; if (r) { pick(r, u, v, q); rough = rf * q[1] / 255; }
      nrm[i * 3 + 2] = s8(255 * (c.p.kind === 'mata' ? 0.12 : c.p.kind === 'kulit' ? Math.min(Math.max(rough, 0.42), 0.68) : Math.max(rough, 0.2)));
    }
  }
  // --- Tulis
  const { rig, bind } = fit(src, ref, eyeAt), out = new Document(), buf = out.createBuffer(), scene = out.createScene('warga'), nodes = new Map(names.map((n) => [n, out.createNode(n)]));
  for (const [n, b] of rig) {
    const node = nodes.get(n)!, up = b.parent ? rig.get(b.parent)! : null, qi = up?.q.clone().invert(), t = up ? b.p.clone().sub(up.p).applyQuaternion(qi!) : b.p, r = up ? qi!.clone().multiply(b.q) : b.q;
    node.setTranslation(t.toArray()).setRotation([r.x, r.y, r.z, r.w]);
    if (up) nodes.get(b.parent!)!.addChild(node); else scene.addChild(node);
  }
  const ib = new Float32Array(names.length * 16); names.forEach((n, i) => ib.set(bind.get(n)!.elements, i * 16));
  const skin = out.createSkin('rangka').setSkeleton(nodes.get('Hips')!).setInverseBindMatrices(out.createAccessor().setType('MAT4').setArray(ib).setBuffer(buf)); for (const n of names) skin.addJoint(nodes.get(n)!);
  const png = (d: Buffer, ch: 3 | 4) => sharp(d, { raw: { width: W, height: H, channels: ch } }).png({ compressionLevel: 2 }).toBuffer();
  const [pb, pn] = await Promise.all([png(base, 4), png(nrm, 3)]);
  const mat = out.createMaterial('karakter').setAlphaMode('MASK').setDoubleSided(true).setAlphaCutoff(0.45).setBaseColorTexture(out.createTexture('warna').setImage(new Uint8Array(pb)).setMimeType('image/png')).setNormalTexture(out.createTexture('detail').setImage(new Uint8Array(pn)).setMimeType('image/png')).setMetallicFactor(0);
  const counts: number[] = [];
  for (const lod of ['near', 'far'] as const) {
    const P: number[] = [], N: number[] = [], U: number[] = [], I2: number[] = [], J: number[] = [], Wt: number[] = [], M: number[][] = MORPH.map(() => []), I: number[] = [], seen = new Map<string, number>();
    parts.forEach((p, pi) => { const t = p[lod]; for (let o = 0; o < t.length; o += 3) {
      const own = charts.get(key(p, t, o))!, c = share2.get(own) ?? own, id = list.indexOf(c);
      for (let q = 0; q < 3; q++) {
        const i = t[o + q], k = `${pi}:${i}:${id}`; let v = seen.get(k);
        if (v === undefined) {
          seen.set(k, v = P.length / 3);
          P.push(p.pos[i * 3], p.pos[i * 3 + 1], p.pos[i * 3 + 2]); N.push(p.nor[i * 3], p.nor[i * 3 + 1], p.nor[i * 3 + 2]);
          if (c.solid) U.push((c.x + 4) / W, (c.y + 4) / H); else U.push((c.x + PAD + ((p.uv[i * 2] - c.u0) / (c.u1 - c.u0 || 1)) * (c.w - PAD * 2)) / W, (c.y + PAD + ((p.uv[i * 2 + 1] - c.v0) / (c.v1 - c.v0 || 1)) * (c.h - PAD * 2)) / H);
          I2.push(p.kind === 'rambut' || p.kind === 'bulu' ? 1 : 0, p.kind === 'kulit' ? 1 : p.kind === 'kain' ? 0.5 : p.kind === 'mata' ? 0.25 : 0);
          J.push(...p.joint.subarray(i * 4, i * 4 + 4)); const w = p.weight.subarray(i * 4, i * 4 + 4), s = w[0] + w[1] + w[2] + w[3] || 1; Wt.push(w[0] / s, w[1] / s, w[2] / s, w[3] / s);
          M.forEach((m, mi) => m.push(...(p.morph ? p.morph[mi].subarray(i * 3, i * 3 + 3) : [0, 0, 0])));
        }
        I.push(v);
      }
    } });
    counts.push(I.length / 3);
    const acc = (type: 'SCALAR' | 'VEC2' | 'VEC3' | 'VEC4', a: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>) => out.createAccessor().setType(type).setArray(a).setBuffer(buf);
    const prim = out.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR', new Uint32Array(I))).setAttribute('POSITION', acc('VEC3', new Float32Array(P))).setAttribute('NORMAL', acc('VEC3', new Float32Array(N))).setAttribute('TEXCOORD_0', acc('VEC2', new Float32Array(U))).setAttribute('TEXCOORD_1', acc('VEC2', new Float32Array(I2))).setAttribute('JOINTS_0', acc('VEC4', new Uint16Array(J))).setAttribute('WEIGHTS_0', acc('VEC4', new Float32Array(Wt)));
    if (lod === 'near') for (const m of M) prim.addTarget(out.createPrimitiveTarget().setAttribute('POSITION', acc('VEC3', new Float32Array(m))));
    const mesh = out.createMesh(lod === 'near' ? 'Tubuh' : 'Tubuh_lod1').addPrimitive(prim); if (lod === 'near') mesh.setWeights(MORPH.map(() => 0)).setExtras({ targetNames: MORPH.map(([n]) => n[0]) });
    scene.addChild(out.createNode(mesh.getName()).setMesh(mesh).setSkin(skin));
  }
  const dir = process.env.KELUAR ?? 'public/models/warga', big = name === 'asep' || name.startsWith('asep_');
  await sharp(base, { raw: { width: W, height: H, channels: 4 } }).webp({ quality: big ? 93 : 90, alphaQuality: 90 }).toFile(`${dir}/${name}.webp`);
  await sharp(nrm, { raw: { width: W, height: H, channels: 3 } }).resize(big ? 1536 : 1024, big ? 768 : 512).webp({ quality: 92 }).toFile(`${dir}/${name}_n.webp`);
  await out.transform(
    textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /^(?!normalTexture)/, resize: big ? [1024, 512] : [768, 384], quality: 84 }), textureCompress({ encoder: sharp, targetFormat: 'webp', slots: /normalTexture/, resize: [512, 256], quality: 80 }),
    prune({ keepAttributes: true, keepLeaves: true, keepSolidTextures: true }), reorder({ encoder: MeshoptEncoder }), quantize({ quantizePosition: 14, quantizeTexcoord: 14, quantizeWeight: 8, quantizeNormal: 8 }));
  out.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER });
  await io.write(`${dir}/${name}.glb`, out);
  console.log(name.padEnd(13), asset.padEnd(22), `segitiga ${counts.join('/')}, tertutup ${culled}, wajah ${locked}, ${list.length} potongan, ${lo.toFixed(0)} px/m, tinggi ${Math.max(...parts.map((p) => { let y = 0; for (let i = 1; i < p.pos.length; i += 3) y = Math.max(y, p.pos[i]); return y; })).toFixed(2)}`);
}
for (const j of jobs) { const [name, rest] = j.split('='), [asset, sex] = rest.split(':'); await convert(name, asset, sex === 'wanita'); }
