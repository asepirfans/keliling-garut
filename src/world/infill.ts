import { sekilas, sekitar } from '../../shared/petak.ts';
import { chunkKey, type Building, type MapData } from '../../shared/map-types.ts';
import { pushOut } from '../player/collide.ts';

/** Jalan niaga yang aslinya berderet ruko, tetapi bangunannya belum lengkap di OSM. */
const STREETS = new Set(['Jalan Jenderal Ahmad Yani', 'Jalan Siliwangi', 'Jalan Cimanuk', 'Jalan Pramuka', 'Jalan Guntur', 'Jalan Bank']);

/**
 * Isi celah di jalan niaga dengan ruko generik supaya suasananya padat seperti aslinya.
 * Bentuk dan letaknya perkiraan, ditandai `isi/` pada id dan `estimate` pada sumber tinggi.
 */
export function infill(map: MapData, reserved: (x: number, z: number) => boolean): number {
  const grid = new Map<string, Building[]>();
  const add = (b: Building) => { for (let i = 0; i < b.ring.length; i += 2) { const k = `${Math.floor(b.ring[i] / 40)},${Math.floor(b.ring[i + 1] / 40)}`, a = grid.get(k); if (!a) grid.set(k, [b]); else if (!a.includes(b)) a.push(b); } };
  const near = (x: number, z: number) => { const o: Building[] = []; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) o.push(...(grid.get(`${Math.floor(x / 40) + i},${Math.floor(z / 40) + j}`) ?? [])); return o; };
  for (const c of sekitar(map, map.playRadius)) sekilas(c).forEach(add);
  const roads = map.roads.filter((r) => !r.out).flatMap((r) => { const o: number[][] = []; for (let i = 2; i < r.pts.length; i += 2) o.push([...r.pts.slice(i - 2, i + 2), r.foot ? r.width / 2 + 0.6 : r.width / 2 + 1.7]); return o; });
  // Ruas jalan per petak 40 m: tiap titik hanya diperiksa terhadap jalan di dekatnya.
  const petak = new Map<number, number[][]>(), nomor = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;
  for (const q of roads) { const [ax, az, bx, bz, w] = q; for (let i = Math.floor((Math.min(ax, bx) - w) / 40); i <= Math.floor((Math.max(ax, bx) + w) / 40); i++) for (let j = Math.floor((Math.min(az, bz) - w) / 40); j <= Math.floor((Math.max(az, bz) + w) / 40); j++) { const l = petak.get(nomor(i, j)); if (l) l.push(q); else petak.set(nomor(i, j), [q]); } }
  const onRoad = (x: number, z: number) => (petak.get(nomor(Math.floor(x / 40), Math.floor(z / 40))) ?? []).some(([ax, az, bx, bz, w]) => { const dx = bx - ax, dz = bz - az, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1); return (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2 < w * w; });
  let seed = 4241, n = 0;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const fresh: Building[] = [];
  for (const r of map.roads) {
    if (r.out) continue;
    if (!STREETS.has(r.name ?? '') || r.foot) continue;
    for (let i = 2; i < r.pts.length; i += 2) {
      const [ax, az, bx, bz] = r.pts.slice(i - 2, i + 2), l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l;
      for (const s of [1, -1]) {
        const nx = dz * s, nz = -dx * s; // menjauhi jalan
        for (let t = 1; t < l - 4;) {
          const w = 4.6 + Math.floor(rnd() * 4) * 1.1, d = 9 + rnd() * 5, o = r.width / 2 + 3.1;
          const p = (u: number, v: number): [number, number] => [ax + dx * (t + u * w) + nx * (o + v * d), az + dz * (t + u * w) + nz * (o + v * d)];
          let ok = t + w < l;
          for (let u = 0; ok && u <= 1.001; u += 0.25) for (let v = 0; ok && v <= 1.001; v += 0.2) {
            const [x, z] = p(u, v);
            ok = Math.hypot(x, z) < map.playRadius - 6 && !reserved(x, z) && !onRoad(x, z); if (!ok) break;
            const [qx, qz] = pushOut(x, z, 0.25, near(x, z)); ok = Math.hypot(qx - x, qz - z) < 1e-6;
          }
          if (!ok) { t += 1.2; continue; }
          // Sisi pertama = muka toko. Arah putaran ring dipilih supaya normalnya ke jalan.
          const a = p(0, 0), b = p(1, 0), c = p(1, 1), e = p(0, 1), front = s > 0 ? [a, b, c, e] : [b, a, e, c], levels = rnd() < 0.72 ? 2 : 3;
          const f = front[0], g = front[1], fl = Math.hypot(g[0] - f[0], g[1] - f[1]), out = ((g[1] - f[1]) / fl) * -nx + (-(g[0] - f[0]) / fl) * -nz;
          const ring = (out > 0 ? front : [front[1], front[0], front[3], front[2]]).flat().map((v) => Math.round(v * 100) / 100);
          fresh.push({ id: `isi/${(++n * 7919) % 1000003}`, type: 'retail', h: levels * 3.35 + 0.4, levels, hSource: 'estimate', roof: rnd() < 0.25 ? 'hip' : 'flat', area: w * d, ring, walls: 'fbsb', shop: true });
          t += w + (rnd() < 0.08 ? 1.4 : 0.06);
        }
      }
    }
    for (const b of fresh.splice(0)) { add(b); const k = chunkKey(b.ring[0], b.ring[1]); (map.chunks[k] ??= { buildings: [], trees: [] }).buildings.push(b); inside.push(b); }
  }
  const taken = inside.splice(0), d = map.decor;
  for (const k of Object.keys(d) as (keyof typeof d)[]) {
    const o: number[] = [];
    for (let i = 0; i < d[k].length; i += 3) { const x = d[k][i], z = d[k][i + 1], close = taken.filter((b) => Math.abs(b.ring[0] - x) < 26 && Math.abs(b.ring[1] - z) < 26), [qx, qz] = pushOut(x, z, k === 'kerb' ? 0.05 : 0.7, close); if (Math.hypot(qx - x, qz - z) < 1e-6) o.push(x, z, d[k][i + 2]); }
    d[k] = o;
  }
  return n;
}
const inside: Building[] = [];
