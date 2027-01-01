import { sekilas, sekitar } from '../../shared/petak.ts';
import { CanvasTexture, Color, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry, SRGBColorSpace, type Scene } from 'three/webgpu';
import { attribute } from 'three/tsl';
import type { MapData } from '../../shared/map-types.ts';
import { env } from '../core/env.ts';
import type { Physics } from '../core/physics.ts';
import { Mesher, cityMaterial } from './buildings.ts';
import type { CityTextures } from './citytex.ts';
import { Kit, type V } from './landmarks.ts';
import type { Luar } from './luar.ts';
import type { Solids } from './solids.ts';
import type { Bulb } from './landmarks.ts';

const hex = (h: number) => new Color(h), WHITE = hex(0xf2efe6), WOOD = hex(0x8a5f3c), STEEL = hex(0x8f959a);

export interface Titik { x: number; z: number; yaw: number }
export interface Sentra { pamidangan: Titik; kandang: Titik; kawah: Titik; jaket: Titik; cukur: Titik; bengkel: Titik; ronda: Titik; modif: Titik; apotek: Titik[] }
/** Jari-jari gelanggang domba. */
export const RING = 6.2;

/**
 * Tempat singgah di jalan raya Garut-Kadungora: gapura kecamatan, alun-alun, pasar, pom bensin, dan saung Leuweung Tiis.
 * Letaknya dari OSM; bentuk, warna, dan tulisannya PERKIRAAN. Pom bensin sengaja tanpa merek.
 */
export class Singgah {
  readonly bulbs: Bulb[] = [];
  readonly seats: { x: number; z: number; y: number; yaw: number }[] = [];
  /** Lapak pasar, untuk penjual dan pembeli. */
  readonly stalls: { x: number; z: number; yaw: number }[] = [];
  private readonly items: { x: number; z: number; group: Group }[] = [];
  private readonly city: MeshStandardNodeMaterial;
  private readonly glow: MeshStandardNodeMaterial;
  private readonly scene: Scene;
  private readonly physics: Physics;
  private readonly solids: Solids;
  private readonly h: (x: number, z: number) => number;

  constructor(scene: Scene, map: MapData, tex: CityTextures, physics: Physics, solids: Solids, luar: Luar, height: (x: number, z: number) => number, free: (x: number, z: number, r: number) => boolean) {
    this.scene = scene; this.physics = physics; this.solids = solids; this.h = height; this.city = cityMaterial(tex);
    this.glow = new MeshStandardNodeMaterial({ roughness: 0.4 });
    const paint = attribute<'vec3'>('paint', 'vec3');
    this.glow.colorNode = paint; this.glow.emissiveNode = paint.mul(env.night.mul(2.6).add(0.1));
    const r = map.luar?.route ?? [], place = (id: string) => map.places.find((p) => p.id === id);
    const on = (z: number) => { let k = 2; for (let i = 2; i < r.length - 2; i += 2) if (Math.abs(r[i + 1] - z) < Math.abs(r[k + 1] - z)) k = i; return { x: r[k], z: r[k + 1], yaw: Math.atan2(r[k + 2] - r[k - 2], r[k + 3] - r[k - 1]) }; };
    for (const [z, name, sub, tone] of [[-2380, 'TAROGONG KALER', 'WILUJENG SUMPING', 0x1f6a4a], [-9430, 'LEUWEUNG TIIS', 'ATI ATI DI JALAN', 0x2f5a2a], [-11180, 'LELES', 'WILUJENG SUMPING', 0x8a2a22], [-13820, 'KADUNGORA', 'WILUJENG SUMPING', 0x24508a]] as const) this.gate(on(z), name, sub, tone);
    for (const [id, text] of [['tarogong', 'ALUN ALUN TAROGONG'], ['leles', 'ALUN ALUN LELES']] as const) { const p = place(id); if (p) this.square(p.x, p.z, luar, text); }
    for (const id of ['pasarleles', 'kadungora']) { const p = place(id); if (p) this.market(p.x, p.z, on(p.z), id === 'kadungora' ? 'PASAR KADUNGORA' : 'PASAR LELES', free); }
    for (const [x, z] of map.luar?.fuel ?? []) this.fuel(x, z, on(z), free);
    this.rest(on(-9780), free); this.rest(on(-10560), free);
  }

  /** Pasar Ciawitali, Terminal Guntur, dan papan nama tempat umum; `axis` = sumbu jalan terdekat. */
  town(map: MapData, axis: (x: number, z: number, wide?: number) => { x: number; z: number; yaw: number; w: number } | null, free: (x: number, z: number, r: number) => boolean): void {
    const place = (id: string) => map.places.find((p) => p.id === id), ciawitali = place('ciawitali'), terminal = place('terminal');
    if (ciawitali) { const a = axis(ciawitali.x, ciawitali.z); if (a) this.market(ciawitali.x, ciawitali.z, a, 'PASAR CIAWITALI', free); }
    if (terminal) this.terminal(terminal.x, terminal.z, axis(terminal.x, terminal.z)?.yaw ?? 0, free);
    for (const [id, tone] of [['uniga', 0x24508a], ['itg', 0x1f6a4a], ['sman1', 0x24508a], ['kerkop', 0x8a2a22], ['jayaraga', 0x8a2a22], ['nurhayati', 0x1f6a4a], ['asia', 0xc8202c], ['plaza', 0x24508a], ['citimall', 0xc8202c], ['vihara', 0xa3281f]] as const) {
      const p = place(id), a = p && axis(p.x, p.z);
      if (p && a) this.board(p, a, p.name.toUpperCase(), tone, free);
    }
  }
  /** Tempat permainan cerita: pamidangan dan kandang domba, kawah dodol, dan lapak jaket kulit. Letaknya karangan permainan. */
  crafts(o: Sentra): void {
    const BAMBU = hex(0xc4a35a), TUA = hex(0x8c6f3a), TANAH = hex(0xb08a5e), { pamidangan: a, kandang: b, kawah: c, jaket: e, bengkel: f, ronda: g0 } = o;
    // Gelanggang: tanah padat dan pagar bambu, terbuka di sisi kandang.
    this.build(a.x, a.z, a.yaw, (k) => {
      const y0 = (u: number, v: number) => { const p = this.at(a, u, v); return this.h(p.x, p.z) - this.h(a.x, a.z) + 0.035; }, P = (r: number, t: number): V => { const u = Math.sin(t) * r, v = Math.cos(t) * r; return [u, y0(u, v), v]; }, n = 20;
      for (let i = 0; i < n; i++) for (const [r0, r1] of [[0.01, 2.2], [2.2, 4.4], [4.4, RING + 0.5]]) { const t = (i / n) * 6.28319, w = ((i + 1) / n) * 6.28319; k.quad([P(r0, t), P(r1, t), P(r1, w), P(r0, w)], 'tanah', TANAH); }
      for (let i = 1; i < n; i++) { const t = (i / n) * 6.28319, p = P(RING, t), q = P(RING, ((i + 1) / n) * 6.28319); k.beam([p[0], p[1] - 0.3, p[2]], [p[0], p[1] + 1.12, p[2]], 0.055, TUA); if (i < n - 1) for (const h of [0.42, 0.78, 1.06]) k.beam([p[0], p[1] + h, p[2]], [q[0], q[1] + h, q[2]], 0.035, BAMBU); }
      for (const s of [-1, 1]) k.beam([s * 3.3, -0.3, -RING - 0.9], [s * 3.3, 4.1, -RING - 0.9], 0.07, TUA);
      for (const [s, z] of [[-1, 0], [1, 0]]) { k.box(s * (RING + 1.6), 0.36 + y0(s * (RING + 1.6), z), z, 0.42, 0.07, 5, 'kayu', WOOD); for (const v of [-2, 0, 2]) k.box(s * (RING + 1.6), y0(s * (RING + 1.6), v) - 0.1, v, 0.3, 0.46, 0.1, 'kayu', WOOD); }
    }, undefined, this.poster('PAMIDANGAN DOMBA GARUT', 0x8a1f1a, 6.6, 0.95, 3.45).map((m) => { m.position.z += -RING - 0.9; return m; }));
    for (let i = 1; i < 19; i++) { const t = ((i + 0.5) / 20) * 6.28319, p = this.at(a, Math.sin(t) * RING, Math.cos(t) * RING); this.wall(p.x, p.z, a.yaw + t, 1.08, 0.08, 1.2); }
    for (const s of [-1, 1]) { const p = this.at(a, s * (RING + 1.6), 0); this.solids.add(p.x, p.z, a.yaw, 0.22, 2.5); for (const v of [-1.6, -0.5, 0.6, 1.7]) { const q = this.at(a, s * (RING + 1.6), v); this.seats.push({ x: q.x, z: q.z, y: this.h(q.x, q.z) + 0.44, yaw: a.yaw - (s * Math.PI) / 2 }); } }
    // Kandang panggung beratap genting, pagar depan terbuka sebagian.
    this.build(b.x, b.z, b.yaw, (k) => {
      k.box(0, 0.28, -1, 4.2, 0.1, 2.4, 'kayu', WOOD);
      for (const u of [-2, 0, 2]) for (const v of [-2.1, 0.1]) k.beam([u, -0.4, v], [u, v < 0 ? 2.05 : 2.5, v], 0.06, TUA);
      k.both([[-2.5, 1.98, -2.6], [2.5, 1.98, -2.6], [2.5, 2.68, 0.7], [-2.5, 2.68, 0.7]], 'genteng', hex(0xa0523a));
      for (const h of [0.6, 0.95, 1.3]) { k.beam([-2, h, -2.1], [2, h, -2.1], 0.04, BAMBU); for (const u of [-2, 2]) k.beam([u, h, -2.1], [u, h, 0.1], 0.04, BAMBU); k.beam([-2, h, 0.1], [0, h, 0.1], 0.04, BAMBU); }
      k.box(1.2, 0.36, -1.75, 1.3, 0.28, 0.4, 'kayu', WOOD); k.box(1.2, 0.6, -1.75, 1.2, 0.12, 0.34, 'polos', hex(0x6f9a3a));
    });
    { const p = this.at(b, 0, -1); this.wall(p.x, p.z, b.yaw, 2.1, 1.2, 2.4); }
    // Tungku tanah dan kawah besar tempat mengaduk dodol.
    this.build(c.x, c.z, c.yaw, (k) => {
      k.lathe(0, 0, [[0.56, -0.2], [0.55, 0.2], [0.5, 0.42]], 18, 'polos', hex(0x9a5a3c)); k.lathe(0, 0, [[0.3, 0.3], [0.48, 0.42], [0.58, 0.62], [0.6, 0.7], [0.565, 0.7], [0.545, 0.62], [0.5, 0.53]], 24, 'polos', hex(0x4a4540)); k.lathe(0, 0, [[0.535, 0.585], [0.001, 0.6]], 24, 'polos', hex(0x4a2411));
      for (const s of [-1, 1]) k.box(s * 0.63, 0.63, 0, 0.1, 0.03, 0.2, 'polos', hex(0x3a3632));
      for (let i = 0; i < 5; i++) k.box(-0.8 + (i % 2) * 0.06, i * 0.075 - 0.02, -0.42 + (i % 3) * 0.05, 0.11, 0.075, 0.62, 'kayu', hex(0x7a5636), 0.2 * (i % 3));
    });
    this.wall(c.x, c.z, c.yaw, 0.5, 0.5, 0.7);
    this.garage(f); this.ronda(g0); this.modif(o.modif); for (const q of o.apotek) this.apotek(q);
    // Lapak jaket: gantungan jaket cokelat dan hitam, meja kulit.
    this.build(e.x, e.z, e.yaw, (k) => {
      for (const u of [-1.5, 1.5]) k.beam([u, -0.3, -0.6], [u, 2.3, -0.6], 0.04, STEEL);
      k.beam([-1.5, 1.72, -0.6], [1.5, 1.72, -0.6], 0.025, STEEL);
      [0x3a2114, 0x15130f, 0x5a3218, 0x241a14, 0x6e3f1f, 0x1a1613, 0x462a1a].forEach((t, i) => { const u = -1.2 + i * 0.4; k.box(u, 1.0, -0.6, 0.13, 0.64, 0.46, 'polos', hex(t), 0.18, 1.02); for (const s of [-1, 1]) k.box(u, 1.02, -0.6 + s * 0.28, 0.1, 0.56, 0.12, 'polos', hex(t), 0.1, 1.05); });
      k.box(0, 0.68, 0.35, 2.4, 0.06, 0.7, 'kayu', WOOD); for (const u of [-1.1, 1.1]) for (const v of [0.1, 0.6]) k.box(u, -0.2, v, 0.07, 0.9, 0.07, 'kayu', WOOD);
      [[-0.75, 0x7a4a26], [-0.1, 0x2a2018], [0.6, 0x9a6a3c]].forEach(([u, t]) => k.box(u, 0.74, 0.35, 0.56, 0.05, 0.5, 'polos', hex(t), u * 0.2));
    }, undefined, this.poster('JAKET KULIT DOMBA', 0x4a2a16, 3, 0.42, 2.06).map((m) => { m.position.z -= 0.6; return m; }));
    { const p = this.at(e, 0, 0.35); this.wall(p.x, p.z, e.yaw, 1.2, 0.35, 0.78); const q = this.at(e, 0, -0.6); this.wall(q.x, q.z, e.yaw, 1.55, 0.3, 1.8); }
  }
  /** Pos ronda: balai kecil beratap genting dengan kentongan bambu di sampingnya. */
  private ronda(o: Titik): void {
    const TUA = hex(0x7a5636), HIJAU = hex(0x2f6b46);
    this.build(o.x, o.z, o.yaw, (k) => {
      k.box(0, -0.3, -1, 2.5, 0.72, 1.9, 'dak', hex(0xc9c2b4)); k.box(0, 0.42, -1, 2.4, 0.06, 1.8, 'kayu', WOOD);
      k.box(0, 0.48, -1.88, 2.5, 1.0, 0.08, 'polos', HIJAU); for (const u of [-1.22, 1.22]) k.box(u, 0.48, -1.35, 0.07, 0.7, 1.0, 'polos', HIJAU);
      for (const u of [-1.18, 1.18]) for (const v of [-1.86, -0.12]) k.beam([u, 0, v], [u, 2.5, v], 0.05, TUA);
      k.both([[-1.6, 2.35, 0.3], [1.6, 2.35, 0.3], [1.6, 2.95, -1], [-1.6, 2.95, -1]], 'genteng', hex(0xa0523a)); k.both([[-1.6, 2.95, -1], [1.6, 2.95, -1], [1.6, 2.35, -2.3], [-1.6, 2.35, -2.3]], 'genteng', hex(0xa0523a));
      k.beam([1.18, 2.1, -0.12], [1.18, 2.1, 0.5], 0.03, TUA); k.box(1.18, 1.25, 0.46, 0.15, 0.72, 0.15, 'kayu', hex(0xb98d4e)); k.box(1.18, 1.38, 0.545, 0.03, 0.46, 0.02, 'polos', hex(0x2a1c10));
    }, undefined, this.poster('POS RONDA', 0x2f6b46, 1.7, 0.34, 2.24).map((m) => { m.position.z += 0.18; return m; }));
    const p = this.at(o, 0, -1); this.wall(p.x, p.z, o.yaw, 1.25, 0.95, 2.4); const l = this.at(o, 0, -0.6); this.bulbs.push({ x: l.x, y: this.h(l.x, l.z) + 2.2, z: l.z });
    this.seats.push({ ...this.at(o, 0.4, -0.35), y: this.h(p.x, p.z) + 0.48, yaw: o.yaw });
  }
  /** Bengkel modifikasi di kota: kendaraan masuk ke dalam, disorot lampu panjang. */
  private modif(f: Titik): void {
    const TEMBOK = hex(0x39424a), LIS = hex(0xd8432f), HITAM = hex(0x16181b);
    this.build(f.x, f.z, f.yaw, (k, l) => {
      this.lantai(k, f, -3.2, 3.2, -5.4, 0.9, 1.05, [hex(0xa9a69f), hex(0x55585c)]);
      k.box(0, -0.8, -5.4, 6.5, 4.1, 0.14, 'polos', TEMBOK); for (const u of [-3.2, 3.2]) k.box(u, -0.8, -2.6, 0.14, 4.1, 5.6, 'polos', TEMBOK);
      k.box(0, 1.15, -5.32, 6.3, 0.16, 0.02, 'polos', LIS); for (const u of [-3.12, 3.12]) k.box(u, 1.15, -2.6, 0.02, 0.16, 5.5, 'polos', LIS);
      k.both([[-3.5, 3.2, 0.9], [3.5, 3.2, 0.9], [3.5, 3.62, -5.6], [-3.5, 3.62, -5.6]], 'polos', hex(0x9aa3a6)); k.box(0, 2.75, 0.28, 6.56, 0.5, 0.1, 'polos', HITAM);
      // Rak velg, papan kunci, lemari alat, dan kompresor
      for (const [u, t] of [[-2.3, 0xd09a30], [-1.55, 0xb81f18], [-0.8, 0xe8e6e0], [1.0, 0x1b63d0], [1.75, 0x0e0f11], [2.5, 0xa8603a]] as const) for (const y of [1.75, 2.45]) { k.box(u, y, -5.28, 0.56, 0.56, 0.1, 'polos', hex(0x0f1011), 0, 0.72); k.box(u, y + 0.1, -5.22, 0.36, 0.36, 0.04, 'polos', hex(t), 0, 0.6); }
      k.box(-2.5, 0.03, -5.05, 1.2, 0.95, 0.5, 'polos', LIS); for (const y of [0.25, 0.5, 0.75]) k.box(-2.5, y, -4.79, 1.1, 0.02, 0.02, 'polos', HITAM); k.box(1.6, 0.03, -5.0, 2.4, 0.86, 0.6, 'kayu', WOOD);
      for (const [u, t] of [[0.8, 0xc8202c], [1.15, 0x24508a], [1.5, 0xd6a63a], [1.85, 0x2f7a46], [2.3, 0xe8e6e0]] as const) k.box(u, 0.89, -5.05, 0.17, 0.22, 0.17, 'polos', hex(t));
      for (let i = 0; i < 4; i++) k.lathe(-2.75, -3.7, [[0.17, 0.05 + i * 0.16], [0.3, 0.05 + i * 0.16], [0.32, 0.13 + i * 0.16], [0.3, 0.2 + i * 0.16], [0.17, 0.2 + i * 0.16]], 16, 'polos', HITAM);
      for (const u of [-1.9, 0, 1.9]) for (const v of [-1.4, -3.8]) l.box(u, 3.12, v, 1.25, 0.05, 0.09, 'polos', hex(0xf4f7ff));
    }, undefined, this.poster('BENGKEL MODIF KANG DADANG', 0x17191c, 5.9, 0.72, 3.02).map((m) => { m.position.z += 0.36; return m; }));
    const p = this.at(f, 0, -5.4); this.wall(p.x, p.z, f.yaw, 3.25, 0.12, 3.3); for (const s of [-1, 1]) { const q = this.at(f, s * 3.2, -2.6); this.wall(q.x, q.z, f.yaw, 0.1, 2.8, 3.3); }
    for (const v of [-1, -3.6]) { const l = this.at(f, 0, v); this.bulbs.push({ x: l.x, y: this.h(l.x, l.z) + 2.9, z: l.z, power: 0.16 }); }
  }
  /** Lantai ubin yang mengikuti tanahnya, dua warna berselang. */
  private lantai(k: Kit, o: Titik, u0: number, u1: number, v0: number, v1: number, s: number, tone: [Color, Color], bahan: 'polos' | 'keramik' = 'polos'): void {
    const y = (u: number, v: number) => { const p = this.at(o, u, v); return this.h(p.x, p.z) - this.h(o.x, o.z) + 0.04; }, n = Math.round((u1 - u0) / s), m = Math.round((v1 - v0) / s), P = (i: number, j: number): V => { const u = u0 + ((u1 - u0) * i) / n, v = v0 + ((v1 - v0) * j) / m; return [u, y(u, v), v]; };
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) k.quad([P(i, j + 1), P(i + 1, j + 1), P(i + 1, j), P(i, j)], bahan, tone[(i + j) % 2]);
  }
  /** Apotek Cageur: muka terbuka, etalase kaca, dan rak obat penuh. Nama dan bentuknya karangan. */
  private apotek(f: Titik): void {
    const HIJAU = hex(0x1f8a5b), KOTAK = [0xe8e6e0, 0x2f7ac2, 0xd8432f, 0xf2c14e, 0x3aa67a, 0xb06ac2, 0xf08a3c];
    this.build(f.x, f.z, f.yaw, (k, l) => {
      this.lantai(k, f, -2.2, 2.2, -3.1, 0.3, 0.85, [hex(0xe9eceb), hex(0xd3dcd8)], 'keramik');
      k.box(0, -0.8, -3.1, 4.4, 3.7, 0.12, 'polos', hex(0xf3f5f2)); for (const u of [-2.16, 2.16]) { k.box(u, -0.8, -1.6, 0.12, 3.7, 3, 'polos', hex(0xf3f5f2)); k.box(u, -0.8, 0.02, 0.2, 3.7, 0.24, 'polos', HIJAU); }
      k.box(0, 2.86, -1.5, 4.9, 0.14, 3.7, 'dak', hex(0xd9d7d0)); k.box(0, 2.3, 0.16, 4.5, 0.62, 0.12, 'polos', HIJAU);
      for (let y = 0; y < 5; y++) { k.box(0, 0.62 + y * 0.42, -2.88, 4.1, 0.03, 0.34, 'polos', WHITE); for (let i = 0; i < 17; i++) { const s = Math.abs(Math.sin(i * 12.9 + y * 78.2) * 43758.5) % 1; k.box(-1.93 + i * 0.24, 0.65 + y * 0.42, -2.86, 0.1 + s * 0.11, 0.14 + s * 0.18, 0.16, 'polos', hex(KOTAK[Math.floor(s * 97) % KOTAK.length])); } }
      k.box(0, 0.04, -0.72, 3.3, 0.86, 0.52, 'polos', hex(0xdfe8e4)); k.box(0, 0.16, -0.455, 3.1, 0.6, 0.02, 'polos', HIJAU); k.box(0, 0.9, -0.72, 3.4, 0.05, 0.58, 'polos', WHITE);
      for (const u of [-1.3, -0.95, 1.1, 1.4]) k.box(u, 0.95, -0.78, 0.2, 0.16, 0.16, 'polos', hex(KOTAK[Math.abs(Math.round(u * 10)) % KOTAK.length]), 0.3);
      // Palang hijau menyala di kedua sisi, terbaca dari jauh
      for (const r of [0, Math.PI]) { const q = this.turn(l, 2.62, 0.5, r); q.box(0, 2.05, 0.07, 0.22, 0.66, 0.05, 'polos', hex(0x34d98a)); q.box(0, 2.27, 0.075, 0.66, 0.22, 0.05, 'polos', hex(0x34d98a)); } k.box(2.62, 1.93, 0.5, 0.8, 0.9, 0.12, 'polos', WHITE); k.box(2.3, 2.3, 0.3, 0.08, 0.08, 0.4, 'polos', STEEL);
      l.box(0, 2.78, -1.2, 2.6, 0.05, 0.12, 'polos', hex(0xf6faff));
    }, undefined, this.poster('APOTEK CAGEUR', 0x1f8a5b, 3.7, 0.56, 2.62).map((m) => { m.position.z += 0.24; return m; }));
    const p = this.at(f, 0, -3.1); this.wall(p.x, p.z, f.yaw, 2.2, 0.1, 2.9); for (const s of [-1, 1]) { const q = this.at(f, s * 2.16, -1.5); this.wall(q.x, q.z, f.yaw, 0.1, 1.6, 2.9); } const e = this.at(f, 0, -0.72); this.wall(e.x, e.z, f.yaw, 1.7, 0.28, 0.95);
    const l = this.at(f, 0, -0.9); this.bulbs.push({ x: l.x, y: this.h(l.x, l.z) + 2.5, z: l.z, power: 0.2 });
  }
  /** Bengkel Mang Ujang: bangunan kayu beratap seng, ban bertumpuk, dan meja kerja. */
  private garage(f: Titik): void {
    const SENG = hex(0x9aa3a6), HITAM = hex(0x1c1c1e), DINDING = hex(0x7fa7b5);
    this.build(f.x, f.z, f.yaw, (k) => {
      k.box(0, -0.4, -1.2, 5.6, 0.48, 3.4, 'dak', hex(0xb9b2a6));
      k.box(0, 0.05, -2.8, 5.4, 2.7, 0.12, 'polos', DINDING); for (const u of [-2.64, 2.64]) k.box(u, 0.05, -1.7, 0.12, 2.7, 2.2, 'polos', DINDING);
      for (const u of [-2.6, 2.6]) k.beam([u, 0, 0.5], [u, 2.72, 0.5], 0.07, hex(0x6b4426));
      k.both([[-3, 2.62, 0.95], [3, 2.62, 0.95], [3, 3.05, -3.05], [-3, 3.05, -3.05]], 'polos', SENG);
      k.box(-1.5, 0.05, -2.3, 1.9, 0.82, 0.6, 'kayu', WOOD); [[-2.1, 0xc8202c, 0.2], [-1.6, 0x24508a, 0.14], [-1.1, 0xd6a63a, 0.24]].forEach(([u, t, h]) => k.box(u, 0.87, -2.3, 0.2, h, 0.2, 'polos', hex(t)));
      for (const [u, n] of [[1.4, 4], [2.05, 3]] as const) for (let i = 0; i < n; i++) k.lathe(u, -2.25, [[0.16, 0.08 + i * 0.13], [0.29, 0.08 + i * 0.13], [0.31, 0.14 + i * 0.13], [0.29, 0.2 + i * 0.13], [0.16, 0.2 + i * 0.13]], 16, 'polos', HITAM);
      for (let i = 0; i < 6; i++) k.box(-0.1 + i * 0.22, 1.7 - (i % 2) * 0.08, -2.72, 0.05, 0.3 + (i % 3) * 0.08, 0.03, 'polos', STEEL);
    }, undefined, this.poster('BENGKEL MANG UJANG', 0x24508a, 4.6, 0.62, 3.32).map((m) => { m.position.z += 0.75; return m; }));
    const p = this.at(f, 0, -2.6); this.wall(p.x, p.z, f.yaw, 2.7, 0.35, 2.8); for (const s of [-1, 1]) { const q = this.at(f, s * 2.64, -1.7); this.wall(q.x, q.z, f.yaw, 0.1, 1.1, 2.7); }
    const l = this.at(f, 0, -0.6); this.bulbs.push({ x: l.x, y: this.h(l.x, l.z) + 2.5, z: l.z });
  }
  private board(p: { x: number; z: number }, a: { x: number; z: number; yaw: number; w: number }, name: string, tone: number, free: (x: number, z: number, r: number) => boolean): void {
    const side = Math.sign((p.x - a.x) * Math.cos(a.yaw) - (p.z - a.z) * Math.sin(a.yaw)) || 1, wide = Math.min(Math.max(name.length * 0.3 + 0.6, 3), 6.4);
    for (const f of [0, 4, -4, 8, -8, 13, -13]) for (const o of [2.3, 3.4, 5]) {
      const q = this.at(a, side * (a.w / 2 + o), f);
      if (!free(q.x, q.z, 0.9)) continue;
      this.build(q.x, q.z, a.yaw - (side * Math.PI) / 2, (k) => { for (const s of [-1, 1]) k.box((s * wide) / 2 - s * 0.25, -0.4, 0, 0.16, 2.5, 0.16, 'polos', STEEL); k.box(0, 1.3, 0, wide, 1.05, 0.12, 'polos', hex(tone)); k.box(0, 2.35, 0, wide, 0.07, 0.18, 'polos', hex(0xd6a63a)); }, undefined, this.poster(name, tone, wide - 0.06, 0.96, 1.83));
      this.solids.add(q.x, q.z, a.yaw - (side * Math.PI) / 2, wide / 2, 0.12);
      return;
    }
  }
  /** Terminal: peron beratap untuk angkot dan bangku tunggu. */
  private terminal(x: number, z: number, yaw: number, free: (x: number, z: number, r: number) => boolean): void {
    let best: { x: number; z: number } | null = null;
    for (let r = 0; r < 70 && !best; r += 4) for (let a = 0; a < 6.28; a += 0.4) { const q = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r }; if (free(q.x, q.z, 7) && free(q.x + Math.sin(yaw) * 9, q.z + Math.cos(yaw) * 9, 5) && free(q.x - Math.sin(yaw) * 9, q.z - Math.cos(yaw) * 9, 5)) { best = q; break; } }
    if (!best) return;
    const o = { ...best, yaw };
    this.build(o.x, o.z, yaw, (k, l) => {
      for (const u of [-3.4, 3.4]) for (const v of [-11, -5.5, 0, 5.5, 11]) k.box(u, -1, v, 0.34, 5.2, 0.34, 'polos', hex(0x2f6db5));
      k.box(0, 4.15, 0, 9.4, 0.32, 25, 'polos', WHITE); k.box(0, 4.0, 0, 9.5, 0.2, 25.1, 'polos', hex(0x2f6db5)); k.box(0, -0.5, 0, 6.2, 0.68, 23, 'dak', hex(0xc9c2b4));
      for (const v of [-8, -2.7, 2.7, 8]) { k.box(0, 0.6, v, 0.5, 0.07, 2.2, 'kayu', WOOD); for (const e of [-0.8, 0.8]) k.box(0, 0.18, v + e, 0.4, 0.42, 0.12, 'dak', STEEL); }
      l.text('TERMINAL GUNTUR', 0, 4.62, 12.45, 0.5, 0.1, hex(0xc8202c), 0.27); this.turn(l, 0, 0, Math.PI).text('TERMINAL GUNTUR', 0, 4.62, 12.45, 0.5, 0.1, hex(0xc8202c), 0.27);
    });
    for (const u of [-3.4, 3.4]) for (const v of [-11, -5.5, 0, 5.5, 11]) { const p = this.at(o, u, v); this.wall(p.x, p.z, yaw, 0.18, 0.18, 4); }
    for (const v of [-8, -2.7, 2.7, 8]) for (const e of [-0.5, 0.5]) { const p = this.at(o, 0, v + e); this.seats.push({ x: p.x, z: p.z, y: this.h(p.x, p.z) + 0.66, yaw: yaw + Math.PI / 2 }); }
    for (const v of [-8, 8]) { const p = this.at(o, 0, v); this.bulbs.push({ x: p.x, y: this.h(p.x, p.z) + 3.8, z: p.z }); }
  }

  /** Hanya yang dekat yang digambar. */
  update(x: number, z: number): void { for (const i of this.items) i.group.visible = Math.hypot(i.x - x, i.z - z) < 420; }

  /** Papan bertulisan dua muka, [lebar, tinggi, letak y]. */
  private poster(text: string, tone: number, w: number, h: number, y: number): Mesh[] {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = 640; c.height = Math.round((640 * h) / w);
    g.fillStyle = `#${tone.toString(16).padStart(6, '0')}`; g.fillRect(0, 0, c.width, c.height); g.strokeStyle = '#f2ead2'; g.lineWidth = 5; g.strokeRect(9, 9, c.width - 18, c.height - 18);
    g.fillStyle = '#ffffff'; g.font = `800 ${Math.round(c.height * 0.56)}px "Barlow Condensed", "Arial Narrow", system-ui`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, c.width / 2, c.height * 0.53, c.width - 50);
    const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
    const m = new MeshStandardNodeMaterial({ map: t, roughness: 0.5 });
    return [0, Math.PI].map((r) => { const q = new Mesh(new PlaneGeometry(w, h), m); q.position.set(Math.sin(r) * 0.092, y, Math.cos(r) * 0.092); q.rotation.y = r; q.receiveShadow = true; return q; });
  }
  private build(x: number, z: number, yaw: number, make: (k: Kit, l: Kit) => void, y = this.h(x, z), extra: Mesh[] = []): void {
    const g = new Mesher(), l = new Mesher(), group = new Group();
    make(new Kit(g, x, y, z, yaw), new Kit(l, x, y, z, yaw));
    for (const [m, mat] of [[g, this.city], [l, this.glow]] as const) if (m.idx.length) { const mesh = new Mesh(m.geometry(), mat); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh); }
    if (extra.length) { const hold = new Group(); hold.position.set(x, y, z); hold.rotation.y = yaw; hold.add(...extra); group.add(hold); }
    group.visible = false;
    this.scene.add(group); this.items.push({ x, z, group });
  }
  private wall(x: number, z: number, yaw: number, hx: number, hz: number, height: number): void { this.physics.box(x, z, yaw, [hx, height / 2, hz], 0, height < 2.5); this.solids.add(x, z, yaw, hx, hz); }
  private at(o: { x: number; z: number; yaw: number }, side: number, front: number): { x: number; z: number } { return { x: o.x + Math.cos(o.yaw) * side + Math.sin(o.yaw) * front, z: o.z - Math.sin(o.yaw) * side + Math.cos(o.yaw) * front }; }

  /** Gapura melintang di atas jalan, dua muka. */
  private gate(o: { x: number; z: number; yaw: number }, name: string, sub: string, tone: number): void {
    const W = 8.6;
    this.build(o.x, o.z, o.yaw, (k, l) => {
      for (const s of [-1, 1]) { k.box(s * W, -1.5, 0, 1.5, 2.6, 1.5, 'dak', hex(0x6d6a63)); k.box(s * W, 1.1, 0, 1.0, 5.4, 1.0, 'polos', WHITE); k.box(s * W, 3.0, 0, 1.12, 0.35, 1.12, 'polos', hex(tone)); k.roof([[s * W - 0.95, 6.4, 0.95], [s * W + 0.95, 6.4, 0.95], [s * W + 0.95, 6.4, -0.95], [s * W - 0.95, 6.4, -0.95]], [[s * W - 0.1, 7.5, 0.1], [s * W + 0.1, 7.5, 0.1], [s * W + 0.1, 7.5, -0.1], [s * W - 0.1, 7.5, -0.1]], 'genteng', hex(0xb0674a)); }
      k.box(0, 5.35, 0, W * 2 - 0.9, 1.5, 0.4, 'polos', hex(tone)); k.box(0, 5.2, 0, W * 2 - 0.9, 0.15, 0.6, 'polos', hex(0xd6a63a)); k.box(0, 6.85, 0, W * 2 - 0.9, 0.12, 0.6, 'polos', hex(0xd6a63a));
      l.text(name, 0, 5.75, 0.24, Math.min(0.82, 13 / name.length), 0.08, hex(0xfff3da), 0.26); l.text(sub, 0, 5.42, 0.24, 0.2, 0.05, hex(0xf2cf7a), 0.24);
      const b = this.turn(l, 0, 0, Math.PI); b.text(name, 0, 5.75, 0.24, Math.min(0.82, 13 / name.length), 0.08, hex(0xfff3da), 0.26); b.text('HATUR NUHUN', 0, 5.42, 0.24, 0.2, 0.05, hex(0xf2cf7a), 0.24);
    });
    for (const s of [-1, 1]) { const p = this.at(o, s * W, 0); this.wall(p.x, p.z, o.yaw, 0.75, 0.75, 6); }
  }
  private turn(k: Kit, x: number, z: number, rot: number): Kit { const c = k.at(x, 0, z); return new Kit((k as unknown as { g: Mesher }).g, c[0], c[1], c[2], k.rot + rot); }

  /**
   * Alun-alun kecamatan menurut foto pengunjung. Tarogong: tugu KOTA DODOL di bak bertingkat. Leles: lapangan tanah
   * dengan gapura lengkung dan pilar bertiang empat. Letak persisnya perkiraan.
   */
  private square(x: number, z: number, luar: Luar, text: string): void {
    const face = (() => { let best = 0, d = 1e9; for (let a = 0; a < 6.28; a += 0.2) { const g = luar.gap(x + Math.sin(a) * 20, z + Math.cos(a) * 20); if (g < d) { d = g; best = a; } } return best; })(), o = { x, z, yaw: face }, leles = /LELES/.test(text), red = hex(0xc8241c);
    this.build(x, z, face, (k, l) => {
      const y0 = (u: number, v: number) => { const p = this.at(o, u, v); return this.h(p.x, p.z) - this.h(x, z) + 0.03; };
      for (let i = -4; i < 4; i++) for (let j = -3; j < 3; j++) { const p = (u: number, v: number): V => [u, y0(u, v), v]; k.quad([p(i * 4, j * 4 + 4), p(i * 4 + 4, j * 4 + 4), p(i * 4 + 4, j * 4), p(i * 4, j * 4)], leles ? 'tanah' : 'conblock', leles ? hex(0xcdb99a) : (i + j) % 2 ? hex(0xd9d0c2) : hex(0xc9bca6)); }
      if (leles) {
        const old = hex(0xb7b0a2), blue = hex(0x3f5f78);
        for (const s of [-1, 1]) {
          k.box(s * 5.4, -0.4, 12.6, 2.3, 1.5, 2.3, 'lumut', old);
          for (const [u, v] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) k.box(s * 5.4 + u, 1.1, 12.6 + v, 0.42, 3.1, 0.42, 'lumut', old);
          k.box(s * 5.4, 4.2, 12.6, 2.5, 0.35, 2.5, 'lumut', old); k.box(s * 5.4, 4.55, 12.6, 1.7, 0.5, 1.7, 'lumut', old);
        }
        const arc = (u: number, up: number): V => [u, 4.5 + up + 1.15 * (1 - (u / 4.6) ** 2), 12.6];
        for (let i = 0; i < 12; i++) { const u = -4.6 + (i * 9.2) / 12, v = u + 9.2 / 12; for (const e of [0.1, 0.95]) k.beam(arc(u, e), arc(v, e), 0.1, blue); k.beam(arc(u, 0.1), arc(u, 0.95), 0.06, blue); k.both([arc(u, 0.16), arc(v, 0.16), arc(v, 0.9), arc(u, 0.9)], 'polos', hex(0x55707e)); }
        for (const t of [l, this.turn(l, 0, 25.2, Math.PI)]) [...'ALUN-ALUN LELES'].forEach((c, i) => { const u = -3.9 + i * 0.56; t.text(c, u, 4.98 + 1.15 * (1 - (u / 4.6) ** 2), 12.72, 0.44, 0.06, hex(0xf0ead8), 0.26); });
        for (const s of [-1, 1]) for (const u of [-1.8, 1.8]) { k.box(s * 14, y0(s * 14, u), u, 0.1, 2.1, 0.1, 'polos', WHITE); if (u > 0) k.box(s * 14, y0(s * 14, 0) + 2.05, 0, 0.1, 0.1, 3.7, 'polos', WHITE); }
      } else {
        const brick = hex(0xa79c8c), leaf = hex(0xffffff);
        for (const [q, y] of [[5.4, 0.45], [4.4, 0.85], [3.4, 1.25], [2.4, 1.65]]) { k.lathe(0, 0, [[q, -0.2], [q, y], [q - 1.05, y], [q - 1.05, y - 0.08]], 22, 'dak', brick); if (q < 5) k.lathe(0, 0, [[q + 0.5, y - 0.36], [q + 0.32, y - 0.12], [q + 0.12, y - 0.36]], 22, 'rumput', leaf); }
        for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.2832, b = ((i + 1) / 26) * 6.2832, p = (t: number, y: number): V => [Math.sin(t) * 6, y, Math.cos(t) * 6]; k.both([p(a, -0.1), p(b, -0.1), p(b, 0.3), p(a, 0.3)], 'polos', i % 2 ? WHITE : hex(0x1d1d1f)); }
        // Tiang dengan sayap daun bertingkat yang membuka ke atas
        k.box(0, 1.6, 0, 0.75, 7.2, 0.6, 'polos', hex(0xd9d6cf)); k.box(0, 8.8, 0, 1.0, 2.0, 0.7, 'polos', hex(0x8b8f93)); k.box(0, 9.2, 0.37, 0.7, 1.2, 0.04, 'polos', hex(0x24508a));
        for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const y = 2.6 + i * 1.05, w = 0.9 + i * 0.42; k.beam([s * 0.3, y, 0], [s * (0.3 + w), y + w * 0.85, 0], 0.42, hex(0xd9d6cf), 'polos', 0.5); k.beam([s * (0.3 + w), y + w * 0.85, 0], [s * (0.3 + w), y + w * 0.85 + 0.75, 0], 0.4, hex(0xd9d6cf), 'polos', 0.5); }
        k.lathe(0, 0, [[0.02, 6.2], [0.62, 6.5], [0.62, 7.1], [0.02, 7.4]], 12, 'polos', hex(0xd6a63a));
        l.text('KOTA DODOL', 0, 1.75, 1.9, 1.08, 0.3, red, 0.3); l.text('WILUJENG SUMPING DI', 0, 3.0, 1.9, 0.34, 0.08, hex(0x9aa0a4), 0.24);
        l.text(text, 0, 0.2, 5.9, 0.34, 0.08, red, 0.27);
        for (const [u, v] of [[-7.6, 5], [7.6, 5], [-7.6, -5], [7.6, -5]]) { const y = y0(u, v); k.lathe(u, v, [[0.22, y], [0.13, y + 0.8], [0.07, y + 0.9], [0.055, y + 4.4]], 8, 'polos', hex(0x23262a)); for (const s of [-1, 1]) { k.beam([u, y + 4, v], [u + s * 0.7, y + 4.4, v], 0.06, hex(0xb98a2a)); l.lathe(u + s * 0.7, v, [[0.05, y + 4.05], [0.19, y + 4.2], [0.14, y + 4.42], [0.02, y + 4.5]], 8, 'polos', hex(0xfff1d4)); } }
      }
    });
    if (leles) { for (const s of [-1, 1]) { const p = this.at(o, s * 5.4, 12.6); this.wall(p.x, p.z, face, 1.15, 1.15, 4.5); } this.bulbs.push({ x, y: this.h(x, z) + 5, z }); }
    else { this.wall(x, z, face, 4.6, 4.6, 1.6); for (const s of [-7.6, 7.6]) { const p = this.at(o, s, 5); this.bulbs.push({ x: p.x, y: this.h(p.x, p.z) + 4.2, z: p.z }); } }
    for (const [s, f, t] of [[-13, 0, Math.PI / 2], [13, 0, -Math.PI / 2], [-6, -10.4, 0], [6, -10.4, 0]]) this.bench(o, s, f, t);
  }

  /** Muka bangunan niaga yang warnanya khas: pita warna di atas tembok, tulisan, dan emperan bertiang. */
  facades(map: MapData): void {
    const cari = new Set(['way/184511196', 'way/208671960']), list = sekitar(map, 3600).flatMap((c) => sekilas(c).filter((b) => cari.has(b.id))), find = (id: string) => list.find((b) => b.id === id);
    const fronts = (id: string, make: (k: Kit, l: Kit, w: number, h: number, n: number) => void): void => {
      const b = find(id); if (!b) return;
      const n = b.ring.length / 2, edges = Array.from({ length: n }, (_, i) => { const j = (i + 1) % n, ax = b.ring[i * 2], az = b.ring[i * 2 + 1], bx = b.ring[j * 2], bz = b.ring[j * 2 + 1], l = Math.hypot(bx - ax, bz - az); return { x: (ax + bx) / 2, z: (az + bz) / 2, l, yaw: Math.atan2((bz - az) / l, -(bx - ax) / l), f: b.walls[i] === 'f' }; }).filter((e) => e.l > 7);
      const main = edges.filter((e) => e.f).sort((p, q) => q.l - p.l)[0] ?? edges[0];
      const top = Array.from({ length: n }, (_, i) => this.h(b.ring[i * 2], b.ring[i * 2 + 1])).reduce((s, v) => s + v, 0) / n;
      for (const e of edges) this.build(e.x, e.z, e.yaw, (k, l) => make(k, l, e.l, b.h, e === main ? 0 : e.f ? 1 : 2), top);
    };
    // Toserba Yogya: tembok krem bergaris merah, pita hijau dan kuning tua di puncak
    fronts('way/184511196', (k, l, w, h, n) => {
      k.box(0, h - 0.1, 0.02, w + 0.2, 2.0, 0.34, 'polos', hex(0xf0e3c4)); k.box(0, h + 1.9, 0.04, w + 0.3, 0.62, 0.44, 'polos', hex(0x2f7a45)); k.box(0, h + 1.38, 0.05, w + 0.25, 0.52, 0.4, 'polos', hex(0xc99a3a));
      for (const y of [3.3, 4.4, 5.5]) k.box(0, y, 0.09, w, 0.07, 0.05, 'polos', hex(0xb8402f));
      k.box(0, 3.4, 0.07, w, h - 3.4, 0.06, 'polos', hex(0xf0e3c4));
      if (n < 2) { const s = Math.min(w / 16, 1); l.text('TOSERBA', 0, 6.05, 0.3, 0.55 * s, 0.1, hex(0xc01f24), 0.24); l.text('YOGYA', 0, 4.35, 0.3, 1.5 * s, 0.2, hex(0xc01f24), 0.32); k.box(0, 2.55, 0.5, Math.min(w - 1, 22), 0.7, 0.9, 'polos', hex(0xc8202c)); }
    });
    // Garut Plaza: emperan bertiang kuning dengan papan toko berderet
    fronts('way/208671960', (k, l, w, h, n) => {
      if (n === 2) return;
      k.box(0, 3.2, 1.5, w, 0.9, 3.0, 'polos', hex(0xe8c51c)); k.box(0, 4.1, 1.5, w, 0.12, 3.1, 'dak', hex(0xbdb6a8));
      for (let u = -w / 2 + 0.4; u <= w / 2 - 0.2; u += 4.2) k.box(u, -1.2, 2.75, 0.45, 4.5, 0.45, 'polos', hex(0xecd01e));
      for (let u = -w / 2; u < w / 2 - 1; u += 1.5) for (let v = 0; v < 2; v++) k.quad([[u, 0.03, v * 1.5 + 1.5], [u + 1.5, 0.03, v * 1.5 + 1.5], [u + 1.5, 0.03, v * 1.5], [u, 0.03, v * 1.5]], 'keramik', (Math.round(u / 1.5) + v) % 2 ? hex(0xa8453a) : hex(0xe6e1d6));
      if (n === 0) l.text('GARUT PLAZA', 0, h - 1.6, 0.3, 1.25, 0.18, hex(0x24508a), 0.3);
    });
  }
  private bench(o: { x: number; z: number; yaw: number }, side: number, front: number, turn: number): void {
    const p = this.at(o, side, front), yaw = o.yaw + turn;
    this.build(p.x, p.z, yaw, (k) => { k.box(0, 0.38, 0, 1.8, 0.08, 0.5, 'kayu', WOOD); for (const s of [-0.7, 0.7]) k.box(s, -0.1, 0, 0.12, 0.5, 0.42, 'dak', STEEL); k.box(0, 0.62, -0.24, 1.8, 0.36, 0.06, 'kayu', WOOD); });
    this.solids.add(p.x, p.z, yaw, 0.9, 0.28);
    for (const s of [-0.42, 0.42]) this.seats.push({ x: p.x + Math.cos(yaw) * s, z: p.z - Math.sin(yaw) * s, y: this.h(p.x, p.z) + 0.46, yaw });
  }

  /** Pasar: dua deret lapak beratap terpal dengan sayur, buah, dan bumbu. */
  private market(x: number, z: number, road: { x: number; z: number; yaw: number }, name: string, free: (x: number, z: number, r: number) => boolean): void {
    const C = [0xd9402c, 0xf0a52a, 0x6aa03a, 0xe8d24a, 0x8a4a8f, 0xb5623a, 0x3f8f4b, 0xf2efe0];
    let n = 0;
    for (let ring = 0; ring < 7 && n < 16; ring++) for (const s of [1, -1]) for (let i = -6; i <= 6 && n < 16; i++) {
      // Deret sejajar jalan raya, mulai dari yang terdekat ke titik pasar.
      const side = Math.sign((x - road.x) * Math.cos(road.yaw) - (z - road.z) * Math.sin(road.yaw)) || 1, q = this.at(road, side * (10.5 + ring * 5.2), s * i * 3.1);
      if (!free(q.x, q.z, 1.7)) continue;
      n++;
      const yaw = road.yaw - (side * Math.PI) / 2, seed = n;
      this.build(q.x, q.z, yaw, (k) => {
        const tarp = hex([0x2f6db5, 0xd87a1e, 0x3f8f5b, 0xb3362c][seed % 4]);
        for (const [u, v] of [[-1.25, -0.9], [1.25, -0.9], [-1.25, 0.9], [1.25, 0.9]]) k.box(u, -0.2, v, 0.07, v > 0 ? 2.3 : 2.7, 0.07, 'kayu', WOOD);
        k.both([[-1.45, 2.08, 1.35], [1.45, 2.08, 1.35], [1.45, 2.52, -1.1], [-1.45, 2.52, -1.1]], 'polos', tarp);
        k.box(0, 0, 0.35, 2.5, 0.72, 0.95, 'kayu', hex(0x9a7048)); k.box(0, 0.72, 0.35, 2.55, 0.05, 1.0, 'kayu', hex(0xb98d62));
        for (let c = 0; c < 4; c++) { const bx = -0.93 + c * 0.62, tone = hex(C[(seed * 3 + c) % C.length]); k.box(bx, 0.77, 0.4, 0.56, 0.1, 0.8, 'kayu', hex(0xc49a68)); for (let e = 0; e < 9; e++) k.lathe(bx - 0.17 + (e % 3) * 0.17, 0.14 + Math.floor(e / 3) * 0.25, [[0.03, 0.86], [0.09, 0.94], [0.05, 1.02], [0.001, 1.04]], 6, 'polos', tone); }
      });
      this.wall(q.x, q.z, yaw, 1.3, 0.55, 1.2);
      this.stalls.push({ x: q.x, z: q.z, yaw });
      if (n % 4 === 0) this.bulbs.push({ x: q.x, y: this.h(q.x, q.z) + 2.1, z: q.z, power: 0.4 });
    }
    const side = Math.sign((x - road.x) * Math.cos(road.yaw) - (z - road.z) * Math.sin(road.yaw)) || 1, b = this.at(road, side * 8.2, 0);
    this.build(b.x, b.z, road.yaw - (side * Math.PI) / 2, (k) => { for (const s of [-3, 3]) k.box(s, -0.6, 0, 0.18, 5, 0.18, 'polos', STEEL); k.box(0, 3.3, 0, 6.6, 1.0, 0.12, 'polos', hex(0x1f6a4a)); }, undefined, this.poster(name, 0x1f6a4a, 6.5, 0.96, 3.8));
  }

  /** Pom bensin umum: kanopi, dua pompa, papan harga. */
  private fuel(x: number, z: number, road: { x: number; z: number; yaw: number }, free: (x: number, z: number, r: number) => boolean): void {
    let best: { x: number; z: number } | null = null, near = 1e9;
    for (let r = 0; r < 34; r += 3) for (let a = 0; a < 6.28; a += 0.5) { const q = { x: x + Math.sin(a) * r, z: z + Math.cos(a) * r }; if (r < near && free(q.x, q.z, 6.2)) { best = q; near = r; } }
    if (!best) return;
    const side = Math.sign((best.x - road.x) * Math.cos(road.yaw) - (best.z - road.z) * Math.sin(road.yaw)) || 1, yaw = road.yaw - (side * Math.PI) / 2, o = { ...best, yaw };
    this.build(o.x, o.z, yaw, (k, l) => {
      for (const s of [-3.6, 3.6]) k.box(s, -1, 0, 0.45, 6.0, 0.45, 'polos', WHITE);
      k.box(0, 4.7, 0, 13, 0.75, 8, 'polos', WHITE); k.box(0, 4.85, 0, 13.1, 0.3, 8.1, 'polos', hex(0xc8202c)); l.text('SPBU', 0, 4.86, 4.12, 0.36, 0.06, WHITE, 0.28);
      for (const s of [-3.6, 3.6]) { k.box(s, 0, 1.5, 0.9, 1.75, 0.5, 'polos', hex(0xc8202c)); k.box(s, 0.95, 1.76, 0.62, 0.45, 0.03, 'polos', hex(0x1c2126)); k.box(s, 0, 1.5, 1.6, 0.18, 1.1, 'dak', hex(0xb9b2a6)); l.box(s, 4.62, 0, 1.8, 0.06, 0.5, 'polos', WHITE); }
      k.box(6.9, -1, 6.2, 0.4, 6.4, 0.4, 'polos', STEEL); k.box(6.9, 3.4, 6.2, 1.9, 2.4, 0.3, 'polos', hex(0xc8202c)); l.text('SPBU', 6.9, 5.0, 6.38, 0.42, 0.05, WHITE, 0.28); l.text('24', 6.9, 4.1, 6.38, 0.6, 0.05, WHITE, 0.28);
    });
    for (const s of [-3.6, 3.6]) { const p = this.at(o, s, 1); this.wall(p.x, p.z, yaw, 0.8, 1.1, 2); }
    this.bulbs.push({ x: o.x, y: this.h(o.x, o.z) + 4.4, z: o.z });
  }

  /** Saung bambu tempat istirahat di Leuweung Tiis. */
  private rest(road: { x: number; z: number; yaw: number }, free: (x: number, z: number, r: number) => boolean): void {
    let n = 0;
    for (let f = -60; f <= 60 && n < 5; f += 7) for (const side of [1, -1]) {
      const q = this.at(road, side * 12.5, f);
      if (n >= 5 || !free(q.x, q.z, 2.1)) continue;
      n++;
      const yaw = road.yaw - (side * Math.PI) / 2, o = { ...q, yaw }, y = this.h(q.x, q.z);
      this.build(q.x, q.z, yaw, (k, l) => {
        for (const [u, v] of [[-1.4, -1.1], [1.4, -1.1], [1.4, 1.1], [-1.4, 1.1]]) k.lathe(u, v, [[0.06, -0.6], [0.05, 2.4]], 7, 'kayu', hex(0xb99a5a));
        k.box(0, 0.38, 0, 3.0, 0.08, 2.4, 'kayu', hex(0xb98d62)); k.roof([[-1.9, 2.2, 1.6], [1.9, 2.2, 1.6], [1.9, 2.2, -1.6], [-1.9, 2.2, -1.6]], [[-1.2, 3.15, 0.05], [1.2, 3.15, 0.05], [1.2, 3.15, -0.05], [-1.2, 3.15, -0.05]], 'tanah', hex(0x9a7a48));
        k.box(0, 0.46, 0, 1.0, 0.28, 0.6, 'kayu', hex(0x7a4f2e)); if (n === 1) { k.box(0, 1.7, 1.62, 2.6, 0.5, 0.06, 'kayu', hex(0x5c4636)); l.text('SAUNG TIIS', 0, 1.8, 1.67, 0.24, 0.04, hex(0xffe2a0), 0.26); }
      });
      this.solids.add(q.x, q.z, yaw, 1.45, 1.15);
      for (const s of [-0.7, 0.7]) { const p = this.at(o, s, 1.05); this.seats.push({ x: p.x, z: p.z, y: y + 0.46, yaw }); }
      if (n % 2) this.bulbs.push({ x: q.x, y: y + 2, z: q.z, power: 0.35 });
    }
  }
}
