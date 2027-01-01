import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { chunkKey, type MapData } from '../shared/map-types.ts';
import { unpack } from '../shared/padat.ts';
import { LAPAK } from '../src/city/models.ts';
import { join } from '../src/world/data.ts';
import data from '../src/world/satwa.json';
import { enliven, label } from '../src/world/suasana.ts';

test('nomor bentuk lapak tetap cocok setelah ada lapak yang disingkirkan', () => {
  const dir = new URL('../public/map/', import.meta.url).pathname, map = JSON.parse(readFileSync(`${dir}map.json`, 'utf8')) as MapData, bin = readFileSync(`${dir}jalur.bin`);
  join(map, unpack(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer, chunkKey));
  enliven(map);
  const d = map.decor.lapak!, before = [...LAPAK];
  expect(d.length).toBe(LAPAK.length * 3);
  expect(new Set(before).size).toBe(4);
  // Tidak ada lapak yang menutup aspal.
  for (let i = 0; i < d.length; i += 3) for (const r of map.roads) if (!r.foot) for (let k = 2; k < r.pts.length; k += 2) {
    const [ax, az, bx, bz] = r.pts.slice(k - 2, k + 2); if (Math.min(Math.abs(ax - d[i]), Math.abs(bx - d[i])) > 60 && Math.abs((ax + bx) / 2 - d[i]) > 200) continue;
    const dx = bx - ax, dz = bz - az, t = Math.min(Math.max(((d[i] - ax) * dx + (d[i + 1] - az) * dz) / (dx * dx + dz * dz || 1), 0), 1); expect(Math.hypot(d[i] - ax - t * dx, d[i + 1] - az - t * dz)).toBeGreaterThan(r.width / 2);
  }
  d.splice(30, 3); label(map);
  expect(LAPAK).toEqual([...before.slice(0, 10), ...before.slice(11)]);
}, 60000);

test('berkas hewan sesuai daftarnya', () => {
  const size = readFileSync(new URL('../public/models/satwa.bin', import.meta.url)).length;
  expect(size).toBe(data.kinds.length * data.tri * 18 + data.rows * data.v * 9 + data.tri * 3);
  for (const k of data.kinds) for (const p of ['jalan', 'lari', 'diam', 'duduk']) expect(Object.keys(k.rows), k.name).toContain(p);
});
