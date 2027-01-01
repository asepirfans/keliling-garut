import type { DecorKind, MapData } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';

const SIZE: Partial<Record<DecorKind, [across: number, along: number]>> = { lapak: [0.9, 0.5], tenda: [1.65, 1.1], gerobak: [0.75, 0.42], dodol: [0.88, 0.42], bangku: [0.82, 0.35], motor: [0.34, 0.9], mobil: [0.88, 2.1], pot: [0.24, 0.24], tong: [0.28, 0.28], tiang: [0.17, 0.17], lampu: [0.14, 0.14], lampu_emas: [0.16, 0.16], pohon: [0.27, 0.27] };

interface Box2 extends Box { y: number }
export interface Box { x: number; z: number; c: number; s: number; hx: number; hz: number }
/** Benda jalan sebagai kotak untuk dihindari warga, dan kerb sebagai undakan untuk pijakan kaki. */
export class Solids {
  private readonly boxes = new Map<number, Box[]>();
  private readonly kerbs = new Map<number, number[]>();
  /** Kendaraan, diperbarui tiap bingkai. */
  readonly movers = new Set<Box>();
  private readonly terrain: Terrain;

  constructor(map: MapData, terrain: Terrain) {
    this.terrain = terrain;
    for (const [kind, [hx, hz]] of Object.entries(SIZE) as [DecorKind, [number, number]][]) {
      const d = map.decor[kind] ?? [];
      for (let i = 0; i < d.length; i += 3) this.add(d[i], d[i + 1], d[i + 2], hx, hz);
    }
    const k = map.decor.kerb;
    for (let i = 0; i < k.length; i += 3) for (const o of [-0.6, 0.6]) {
      const key = this.key(k[i] + Math.cos(k[i + 2]) * o, k[i + 1] - Math.sin(k[i + 2]) * o, 2), a = this.kerbs.get(key);
      if (!a) this.kerbs.set(key, [k[i], k[i + 1], k[i + 2]]); else if (!a.includes(k[i])) a.push(k[i], k[i + 1], k[i + 2]);
    }
  }

  add(x: number, z: number, rot: number, hx: number, hz: number): void {
    const key = this.key(x, z, 4), b = { x, z, c: Math.cos(rot), s: Math.sin(rot), hx, hz }, a = this.boxes.get(key);
    if (a) a.push(b); else this.boxes.set(key, [b]);
  }
  /** Hapus kotak di titik ini. */
  remove(x: number, z: number): void { const a = this.boxes.get(this.key(x, z, 4)), i = a?.findIndex((b) => b.x === x && b.z === z) ?? -1; if (i >= 0) a!.splice(i, 1); }
  /** Kotak di sekitar titik ini saja. */
  within(x: number, z: number, r: number, fn: (b: Box) => void): void { for (let i = Math.floor((x - r) / 4); i <= Math.floor((x + r) / 4); i++) for (let j = Math.floor((z - r) / 4); j <= Math.floor((z + r) / 4); j++) for (const b of this.boxes.get(this.key(i * 4 + 1, j * 4 + 1, 4)) ?? []) fn(b); }
  private key(x: number, z: number, n: number): number { return Math.floor(x / n) * 1048576 + Math.floor(z / n); }

  /** Dorong lingkaran keluar dari benda-benda jalan. */
  push(x: number, z: number, r: number, skip: Box | null = null): [number, number] {
    const out = (b: Box) => {
      const dx = x - b.x, dz = z - b.z, u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c; // sumbu lokal benda
      const ou = b.hx + r - Math.abs(u), ov = b.hz + r - Math.abs(v);
      if (ou <= 0 || ov <= 0) return;
      const nu = ou < ov ? u + Math.sign(u || 1) * ou : u, nv = ou < ov ? v : v + Math.sign(v || 1) * ov;
      x = b.x + nu * b.c + nv * b.s;
      z = b.z - nu * b.s + nv * b.c;
    };
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const b of this.boxes.get(this.key(x + i * 4, z + j * 4, 4)) ?? []) out(b);
    for (const b of this.movers) if (b !== skip && Math.abs(b.x - x) < 5 && Math.abs(b.z - z) < 5) out(b);
    return [x, z];
  }

  /** Permukaan untuk roda: kerb sebagai gundukan landai supaya kendaraan mengayun naik, tidak terpental. */
  ramp(x: number, z: number): number {
    let up = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = this.kerbs.get(this.key(x + i * 1.2, z + j * 1.2, 2));
      if (a) for (let k = 0; k < a.length; k += 3) {
        const dx = x - a[k], dz = z - a[k + 1], c = Math.cos(a[k + 2]), s = Math.sin(a[k + 2]), u = Math.max(Math.abs(dx * c - dz * s) - 1, 0), v = Math.max(Math.abs(dx * s + dz * c) - 0.13, 0), t = Math.max(1 - Math.hypot(u, v) / 0.55, 0);
        up = Math.max(up, t * t * (3 - 2 * t));
      }
    }
    return this.terrain.height(x, z) + Math.max(up * 0.15, this.slopes.length ? this.slope(x, z) : 0);
  }

  /** Papan loncat: bidang miring, naik dari ujung belakang (0) ke depan (h) menurut arah hadapnya. */
  readonly slopes: { x: number; z: number; c: number; s: number; hx: number; hz: number; h: number }[] = [];
  private slope(x: number, z: number): number {
    for (const q of this.slopes) { const dx = x - q.x, dz = z - q.z; if (Math.abs(dx) > 8 || Math.abs(dz) > 8) continue; const u = dx * q.c - dz * q.s, v = dx * q.s + dz * q.c; if (Math.abs(u) < q.hx && Math.abs(v) < q.hz) return (q.h * (v + q.hz)) / (2 * q.hz); }
    return 0;
  }

  private readonly pads: Box2[] = [];
  /** Lantai yang lebih tinggi dari tanah: dek, anak tangga, tribun. y mutlak. */
  pad(x: number, z: number, rot: number, hx: number, hz: number, y: number): void { this.pads.push({ x, z, c: Math.cos(rot), s: Math.sin(rot), hx, hz, y }); }
  /** Tebal perkerasan di atas tanah, mis. lantai alun-alun. */
  plate: (x: number, z: number) => number = () => 0;

  /** Tinggi pijakan: tanah, ditambah kerb kalau tepat di atasnya. */
  floor(x: number, z: number): number {
    const y = this.terrain.height(x, z) + this.plate(x, z);
    let best = -1e9;
    for (const p of this.pads) { const dx = x - p.x, dz = z - p.z; if (Math.abs(dx) < 20 && Math.abs(dz) < 20 && p.y > best && Math.abs(dx * p.c - dz * p.s) < p.hx && Math.abs(dx * p.s + dz * p.c) < p.hz) best = p.y; }
    if (best > y) return best;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = this.kerbs.get(this.key(x + i, z + j, 2));
      if (a) for (let k = 0; k < a.length; k += 3) {
        const dx = x - a[k], dz = z - a[k + 1], c = Math.cos(a[k + 2]), s = Math.sin(a[k + 2]);
        if (Math.abs(dx * c - dz * s) < 1.05 && Math.abs(dx * s + dz * c) < 0.15) return this.terrain.height(a[k], a[k + 1]) + 0.17;
      }
    }
    return y;
  }
}
