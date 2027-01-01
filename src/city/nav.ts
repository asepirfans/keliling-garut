import { sekilas, sekitar } from '../../shared/petak.ts';
import type { Building, MapData } from '../../shared/map-types.ts';
import type { RoadIndex } from './index.ts';
import type { Solids } from '../world/solids.ts';

const CELL = 0.5, BODY = 0.32, WALL = 255;
export interface Point { x: number; z: number }

/**
 * Catatan satu pencarian jalur: hanya sel yang disentuh yang disimpan (tabel acak yang tumbuh seperlunya), dipakai bergantian oleh
 * semua peta. Dulu tiap peta menyimpan tiga angka untuk setiap sel kota, 50 MB, padahal satu pencarian menyentuh ribuan saja.
 */
class Jejak {
  private bit = 14;
  private kunci = new Int32Array(1 << 14);
  private g = new Float32Array(1 << 14);
  private dari = new Int32Array(1 << 14);
  private cap = new Uint32Array(1 << 14);
  private kini = 0;
  private isi = 0;
  mulai(): void { if (this.bit > 18) this.ukuran(14); this.kini++; this.isi = 0; }
  private ukuran(bit: number): void { this.bit = bit; const n = 1 << bit; this.kunci = new Int32Array(n); this.g = new Float32Array(n); this.dari = new Int32Array(n); this.cap = new Uint32Array(n); this.kini = 0; }
  private cari(k: number): number { const m = (1 << this.bit) - 1; let i = (Math.imul(k, 0x9e3779b1) >>> (32 - this.bit)) & m; while (this.cap[i] === this.kini && this.kunci[i] !== k) i = (i + 1) & m; return i; }
  nilai(k: number): number { const i = this.cari(k); return this.cap[i] === this.kini ? this.g[i] : Infinity; }
  asal(k: number): number { const i = this.cari(k); return this.cap[i] === this.kini ? this.dari[i] : -1; }
  taruh(k: number, v: number, dari: number): void {
    let i = this.cari(k);
    if (this.cap[i] !== this.kini) {
      if (this.isi > (1 << this.bit) * 0.6) { const { kunci, g, dari: d, cap, kini } = this; this.ukuran(this.bit + 1); this.kini = 1; for (let q = 0; q < kunci.length; q++) if (cap[q] === kini) { const w = this.cari(kunci[q]); this.cap[w] = 1; this.kunci[w] = kunci[q]; this.g[w] = g[q]; this.dari[w] = d[q]; } i = this.cari(k); }
      this.isi++; this.cap[i] = this.kini; this.kunci[i] = k;
    }
    this.g[i] = v; this.dari[i] = dari;
  }
}
const JEJAK = new Jejak();

/**
 * Peta pijakan pejalan kaki, kisi 0,5 m: dinding dan perabot tertutup, tepi jalan murah, badan jalan mahal.
 * A* di atasnya memberi jalur yang tidak pernah menembus apa pun, jadi warga tidak perlu didorong-dorong.
 */
export class Nav {
  private readonly n: number;
  private readonly half: number;
  private readonly cost: Uint8Array;
  private cap = 8;

  private readonly cx: number;
  private readonly cz: number;

  /** `roads` dan `buildings` cukup yang ada di sekitar pusat (cx, cz). */
  constructor(map: { roads: Iterable<MapData['roads'][number]>; buildings: Iterable<Building> }, solids: Solids, half = 510, cx = 0, cz = 0) {
    this.half = half; this.cx = cx; this.cz = cz;
    this.n = Math.ceil((this.half * 2) / CELL);
    const n = this.n, size = n * n;
    this.cost = new Uint8Array(size).fill(3);
    // Di dalam, semua koordinat relatif terhadap pusat.
    const at = (v: number) => Math.min(Math.max(Math.floor((v + this.half) / CELL), 0), n - 1), mid = (i: number) => (i + 0.5) * CELL - this.half;
    const strip = (w: (width: number, foot: boolean) => number, value: number, keep: (c: number) => boolean) => {
      for (const r of map.roads) for (let k = 2; k < r.pts.length; k += 2) {
        const ax = r.pts[k - 2] - cx, az = r.pts[k - 1] - cz, bx = r.pts[k] - cx, bz = r.pts[k + 1] - cz, o = w(r.width, r.foot), dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz || 1;
        if (o <= 0 || Math.min(ax, bx) - o > this.half || Math.max(ax, bx) + o < -this.half || Math.min(az, bz) - o > this.half || Math.max(az, bz) + o < -this.half) continue;
        for (let j = at(Math.min(az, bz) - o); j <= at(Math.max(az, bz) + o); j++) for (let i = at(Math.min(ax, bx) - o); i <= at(Math.max(ax, bx) + o); i++) {
          const x = mid(i), z = mid(j), t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / l, 0), 1);
          if ((x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 < o * o && keep(this.cost[j * n + i])) this.cost[j * n + i] = value;
        }
      }
    };
    strip((w, foot) => (foot ? w / 2 + 0.4 : w / 2 + 2.2), 1, () => true);
    strip((w, foot) => (foot ? 0 : w / 2 + 0.1), 8, () => true);
    for (const b of map.buildings) {
      const r = cx || cz ? b.ring.map((v, i) => v - (i % 2 ? cz : cx)) : b.ring;
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); z0 = Math.min(z0, r[i + 1]); z1 = Math.max(z1, r[i + 1]); }
      if (x0 > this.half || x1 < -this.half || z0 > this.half || z1 < -this.half) continue;
      for (let j = at(z0 - BODY); j <= at(z1 + BODY); j++) for (let i = at(x0 - BODY); i <= at(x1 + BODY); i++) if (this.cost[j * n + i] !== WALL && covers(mid(i), mid(j), r)) this.cost[j * n + i] = WALL;
    }
    solids.within(cx, cz, half + 4, (s) => {
      const b = { ...s, x: s.x - cx, z: s.z - cz };
      if (Math.abs(b.x) > this.half + 3 || Math.abs(b.z) > this.half + 3) return;
      const o = Math.hypot(b.hx, b.hz) + BODY;
      for (let j = at(b.z - o); j <= at(b.z + o); j++) for (let i = at(b.x - o); i <= at(b.x + o); i++) {
        const dx = mid(i) - b.x, dz = mid(j) - b.z;
        if (Math.abs(dx * b.c - dz * b.s) < b.hx + BODY && Math.abs(dx * b.s + dz * b.c) < b.hz + BODY) this.cost[j * n + i] = WALL;
      }
    });
    this.seal();
  }

  /** Tutup kantong yang tidak terhubung ke jalan utama, supaya tidak pernah dijadikan tujuan. */
  private seal(): void {
    const n = this.n, size = n * n, { cost } = this, mark = new Uint8Array(size), antre = new Int32Array(size); let best = -1, most = 0;
    const genangi = (s: number, id: number): number => {
      let isi = 0, baca = 0; antre[isi++] = s; mark[s] = id;
      while (baca < isi) {
        const k = antre[baca++], i = k % n;
        if (i > 0 && mark[k - 1] !== id && cost[k - 1] !== WALL) { mark[k - 1] = id; antre[isi++] = k - 1; }
        if (i < n - 1 && mark[k + 1] !== id && cost[k + 1] !== WALL) { mark[k + 1] = id; antre[isi++] = k + 1; }
        if (k >= n && mark[k - n] !== id && cost[k - n] !== WALL) { mark[k - n] = id; antre[isi++] = k - n; }
        if (k < size - n && mark[k + n] !== id && cost[k + n] !== WALL) { mark[k + n] = id; antre[isi++] = k + n; }
      }
      return isi;
    };
    for (let s = 0; s < size; s++) if (!mark[s] && cost[s] === 8) { const isi = genangi(s, 1); if (isi > most) { most = isi; best = s; } } // mulai dari badan jalan
    if (best >= 0) genangi(best, 2);
    for (let k = 0; k < size; k++) if (mark[k] !== 2) cost[k] = WALL;
  }

  private index(x: number, z: number): number {
    const i = Math.floor((x - this.cx + this.half) / CELL), j = Math.floor((z - this.cz + this.half) / CELL);
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }
  private point(k: number): Point { return { x: ((k % this.n) + 0.5) * CELL - this.half + this.cx, z: (Math.floor(k / this.n) + 0.5) * CELL - this.half + this.cz }; }
  covers(x: number, z: number, slack = 0): boolean { return Math.max(Math.abs(x - this.cx), Math.abs(z - this.cz)) < this.half - slack; }
  blocked(x: number, z: number): boolean { const k = this.index(x, z); return k < 0 || this.cost[k] === WALL; }
  isRoad(x: number, z: number): boolean { const k = this.index(x, z); return k >= 0 && this.cost[k] === 8; }

  /** Sel terbuka terdekat; `walk` = utamakan tepi jalan. */
  open(x: number, z: number, walk = false, max = 8): Point | null {
    let best = Infinity, out = -1;
    const r = Math.ceil(max / CELL), c = this.index(x, z);
    if (c < 0) return null;
    if (this.cost[c] !== WALL && (!walk || this.cost[c] === 1)) return { x, z };
    const ci = c % this.n, cj = Math.floor(c / this.n);
    for (let ring = 1; ring <= r; ring++) {
      for (let j = -ring; j <= ring; j++) for (let i = -ring; i <= ring; i += Math.abs(j) === ring ? 1 : 2 * ring) {
        const a = ci + i, b = cj + j;
        if (a < 0 || b < 0 || a >= this.n || b >= this.n) continue;
        const k = b * this.n + a, v = this.cost[k];
        if (v === WALL) continue;
        const d = Math.hypot(i, j) + (walk && v !== 1 ? 6 : 0);
        if (d < best) { best = d; out = k; }
      }
      if (ring >= best) break;
    }
    return out < 0 ? null : this.point(out);
  }

  /** Jalur bersih dari a ke b, sudah diluruskan. Kosong kalau tidak ketemu. `greed` besar = lebih lurus dan lebih cepat ketemu; `cap` kecil = tidak segan menyeberang jalan. */
  path(ax: number, az: number, bx: number, bz: number, limit = 14000, greed = 1.9, cap = 8): Point[] {
    this.cap = cap;
    const s = this.open(ax, az), e = this.open(bx, bz);
    if (!s || !e) return [];
    const start = this.index(s.x, s.z), goal = this.index(e.x, e.z), n = this.n, T = JEJAK, gx = goal % n, gz = Math.floor(goal / n);
    const heap = new Heap(), h = (k: number) => { const dx = Math.abs((k % n) - gx), dz = Math.abs(Math.floor(k / n) - gz); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * greed; }; // berbobot: sedikit kurang optimal, jauh lebih murah
    T.mulai(); T.taruh(start, 0, -1);
    heap.push(start, h(start));
    let found = false;
    while (heap.size && limit-- > 0) {
      const [k, f] = heap.pop();
      if (k === goal) { found = true; break; }
      const gk = T.nilai(k);
      if (f > gk + h(k) + 1e-3) continue; // entri lama
      const i = k % n, j = Math.floor(k / n);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if ((!di && !dj) || i + di < 0 || j + dj < 0 || i + di >= n || j + dj >= n) continue;
        const q = k + dj * n + di, w = this.cost[q], c = Math.min(w, this.cap);
        if (w === WALL || (di && dj && (this.cost[k + di] === WALL || this.cost[k + dj * n] === WALL))) continue;
        const v = gk + (di && dj ? 1.414 : 1) * c;
        if (T.nilai(q) <= v + 1e-3) continue;
        T.taruh(q, v, k);
        heap.push(q, v + h(q));
      }
    }
    if (!found) return [];
    const cells: number[] = [];
    for (let k = goal; k >= 0; k = T.asal(k)) cells.push(k);
    cells.reverse();
    // Luruskan: loncati titik selama garis langsungnya bebas dan tidak lebih mahal (tidak memotong badan jalan).
    const out: Point[] = [{ x: ax, z: az }];
    for (let i = 0; i < cells.length - 1;) {
      let j = Math.min(cells.length - 1, i + 60);
      while (j > i + 1 && !this.straight(cells[i], cells[j], T.nilai(cells[j]) - T.nilai(cells[i]))) j = j - i > 12 ? j - 6 : j - 1;
      out.push(this.point(cells[j]));
      i = j;
    }
    return out;
  }

  private straight(a: number, b: number, budget: number): boolean {
    const p = this.point(a), q = this.point(b), l = Math.hypot(q.x - p.x, q.z - p.z), steps = Math.ceil(l / (CELL * 0.5));
    let sum = 0;
    for (let i = 0; i <= steps; i++) { const c = this.cost[this.index(p.x + ((q.x - p.x) * i) / steps, p.z + ((q.z - p.z) * i) / steps)]; if (c === WALL) return false; sum += Math.min(c, this.cap); }
    return (sum / (steps + 1)) * (l / CELL) <= budget * 1.06 + 0.5;
  }
}

/** Peta pijakan kota yang tetap, ditambah satu jendela kecil yang mengikuti pemain di luar kota. */
export class NavHub {
  readonly city: Nav;
  private local: Nav | null = null;
  private at = { x: 1e9, z: 0 };
  private readonly solids: Solids;
  private readonly index: RoadIndex;
  private readonly near: (x: number, z: number) => Building[];

  constructor(map: MapData, solids: Solids, index: RoadIndex, near: (x: number, z: number) => Building[]) {
    this.solids = solids; this.index = index; this.near = near;
    this.city = new Nav({ roads: map.roads.filter((r) => !r.out), buildings: sekitar(map, 700).flatMap(sekilas).filter((b) => Math.max(Math.abs(b.ring[0]), Math.abs(b.ring[1])) < 700) }, solids);
  }
  /** Geser jendela luar kota kalau pemain sudah jauh dari pusatnya. Mengembalikan true kalau baru dibangun. */
  update(x: number, z: number, speed: number): boolean {
    if (this.city.covers(x, z, 70)) return false;
    const d = Math.hypot(x - this.at.x, z - this.at.z);
    if (d < (speed > 8 ? 240 : 65)) return false;
    this.at = { x, z };
    const roads = new Set([...this.index.near(x, z, 190)].map((q) => q.road)), buildings = new Set<Building>();
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of this.near(x + a * 110, z + b * 110)) buildings.add(q);
    this.local = new Nav({ roads, buildings }, this.solids, 165, x, z);
    return true;
  }
  private pick(x: number, z: number): Nav { return this.city.covers(x, z, 4) || !this.local ? this.city : this.local; }
  blocked(x: number, z: number): boolean { return this.pick(x, z).blocked(x, z); }
  isRoad(x: number, z: number): boolean { return this.pick(x, z).isRoad(x, z); }
  open(x: number, z: number, walk = false, max = 8): Point | null { return this.pick(x, z).open(x, z, walk, max); }
  path(ax: number, az: number, bx: number, bz: number): Point[] { const n = this.pick(ax, az); return n.covers(bx, bz) ? n.path(ax, az, bx, bz) : []; }
  /** Untuk menuntun pemain: dicari sampai ketemu, bukan sekadar jalan-jalan. */
  lead(ax: number, az: number, bx: number, bz: number): Point[] { const n = this.pick(ax, az); return n.covers(bx, bz) ? n.path(ax, az, bx, bz, 400000, 2.6, 2.2) : []; }
}

class Heap {
  private readonly k: number[] = [];
  private readonly f: number[] = [];
  get size(): number { return this.k.length; }
  push(k: number, f: number): void {
    let i = this.k.length;
    this.k.push(k); this.f.push(f);
    while (i > 0) { const p = (i - 1) >> 1; if (this.f[p] <= f) break; this.k[i] = this.k[p]; this.f[i] = this.f[p]; i = p; }
    this.k[i] = k; this.f[i] = f;
  }
  pop(): [number, number] {
    const out: [number, number] = [this.k[0], this.f[0]], k = this.k.pop()!, f = this.f.pop()!, n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && this.f[c + 1] < this.f[c]) c++; if (this.f[c] >= f) break; this.k[i] = this.k[c]; this.f[i] = this.f[c]; i = c; }
      this.k[i] = k; this.f[i] = f;
    }
    return out;
  }
}

function covers(x: number, z: number, r: number[]): boolean {
  let inside = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
    const ax = r[j], az = r[j + 1], bx = r[i], bz = r[i + 1], dx = bx - ax, dz = bz - az, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1);
    if ((x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 < BODY * BODY) return true;
    if (bz > z !== az > z && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
  }
  return inside;
}
