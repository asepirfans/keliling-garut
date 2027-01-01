import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { MapData } from '../shared/map-types.ts';
import { DISHES, dishAt } from '../src/game/food.ts';
import { levelOf, titleOf } from '../src/game/rank.ts';
import { pushOut } from '../src/player/collide.ts';
import { strokes } from '../src/world/letters.ts';
import { tidy } from '../src/world/landmarks.ts';

const raw = () => JSON.parse(readFileSync('public/map/map.json', 'utf8')) as MapData;

test('ruko pengisi tidak menimpa bangunan OSM dan selalu ditandai perkiraan', () => {
  const before = raw(), after = raw();
  tidy(after);
  const old = Object.values(before.chunks).flatMap((c) => c.buildings), fresh = Object.values(after.chunks).flatMap((c) => c.buildings).filter((b) => b.id.startsWith('isi/'));
  expect(fresh.length).toBeGreaterThan(40);
  for (const b of fresh) {
    expect(b.hSource).toBe('estimate');
    const x = (b.ring[0] + b.ring[4]) / 2, z = (b.ring[1] + b.ring[5]) / 2, near = old.filter((o) => Math.hypot(o.ring[0] - x, o.ring[1] - z) < 80), [qx, qz] = pushOut(x, z, 0.5, near);
    expect(Math.hypot(qx - x, qz - z)).toBeLessThan(1e-6);
  }
});

test('PKL tidak ada lagi di Jl. Ahmad Yani dan semua jajanan ada penjualnya', () => {
  const map = raw();
  tidy(map);
  const yani = map.roads.filter((r) => r.name === 'Jalan Jenderal Ahmad Yani');
  for (const k of ['gerobak', 'tenda'] as const) for (let i = 0; i < map.decor[k].length; i += 3) for (const r of yani) for (let p = 0; p < r.pts.length; p += 2) expect(Math.hypot(r.pts[p] - map.decor[k][i], r.pts[p + 1] - map.decor[k][i + 1])).toBeGreaterThan(11);
  const n = (map.decor.gerobak.length + map.decor.tenda.length) / 3, sold = new Set(Array.from({ length: n }, (_, i) => dishAt(i).id));
  expect(sold.size).toBe(DISHES.length - 1); // dodol dijual Teh Euis
});

test('tingkat nama baik naik bertahap dan huruf papan nama lengkap', () => {
  expect(titleOf(0)).toBe('Urang Anyar');
  expect(levelOf(30)).toBe(1);
  expect(levelOf(99999)).toBe(6);
  for (const t of ['ALUN-ALUN GARUT', 'MASJID AGUNG GARUT', 'PENDOPO', 'STASIUN GARUT', 'WELCOME TO GARUT', 'SWISS VAN JAVA', 'DOMBA GARUT']) for (const c of t.replace(/ /g, '')) expect(strokes(c).lines.length, c).toBeGreaterThan(0);
});
