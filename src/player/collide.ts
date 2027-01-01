import type { Building } from '../../shared/map-types.ts';

const bounds = (r: number[]): number[] => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < r.length; i += 2) { a = Math.min(a, r[i]); c = Math.max(c, r[i]); b = Math.min(b, r[i + 1]); d = Math.max(d, r[i + 1]); } return [a, b, c, d]; };
/** Kotak batas bangunan, disimpan supaya tabrakan tidak memeriksa sisi rumah yang jauh. */
export const boxOf = (b: Building): number[] => (b.box ??= bounds(b.ring));

/** Dorong lingkaran keluar dari tapak bangunan. Sementara, diganti Rapier di Tahap 2. */
export function pushOut(x: number, z: number, radius: number, buildings: Building[]): [number, number] {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const b of buildings) {
      const q = boxOf(b), ring = b.ring;
      if (x < q[0] - radius || x > q[2] + radius || z < q[1] - radius || z > q[3] + radius) continue;
      let best = Infinity, px = 0, pz = 0, inside = false;
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const ax = ring[j], az = ring[j + 1], bx = ring[i], bz = ring[i + 1], dx = bx - ax, dz = bz - az;
        const t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0), 1);
        const qx = ax + t * dx, qz = az + t * dz, d = Math.hypot(x - qx, z - qz);
        if (d < best) { best = d; px = qx; pz = qz; }
        if (bz > z !== az > z && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
      }
      if (!inside && best >= radius) continue;
      if (best < 1e-6) { x += radius; moved = true; continue; }
      const k = ((inside ? -1 : 1) * radius) / best;
      x = px + (x - px) * k;
      z = pz + (z - pz) * k;
      moved = true;
    }
    if (!moved) break;
  }
  return [x, z];
}
