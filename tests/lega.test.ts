import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { chunkKey, type MapData } from '../shared/map-types.ts';
import { unpack } from '../shared/padat.ts';
import { join } from '../src/world/data.ts';
import { enliven } from '../src/world/suasana.ts';
import { tidy } from '../src/world/landmarks.ts';

const dir = new URL('../public/map/', import.meta.url).pathname, map = JSON.parse(readFileSync(`${dir}map.json`, 'utf8')) as MapData, bin = readFileSync(`${dir}jalur.bin`);
join(map, unpack(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer, chunkKey));
tidy(map); enliven(map);
const inside = (x: number, z: number, r: number[]): boolean => { let o = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) o = !o; return o; };

it('tidak ada rumah di badan jalan', () => {
  const grid = new Map<string, number[][]>();
  for (const c of Object.values(map.chunks)) for (const { ring: r } of c.buildings) {
    const xs = r.filter((_, i) => i % 2 === 0), zs = r.filter((_, i) => i % 2);
    for (let x = Math.floor(Math.min(...xs) / 40); x <= Math.floor(Math.max(...xs) / 40); x++) for (let z = Math.floor(Math.min(...zs) / 40); z <= Math.floor(Math.max(...zs) / 40); z++) { const k = `${x},${z}`, a = grid.get(k); if (a) a.push(r); else grid.set(k, [r]); }
  }
  let metres = 0, edge = 0, axis = 0;
  for (const r of map.roads) for (let i = 2; i < r.pts.length; i += 2) {
    const [ax, az, bx, bz] = r.pts.slice(i - 2, i + 2), l = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / l, dz = (bz - az) / l;
    for (let t = 0; t < l; t += 2) {
      metres += 2;
      const hit = (o: number) => { const x = ax + dx * t + dz * o, z = az + dz * t - dx * o; return (grid.get(`${Math.floor(x / 40)},${Math.floor(z / 40)}`) ?? []).some((q) => inside(x, z, q)); };
      if (hit(0)) axis++; else if (hit(r.width * 0.45) || hit(-r.width * 0.45)) edge++;
    }
  }
  expect(metres).toBeGreaterThan(400000);
  expect(axis).toBe(0);
  expect(edge / (metres / 2)).toBeLessThan(0.0005);
});

it('benda pinggir jalan tidak berdiri di aspal', () => {
  const bad: string[] = [], roads = map.roads.filter((r) => !r.foot);
  const cells = new Map<string, number[][]>();
  for (const r of roads) for (let i = 2; i < r.pts.length; i += 2) { const s = [...r.pts.slice(i - 2, i + 2), r.width / 2]; for (let x = Math.floor((Math.min(s[0], s[2]) - 8) / 40); x <= Math.floor((Math.max(s[0], s[2]) + 8) / 40); x++) for (let z = Math.floor((Math.min(s[1], s[3]) - 8) / 40); z <= Math.floor((Math.max(s[1], s[3]) + 8) / 40); z++) { const k = `${x},${z}`, a = cells.get(k); if (a) a.push(s); else cells.set(k, [s]); } }
  for (const k of ['pohon', 'becak', 'rakbaju', 'motor', 'tiang', 'gerobak', 'tenda', 'mobil'] as const) { const d = map.decor[k]; for (let i = 0; i < d.length; i += 3) for (const [ax, az, bx, bz, h] of cells.get(`${Math.floor(d[i] / 40)},${Math.floor(d[i + 1] / 40)}`) ?? []) { const dx = bx - ax, dz = bz - az, t = Math.min(Math.max(((d[i] - ax) * dx + (d[i + 1] - az) * dz) / (dx * dx + dz * dz || 1), 0), 1); if (Math.hypot(d[i] - ax - t * dx, d[i + 1] - az - t * dz) < h - 0.15) bad.push(`${k} ${d[i] | 0},${d[i + 1] | 0}`); } }
  expect(bad).toEqual([]);
});
