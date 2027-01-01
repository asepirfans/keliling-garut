import type { Building, MapData } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';

/** Penutup mendatar: kanopi, terpal, atap. */
export interface Cover { x: number; z: number; cos: number; sin: number; hx: number; hz: number; y: number; ring?: number[] }

/**
 * Semua yang menahan hujan, juga dipakai kamera agar tidak menembus kanopi, dan warga untuk mencari tempat berteduh.
 */
export class Shelter {
  readonly covers: Cover[] = [];
  /** Titik berteduh di bawah kanopi toko, menghadap jalan. */
  readonly spots: { x: number; z: number; yaw: number; taken: boolean }[] = [];
  private readonly grid = new Map<number, Cover[]>();
  private readonly h: (x: number, z: number) => number;
  private readonly map: MapData;
  private readonly awake = new Set<string>();
  /** Dipanggil untuk tiap kanopi baru. */
  onCover: ((c: Cover) => void) | null = null;

  constructor(map: MapData, terrain: Terrain) {
    const h = this.h = (x: number, z: number) => terrain.height(x, z);
    this.map = map;
    const each = (d: number[], fn: (x: number, z: number, rot: number) => void) => { for (let i = 0; i < d.length; i += 3) fn(d[i], d[i + 1], d[i + 2]); };
    const slab = (x: number, z: number, rot: number, hx: number, hz: number, y: number, fwd = 0) => this.add({ x: x + Math.sin(rot) * fwd, z: z + Math.cos(rot) * fwd, cos: Math.cos(rot), sin: -Math.sin(rot), hx, hz, y: h(x, z) + y });
    each(map.decor.tenda, (x, z, r) => slab(x, z, r, 1.75, 1.35, 2.3, 0.1));
    each(map.decor.gerobak, (x, z, r) => slab(x, z, r, 0.9, 0.5, 1.85));
    const hut = map.places.find((p) => p.id === 'babancong');
    if (hut) slab(hut.x, hut.z, 0, 3.4, 3.4, 4.9);
  }

  /** Siapkan penutup bangunan di sekitar titik ini; petak yang sudah pernah disiapkan dilewati. */
  stream(x: number, z: number, r = 150, most = 1): void {
    for (let a = Math.floor((x - r) / 100); a <= Math.floor((x + r) / 100); a++) for (let b = Math.floor((z - r) / 100); b <= Math.floor((z + r) / 100); b++) { const k = `${a},${b}`; if (this.awake.has(k)) continue; this.awake.add(k); for (const q of this.map.chunks[k]?.buildings ?? []) this.house(q); if (this.map.chunks[k] && --most <= 0) return; }
  }
  private house(b: Building): void {
    const { h } = this;
    const r = b.ring, n = r.length / 2;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, g = 0;
    for (let i = 0; i < n; i++) { x0 = Math.min(x0, r[i * 2]); x1 = Math.max(x1, r[i * 2]); z0 = Math.min(z0, r[i * 2 + 1]); z1 = Math.max(z1, r[i * 2 + 1]); g += h(r[i * 2], r[i * 2 + 1]) / n; }
    this.add({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, cos: 1, sin: 0, hx: (x1 - x0) / 2, hz: (z1 - z0) / 2, y: g + b.h, ring: r });
    if (!b.shop) return;
    for (let i = 0; i < n; i++) {
      if (b.walls[i] !== 'f') continue;
      const ax = r[i * 2], az = r[i * 2 + 1], k = (i + 1) % n, bx = r[k * 2], bz = r[k * 2 + 1], l = Math.hypot(bx - ax, bz - az);
      if (l < 2.2) continue;
      const dx = (bx - ax) / l, dz = (bz - az) / l, nx = dz, nz = -dx, y = g + Math.min(2.75, b.h - 0.3);
      this.add({ x: (ax + bx) / 2 + nx * 0.7, z: (az + bz) / 2 + nz * 0.7, cos: dx, sin: dz, hx: l / 2, hz: 0.7, y });
      for (let d = 1; d < l; d += 1.3) this.spots.push({ x: ax + dx * d + nx * 0.62, z: az + dz * d + nz * 0.62, yaw: Math.atan2(nx, nz), taken: false });
    }
  }

  private add(c: Cover): void {
    this.covers.push(c);
    if (!c.ring) this.onCover?.(c);
    const r = c.ring ? Math.max(c.hx, c.hz) : Math.hypot(c.hx, c.hz);
    for (let i = Math.floor((c.x - r) / 12); i <= Math.floor((c.x + r) / 12); i++) for (let j = Math.floor((c.z - r) / 12); j <= Math.floor((c.z + r) / 12); j++) {
      const k = i * 65536 + j, a = this.grid.get(k);
      if (a) a.push(c); else this.grid.set(k, [c]);
    }
  }

  /** Tinggi penutup tertinggi di titik ini, atau -1000 kalau terbuka. */
  top(x: number, z: number): number {
    let best = -1000;
    for (const c of this.grid.get(Math.floor(x / 12) * 65536 + Math.floor(z / 12)) ?? []) {
      if (c.y <= best) continue;
      const dx = x - c.x, dz = z - c.z;
      if (Math.abs(dx * c.cos + dz * c.sin) > c.hx || Math.abs(dz * c.cos - dx * c.sin) > c.hz) continue;
      if (c.ring && !inside(x, z, c.ring)) continue;
      best = c.y;
    }
    return best;
  }

  /** true kalau kepala di titik ini kehujanan. */
  exposed(x: number, y: number, z: number): boolean { return this.top(x, z) < y; }

  nearest(x: number, z: number, max: number): Shelter['spots'][number] | null {
    let best = max, out = null;
    for (const s of this.spots) { if (s.taken) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < best) { best = d; out = s; } }
    return out;
  }
}

function inside(x: number, z: number, r: number[]): boolean {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
}
