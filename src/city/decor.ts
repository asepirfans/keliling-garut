import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, LineBasicNodeMaterial, LineSegments, Matrix4, Mesh, MeshStandardNodeMaterial, Quaternion, Vector3, type Scene,
} from 'three/webgpu';
import { positionWorld, texture, vec3 } from 'three/tsl';
import { sharedNoise } from '../core/noise.ts';
import type { DecorKind, MapData } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';
import type { Collider, Physics } from '../core/physics.ts';
import { propMaterial } from '../core/materials.ts';
import { paintOf } from './traffic.ts';

export interface DecorModel { kind: DecorKind; near: BufferGeometry; far: BufferGeometry; material?: MeshStandardNodeMaterial; nearRadius: number; radius: number; variants?: number[];
  /** Bentuk dekat lain untuk benda sejenis; `form` memilihnya menurut nomor urut di peta (0 = `near`). Dari jauh semuanya memakai `far`. */
  others?: BufferGeometry[]; form?: (i: number) => number;
  /** Gambar datar menghadap kamera untuk yang lebih jauh dari `cardFrom` meter. */
  card?: { geometry: BufferGeometry; material: MeshStandardNodeMaterial; from: number } }
interface Item { m: Matrix4; x: number; z: number; tint: Color; hidden: boolean; rot: number; body?: Collider; form: number }
/** Satu petak 100 m: letak benda dari peta, dan bendanya setelah pemain mendekat. */
interface Cell { at: number[]; items: Item[] | null; solid: boolean }
interface Layer { model: DecorModel; near: InstancedMesh; more: InstancedMesh[]; far: InstancedMesh; card?: { geometry: InstancedBufferGeometry; spot: InstancedBufferAttribute }; data: number[]; cells: Map<number, Cell> }
const SIZE = 100, cellOf = (x: number, z: number): number => Math.floor(x / SIZE) * 65536 + Math.floor(z / SIZE);
// Ukuran tabrakan mengikuti model.
const COLLIDE: Partial<Record<DecorKind, [number, number, number]>> = { becak: [0.55, 0.6, 1.15], rakbaju: [0.85, 0.7, 0.3], tenda: [1.65, 0.55, 1.1], gerobak: [0.75, 0.9, 0.42], dodol: [0.88, 0.5, 0.42], bangku: [0.82, 0.45, 0.33], motor: [0.34, 0.55, 0.9], mobil: [0.88, 0.8, 2.1], pot: [0.24, 0.3, 0.24], tong: [0.28, 0.4, 0.28], kerb: [1.0, 0.085, 0.11] };

/** Setengah ukuran lapak: bensin, tambal ban, cukur, warkop. */
const STALLS: [number, number, number][] = [[0.8, 0.5, 0.4], [1.0, 0.35, 0.75], [0.8, 0.4, 0.5], [1.35, 0.5, 1.0]];

/** Perabot jalan sebagai InstancedMesh: dekat pakai model penuh, jauh pakai LOD, di luar radius tidak digambar. */
export class Decor {
  private readonly layers: Layer[] = [];
  private at = new Vector3(1e9, 0, 0);
  private readonly physics: Physics;
  private readonly terrain: Terrain;
  private readonly ropes: LineSegments;
  private readonly marks: Mesh;
  private readonly map: MapData;
  private ropeAt = { x: 1e9, z: 0 };
  scale = 1;

  constructor(map: MapData, terrain: Terrain, physics: Physics, scene: Scene, models: DecorModel[], shadows: boolean) {
    this.physics = physics; this.terrain = terrain; this.map = map;
    const plain = propMaterial({ plain: true }), painted = propMaterial({ instancedTint: true });
    for (const model of models) {
      const data = map.decor[model.kind] ?? [], cells: Layer['cells'] = new Map();
      for (let i = 0; i < data.length; i += 3) { const k = cellOf(data[i], data[i + 1]), c = cells.get(k); if (c) c.at.push(i); else cells.set(k, { at: [i], items: null, solid: false }); }
      const max = Math.min(data.length / 3, model.kind === 'kerb' ? 900 : 260), painty = model.kind === 'motor' || model.kind === 'mobil';
      const make = (g: BufferGeometry): InstancedMesh => {
        const geo = g.clone();
        if (painty) geo.setAttribute('paint', new InstancedBufferAttribute(new Float32Array(max * 3), 3));
        const mesh = new InstancedMesh(geo, model.material ?? (painty ? painted : plain), max);
        mesh.frustumCulled = false;
        mesh.count = 0;
        mesh.receiveShadow = true;
        scene.add(mesh);
        return mesh;
      };
      const near = make(model.near), far = make(model.far), more = (model.others ?? []).map(make);
      for (const m of [near, ...more]) m.castShadow = shadows;
      far.castShadow = false;
      let card: Layer['card'];
      if (model.card) {
        const geometry = new InstancedBufferGeometry(), spot = new InstancedBufferAttribute(new Float32Array(1400 * 4), 4);
        geometry.setIndex(model.card.geometry.getIndex());
        for (const k of ['position', 'normal', 'uv']) geometry.setAttribute(k, model.card.geometry.getAttribute(k));
        geometry.setAttribute('spot', spot); geometry.instanceCount = 0;
        const mesh = new Mesh(geometry, model.card.material);
        mesh.frustumCulled = false; scene.add(mesh);
        card = { geometry, spot };
      }
      this.layers.push({ model, near, more, far, card, data, cells });
    }
    this.ropes = new LineSegments(new BufferGeometry(), new LineBasicNodeMaterial({ color: 0x14151a })); this.ropes.frustumCulled = false;
    this.marks = paintedLines(); this.marks.frustumCulled = false;
    renew(this.ropes, []); renew(this.marks, [], [], []); // titik kosong sampai petak pertama dimuat
    scene.add(this.ropes, this.marks);
  }

  /** Bangunkan benda di satu petak. */
  private wake(l: Layer, c: Cell): Item[] {
    const { model, data: d } = l;
    return c.items ??= c.at.map((i) => {
      const [x, z, rot] = [d[i], d[i + 1], d[i + 2]], y = this.terrain.height(x, z), r = Math.abs(Math.sin(x * 12.9898 + z * 78.233)) % 1;
      const s = model.kind === 'pohon' ? (0.8 + r * 0.45) * (1 + Math.floor(rot / 10) * 0.42) : // puluhan pada arah = pohon peneduh besar
        model.kind === 'pot' ? 0.75 + r * 0.6 : 1;
      return { m: new Matrix4().compose(new Vector3(x, y - (model.kind === 'pohon' ? 0.05 : 0), z), new Quaternion().setFromAxisAngle(UP, rot), new Vector3(s, s, s)), x, z, tint: paintOf(model.kind === 'mobil' ? 'mpv' : 'motor', r), hidden: false, form: model.form?.(i / 3) ?? 0, rot };
    });
  }
  /** Benda padat hanya dibuat di petak yang benar-benar didatangi. */
  stream(x: number, z: number, r = 90, most = 3): void {
    for (const l of this.layers) for (let a = Math.floor((x - r) / SIZE); a <= Math.floor((x + r) / SIZE); a++) for (let b = Math.floor((z - r) / SIZE); b <= Math.floor((z + r) / SIZE); b++) {
      const c = l.cells.get(a * 65536 + b);
      if (!c || c.solid) continue;
      if (most-- <= 0) return;
      c.solid = true;
      const kind = l.model.kind;
      for (const it of this.wake(l, c)) {
        const half = kind === 'lapak' ? STALLS[it.form] : COLLIDE[kind];
        if (half) it.body = this.physics.box(it.x, it.z, it.rot, half, 0, !['mobil', 'gerobak'].includes(kind));
        else if (kind === 'tiang' || kind === 'lampu' || kind === 'lampu_emas') this.physics.pole(it.x, it.z, 0.16, 5);
        else if (kind === 'pohon') this.physics.pole(it.x, it.z, 0.22, 3);
      }
    }
    if (Math.hypot(x - this.ropeAt.x, z - this.ropeAt.z) > 90) { this.ropeAt = { x, z }; cables(this.ropes, this.map.wires, this.terrain, x, z); lay(this.marks, this.map.dashes, this.terrain, x, z); }
  }

  /** Benda jenis ini yang paling dekat dan masih ada. */
  closest(kind: DecorKind, x: number, z: number, max: number): { x: number; z: number; rot: number; tint: Color } | null {
    let best: Item | null = null;
    for (const l of this.layers) if (l.model.kind === kind) for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const it of l.cells.get(cellOf(x + a * max, z + b * max))?.items ?? []) { const d = Math.hypot(it.x - x, it.z - z); if (!it.hidden && d < max) { max = d; best = it; } }
    return best;
  }
  /** Sembunyikan sementara benda jenis ini di sekitar panggung; panggil hasilnya untuk mengembalikannya. */
  sweep(kind: DecorKind, x: number, z: number, r: number): () => void {
    const out: Item[] = [];
    for (const l of this.layers) if (l.model.kind === kind) for (const c of l.cells.values()) for (const it of c.items ?? []) if (!it.hidden && Math.hypot(it.x - x, it.z - z) < r) { it.hidden = true; out.push(it); }
    this.at.x = 1e9;
    return () => { for (const it of out) it.hidden = false; this.at.x = 1e9; };
  }
  /** Ambil benda dari jalan (mis. motor parkir yang dipakai). */
  take(it: { x: number; z: number }): void {
    for (const l of this.layers) for (const q of l.cells.get(cellOf(it.x, it.z))?.items ?? []) if (q === it) { q.hidden = true; if (q.body) this.physics.drop(q.body); q.body = undefined; }
    this.at.x = 1e9;
  }

  private dir = { x: 0, z: 0 };
  /** `fx, fz` = arah pandang kamera; benda di belakang yang jauh tidak digambar. */
  update(p: Vector3, fx = 0, fz = 0): void {
    if (Math.hypot(p.x - this.at.x, p.z - this.at.z) < 4 && fx * this.dir.x + fz * this.dir.z > 0.965) return;
    this.at.copy(p);
    this.dir.x = fx; this.dir.z = fz;
    for (const l of this.layers) {
      const { model, near, more, far, card } = l, close = [near, ...more], count = close.map(() => 0);
      const r1 = model.nearRadius * this.scale, r2 = model.radius * this.scale;
      let f = 0, c = 0;
      const put = (mesh: InstancedMesh, i: number, it: Item) => {
        mesh.setMatrixAt(i, it.m);
        const paint = mesh.geometry.getAttribute('paint') as InstancedBufferAttribute | undefined;
        paint?.setXYZ(i, it.tint.r, it.tint.g, it.tint.b);
      };
      for (let a = Math.floor((p.x - r2) / SIZE); a <= Math.floor((p.x + r2) / SIZE); a++) for (let b = Math.floor((p.z - r2) / SIZE); b <= Math.floor((p.z + r2) / SIZE); b++) {
        // Petak yang seluruhnya di belakang kamera dilewati.
        const mx = (a + 0.5) * SIZE - p.x, mz = (b + 0.5) * SIZE - p.z;
        if ((fx || fz) && mx * fx + mz * fz < -95) continue;
        const cell = l.cells.get(a * 65536 + b);
        if (cell) for (const it of this.wake(l, cell)) {
        const d = Math.hypot(it.x - p.x, it.z - p.z);
        if (d > r2 || it.hidden || (d > 24 && ((it.x - p.x) * fx + (it.z - p.z) * fz) / d < 0.18 && (fx || fz))) continue;
        if (card && d > model.card!.from * this.scale) { if (c < 1400) { const e = it.m.elements; card.spot.setXYZW(c++, e[12], e[13], e[14], Math.hypot(e[0], e[1], e[2])); } continue; }
        if (d < r1) { const k = it.form < close.length ? it.form : 0; if (count[k] < close[k].instanceMatrix.count) put(close[k], count[k]++, it); } else if (f < far.instanceMatrix.count) put(far, f++, it);
      } }
      if (card) { card.geometry.instanceCount = c; card.spot.needsUpdate = true; }
      for (const [mesh, many] of [...close.map((m, k) => [m, count[k]] as const), [far, f] as const]) {
        mesh.count = many;
        mesh.visible = many > 0;
        mesh.instanceMatrix.needsUpdate = true;
        const paint = mesh.geometry.getAttribute('paint') as InstancedBufferAttribute | undefined;
        if (paint) paint.needsUpdate = true;
      }
    }
  }
}

const UP = new Vector3(0, 1, 0), REACH = 330;
/** Marka putih pudar yang mengikuti tanah. */
function paintedLines(): Mesh {
  const m = new MeshStandardNodeMaterial({ roughness: 0.7, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  m.colorNode = vec3(0.62, 0.60, 0.54).mul(texture(sharedNoise(), positionWorld.xz.div(1.7)).r.mul(0.7).add(0.55));
  const mesh = new Mesh(new BufferGeometry(), m);
  mesh.receiveShadow = true;
  return mesh;
}
function renew(o: Mesh | LineSegments, v: number[], n?: number[], idx?: number[]): void {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(v.length ? v : [0, 0, 0, 0, 0, 0, 0, 0, 0]), 3));
  if (n) g.setAttribute('normal', new BufferAttribute(new Float32Array(n.length ? n : [0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  if (idx) g.setIndex(idx.length ? idx : [0, 1, 2]);
  o.geometry.dispose(); o.geometry = g;
}
function lay(mesh: Mesh, d: number[], terrain: Terrain, cx: number, cz: number): void {
  const v: number[] = [], idx: number[] = [], n: number[] = [], w = 0.06, l = 1.25;
  for (let i = 0; i < d.length; i += 3) {
    const x = d[i], z = d[i + 1], a = d[i + 2];
    if (Math.abs(x - cx) > REACH || Math.abs(z - cz) > REACH) continue;
    const fx = Math.sin(a), fz = Math.cos(a), s = v.length / 3;
    for (const [f, o] of [[-l, -w], [-l, w], [l, w], [l, -w]]) { const px = x + fx * f + fz * o, pz = z + fz * f - fx * o; v.push(px, terrain.height(px, pz) + 0.018, pz); n.push(0, 1, 0); }
    idx.push(s, s + 2, s + 1, s, s + 3, s + 2);
  }
  renew(mesh, v, n, idx);
}

function cables(line: LineSegments, w: number[], terrain: Terrain, cx: number, cz: number): void {
  const v: number[] = [], n = 7;
  for (let i = 0; i < w.length; i += 4) {
    const ax = w[i], az = w[i + 1], bx = w[i + 2], bz = w[i + 3];
    if (Math.abs(ax - cx) > REACH || Math.abs(az - cz) > REACH) continue;
    const l = Math.hypot(bx - ax, bz - az), px = (bz - az) / l, pz = -(bx - ax) / l, ya = terrain.height(ax, az), yb = terrain.height(bx, bz);
    for (const [off, y, sag] of [[-0.75, 8.75, 0.9], [0.28, 8.75, 1.0], [0.75, 8.75, 0.85], [0.05, 7.95, 1.2], [0, 6.2, 1.5]]) {
      const at = (t: number): [number, number, number] => [ax + (bx - ax) * t + px * off, ya + (yb - ya) * t + y - 4 * sag * t * (1 - t), az + (bz - az) * t + pz * off];
      for (let k = 0; k < n; k++) v.push(...at(k / n), ...at((k + 1) / n));
    }
  }
  renew(line, v);
}
