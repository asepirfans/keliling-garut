import type { MapData } from '../../shared/map-types.ts';
import type { ClipName } from '../actor/actor.ts';
import type { Crowd } from '../city/crowd.ts';
import type { Solids } from '../world/solids.ts';

export interface Seat { x: number; z: number; y: number; yaw: number; low?: boolean }
const LOUNGE: ClipName[] = ['sit', 'sit2', 'sit3', 'sit4', 'sit6'];
export const lounging = (): ClipName => LOUNGE[Math.floor(Math.random() * LOUNGE.length)];

/** Semua tempat duduk di kota: bangku taman, bangku warung tenda, dan undakan tribun. */
export class Seats {
  private readonly list: Seat[] = [];
  private readonly solids: Solids;

  constructor(map: MapData, solids: Solids, height: (x: number, z: number) => number) {
    this.solids = solids;
    const each = (d: number[], fn: (x: number, z: number, r: number) => void) => { for (let i = 0; i < d.length; i += 3) fn(d[i], d[i + 1], d[i + 2]); };
    const put = (x: number, z: number, r: number, side: number, front: number, up: number, turn = 0) => { const px = x + Math.cos(r) * side + Math.sin(r) * front, pz = z - Math.sin(r) * side + Math.cos(r) * front; this.list.push({ x: px, z: pz, y: height(x, z) + up, yaw: r + turn }); };
    each(map.decor.bangku, (x, z, r) => { put(x, z, r, 0.32, 0.02, 0.47); put(x, z, r, -0.32, 0.02, 0.47); });
    each(map.decor.tenda, (x, z, r) => { for (const s of [-0.9, -0.35, 0.15, 0.65]) put(x, z, r, s, 1.45, 0.46, Math.PI); });
  }

  add(s: Seat): void { this.list.push(s); }

  /** Kursi kosong terdekat, atau undakan setinggi lutut tepat di belakang badan. */
  near(x: number, z: number, yaw: number, crowd: Crowd): Seat | null {
    const taken = (q: Seat) => crowd.people.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 0.42);
    const s = this.list.filter((q) => Math.abs(q.x - x) < 1.3 && Math.abs(q.z - z) < 1.3 && !taken(q)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
    if (s) return s;
    const here = this.solids.floor(x, z);
    for (const t of [yaw + Math.PI, yaw, yaw + Math.PI / 2, yaw - Math.PI / 2]) {
      // Cari bibir undakan ke arah t; duduk membelakanginya.
      for (let d = 0.2; d < 0.95; d += 0.05) {
        const h = this.solids.floor(x + Math.sin(t) * d, z + Math.cos(t) * d) - here;
        if (h > 0.62) break;
        if (h < 0.24) continue;
        const e = d + 0.17;
        return { x: x + Math.sin(t) * e, z: z + Math.cos(t) * e, y: here + h, yaw: t + Math.PI, low: true };
      }
    }
    return null;
  }
}
