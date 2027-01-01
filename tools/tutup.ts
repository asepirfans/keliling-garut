/** Buang segitiga baju atau kulit yang seluruhnya tertutup lapisan di luarnya, supaya kaus dalam tidak menembus kemeja. node tools/tutup.ts <berkas.glb...> */
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { Vector3, Matrix4 } from 'three';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
/** Sejauh apa lapisan dalam boleh terlanjur menonjol keluar dan tetap dianggap tertutup. */
const BACK = 0.024, REACH = 0.02, CELL = 0.03;
for (const file of process.argv.slice(2)) {
  const doc = await io.read(file), root = doc.getRoot(); let line = '';
  for (const node of root.listNodes()) {
    const mesh = node.getMesh(), skin = node.getSkin(); if (!mesh || !skin) continue;
    const prim = mesh.listPrimitives()[0], P = prim.getAttribute('POSITION')!, U = prim.getAttribute('TEXCOORD_1')!, I = prim.getIndices()!, idx = I.getArray()!, n = P.getCount(), T = idx.length / 3;
    // Ukuran asli: titiknya terkuantisasi, skala sebenarnya ada di matriks ikat tulang pinggul.
    const bind = new Matrix4().fromArray(skin.getInverseBindMatrices()!.getElement(0, []) as number[]), size = new Vector3().setFromMatrixScale(bind).x, p = new Float32Array(n * 3), e: number[] = [];
    for (let i = 0; i < n; i++) { P.getElement(i, e); p.set([e[0] * size, e[1] * size, e[2] * size], i * 3); }
    const kind = (t: number) => { U.getElement(idx[t * 3], e); return e[0] > 0.5 ? 'rambut' : Math.abs(e[1] - 0.5) < 0.12 ? 'kain' : Math.abs(e[1] - 0.25) < 0.12 ? 'mata' : 'kulit'; };
    const K = Array.from({ length: T }, (_, t) => kind(t)), v = (i: number) => new Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), tri = Array.from({ length: T }, (_, t) => [v(idx[t * 3]), v(idx[t * 3 + 1]), v(idx[t * 3 + 2])]), N = tri.map(([a, b, c]) => b.clone().sub(a).cross(c.clone().sub(a)).normalize());
    const grid = new Map<string, number[]>(), key = (x: number, y: number, z: number) => `${Math.floor(x / CELL)},${Math.floor(y / CELL)},${Math.floor(z / CELL)}`;
    tri.forEach((q, t) => { if (K[t] !== 'kain') return; const lo = q[0].clone().min(q[1]).min(q[2]), hi = q[0].clone().max(q[1]).max(q[2]); for (let x = Math.floor(lo.x / CELL); x <= Math.floor(hi.x / CELL); x++) for (let y = Math.floor(lo.y / CELL); y <= Math.floor(hi.y / CELL); y++) for (let z = Math.floor(lo.z / CELL); z <= Math.floor(hi.z / CELL); z++) { const k = `${x},${y},${z}`; if (!grid.has(k)) grid.set(k, []); grid.get(k)!.push(t); } });
    const normal = new Float32Array(n * 3); N.forEach((m, t) => { for (let c = 0; c < 3; c++) { const i = idx[t * 3 + c] * 3; normal[i] += m.x; normal[i + 1] += m.y; normal[i + 2] += m.z; } });
    // Tertutup = sinar pendek ke luar mengenai sisi depan kain lain yang searah.
    // Lapisan = kumpulan segitiga yang tersambung titiknya (kaus, kemeja, celana, kulit).
    const up = Array.from({ length: n }, (_, i) => i), find = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, same = new Map<string, number>();
    for (let i = 0; i < n; i++) { const k = [0, 1, 2].map((c) => Math.round(p[i * 3 + c] * 5e3)).join(), j = same.get(k); if (j === undefined) same.set(k, i); else up[find(i)] = find(j); }
    for (let t = 0; t < T; t++) { up[find(idx[t * 3])] = find(idx[t * 3 + 1]); up[find(idx[t * 3 + 1])] = find(idx[t * 3 + 2]); }
    const part = Array.from({ length: T }, (_, t) => find(idx[t * 3])), under = new Map<string, number>();
    const e1 = new Vector3(), e2 = new Vector3(), h = new Vector3(), s = new Vector3(), q = new Vector3();
    const covered = (from: Vector3, d: Vector3, self: number, back = 0): number => {
      const o = back ? from.clone().addScaledVector(d, -back) : from;
      const seen = new Set<number>();
      for (let k = 0; k <= 3; k++) { const c = o.clone().addScaledVector(d, ((REACH + back) * k) / 3); for (const t of grid.get(key(c.x, c.y, c.z)) ?? []) {
        if (t === self || seen.has(t) || (back && !((under.get(`${part[self]}<${part[t]}`) ?? 0) > 4 * (under.get(`${part[t]}<${part[self]}`) ?? 0) + 8)) || N[t].dot(d) < 0.45) continue; seen.add(t); const [a, b, cc] = tri[t]; if (a.distanceTo(o) < 1e-4 || b.distanceTo(o) < 1e-4 || cc.distanceTo(o) < 1e-4) continue;
        e1.copy(b).sub(a); e2.copy(cc).sub(a); h.crossVectors(d, e2); const det = e1.dot(h); if (Math.abs(det) < 1e-12) continue; s.copy(o).sub(a); const u = s.dot(h) / det; if (u < 0 || u > 1) continue; q.crossVectors(s, e1); const w = d.dot(q) / det; if (w < 0 || u + w > 1) continue; const far = e2.dot(q) / det; if (far > 0.0004 && far < REACH + back) return t + 1;
      } }
      return 0;
    };
    // Pungut suara: lapisan mana yang biasanya berada di dalam lapisan lain.
    for (let t = 0; t < T; t++) if (K[t] === 'kain' || K[t] === 'kulit') { const c = covered(tri[t][0].clone().add(tri[t][1]).add(tri[t][2]).divideScalar(3), N[t], t); if (c && part[c - 1] !== part[t]) { const k = `${part[t]}<${part[c - 1]}`; under.set(k, (under.get(k) ?? 0) + 1); } }
    const hid = new Uint8Array(n), known = new Uint8Array(n), vert = (i: number, t: number) => { if (!known[i]) { known[i] = 1; const d = new Vector3().fromArray(normal, i * 3).normalize(); hid[i] = +(covered(v(i), d, t) > 0 || covered(v(i), d, t, BACK) > 0); } return hid[i]; };
    const keep: number[] = []; let gone = 0, floor = Infinity; for (let i = 0; i < n; i++) floor = Math.min(floor, p[i * 3 + 1]); // sepatu dan telapak dibiarkan
    for (let t = 0; t < T; t++) { const [a, b, c] = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]], mid = tri[t][0].clone().add(tri[t][1]).add(tri[t][2]).divideScalar(3); if (mid.y > floor + 0.14 && (K[t] === 'kain' || K[t] === 'kulit') && vert(a, t) + vert(b, t) + vert(c, t) >= (K[t] === 'kulit' ? 2 : 3) && (covered(mid, N[t], t) || covered(mid, N[t], t, BACK))) gone++; else keep.push(a, b, c); }
    line += ` ${node.getName()} ${gone}/${T}`;
    if (gone) I.setArray(idx instanceof Uint16Array ? new Uint16Array(keep) : new Uint32Array(keep));
  }
  if (process.env.TULIS) await io.write(file, doc);
  console.log(file.split('/').pop(), line);
}
