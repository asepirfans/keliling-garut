import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { chunkKey, type MapData } from '../shared/map-types.ts';
import { Heightfield, Terrain } from '../shared/heightfield.ts';
import { pack, unpack } from '../shared/padat.ts';
import { join, spans } from '../src/world/data.ts';
import { barang } from '../src/actor/barang.ts';
import { Harian } from '../src/game/harian.ts';
import { fresh } from '../src/game/state.ts';
import { RoadGraph } from '../src/city/roads.ts';
import naskah from '../src/game/suara.json';

const file = readFileSync('public/map/jalur.bin'), out = unpack(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, chunkKey), kota = JSON.parse(readFileSync('public/map/map.json', 'utf8')) as MapData;
const jalur = { ...out }, route = out.route;

test('jalan raya tersambung dari kota sampai Kadungora', () => {
  for (const r of jalur.roads) r.out = true;
  const g = new RoadGraph([...kota.roads, ...jalur.roads], () => true), a = g.nearest(66, 14), end = jalur.places.find((p) => p.id === 'kadungora')!, b = g.nearest(end.x, end.z), path = g.route(a, b, true);
  expect(path.length).toBeGreaterThan(50);
  let far = 0;
  for (let i = 1; i < path.length; i++) far += Math.hypot(g.nodes[path[i]].x - g.nodes[path[i - 1]].x, g.nodes[path[i]].z - g.nodes[path[i - 1]].z);
  expect(far).toBeGreaterThan(14000);
  expect(far).toBeLessThan(22000);
});

test('Tarogong, Leuweung Tiis, Leles, dan Kadungora berurutan ke utara dan dekat jalan raya', () => {
  const at = (id: string) => jalur.places.find((p) => p.id === id)!;
  const z = ['tarogong', 'leuweungtiis', 'leles', 'kadungora'].map((id) => at(id).z);
  expect([...z].sort((p, q) => q - p)).toEqual(z);
  for (const id of ['tarogong', 'leuweungtiis', 'leles', 'kadungora']) { let d = 1e9; for (let i = 0; i < route.length; i += 2) d = Math.min(d, Math.hypot(route[i] - at(id).x, route[i + 1] - at(id).z)); expect(d, id).toBeLessThan(420); }
});

test('bangunan luar kota tidak menutupi jalan raya', () => {
  const ring = Object.values(jalur.chunks).flatMap((c) => c.buildings).map((b) => b.ring);
  const inside = (r: number[], x: number, z: number) => { let c = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; };
  let hit = 0;
  for (let i = 0; i < route.length; i += 2) if (ring.some((r) => Math.abs(r[0] - route[i]) < 60 && Math.abs(r[1] - route[i + 1]) < 60 && inside(r, route[i], route[i + 1]))) hit++;
  expect(hit).toBeLessThan(route.length / 2 / 100);
});

test('semua kunci obrolan yang dipakai kode punya rekaman', () => {
  const src = ['obrolan', 'ojol', 'angkot', 'domba', 'indoor', 'kegiatan', 'ride'].map((f) => readFileSync(`src/game/${f}.ts`, 'utf8')).join('\n');
  const all = new Set([...Object.keys(naskah.umum), ...Object.values(naskah.khusus).flatMap((k) => Object.keys(k))]);
  const used = [...src.matchAll(/'((?:di|jam|cuaca|aa|crita|hidup|tarka|kabar|ob|numpang|kiri|naik|nampi|siap|chat|awas|hujan|ojek)\.[\w.]+)'/g)].map((m) => m[1]);
  expect(used.length).toBeGreaterThan(50);
  expect(used.filter((k) => !all.has(k))).toEqual([]);
});

test('benda kegiatan ringan dan berwarna', () => {
  let total = 0;
  for (const n of ['piring', 'nasigoreng', 'masakan', 'mi', 'kuah', 'sate', 'pincuk', 'gelas', 'gayung', 'sapu', 'bola'] as const) { const g = barang(n).geometry, c = g.getAttribute('position').count; total += c / 3; expect(g.getAttribute('color').count, n).toBe(c); expect(c / 3, n).toBeLessThan(13000); }
  expect(total).toBeGreaterThan(100);
});

test('tantangan harian: tiga berbeda, tetap sehari, berganti esoknya, dan membayar sekali', async () => {
  const save = { ...fresh(), hari: 3 }, paid: number[] = [], toast = () => undefined;
  save.cerita.m = 13;
  const g = { save, domba: { left: 5 }, life: { rep: toast }, earn: (n: number) => paid.push(n), persist: toast, d2: { hud: { toast, reward: toast }, sound: { music: { sting: toast } } } } as never, h = new Harian(g), first = h.list.map((q) => q.text);
  expect(new Set(first).size).toBe(3);
  expect(h.list.map((q) => q.text)).toEqual(first);
  const ids = [...save.harian!.tugas];
  for (const id of ids) for (let i = 0; i < 9; i++) h.mark(id);
  await new Promise((r) => setTimeout(r, 1900));
  expect(h.list.every((q) => q.now === q.need)).toBe(true);
  expect(paid.filter((n) => n < 50000).length).toBe(3);
  expect(paid.filter((n) => n === 50000).length).toBeGreaterThan(0);
  save.hari = 4;
  expect(h.list.every((q) => q.now === 0)).toBe(true);
});

test('kota penuh: jumlah bangunan dan panjang jalan sesuai OSM, dan format padat tidak merusak data', () => {
  const all = Object.values(out.chunks).flatMap((c) => c.buildings);
  expect(all.length).toBeGreaterThan(31000);
  let km = 0;
  for (const r of out.roads) for (let i = 2; i < r.pts.length; i += 2) km += Math.hypot(r.pts[i] - r.pts[i - 2], r.pts[i + 1] - r.pts[i - 1]) / 1000;
  expect(km).toBeGreaterThan(400);
  const again = unpack(pack(out, chunkKey).buffer as ArrayBuffer, chunkKey), b = Object.values(again.chunks).flatMap((c) => c.buildings);
  expect(b.length).toBe(all.length);
  const pick = all[1234], same = b.find((q) => q.id === pick.id)!;
  expect(same.ring).toEqual(pick.ring); expect(same.walls).toBe(pick.walls); expect(same.h).toBe(pick.h);
  expect(again.roads[500].pts).toEqual(out.roads[500].pts);
});

test('tempat penting Garut Kota ada di letak aslinya', () => {
  const at = (id: string) => out.places.find((p) => p.id === id);
  for (const [id, lat, lon] of [['terminal', -7.2019, 107.9061], ['simpanglima', -7.1998, 107.888], ['suci', -7.216, 107.9211]] as const) { const p = at(id)!, dx = (lon - 107.900889) * 110440 - p.x, dz = -(lat + 7.216139) * 110574 - p.z; expect(Math.hypot(dx, dz), id).toBeLessThan(150); }
});

test('jembatan membentang di atas sungai, dan jalan tanpa jembatan tidak ikut terkeruk', () => {
  const flat = (half: number) => new Heightfield(new Int16Array(9), 3, half, 1), t = new Terrain(flat(1000), flat(30000));
  t.shape([{ w: 22, pts: [-300, 0, 300, 0] }], [{ w: 10, pts: [0, -12, 0, 12] }], [{ pts: [100, -80, 100, 80], width: 8 }]);
  expect(t.ground(50, 0)).toBeLessThan(-3); expect(t.height(50, 0)).toBeLessThan(-3);
  expect(t.ground(0, 0)).toBeLessThan(-3); expect(t.height(0, 0)).toBeGreaterThan(-0.1);
  for (let z = -40; z <= 40; z += 0.5) expect(Math.abs(t.height(0, z + 0.5) - t.height(0, z)), `langkah di ${z}`).toBeLessThan(0.12);
  expect(Math.abs(t.height(100, 0))).toBeLessThan(0.01);
  expect(t.height(0, 60)).toBe(0);
});

test('jembatan yang dipecah OSM disambung lagi, termasuk yang di pusat kota', () => {
  const m = structuredClone(kota); join(m, { ...out, roads: structuredClone(out.roads) });
  const s = spans(m.roads);
  expect(s.length).toBeGreaterThan(50);
  expect(s.some((q) => { let d = 1e9; for (let i = 0; i < q.pts.length; i += 2) d = Math.min(d, Math.hypot(q.pts[i] + 218, q.pts[i + 1] + 630)); return d < 40; })).toBe(true);
});
