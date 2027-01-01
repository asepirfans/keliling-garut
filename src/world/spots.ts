import { sekilas, sekitar } from '../../shared/petak.ts';
import { roadIndex } from '../city/index.ts';
import type { Building, MapData } from '../../shared/map-types.ts';
import { pushOut } from '../player/collide.ts';
import type { Spots } from '../game/game.ts';

type Near = (x: number, z: number) => Building[];

/** Titik kosong di tepi jalan kendaraan terdekat, menghadap jalan. */
export function roadside(map: MapData, near: Near, x: number, z: number, roomy?: (x: number, z: number) => boolean): { x: number; z: number; yaw: number } {
  const index = roadIndex(map);
  let best = Infinity, out = { x, z, yaw: 0 };
  // Putaran pertama hanya menerima titik yang lega (ruang 1,1 m untuk badan dan kamera); kalau tidak ada, yang penting muat.
  for (const strict of roomy ? [true, false] : [false]) {
    for (const reach of strict ? [70, 160] : [70, 260, 1200]) {
      for (const { road: r, i } of index.near(x, z, reach)) {
        if (r.foot || r.bridge || r.width < 3.4) continue;
        const ax = r.pts[i - 2], az = r.pts[i - 1], dx = r.pts[i] - ax, dz = r.pts[i + 1] - az, l = Math.hypot(dx, dz) || 1;
        const t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (l * l), 0), 1), qx = ax + dx * t, qz = az + dz * t, d = Math.hypot(x - qx, z - qz);
        if (d >= best || (!r.out && Math.hypot(qx, qz) > map.playRadius - 25)) continue;
        const s = (x - qx) * dz - (z - qz) * dx >= 0 ? 1 : -1, nx = (dz / l) * s, nz = (-dx / l) * s, o = r.width / 2 + 0.8;
        const px = qx + nx * o, pz = qz + nz * o, [a, b] = pushOut(px, pz, strict ? 1.1 : 0.35, near(px, pz));
        if (Math.hypot(a - px, b - pz) > (strict ? 0.02 : 0.4) || (strict && !roomy!(px, pz))) continue;
        best = d;
        out = { x: px, z: pz, yaw: Math.atan2(-nx, -nz) };
      }
      if (best < reach) break;
    }
    if (best < Infinity) break;
  }
  return out;
}

export function makeSpots(map: MapData, near: Near, roomy?: (x: number, z: number) => boolean): Spots {
  const plaza = map.places.find((p) => p.id === 'alun')!;
  // Lapak dodol terdekat ke alun-alun dari hasil penempatan; penjual berdiri di belakang meja.
  const d = map.decor.dodol;
  let at = 0;
  for (let i = 0; i < d.length; i += 3) if (Math.hypot(d[i] - plaza.x, d[i + 1] - plaza.z) < Math.hypot(d[at] - plaza.x, d[at + 1] - plaza.z)) at = i;
  const yaw = d[at + 2];
  // Kos: rumah tinggal terdekat di sebelah timur alun-alun.
  const homes = sekitar(map, 480).flatMap(sekilas).filter((b) => Math.max(Math.abs(b.ring[0]), Math.abs(b.ring[1])) < 480 && !b.shop && b.area > 60 && b.area < 220 && b.type === 'yes');
  const kos = homes.map((b) => ({ x: b.ring[0], z: b.ring[1] })).sort((a, b) => Math.hypot(a.x - plaza.x - 70, a.z - plaza.z) - Math.hypot(b.x - plaza.x - 70, b.z - plaza.z))[0];
  const named = ['Jalan Siliwangi', 'Jalan Guntur', 'Jalan Pramuka', 'Jalan Cikuray', 'Jalan Bank'];
  const stops = named.flatMap((name) => {
    const pts = map.roads.filter((r) => !r.out && r.name === name && r.width >= 4.5).flatMap((r) => r.pts.flatMap((_, i) => (i % 2 ? [] : [{ x: r.pts[i], z: r.pts[i + 1] }]))).filter((p) => Math.hypot(p.x, p.z) < map.playRadius - 60);
    if (!pts.length) return [];
    const s = roadside(map, near, pts[Math.floor(pts.length / 2)].x, pts[Math.floor(pts.length / 2)].z, roomy);
    return [{ x: s.x, z: s.z, name }];
  });
  const station = map.places.find((p) => p.id === 'stasiun');
  if (station) { const s = roadside(map, near, station.x, station.z, roomy); stops.push({ x: s.x, z: s.z, name: station.name }); }
  const k = roadside(map, near, kos.x, kos.z, roomy);
  return { kos: { x: k.x, z: k.z }, dodol: { x: d[at] - Math.sin(yaw) * 0.75, z: d[at + 1] - Math.cos(yaw) * 0.75, yaw }, stops };
}
