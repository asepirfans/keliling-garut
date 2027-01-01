import { RUTE, tampil } from '../src/city/arah.ts';
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { chunkKey, type MapData, type Road } from '../shared/map-types.ts';
import { unpack } from '../shared/padat.ts';
import { Navigator } from '../src/city/arah.ts';
import { roadIndex } from '../src/city/index.ts';
import { RoadGraph } from '../src/city/roads.ts';
import { join } from '../src/world/data.ts';

const make = (roads: Partial<Road>[]) => { const map = { roads: roads.map((r, i) => ({ id: `j${i}`, kind: 'residential', width: 8, widthSource: 'estimate', foot: false, oneway: false, pts: [], ...r })) } as unknown as MapData; return new Navigator(map, new RoadGraph(map.roads, () => true), roadIndex(map), () => []); };
const file = readFileSync('public/map/jalur.bin'), kota = JSON.parse(readFileSync('public/map/map.json', 'utf8')) as MapData;
join(kota, unpack(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, chunkKey));
const nav = new Navigator(kota, new RoadGraph(kota.roads, () => true), roadIndex(kota), () => []);

test('belok kiri dan kanan tidak tertukar (+X ada di kiri saat menghadap +Z)', () => {
  const n = make([{ name: 'Jalan A', pts: [0, 0, 0, 100, 0, 200] }, { name: 'Jalan B', pts: [0, 100, 90, 100] }, { name: 'Jalan C', pts: [0, 100, -90, 100] }]);
  const me = { x: 2, z: 10, yaw: 0, speed: 8 };
  n.update(0.1, me, { x: 80, z: 103 }, true);
  expect(n.trip!.turns.map((t) => t.kind)).toEqual(['kiri']);
  expect(n.advice(me)!.text).toBe('Belok kiri ke Jalan B');
  expect(n.advice(me)!.gap).toBeCloseTo(90, 0);
  n.clear(); n.update(0.1, me, { x: -80, z: 103 }, true);
  expect(n.advice(me)!.text).toBe('Belok kanan ke Jalan C');
  n.clear(); n.update(0.1, me, { x: 0, z: 190 }, true);
  expect(n.trip!.turns).toEqual([]);
});

test('di ruas panjang rute mulai dari posisi pemain, bukan dari ujung jalan di belakangnya', () => {
  const n = make([{ pts: [0, 0, 0, 1000] }]), me = { x: 1, z: 300, yaw: 0, speed: 5 };
  n.update(0.1, me, { x: 0, z: 900 }, true);
  expect(n.trip!.pts[0].z).toBeCloseTo(300, 0);
  expect(n.trip!.length).toBeCloseTo(600, 0);
  for (const p of n.ahead()) expect(p.z).toBeGreaterThan(299);
});

test('rute tidak dihitung ulang selama diikuti, dan dihitung ulang saat keluar jalur', () => {
  const n = make([{ pts: [0, 0, 0, 200, 0, 400] }, { pts: [0, 200, 150, 200, 150, 400, 0, 400] }]), goal = { x: 2, z: 380 };
  n.update(0.1, { x: 1, z: 5, yaw: 0, speed: 10 }, goal, true);
  const first = n.trip;
  for (let z = 5; z < 190; z++) n.update(0.1, { x: 2.5, z, yaw: 0, speed: 10 }, goal, true);
  expect(n.trip).toBe(first);
  expect(n.at).toBeGreaterThan(180);
  for (let x = 0; x < 60; x++) n.update(0.1, { x, z: 200, yaw: Math.PI / 2, speed: 10 }, goal, true);
  expect(n.trip).not.toBe(first);
});

test('bundaran disebut dengan jalan keluarnya, bukan sebagai deretan belokan', () => {
  const at = (id: string) => kota.places.find((p) => p.id === id)!, q = at('simpanglima');
  let seen = 0;
  for (const [ax, az, bx, bz] of [[-1580, -2150, -1300, -1500], [-1300, -1500, -1580, -2150], [-1800, -1800, -1200, -1880], [-1200, -1880, -1650, -1810]]) {
    const t = nav.plan({ x: ax, z: az, yaw: 0, speed: 0 }, { x: bx, z: bz }, true)!, near = t.turns.filter((u) => Math.hypot(u.x - q.x, u.z - q.z) < 60);
    if (!t.pts.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 34)) continue;
    seen++;
    expect(near.filter((u) => u.kind === 'bundaran').length, JSON.stringify(near)).toBe(1);
    expect(near.length).toBeLessThan(3);
  }
  expect(seen).toBeGreaterThan(1);
});

test('200 rute acak di kota: menyambung di jalan, patuh satu arah, dan berakhir di tujuan', () => {
  let seed = 11, legs = 0;
  const far: string[] = [];
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pool = kota.roads.filter((r) => Math.hypot(r.pts[0], r.pts[1]) < 2600 && !r.foot);
  for (let i = 0; i < 200; i++) {
    const a = pool[Math.floor(rnd() * pool.length)].pts, b = pool[Math.floor(rnd() * pool.length)].pts, goal = { x: b[2] + 3, z: b[3] + 3 }, t = nav.plan({ x: a[0] + 2, z: a[1] + 2, yaw: rnd() * 6.28, speed: 0 }, goal, true)!;
    expect(Math.hypot(t.pts.at(-1)!.x - goal.x, t.pts.at(-1)!.z - goal.z)).toBeLessThan(12);
    let off = 0;
    for (let k = 1; k < t.pts.length; k++) if (!t.road[k]) off += Math.hypot(t.pts[k].x - t.pts[k - 1].x, t.pts[k].z - t.pts[k - 1].z);
    if (off > 25) far.push(`${a[0] | 0},${a[1] | 0} ke ${goal.x | 0},${goal.z | 0}: ${off | 0} m`);
    for (const u of t.turns) expect(u.at).toBeLessThanOrEqual(t.length);
    legs += t.turns.length / (t.length / 1000);
  }
  expect(far.length, far.join('; ')).toBeLessThan(5); // sekitar 1% jalan di OSM memang terputus dari yang lain
  expect(legs / 200).toBeLessThan(9); // tidak cerewet
});

test('garis rute: jalan kaki tanpa garis, berkendara dengan garis, tombol selalu bisa memunculkan', () => {
  expect(RUTE.map((m) => [tampil(m, false, 0), tampil(m, true, 0)])).toEqual([[false, true], [true, true], [false, false]]);
  for (const m of RUTE) expect(tampil(m, false, 1)).toBe(true);
});
