import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { chunkKey, type MapData } from '../shared/map-types.ts';
import { unpack } from '../shared/padat.ts';
import { RoadGraph } from '../src/city/roads.ts';
import { COURSES, MODES, time } from '../src/game/aksi.ts';
import { through, trackOf } from '../src/game/pembalap.ts';
import { join } from '../src/world/data.ts';

const dir = new URL('../public/map/', import.meta.url).pathname, map = JSON.parse(readFileSync(`${dir}map.json`, 'utf8')) as MapData, bin = readFileSync(`${dir}jalur.bin`);
join(map, unpack(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length) as ArrayBuffer, chunkKey));
const graph = new RoadGraph(map.roads, () => true);

it.each(COURSES)('lintasan $name tersambung, mulus, dan lajunya masuk akal', (c) => {
  const t = trackOf(graph, through(graph, c.stops));
  expect(t.length).toBeGreaterThan(1200);
  expect(t.length).toBeLessThan(7000);
  for (let i = 1; i < t.pts.length; i++) expect(Math.hypot(t.pts[i].x - t.pts[i - 1].x, t.pts[i].z - t.pts[i - 1].z)).toBeLessThan(3.2);
  // Pembalap selalu bisa mengerem sebelum tikungan berikutnya.
  for (let i = 1; i < t.top.length; i++) expect(t.top[i - 1] ** 2 - t.top[i] ** 2).toBeLessThan(2 * 6.5 * 2 + 0.01);
});
it('waktu balapan ditulis menit.detik,persepuluh', () => { expect(time(75.46)).toBe('1.15,4'); });
it('tiap mode seru punya kartu dan gambar di halaman depan', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const m of MODES) { expect(html.split(`data-mode="${m.id}"`)).toHaveLength(3); expect(readFileSync(new URL(`../public/foto/mode-${m.id}.webp`, import.meta.url)).length).toBeGreaterThan(5000); }
});
