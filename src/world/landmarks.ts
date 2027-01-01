import { Color, Group, Mesh, MeshStandardNodeMaterial, type MeshStandardMaterial, type Scene, Vector3 } from 'three/webgpu';
import { attribute, float, normalMap, normalWorldGeometry, smoothstep, texture, vec2, vec3 } from 'three/tsl';
import { reflects } from '../core/pantul.ts';
import type { MapData } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';
import { loadVehicle } from '../core/assets.ts';
import { env } from '../core/env.ts';
import type { Physics } from '../core/physics.ts';
import { CUSTOM, Mesher, cityMaterial } from './buildings.ts';
import { MALL, mallAt, mallBody, mallYard } from './mall.ts';
import type { CityTextures, Layer } from './citytex.ts';
import { infill } from './infill.ts';
import { strokes } from './letters.ts';
import type { Solids } from './solids.ts';

const hex = (h: number) => new Color(h);
const WHITE = hex(0xf4f2ec), GREEN = hex(0x1f7a54), GREY = hex(0xa3a5a4), DARK = hex(0x1a1d20), TILE = hex(0x8c4a3c), RED_TILE = hex(0xc4573c), STEEL = hex(0x5e6872), GOLD = hex(0xd6a63a), LIME = hex(0xb7b63e), CREAM = hex(0xf4f0d2), LEAF = hex(0x2d6a44), LETTER = hex(0xd8401f), STONE = hex(0xbdbab2), BLACK = hex(0x23282d);
export type V = [number, number, number];

/** Pemahat dalam ruang lokal landmark: x ke kiri, y ke atas, z ke depan. */
export class Kit {
  private readonly g: Mesher;
  private readonly o: V;
  private readonly s: number;
  private readonly c: number;
  readonly rot: number;
  constructor(g: Mesher, x: number, y: number, z: number, rot: number) { this.g = g; this.o = [x, y, z]; this.rot = rot; this.s = Math.sin(rot); this.c = Math.cos(rot); }
  at(x: number, y: number, z: number): V { return [this.o[0] + x * this.c + z * this.s, this.o[1] + y, this.o[2] - x * this.s + z * this.c]; }
  on(g: Mesher): Kit { return new Kit(g, ...this.o, this.rot); }

  /** Bidang; UV menurut dua sisi pertamanya, dalam meter. */
  quad(p: V[], l: Layer, t: Color, shade = 1, unit = l === 'polos' ? 26 : l === 'dak' ? 5 : 2.4): void {
    const off = l === 'polos' ? 0.42 : 0; // plester bersih: ambil bagian tengah tekstur yang tidak bernoda
    const w = p.map((q) => this.at(...q)), [a, b] = w, d = w[w.length - 1], u = sub(b, a), lu = len(u) || 1, vv = sub(d, a), k = dot(vv, u) / (lu * lu), n = sub(vv, scale(u, k)), ln = len(n) || 1;
    this.g.face(w, w.map((q) => { const e = sub(q, a); return [off + dot(e, u) / lu / unit, off - dot(e, n) / ln / unit]; }), l, t, shade);
  }
  /** Bidang empat sudut dipecah jadi petak kecil: plesternya bersih, dan segitiganya tidak raksasa. */
  tiles(p: V[], l: Layer, t: Color, shade = 1, cell = 2.8): void {
    const n = Math.max(Math.ceil(len(sub(p[1], p[0])) / cell), 1), m = Math.max(Math.ceil(len(sub(p[3], p[0])) / cell), 1);
    const q = (u: number, v: number): V => [0, 1, 2].map((i) => (p[0][i] * (1 - u) + p[1][i] * u) * (1 - v) + (p[3][i] * (1 - u) + p[2][i] * u) * v) as V;
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) this.quad([q(i / n, j / m), q((i + 1) / n, j / m), q((i + 1) / n, (j + 1) / m), q(i / n, (j + 1) / m)], l, t, shade);
  }
  both(p: V[], l: Layer, t: Color): void { this.quad(p, l, t); this.quad([...p].reverse(), l, t); }

  /** Kotak beralas di y0; `top` = rasio atas terhadap alas. */
  box(x: number, y0: number, z: number, w: number, h: number, d: number, l: Layer, t: Color, turn = 0, top = 1, skipBase = true): void {
    const s = Math.sin(turn), c = Math.cos(turn), p = (a: number, b: number, e: number): V => { const k = e ? top : 1, i = (a * w * k) / 2, j = (b * d * k) / 2; return [x + i * c + j * s, y0 + e * h, z - i * s + j * c]; };
    for (const [a, b, e, f] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) this.quad([p(a, b, 0), p(e, f, 0), p(e, f, 1), p(a, b, 1)], l, t);
    this.quad([p(-1, 1, 1), p(1, 1, 1), p(1, -1, 1), p(-1, -1, 1)], l, t);
    if (!skipBase) this.quad([p(-1, -1, 0), p(1, -1, 0), p(1, 1, 0), p(-1, 1, 0)], l, t, 0.7);
  }

  /** Tabung atau kerucut tegak dengan n sisi; prof = [jari-jari, tinggi][]. */
  lathe(x: number, z: number, prof: [number, number][], n: number, l: Layer, t: Color | ((u: number, v: number) => Color), start = 0, cap = false): void {
    for (let i = 0; i < prof.length - 1; i++) for (let k = 0; k < n; k++) {
      const a = start + (k / n) * 6.28319, b = start + ((k + 1) / n) * 6.28319, [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
      const p = (r: number, q: number, y: number): V => [x + Math.sin(q) * r, y, z + Math.cos(q) * r], c = typeof t === 'function' ? t((k + 0.5) / n, (i + 0.5) / (prof.length - 1)) : t;
      if (r1 < 1e-3) this.quad([p(r0, a, y0), p(r0, b, y0), p(0, a, y1)], l, c); else if (r0 < 1e-3) this.quad([p(0, a, y0), p(r1, b, y1), p(r1, a, y1)], l, c); else this.quad([p(r0, a, y0), p(r0, b, y0), p(r1, b, y1), p(r1, a, y1)], l, c);
    }
    if (cap) { const [r, y] = prof[prof.length - 1]; this.quad(Array.from({ length: n }, (_, k): V => { const a = start + (k / n) * 6.28319; return [x + Math.sin(a) * r, y, z + Math.cos(a) * r]; }), l, typeof t === 'function' ? t(0, 1) : t); }
  }

  /** Batang persegi antara dua titik. */
  beam(a: V, b: V, w: number, t: Color, l: Layer = 'polos', h = w): void {
    const d = sub(b, a), n = len(d) || 1, f = scale(d, 1 / n), r = norm(Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [f[2], 0, -f[0]]), u: V = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]];
    const c = (o: V, i: number, j: number): V => [o[0] + (r[0] * i * w + u[0] * j * h) / 2, o[1] + (r[1] * i * w + u[1] * j * h) / 2, o[2] + (r[2] * i * w + u[2] * j * h) / 2];
    for (const [i, j, k, m] of [[1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1], [-1, -1, 1, -1]]) this.quad([c(a, k, m), c(b, k, m), c(b, i, j), c(a, i, j)], l, t);
    this.quad([c(b, 1, -1), c(b, 1, 1), c(b, -1, 1), c(b, -1, -1)], l, t);
    this.quad([c(a, -1, -1), c(a, -1, 1), c(a, 1, 1), c(a, 1, -1)], l, t);
  }

  /** Huruf timbul menghadap +z lokal, tengahnya di x. */
  text(s: string, x: number, y: number, z: number, size: number, depth: number, t: Color, bold = 0.24): void {
    const { lines, width } = strokes(s);
    for (const [ax, ay, bx, by] of lines) { // teks dibaca dari depan, jadi x membalik
      const p = (u: number, v: number): V => [x + (u - width / 2) * size, y + v * size, z], q = norm([(bx - ax), (by - ay), 0]), e = bold * size * 0.42;
      const a = p(ax, ay), b = p(bx, by);
      const flat = Math.abs(q[1]) > 0.95; // goresan tegak: sumbu lebar dan tebal batang bertukar
      this.beam([a[0] - q[0] * e, a[1] - q[1] * e, z], [b[0] + q[0] * e, b[1] + q[1] * e, z], flat ? bold * size : depth, t, 'polos', flat ? depth : bold * size);
    }
  }

  /** Atap: cincin cucuran ke cincin atas, genteng menuruni lereng. */
  roof(e: V[], r: V[], l: Layer, t: Color): void {
    for (let i = 0; i < e.length; i++) { const j = (i + 1) % e.length; this.g.slope([this.at(...e[i]), this.at(...e[j]), this.at(...r[j]), this.at(...r[i])].map((v) => [...v]), l, t); }
  }
}
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a: V) => Math.hypot(...a), scale = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k], norm = (a: V): V => scale(a, 1 / (len(a) || 1));
const rect = (w: number, d: number, y: number, x = 0, z = 0): V[] => [[x - w / 2, y, z + d / 2], [x + w / 2, y, z + d / 2], [x + w / 2, y, z - d / 2], [x - w / 2, y, z - d / 2]];

/** Alun-alun: empat sudut taman dari OSM (barat laut, timur laut, tenggara, barat daya). */
const PLAZA: [number, number][] = [[23.5, -32.2], [113.8, -25.1], [107, 60.1], [16.8, 53]];
const inPlaza = (u: number, v: number): [number, number] => { const [a, b, c, d] = PLAZA, p = (i: 0 | 1) => (a[i] * (1 - u) + b[i] * u) * (1 - v) + (d[i] * (1 - u) + c[i] * u) * v; return [p(0), p(1)]; };
const PALEM: [number, number, number][] = [[40, 103, 0.4], [67, 101, 2], [36.5, 116, 3], [70, 117, 1], [43, 84, 4], [68, 84, 5.2], [-3, -20, 1], [-14, 36, 2.4]];
const BUILT = ['way/183527616', 'way/184516185', 'way/1017255262'];

/**
 * Rapikan isi jalan sebelum kota dibangun: PKL sudah direlokasi dari Jl. Ahmad Yani (sejak 2024), lampu di jalan itu
 * berganti model emas, dan tempat landmark dikosongkan.
 */
export function tidy(map: MapData): void {
  for (const id of BUILT) CUSTOM.add(id);
  const yani = map.roads.filter((r) => r.name === 'Jalan Jenderal Ahmad Yani');
  const near = (x: number, z: number) => { let b = 1e9; for (const { pts: p } of yani) for (let i = 2; i < p.length; i += 2) { const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], t = Math.min(Math.max(((x - p[i - 2]) * dx + (z - p[i - 1]) * dz) / (dx * dx + dz * dz || 1), 0), 1); b = Math.min(b, Math.hypot(x - p[i - 2] - t * dx, z - p[i - 1] - t * dz)); } return b; };
  const zones: [number, number, number][] = [[54.6, 69.2, 6.2], [101, 17, 0], ...[[0.5, 0.075], [0.06, 0.08], [0.94, 0.08], [0.06, 0.92], [0.94, 0.92], [0.42, 0.93], [0.52, 0.93]].map(([u, v]): [number, number, number] => [...inPlaza(u, v), 3.4])];
  const filter = (d: number[], keep: (x: number, z: number) => boolean) => { const o: number[] = []; for (let i = 0; i < d.length; i += 3) if (keep(d[i], d[i + 1])) o.push(d[i], d[i + 1], d[i + 2]); return o; };
  // Pandangan dari jalan ke huruf ALUN-ALUN GARUT dibiarkan terbuka.
  const view = (x: number, z: number) => x > 53 && x < 84 && z > -46 && z < -17;
  const clear = (x: number, z: number) => !view(x, z) && !zones.some(([a, b, r]) => Math.hypot(a - x, b - z) < r) && !(x > 42 && x < 66 && z > 108 && z < 114) && !(x > 93 && x < 107 && z > -3 && z < 37);
  const d = map.decor;
  for (const k of Object.keys(d) as (keyof typeof d)[]) if (k !== 'kerb') d[k] = filter(d[k], clear);
  mallYard(map);
  map.places.push({ id: 'ciplaz', name: 'Ciplaz Garut', x: MALL.x, z: MALL.z + 14, radius: 42 });
  // Blok alun-alun, masjid, pendopo, lapas, dan halaman stasiun tidak diisi ruko.
  infill(map, (x, z) => (x > -52 && x < 122 && z > -38 && z < 170) || (x > 235 && x < 340 && z > -300 && z < -235) || (x > 120 && x < 200 && z > -36 && z < 40));
  for (const k of ['gerobak', 'tenda', 'dodol'] as const) d[k] = filter(d[k], (x, z) => near(x, z) > 12);
  d.lampu_emas = filter(d.lampu, (x, z) => near(x, z) < 6);
  d.lampu = filter(d.lampu, (x, z) => near(x, z) >= 6);
}

export interface Ornament { x: number; z: number; yaw: number }
/** Tempat patung domba, air mancur, dan tulisan selamat datang di trotoar Jl. Ahmad Yani; perabot di sekitarnya disingkirkan. */
export function ornaments(map: MapData, place: (x: number, z: number) => Ornament): Ornament[] {
  const list = ([[8, -53], [-74, -42], [150, -39]] as const).map(([x, z]) => { const s = place(x, z); return { x: s.x - Math.sin(s.yaw) * 0.9, z: s.z - Math.cos(s.yaw) * 0.9, yaw: s.yaw }; }), d = map.decor;
  for (const k of Object.keys(d) as (keyof typeof d)[]) if (k !== 'kerb') { const o: number[] = []; for (let i = 0; i < d[k].length; i += 3) if (!list.some((q) => Math.hypot(q.x - d[k][i], q.z - d[k][i + 1]) < 4.2)) o.push(d[k][i], d[k][i + 1], d[k][i + 2]); d[k] = o; }
  return list;
}

export interface Bulb { x: number; y: number; z: number; power?: number }
export interface Spot { id: string; name: string; note: string; x: number; z: number; y: number; range: number }

export class Landmarks {
  /** Sumber cahaya malam. */
  readonly bulbs: Bulb[] = [];
  /** Sasaran misi foto; y = titik yang harus terlihat. */
  readonly shots: Spot[] = [];
  readonly group = new Group();
  private readonly city: MeshStandardNodeMaterial;
  private readonly glow: MeshStandardNodeMaterial;
  private readonly terrain: Terrain;
  private readonly physics: Physics;
  private readonly solids: Solids;

  constructor(scene: Scene, terrain: Terrain, physics: Physics, solids: Solids, tex: CityTextures) {
    this.terrain = terrain; this.physics = physics; this.solids = solids;
    this.city = cityMaterial(tex);
    this.glow = new MeshStandardNodeMaterial({ roughness: 0.35 });
    const paint = attribute<'vec3'>('paint', 'vec3');
    this.glow.colorNode = paint;
    this.glow.emissiveNode = paint.mul(env.night.mul(3.4).add(env.rain.mul(0.5)).add(0.12));
    scene.add(this.group);
  }

  private h(x: number, z: number): number { return this.terrain.height(x, z); }
  /** Kotak padat untuk pemain, kendaraan, dan warga. */
  private wall(x: number, z: number, rot: number, hx: number, hz: number, height: number): void { this.physics.box(x, z, rot, [hx, height / 2, hz], 0, height < 2.5); this.solids.add(x, z, rot, hx, hz); }

  private build(x: number, z: number, rot: number, make: (k: Kit, glow: Kit) => void, y = this.h(x, z)): void {
    const g = new Mesher(), l = new Mesher();
    make(new Kit(g, x, y, z, rot), new Kit(l, x, y, z, rot));
    for (const [m, mat] of [[g, this.city], [l, this.glow]] as const) {
      if (!m.idx.length) continue;
      const mesh = new Mesh(m.geometry(), mat);
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /** Palem, patung, dan ayunan: wujudnya menyusul setelah permainan jalan, badan padatnya sudah ada sejak awal. */
  async hias(): Promise<void> {
    const [palm, ram, play, fountain] = await Promise.all(['palem', 'domba', 'mainan', 'pancuran'].map((n) => loadVehicle(n)));
    const mat = (m: MeshStandardMaterial, tint = 0xffffff) => {
      const o = new MeshStandardNodeMaterial({ side: m.side }), d = texture(m.normalMap!);
      o.colorNode = texture(m.map!).rgb.mul(vec3(...hex(tint).toArray()));
      o.normalNode = normalMap(vec3(d.xy, 1), vec2(0.8, 0.8));
      o.roughnessNode = d.z.mul(float(1).sub(env.wet.mul(0.4)));
      reflects(o, env.wet.mul(smoothstep(0.96, 0.995, normalWorldGeometry.y)).mul(0.5));
      return o;
    };
    const put = (m: Awaited<ReturnType<typeof loadVehicle>>, material: MeshStandardNodeMaterial, x: number, z: number, rot: number, near = false, y = this.h(x, z), tilt = 0, size = 1) => {
      const mesh = new Mesh(near ? m.parts[0].near : m.parts[0].far, material);
      mesh.position.set(x, y, z); mesh.rotation.set(tilt, rot, 0, 'YXZ'); mesh.scale.setScalar(size); mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(mesh);
      return mesh;
    };
    const green = mat(palm.source, 0xb9c79a), [px, pz] = inPlaza(0.83, 0.74), bronze = mat(ram.source, 0xd8b988), [a, b] = this.hiasan;
    for (const [x, z, r] of PALEM) put(palm, green, x, z, r, false, this.h(x, z), 0, 0.85 + (r % 1) * 0.3);
    put(play, mat(play.source), px, pz, 2.2, true);
    for (const s of [1, -1]) put(ram, bronze, a.x + Math.cos(a.yaw) * s * 0.78, a.z - Math.sin(a.yaw) * s * 0.78, a.yaw - s * Math.PI / 2, true, this.h(a.x, a.z) + 1.0, -0.12);
    put(fountain, mat(fountain.source), b.x, b.z, 0, true);
  }
  private hiasan: Ornament[] = [];
  create(at: Ornament[]): void {
    this.hiasan = at;
    this.mosque(); this.babancong(); this.pendopo(); this.plaza(); this.station(); this.mall();
    for (const [x, z] of PALEM) { this.physics.pole(x, z, 0.3, 4); this.solids.add(x, z, 0, 0.3, 0.3); }
    const [px, pz] = inPlaza(0.83, 0.74);
    this.wall(px, pz, 2.2, 1.5, 1.3, 2.4);
    // --- Ornamen Jl. Ahmad Yani: patung ketangkasan domba, air mancur, dan tulisan selamat datang.
    const [a, b, c] = at;
    this.build(a.x, a.z, a.yaw, (k) => { k.box(0, 0, 0, 3.6, 0.25, 1.7, 'dak', STONE); k.box(0, 0.25, 0, 3.1, 0.75, 1.25, 'dak', hex(0x6d6660)); k.text('DOMBA GARUT', 0, 0.48, 0.66, 0.24, 0.05, GOLD); });
    this.wall(a.x, a.z, a.yaw, 1.8, 0.85, 1.6);
    this.build(b.x, b.z, b.yaw, (k) => { k.lathe(0, 0, [[1.75, 0], [1.75, 0.45], [1.5, 0.45], [1.5, 0.2]], 20, 'keramik', STONE); k.text('GARUT', 0, 0.46, 1.62, 0.5, 0.12, hex(0xd8401f), 0.26); });
    this.wall(b.x, b.z, b.yaw, 1.75, 1.75, 1.2);
    this.build(c.x, c.z, c.yaw, (k, l) => { k.box(0, 0, 0, 5.6, 0.35, 0.7, 'dak', STONE); for (const s of [-2.5, 2.5]) k.box(s, 0.35, 0, 0.18, 2.2, 0.18, 'polos', GOLD); k.box(0, 0.75, -0.02, 5, 1.75, 0.1, 'polos', hex(0x23405e)); l.text('WELCOME TO GARUT', 0, 1.85, 0.08, 0.36, 0.05, hex(0xffe6a8)); l.text('SWISS VAN JAVA', 0, 1.1, 0.08, 0.42, 0.05, hex(0xfff6e0)); });
    this.wall(c.x, c.z, c.yaw, 2.8, 0.35, 2.4);
    this.bulbs.push({ x: c.x + Math.sin(c.yaw) * 1.6, y: this.h(c.x, c.z) + 2.8, z: c.z + Math.cos(c.yaw) * 1.6 }, { x: a.x + Math.sin(a.yaw) * 1.8, y: this.h(a.x, a.z) + 2.6, z: a.z + Math.cos(a.yaw) * 1.8 });
    this.shot('domba', 'Patung Domba Garut', 'Ornamen Jl. Ahmad Yani hasil penataan 2025: patung ketangkasan domba.', a.x, a.z, 1.6, 16);
  }

  private shot(id: string, name: string, note: string, x: number, z: number, up: number, range: number): void { this.shots.push({ id, name, note, x, z, y: this.h(x, z) + up, range }); }

  // --- Masjid Agung: hasil renovasi 1994-1998, kubah hijau-emas sesuai foto 2025.
  private mosque(): void {
    const x = -13.3, z = 0.5, rot = Math.atan2(0.91, 0.416);
    this.build(x, z, rot, (k, l) => {
      k.box(0, -0.6, -2, 51, 1.5, 45, 'keramik', STONE);
      for (let i = 0; i < 6; i++) k.box(0, -0.6, 20.5 + i * 0.4, 38, 1.35 - i * 0.15, 0.42, 'dak', hex(0xc9c6bd));
      // Aula
      k.box(0, 0.9, -3, 37, 6.4, 34, 'polos', WHITE);
      const bays = 9, w = 30 / bays;
      for (let i = 0; i <= bays; i++) { const c = -15 + i * w; k.box(c, 0.9, 16.6, 0.62, 5.6, 0.62, 'polos', GREY); k.lathe(c, 16.6, [[0.5, 0.9], [0.5, 1.2]], 8, 'dak', GREY, 0, true); }
      for (let i = 0; i < bays; i++) {
        const c = -15 + (i + 0.5) * w;
        k.box(c, 0.9, 14.05, w * 0.74, 2.7, 0.12, 'polos', DARK); // pintu
        k.box(c, 3.95, 14.05, w * 0.8, 1.7, 0.1, 'polos', hex(0x2c3a40));
        for (const s of [-1, 1]) k.beam([c + s * w * 0.42, 4.0, 14.25], [c, 5.65, 14.25], 0.16, hex(0xd9c24a));
        k.box(c, 3.7, 14.2, w * 0.86, 0.16, 0.2, 'polos', GREEN);
      }
      k.box(0, 6.5, 16.4, 34, 0.85, 1.4, 'polos', WHITE);
      k.box(0, 6.5, 17.2, 11.2, 0.95, 0.16, 'polos', GREEN);
      l.text('MASJID AGUNG GARUT', 0, 6.72, 17.34, 0.52, 0.06, hex(0xfff8e4));
      for (const s of [-1, 1]) for (let i = 0; i < 7; i++) { k.box(s * 18.6, 2, -17 + i * 4.6, 0.12, 2.9, 2, 'polos', hex(0x2c3a40)); k.box(s * 18.62, 5, -17 + i * 4.6, 0.2, 0.16, 2.5, 'polos', GREEN); }
      // Atap genteng marun, terpancung untuk kubah
      const e = rect(42, 41, 7.1, 0, -2.6), r = rect(21, 20, 13, 0, -3);
      k.roof(e, r, 'genteng', TILE);
      k.quad(r, 'dak', WHITE);
      k.quad([...rect(42, 41, 7.05, 0, -2.6)].reverse(), 'polos', WHITE, 0.8);
      k.box(0, 6.75, 17.95, 42, 0.36, 0.2, 'polos', WHITE); k.box(0, 6.75, -23.1, 42, 0.36, 0.2, 'polos', WHITE);
      for (const s of [-1, 1]) k.box(s * 21, 6.75, -2.6, 0.2, 0.36, 41, 'polos', WHITE);
      for (let i = 0; i < 28; i++) { const a = (i / 28) * 6.283; k.box(Math.sin(a) * 9.7, 13, -3 + Math.cos(a) * 9.7, 0.3, 1.1, 0.3, 'polos', WHITE, a); }
      k.lathe(0, -3, [[9.9, 14.05], [9.9, 14.3], [9.4, 14.3]], 28, 'polos', WHITE);
      // Kubah: anyaman hijau-kuning di atas krem, kelopak hijau di kakinya
      const R = 8.4, y0 = 13.6, shape: [number, number][] = [[0.98, 0], [1.02, 0.14], [1, 0.32], [0.93, 0.5], [0.8, 0.68], [0.62, 0.83], [0.42, 0.95], [0.22, 1.05], [0.08, 1.14], [0.03, 1.22]], prof: [number, number][] = [];
      for (let i = 0; i <= 22; i++) { const t = (i / 22) * (shape.length - 1), j = Math.min(Math.floor(t), shape.length - 2), f = t - j; prof.push([(shape[j][0] * (1 - f) + shape[j + 1][0] * f) * R, y0 + (shape[j][1] * (1 - f) + shape[j + 1][1] * f) * R]); }
      k.lathe(0, -3, prof, 96, 'polos', (u, v) => {
        const c = u * 12, f = c - Math.floor(c) - 0.5, tri = (q: number) => Math.abs(q - Math.floor(q) - 0.5);
        if (v < 0.34 && Math.abs(f) < 0.27 * (1 - (v / 0.34) ** 2)) return Math.abs(f) < 0.19 * (1 - (v / 0.29) ** 2) ? LEAF : LIME;
        return tri(c + v * 3.2) < 0.10 || tri(c - v * 3.2) < 0.10 || v > 0.9 ? LIME : CREAM;
      });
      k.lathe(0, -3, [[0.25, y0 + 10.2], [0.55, y0 + 10.7], [0.2, y0 + 11.2], [0.4, y0 + 11.6], [0.12, y0 + 12], [0.02, y0 + 13.4]], 10, 'polos', GOLD);
      // Empat menara
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const c = sx * 21.2, d = -2 + sz * 18.6;
        const tier = (y: number, h: number, w0: number) => { k.box(c, y, d, w0, h, w0, 'polos', WHITE); k.box(c, y + h, d, w0 + 1, 0.32, w0 + 1, 'polos', GREEN, 0, 1, false); };
        tier(0.9, 8.6, 8.4); tier(9.8, 8.2, 6); tier(18.3, 6.4, 5);
        for (let q = 0; q < 4; q++) {
          const a = (q * Math.PI) / 2, n = (y: number, o: number, u: number): V => [c + Math.sin(a) * o + Math.cos(a) * u, y, d + Math.cos(a) * o - Math.sin(a) * u];
          for (const u of [-2, 2]) { k.box(...n(2.4, 4.22, u), 2.1, 1.7, 0.1, 'polos', hex(0x2c3a40), a); k.box(...n(7.4, 4.22, u), 1.9, 0.7, 0.1, 'polos', DARK, a); for (const s of [-1, 1]) k.beam(n(2.5, 4.32, u + s * 0.95), n(4, 4.32, u), 0.13, hex(0xd9c24a)); }
          k.box(...n(10, 3.03, 0), 0.5, 7.9, 0.1, 'polos', GREY, a);
          k.quad([n(20.2, 2.54, 0), n(21.4, 2.54, 0.85), n(22.6, 2.54, 0), n(21.4, 2.54, -0.85)], 'polos', DARK);
          k.box(...n(24.95, 2.62, 0), 4.6, 0.9, 0.12, 'polos', hex(0xe0b93c), a);
          for (let i = -2; i <= 2; i++) k.box(...n(25.05, 2.7, i * 0.9), 0.42, 0.62, 0.08, 'polos', DARK, a);
        }
        k.box(c, 25, d, 5, 1, 5, 'polos', WHITE);
        k.box(c, 25.9, d, 5.4, 0.9, 5.4, 'polos', GREEN, 0, 1.14, false);
        // Pucuk rangka kawat
        const ribs = 10, pt = (i: number, t: number): V => { const a = (i / ribs) * 6.283, w2 = 1.25 * Math.sin(Math.min(0.30 + t * 0.86, 1.08) * Math.PI * 0.93) + 0.02; return [c + Math.sin(a) * w2, 26.8 + t * 7.4, d + Math.cos(a) * w2]; };
        for (let i = 0; i < ribs; i++) for (let j = 0; j < 7; j++) { k.beam(pt(i, j / 7), pt(i, (j + 1) / 7), 0.09, WHITE); if (j % 2) k.beam(pt(i, j / 7), pt(i + 1, j / 7), 0.07, WHITE); }
      }
      // Pagar putih di tepi alun-alun
      for (let i = 0; i <= 16; i++) { const c = -24 + i * 3; if (Math.abs(c) < 5) continue; k.box(c, -0.3, 23.6, 0.5, 1.7, 0.5, 'polos', WHITE); k.box(c, 1.4, 23.6, 0.7, 0.16, 0.7, 'polos', WHITE); k.box(c, 1.56, 23.6, 0.42, 0.24, 0.42, 'polos', WHITE, 0, 0.3); if (c < 24 && Math.abs(c + 1.5) > 5) for (const y of [0.35, 0.95]) k.box(c + 1.5, y, 23.6, 2.6, 0.1, 0.1, 'polos', WHITE); }
    });
    const f = (a: number, b: number) => ({ x: x + a * Math.cos(rot) + b * Math.sin(rot), z: z - a * Math.sin(rot) + b * Math.cos(rot) });
    for (const a of [-14, 0, 14]) { const p = f(a, 21); this.bulbs.push({ ...p, y: this.h(p.x, p.z) + 5.5 }); }
    this.shot('masjid', 'Masjid Agung Garut', 'Berdiri sejak 1813 di sisi barat alun-alun. Bentuk sekarang hasil renovasi 1994-1998: atap genteng, empat menara, dan satu kubah.', x, z, 14, 95);
  }

  // --- Ciplaz Garut: tapak asli, muka perkiraan.
  private mall(): void {
    const door = mallAt(0, 6), y = this.h(door.x, door.z) + 0.28;
    this.build(MALL.x, MALL.z, MALL.yaw, (k, l) => mallBody(k, l, (u, v) => { const p = mallAt(u, v); return this.h(p.x, p.z) - y; }), y);
    const body = mallAt(0, -10), lobby = mallAt(0, 2.2);
    this.wall(body.x, body.z, MALL.yaw, MALL.w / 2, 10.3, 16); this.wall(lobby.x, lobby.z, MALL.yaw, 18.4, 2.7, 16);
    for (const s of [-10.5, -3.6, 3.6, 10.5]) { const p = mallAt(s, 9.4); this.physics.pole(p.x, p.z, 0.25, 4); this.solids.add(p.x, p.z, MALL.yaw, 0.25, 0.25); }
    const step = mallAt(0, 7.4); this.solids.pad(step.x, step.z, MALL.yaw, 13, 3, y + 0.15);
    const t = mallAt(31, 15.5); this.wall(t.x, t.z, MALL.yaw, 1.4, 0.45, 8);
    this.shot('ciplaz', 'Ciplaz Garut', 'Dulu Mal Garut dan Ramayana Mall, berganti nama jadi Ciplaz setelah diperluas tahun 2024.', MALL.x, MALL.z + 2, 9, 95);
    for (const s of [-8, 8]) { const p = mallAt(s, 8); this.bulbs.push({ x: p.x, y: y + 3.6 - this.h(p.x, p.z), z: p.z, power: 1.2 }); }
  }

  // --- Babancong: segi delapan, kolong 2 m berelung lengkung, delapan pilar, atap genteng merah.
  private babancong(): void {
    const x = 54.57, z = 69.2, R = 3.25, deck = 2.05;
    this.build(x, z, 0, (k) => {
      const oct = Math.PI / 8;
      k.lathe(0, 0, [[4.3, 0.12], [4.3, 0.14]], 24, 'dak', STONE, 0, true);
      k.lathe(0, 0, [[R, 0], [R, deck - 0.15]], 8, 'polos', WHITE, oct);
      k.lathe(0, 0, [[R + 0.12, deck - 0.2], [R + 0.12, deck], [R, deck]], 8, 'polos', STONE, oct, false);
      k.lathe(0, 0, [[R, deck - 0.02], [R, deck]], 8, 'keramik', hex(0xd8d2c4), oct, true);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * 6.28319, s = Math.sin(a), c = Math.cos(a), ap = R * Math.cos(oct), side = R * Math.sin(oct) * 2, p = (u: number, y: number, o: number): V => [s * (ap + o) + c * u, y, c * (ap + o) - s * u];
        // Relung lengkung berteralis
        const w = side * 0.3, arch: V[] = [p(-w, 0.12, 0.012), p(w, 0.12, 0.012)];
        for (let q = 0; q <= 8; q++) { const t = (q / 8) * Math.PI; arch.push(p(Math.cos(t) * w, 0.95 + Math.sin(t) * w * 0.9, 0.012)); }
        k.quad(arch, 'polos', hex(0x2a2725));
        for (let q = -3; q <= 3; q++) { const u = (q / 3.6) * w; k.beam(p(u, 0.12, 0.05), p(u, 0.95 + Math.sqrt(Math.max(w * w - u * u, 0)) * 0.88, 0.05), 0.022, i % 2 ? hex(0x7c2f26) : hex(0x9a9da0)); }
        k.beam(p(-w, 0.75, 0.05), p(w, 0.75, 0.05), 0.03, hex(0x8a8d90));
        // Pagar dek, terbuka di belakang (sisi selatan) untuk tangga
        if (i !== 0) { k.box(...p(0, deck, -0.06), side * 0.98, 0.62, 0.12, 'polos', WHITE, a); k.box(...p(0, deck + 0.62, -0.06), side, 0.1, 0.24, 'polos', STONE, a); }
        const b = a + oct, bx = Math.sin(b) * (R - 0.16), bz = Math.cos(b) * (R - 0.16);
        k.lathe(bx, bz, [[0.26, deck], [0.26, deck + 0.2], [0.21, deck + 0.25], [0.185, deck + 2.9], [0.25, deck + 2.98], [0.25, deck + 3.12]], 12, 'polos', hex(0xb9b4ab));
      }
      const top = deck + 3.12, ring = (r: number, y: number): V[] => Array.from({ length: 8 }, (_, i): V => { const a = oct + (i / 8) * 6.28319; return [Math.sin(a) * r, y, Math.cos(a) * r]; });
      const e = ring(4.35, top + 0.1), i0 = ring(R - 0.35, top);
      for (let i = 0; i < 8; i++) { const j = (i + 1) % 8; k.quad([e[j], e[i], i0[i], i0[j]], 'polos', WHITE, 0.92); }
      k.quad([...i0].reverse(), 'polos', WHITE, 0.92);
      k.roof(ring(4.45, top + 0.12), ring(0.3, top + 1.75), 'genteng', RED_TILE);
      for (let i = 0; i < 8; i++) { // lisplang bergerigi dan bubungan
        const a = ring(4.42, top + 0.16)[i], b = ring(4.42, top + 0.16)[(i + 1) % 8], n = 22;
        for (let q = 0; q < n; q++) { const u = q / n, v = (q + 1) / n, m = (u + v) / 2, at = (t: number, y: number): V => [a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]; k.both([at(u, top - 0.14), at(m, top - 0.24), at(v, top - 0.14), at(v, top + 0.16), at(u, top + 0.16)], 'polos', WHITE); }
        k.beam([a[0], top + 0.2, a[2]], [ring(0.3, 0)[i][0], top + 1.8, ring(0.3, 0)[i][2]], 0.13, hex(0xa8432f));
      }
      k.lathe(0, 0, [[0.42, top + 1.65], [0.3, top + 1.95], [0.36, top + 2.05], [0.14, top + 2.3], [0.2, top + 2.42], [0.04, top + 2.6], [0.02, top + 3.1]], 10, 'polos', hex(0xb04a34));
      k.lathe(0, 0, [[0.5, top - 0.75], [0.12, top - 0.4], [0.02, top - 0.02]], 10, 'polos', GOLD);
      // Dua tangga melengkung di belakang, bertemu di bordes
      for (const s of [-1, 1]) {
        const n = 11, a0 = 0.17, a1 = 1.28;
        for (let i = 0; i < n; i++) { const a = s * (a0 + ((a1 - a0) * (i + 0.5)) / n), h = deck * (1 - i / n), r = 4.05; k.box(Math.sin(a) * r, 0, Math.cos(a) * r, 0.55, h, 1.45, 'keramik', hex(0xb9b2a6), a); }
        for (let i = 0; i < n; i++) { const q = (j: number, r: number, y: number): V => { const a = s * (a0 + ((a1 - a0) * j) / n); return [Math.sin(a) * r, y, Math.cos(a) * r]; }, h = (j: number) => deck * (1 - j / n); k.both([q(i, 4.85, 0), q(i + 1, 4.85, 0), q(i + 1, 4.85, h(i + 1) + 0.12), q(i, 4.85, h(i) + 0.12)], 'polos', WHITE); k.beam(q(i, 4.85, h(i) + 0.85), q(i + 1, 4.85, h(i + 1) + 0.85), 0.16, STONE); for (const t of [0.25, 0.75]) k.lathe(...((v: V): [number, number] => [v[0], v[2]])(q(i + t, 4.85, 0)), [[0.05, h(i + t) + 0.1], [0.09, h(i + t) + 0.45], [0.05, h(i + t) + 0.8]], 6, 'polos', WHITE); }
      }
      k.box(0, 0, 4.05, 1.4, deck, 1.45, 'keramik', hex(0xb9b2a6));
    });
    // Tabrakan: badan delapan sisi, dek, dan anak tangga yang bisa dinaiki
    const base = this.h(x, z);
    this.physics.pole(x, z, R * 0.95, deck);
    this.solids.add(x, z, 0, 3, 3);
    for (let i = 0; i < 4; i++) this.solids.pad(x, z, (i * Math.PI) / 4, R * 0.95, R * 0.4, base + deck); // segi delapan dari empat bilah
    for (const s of [-1, 1]) for (let i = 0; i < 11; i++) { const a = s * (0.17 + (1.11 * (i + 0.5)) / 11), h = deck * (1 - i / 11), sx = x + Math.sin(a) * 4.05, sz = z + Math.cos(a) * 4.05; this.physics.box(sx, sz, a, [0.3, h / 2, 0.72], base - this.h(sx, sz), true); this.solids.pad(sx, sz, a, 0.27, 0.72, base + h); }
    this.physics.box(x, z + 4.05, 0, [0.7, deck / 2, 0.72], base - this.h(x, z + 4.05), true);
    this.solids.pad(x, z + 4.05, 0, 0.7, 0.72, base + deck);
    for (let i = 1; i < 8; i++) { const a = (i / 8) * 6.28319; this.physics.box(x + Math.sin(a) * 2.95, z + Math.cos(a) * 2.95, a, [1.25, 0.4, 0.08], deck, true); }
    this.bulbs.push({ x, y: base + 4.6, z });
    this.shot('babancong', 'Babancong', 'Mimbar segi delapan di depan pendopo. Dulu tempat pejabat berpidato; Presiden Soekarno pernah berpidato di sini.', x, z, 3.4, 26);
  }

  // --- Pendopo: rumah dinas bupati di selatan alun-alun.
  private pendopo(): void {
    const x = 48.6, z = 141.5, rot = Math.PI - 0.04;
    this.build(x, z, rot, (k) => {
      k.box(0, -0.4, 0, 27, 0.85, 37, 'keramik', hex(0xb7a58e));
      k.box(0, 0.45, -6.5, 25, 4.2, 22, 'polos', WHITE);
      for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { k.box(s * 12.55, 1.2, -15 + i * 3.6, 0.1, 2.1, 1.5, 'polos', hex(0x4a5a52)); k.box(s * 12.56, 1.1, -15 + i * 3.6, 0.16, 0.1, 1.8, 'polos', GREY); }
      for (let i = -2; i <= 2; i++) k.box(i * 4.2, 0.45, 4.56, 2.2, 2.9, 0.12, 'kayu', hex(0x7a5236));
      for (const px of [-12, -7.2, -2.6, 2.6, 7.2, 12]) for (const pz of [17, 11]) k.lathe(px, pz, [[0.36, 0.45], [0.36, 0.8], [0.24, 0.9], [0.22, 4.2], [0.34, 4.35], [0.34, 4.6]], 12, 'polos', WHITE);
      k.box(0, 4.5, 11, 25.4, 0.35, 13.4, 'polos', WHITE, 0, 1, false);
      const e = rect(29.5, 39.5, 4.7, 0, 0), m = rect(17, 25, 6.4, 0, 1), r: V[] = [[-1.5, 10.8, 7], [1.5, 10.8, 7], [1.5, 10.8, -5], [-1.5, 10.8, -5]];
      k.roof(e, m, 'genteng', TILE); k.roof(m, r, 'genteng', TILE); k.quad(r, 'polos', TILE);
      k.quad([...e].reverse(), 'polos', WHITE, 0.85);
      // Muka depan berpelana dengan ujung silang (capit gunting)
      k.quad([[-5.4, 5, 21.5], [5.4, 5, 21.5], [0, 8.6, 21.5]], 'polos', hex(0xe9cfa6));
      k.quad([[5.9, 4.7, 22.2], [5.9, 4.7, 9], [0, 8.75, 9], [0, 8.75, 22.2]], 'genteng', TILE); k.quad([[-5.9, 4.7, 9], [-5.9, 4.7, 22.2], [0, 8.75, 22.2], [0, 8.75, 9]], 'genteng', TILE);
      for (const s of [-1, 1]) { k.beam([s * 5.9, 4.72, 22.2], [-s * 0.75, 9.3, 22.2], 0.26, WHITE); k.lathe(s * 4.6, 20.8, [[0.34, 0], [0.34, 0.5], [0.23, 0.6], [0.22, 4.4], [0.34, 4.6], [0.34, 5]], 12, 'polos', WHITE); }
      k.box(0, 4.75, 21.4, 11, 0.4, 0.4, 'polos', WHITE);
    });
    // Tembok rendah dan huruf PENDOPO, menghadap alun-alun
    this.build(54, 111, Math.PI, (k, l) => { k.box(0, -0.2, 0, 22, 1.15, 0.35, 'polos', WHITE); k.box(0, 0.95, 0, 22.2, 0.1, 0.5, 'polos', STONE); k.text('PENDOPO', 0, 1.15, 0, 1.35, 0.3, WHITE, 0.24); void l; });
    this.wall(54, 111, 0, 11, 0.25, 2.2);
    this.flag(38.5, 111.5);
    this.shot('pendopo', 'Pendopo Kabupaten', 'Rumah dinas Bupati Garut di selatan alun-alun, dibangun bersama ibu kota pada 1813.', 50, 121, 4, 48);
  }

  private flag(x: number, z: number, round = false): void {
    this.build(x, z, 0.3, (k) => {
      if (round) { for (const [r, y0, y1] of [[2.6, 0, 0.35], [1.7, 0.35, 0.8], [1.05, 0.8, 1.35]]) k.lathe(0, 0, [[r, y0], [r, y1]], 24, 'dak', hex(0x9d8c78), 0, true); } else k.box(0, 0, 0, 1.2, 0.5, 1.2, 'dak', STONE);
      k.lathe(0, 0, [[0.07, 0.4], [0.05, 9.5], [0.09, 9.6], [0.01, 9.75]], 8, 'polos', hex(0xdcdedf));
      const w = (t: number) => Math.sin(t * 5) * 0.14 * t;
      for (let i = 0; i < 6; i++) { const a = i / 6, b = (i + 1) / 6, p = (t: number, y: number): V => [0.06 + t * 1.8, y - t * t * 0.35, w(t)]; k.both([p(a, 8.7), p(b, 8.7), p(b, 9.3), p(a, 9.3)], 'polos', hex(0xc8202a)); k.both([p(a, 8.1), p(b, 8.1), p(b, 8.7), p(a, 8.7)], 'polos', WHITE); }
    });
    if (round) this.wall(x, z, 0, 1.8, 1.8, 1.4); else this.physics.pole(x, z, 0.6, 2);
  }

  // --- Alun-alun hasil revitalisasi 2022.
  private plaza(): void {
    const g = new Mesher(), k = new Kit(g, 0, 0, 0, 0), n = 48, a = 0.075, b = 0.925;
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const P = (u: number, v: number, up: number): V => { const [x, z] = inPlaza(a + (b - a) * u, a + (b - a) * v); return [x, this.h(x, z) + up, z]; };
    for (let j = 0; j < 12; j++) for (let i = 0; i < 12; i++) k.quad([P(i / 12, (j + 1) / 12, 0.02), P((i + 1) / 12, (j + 1) / 12, 0.02), P((i + 1) / 12, j / 12, 0.02), P(i / 12, j / 12, 0.02)], 'polos', hex(0x5f5d59)); // nat
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const band = i % 12 === 0 || j % 12 === 0, e = 0.014;
      k.quad([P((i + e) / n, (j + 1 - e) / n, 0.035), P((i + 1 - e) / n, (j + 1 - e) / n, 0.035), P((i + 1 - e) / n, (j + e) / n, 0.035), P((i + e) / n, (j + e) / n, 0.035)], 'polos', band ? hex(0x85827c) : hex(0xb5b1a8), 0.84 + rnd() * 0.16);
    }
    for (let i = 0; i < 90; i++) { // strip putih acak seperti di foto
      const u = 0.04 + rnd() * 0.9, v = 0.04 + rnd() * 0.9, l = 0.012 + rnd() * 0.03, w = 0.006, t = rnd() < 0.7;
      k.quad([P(u, v + (t ? w : l), 0.05), P(u + (t ? l : w), v + (t ? w : l), 0.05), P(u + (t ? l : w), v, 0.05), P(u, v, 0.05)], 'polos', hex(0xeeece5));
    }
    const paving = new Mesh(g.geometry(), this.city);
    paving.receiveShadow = true;
    this.group.add(paving);
    this.solids.plate = (x, z) => { const [q, r, , s] = PLAZA, ex = r[0] - q[0], ez = r[1] - q[1], fx = s[0] - q[0], fz = s[1] - q[1], d = ex * fz - ez * fx, u = ((x - q[0]) * fz - (z - q[1]) * fx) / d, v = (ex * (z - q[1]) - ez * (x - q[0])) / d; return u > a && u < b && v > a && v < b ? 0.035 : 0; };

    // Tribun terbuka menghadap masjid, dinding belakangnya memuat toilet dan perpustakaan
    const tx = 100, tz = 17, rot = -Math.PI / 2 + 0.08, rows = 7, wide = 36, y = this.h(tx, tz);
    this.build(tx, tz, rot, (t) => {
      for (let i = 0; i < rows; i++) { t.box(0, -0.2, 2.4 - i * 0.8, wide, 0.5 + i * 0.3, 0.8, 'polos', i % 2 ? hex(0xe9e6de) : hex(0xdcd8cf)); for (let q = 0; q < 6; q++) t.box((q - 2.5) * 6, 0.1 + i * 0.3, 2.805 - i * 0.8, 3.2 + ((q * 7 + i * 5) % 4) * 0.7, 0.11, 0.02, 'polos', hex([0xd2342a, 0xe9b32c, 0x2f6db5, 0x3f9a58][(q + i * 3) % 4])); }
      t.box(0, -0.2, -3.3, wide, 3.1, 0.4, 'polos', WHITE); t.box(0, 2.9, -3.3, wide + 0.4, 0.12, 0.7, 'polos', STEEL);
      t.box(0, 3.02, -3.42, 25, 1.9, 0.12, 'roster', WHITE); t.text('ALUN-ALUN GARUT', 0, 3.08, -3.1, 1.32, 0.34, LETTER, 0.3);
      for (let i = -3; i <= 3; i++) { t.box(i * 5, 0, -3.53, 1.1, 2.1, 0.06, 'kayu', hex(0x5c4636)); if (i < 3) t.box(i * 5 + 2.5, 1.2, -3.53, 2, 0.8, 0.06, 'polos', hex(0x39474e)); }
    });
    for (let i = 0; i < rows; i++) { const o = 2.4 - i * 0.8, h = 0.3 + i * 0.3, x = tx + Math.sin(rot) * o, z = tz + Math.cos(rot) * o; this.physics.box(x, z, rot, [wide / 2, h / 2, 0.4], y - this.h(x, z), true); this.solids.pad(x, z, rot, wide / 2, 0.4, y + h); }
    const bx = tx + Math.sin(rot) * -3.3, bz = tz + Math.cos(rot) * -3.3;
    this.physics.box(bx, bz, rot, [wide / 2, 1.5, 0.25]); this.solids.add(tx, tz, rot, wide / 2, 3.4);

    // Huruf ALUN-ALUN GARUT di depan kerawang, menghadap Jl. Ahmad Yani
    const [lx, lz] = inPlaza(0.5, 0.065), lr = Math.PI - 0.078;
    this.build(lx, lz, lr, (t) => {
      t.box(0, -0.2, 0, 24, 0.5, 1.8, 'dak', hex(0xd9d6cf));
      const nx = 34, ny = 4, c = 0.68, x0 = -(nx * c) / 2;
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { // bintang delapan
        const cx = x0 + (i + 0.5) * c, cy = 0.4 + (j + 0.5) * c, r = c * 0.5;
        for (const q of [0, Math.PI / 4]) for (let m = 0; m < 4; m++) { const p = (v: number): V => [cx + Math.cos(q + (v * Math.PI) / 2) * r * 1.02, cy + Math.sin(q + (v * Math.PI) / 2) * r * 1.02, -0.35], u = p(m), w = p(m + 1), d = norm(sub(w, u)), o: V = [-d[1] * 0.032, d[0] * 0.032, 0]; t.both([sub(u, o), sub(w, o), [w[0] + o[0], w[1] + o[1], w[2]], [u[0] + o[0], u[1] + o[1], u[2]]], 'polos', WHITE); }
      }
      for (const yy of [0.36, 0.4 + ny * c]) t.box(0, yy, -0.35, nx * c + 0.1, 0.08, 0.12, 'polos', WHITE);
      t.text('ALUN-ALUN GARUT', 0, 0.55, 0.25, 1.55, 0.42, LETTER, 0.3);
    });
    this.wall(lx, lz, lr, 12, 0.8, 2.6);

    // Gerbang: dua bingkai menyudut berisi anyaman sisik, tepinya bercahaya. Letak tepatnya perkiraan.
    const frame = (x: number, z: number, r: number, flip: number, size: number) => {
      this.build(x, z, r, (t, l) => {
        const o = ([[0, 0], [-1.9, 3.1], [1.9, 6.5], [1.75, 0.1]] as const).map(([u, v]): V => [u * flip * size, v * size, 0]), m: V = [0.45 * flip * size, 2.6 * size, 0], inner = o.map((p): V => [m[0] + (p[0] - m[0]) * 0.8, m[1] + (p[1] - m[1]) * 0.83, 0]);
        for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; for (const s of [1, -1]) { const q = [o[i], o[j], inner[j], inner[i]].map((p): V => [p[0], p[1], s * 0.26 * size]); t.quad(s * flip > 0 ? [...q].reverse() : q, 'polos', BLACK); } const e = (p: V, d: number): V => [p[0], p[1], d * 0.26 * size]; t.both([e(o[i], 1), e(o[j], 1), e(o[j], -1), e(o[i], -1)], 'polos', BLACK); t.both([e(inner[i], 1), e(inner[j], 1), e(inner[j], -1), e(inner[i], -1)], 'polos', BLACK); if (i !== 3) l.beam([inner[i][0], inner[i][1], 0.2 * size], [inner[j][0], inner[j][1], 0.2 * size], 0.09 * size, hex(0xffd37a)); }
        const inside = (px: number, py: number) => inner.every((p, i) => { const q = inner[(i + 1) % 4]; return ((q[0] - p[0]) * (py - p[1]) - (q[1] - p[1]) * (px - p[0])) * -flip > 0; }), c = 0.44 * size;
        for (let j = 0; j < 30; j++) for (let i = -12; i < 12; i++) { const cx = (i + (j % 2) / 2) * c, cy = j * c * 0.5; for (let q = 0; q < 3; q++) { const w = (v: number): V => { const an = Math.PI + (v / 3) * Math.PI; return [cx + Math.cos(an) * c * 0.5, cy - Math.sin(an) * c * 0.5, 0]; }, u = w(q), v = w(q + 1); if (inside(u[0], u[1]) && inside(v[0], v[1])) { const d = norm(sub(v, u)), e: V = [-d[1] * 0.016, d[0] * 0.016, 0]; t.both([sub(u, e), sub(v, e), [v[0] + e[0], v[1] + e[1], 0], [u[0] + e[0], u[1] + e[1], 0]], 'polos', hex(0xc9b98a)); } } }
        t.box(0.9 * flip * size, -0.2, 0, 2.6 * size, 0.35, 1.2 * size, 'dak', STONE);
      });
      this.wall(x + Math.cos(r) * 0.9 * flip * size, z - Math.sin(r) * 0.9 * flip * size, r, 1 * size, 0.35 * size, 3);
    };
    const [g1, g2] = [inPlaza(0.38, 0.92), inPlaza(0.48, 0.92)];
    frame(...g1, 0.05, 1, 1); frame(...g2, 0.05, -1, 1);
    for (const [u, v, r, s] of [[0.07, 0.09, 0.8, 1], [0.93, 0.09, -0.8, -1], [0.93, 0.92, -2.3, 1], [0.07, 0.92, 2.3, -1]]) frame(...inPlaza(u, v), r, s, 0.62);
    this.bulbs.push({ x: (g1[0] + g2[0]) / 2, y: this.h(...g1) + 3.4, z: g1[1] - 1 });

    // Empat tiang lampu sorot bercincin
    for (const [u, v] of [[0.12, 0.2], [0.88, 0.16], [0.12, 0.82], [0.8, 0.9]]) {
      const [x, z] = inPlaza(u, v);
      this.build(x, z, 0, (t, l) => { t.box(0, 0, 0, 0.7, 0.4, 0.7, 'dak', STONE); t.lathe(0, 0, [[0.14, 0.4], [0.08, 11.6]], 10, 'polos', hex(0xd4d7d8)); t.lathe(0, 0, [[0.95, 11.5], [1.05, 11.5], [1.05, 11.65], [0.95, 11.65], [0.95, 11.5]], 18, 'polos', GREY); for (let i = 0; i < 6; i++) { const q = (i / 6) * 6.283; t.beam([0, 11.55, 0], [Math.sin(q), 11.55, Math.cos(q)], 0.05, GREY); l.box(Math.sin(q) * 1.15, 11.3, Math.cos(q) * 1.15, 0.42, 0.26, 0.22, 'polos', hex(0xfff4dc), q); } });
      this.physics.pole(x, z, 0.22, 5); this.solids.add(x, z, 0, 0.35, 0.35);
      this.bulbs.push({ x: x + (0.5 - u) * 12, y: this.h(x, z) + 6.5, z: z + (0.5 - v) * 12 });
    }
    // Bak tanaman putih
    for (const [u, v] of [[0.3, 0.12], [0.42, 0.13], [0.58, 0.13], [0.7, 0.12], [0.25, 0.86], [0.62, 0.86], [0.13, 0.5], [0.13, 0.34]]) {
      const [x, z] = inPlaza(u, v);
      this.build(x, z, 0.08, (t) => { t.box(0, 0, 0, 2.6, 0.5, 1.7, 'polos', WHITE); t.quad([[-1.15, 0.52, 0.7], [1.15, 0.52, 0.7], [1.15, 0.52, -0.7], [-1.15, 0.52, -0.7]], 'rumput', WHITE); });
      this.wall(x, z, 0.08, 1.3, 0.85, 0.5);
    }
    this.shot('alun', 'Alun-alun Garut', 'Wajah baru sejak Januari 2022: tribun, amfiteater, gerbang, dan tugu di empat sudut.', lx, lz, 1.5, 34);
    this.shot('gerbang', 'Gerbang Alun-alun', 'Bingkai menyudut berisi anyaman sisik yang menyala saat malam.', (g1[0] + g2[0]) / 2, g1[1], 3, 26);
  }

  // --- Stasiun Garut: gedung baru di samping stasiun lama, dibuka lagi Maret 2022.
  private station(): void {
    const x = 287.3, z = -287.4, rot = 0.012;
    this.build(x, z, rot, (k) => {
      const band = hex(0x7c858c), glass = hex(0x4c565d);
      k.box(0, -0.3, 0, 88, 0.6, 13.4, 'keramik', STONE);
      k.box(0, 0.3, -0.4, 87, 8, 11.6, 'polos', WHITE); k.box(0, 8.3, -0.4, 88, 0.6, 12.6, 'polos', band, 0, 1, false); k.box(0, 4.3, 5.5, 87, 0.3, 0.4, 'polos', band);
      for (let i = 0; i < 9; i++) for (const s of [-1, 1]) { const c = s * (13.5 + i * 3.6); if (Math.abs(c) > 42) continue; k.box(c, 5, 5.42, 2.7, 2.5, 0.1, 'polos', glass); for (const m of [-0.9, 0, 0.9]) k.box(c + m, 5, 5.5, 0.07, 2.5, 0.06, 'polos', WHITE); k.box(c, 6.2, 5.5, 2.7, 0.07, 0.06, 'polos', WHITE); k.box(c, 0.5, 5.42, 2.5, 3, 0.1, 'polos', i % 2 ? glass : DARK); k.box(c + 1.8, 0.3, 5.6, 0.4, 8, 0.3, 'polos', GREY); }
      // Badan tengah bertingkat dengan puncak lengkung
      k.box(0, 0.3, 0.6, 21, 9.5, 12.8, 'polos', hex(0xf0f0ee)); k.box(0, 8.5, 0.7, 21.8, 0.75, 13.2, 'polos', band, 0, 1, false);
      k.box(0, 9.8, 0.6, 20, 3, 12.4, 'polos', hex(0xf0f0ee)); k.box(0, 12.5, 0.7, 21, 0.75, 13, 'polos', band, 0, 1, false);
      const n = 18, arc = (i: number, zz: number, r = 8.4, h = 3.6): V => { const a = Math.PI * (i / n); return [Math.cos(a) * r, 13.2 + Math.sin(a) * h, zz]; };
      const front: V[] = [], back: V[] = []; for (let i = 0; i <= n; i++) { front.push(arc(i, 6.6)); back.push(arc(i, -5.6)); }
      k.quad(front, 'polos', WHITE); k.quad([...back].reverse(), 'polos', WHITE);
      for (let i = 0; i < n; i++) k.quad([front[i], back[i], back[i + 1], front[i + 1]], 'polos', hex(0xdfe2e3));
      k.box(0, 9.9, 6.92, 6.6, 6, 0.12, 'polos', glass); for (const m of [-3.3, -1.65, 0, 1.65, 3.3]) k.box(m, 9.9, 7.02, 0.12, 6, 0.1, 'polos', WHITE); for (const yy of [11.4, 12.9, 14.4]) k.box(0, yy, 7.02, 6.6, 0.12, 0.1, 'polos', WHITE);
      k.box(0, 0.3, 7.05, 9, 3.9, 0.12, 'polos', DARK); for (const s of [-1, 1]) k.box(s * 7.4, 0.3, 7.1, 5.4, 4.2, 0.3, 'polos', hex(0xe6e6e4));
      // Kanopi abu-abu
      k.box(0, 4.7, 9.4, 27, 0.75, 5.6, 'polos', band, 0, 1, false); k.box(0, 4.45, 9.2, 25, 0.25, 5, 'polos', STEEL, 0, 1, false);
      for (const s of [-11.5, 11.5]) k.box(s, 0, 11.6, 0.4, 4.6, 0.4, 'polos', GREY);
      k.text('STASIUN GARUT', 0, 5.5, 11.6, 1.05, 0.2, hex(0x5a6168), 0.24);
      for (let i = 0; i < 4; i++) k.box(0, -0.1, 7.6 + i * 0.42, 21, 0.4 - i * 0.1, 0.44, 'dak', hex(0xc3b7a4));
    });
    for (const s of [-11.5, 11.5]) this.physics.pole(x + s, z + 11.6, 0.3, 4);
    this.flag(x, z + 19, true);
    this.bulbs.push({ x, y: this.h(x, z) + 4, z: z + 11 });
    this.shot('stasiun', 'Stasiun Garut', 'Dibuka lagi 24 Maret 2022 setelah hampir 40 tahun mati. Gedung baru berdampingan dengan stasiun lama.', x, z + 7, 7, 60);
  }

  /** Jarak ke kamera menentukan mana yang perlu bayangan. */
  update(p: Vector3): void {
    for (const m of this.group.children) {
      if (!(m instanceof Mesh)) continue;
      if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
      const { center, radius } = m.geometry.boundingSphere!, d = Math.hypot(m.position.x + center.x - p.x, m.position.z + center.z - p.z);
      m.castShadow = d < radius + 34;
      m.visible = d < (radius < 16 ? 90 + radius * 9 : 900); // benda kecil tidak digambar dari jauh
    }
  }
}
