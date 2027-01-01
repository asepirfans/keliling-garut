import type { MapData, Road } from '../../shared/map-types.ts';

const CELL = 60;
/** Ruas jalan per kotak 60 m, supaya mencari jalan terdekat tidak menyapu seluruh kabupaten. */
export class RoadIndex {
  private readonly cells = new Map<number, { road: Road; i: number }[]>();
  constructor(map: MapData) {
    for (const road of map.roads) for (let i = 2; i < road.pts.length; i += 2) {
      const [ax, az, bx, bz] = road.pts.slice(i - 2, i + 2);
      for (let x = Math.floor((Math.min(ax, bx) - 14) / CELL); x <= Math.floor((Math.max(ax, bx) + 14) / CELL); x++) for (let z = Math.floor((Math.min(az, bz) - 14) / CELL); z <= Math.floor((Math.max(az, bz) + 14) / CELL); z++) { const k = x * 65536 + z, a = this.cells.get(k); if (a) a.push({ road, i }); else this.cells.set(k, [{ road, i }]); }
    }
  }
  /** Ruas yang lewat dalam kira-kira 14 m dari titik ini. */
  at(x: number, z: number): { road: Road; i: number }[] { return this.cells.get(Math.floor(x / CELL) * 65536 + Math.floor(z / CELL)) ?? []; }
  /** Semua ruas dalam jarak ini, boleh berulang. */
  *near(x: number, z: number, r: number): Generator<{ road: Road; i: number }> { for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) yield* this.cells.get(a * 65536 + b) ?? []; }
}
/** Jarak titik ke ruas ke-i jalan ini. */
export function away(r: Road, i: number, x: number, z: number): number {
  const ax = r.pts[i - 2], az = r.pts[i - 1], dx = r.pts[i] - ax, dz = r.pts[i + 1] - az, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1);
  return Math.hypot(x - ax - t * dx, z - az - t * dz);
}

const shared = new WeakMap<MapData, RoadIndex>();
/** Indeks jalan peta ini; dibuat sekali dan dipakai bersama. */
export function roadIndex(map: MapData): RoadIndex { let i = shared.get(map); if (!i) shared.set(map, i = new RoadIndex(map)); return i; }
