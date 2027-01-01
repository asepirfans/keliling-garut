import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import type { MapData } from '../shared/map-types.ts';
import { Inertia, Pose } from '../src/actor/motion.ts';
import { Nav } from '../src/city/nav.ts';
import { Glide } from '../src/core/spring.ts';
import { Solids } from '../src/world/solids.ts';

const map = JSON.parse(readFileSync('public/map/map.json', 'utf8')) as MapData;
const solids = new Solids(map, { height: () => 0 } as never), nav = new Nav({ roads: map.roads, buildings: Object.values(map.chunks).flatMap((c) => c.buildings) }, solids);

test('laju pemain sama di 10 dan 60 FPS dan tidak melewati target', () => {
  const run = (fps: number) => { const g = new Glide(); let x = 0, top = 0; for (let i = 0; i < 2 * fps; i++) { g.toward(4.4, 0, 0.18, 1 / fps); x += g.x / fps; top = Math.max(top, g.x); } return { x, top }; };
  expect(Math.abs(run(10).x - run(60).x)).toBeLessThan(0.35);
  expect(run(60).top).toBeLessThanOrEqual(4.4001);
});

test('pergantian gerak tidak menyentak: pose pertama sama dengan pose terakhir', () => {
  const a = new Pose(1), b = new Pose(1), i = new Inertia(1), q = Math.SQRT1_2;
  a.rot.set([0, 0, 0, 1]); a.hip.set([0, 1, 0]);
  b.rot.set([0, q, 0, q]); b.hip.set([0, 0.6, 0]);
  i.start(a, a, b, 1 / 60, 0.1);
  const first = new Pose(1); first.copy(b); i.apply(first, 1e-6);
  expect(Math.abs(first.rot[3])).toBeCloseTo(1, 3);
  expect(first.hip[1]).toBeCloseTo(1, 3);
  let p = first;
  for (let k = 0; k < 60; k++) { p = new Pose(1); p.copy(b); i.apply(p, 1 / 60); }
  expect(p.rot[1]).toBeCloseTo(q, 2);
  expect(p.hip[1]).toBeCloseTo(0.6, 2);
});

test('jalur warga tidak pernah menembus dinding atau perabot', () => {
  let found = 0, asked = 0;
  for (let i = 0; i < 80; i++) {
    const a = nav.open(Math.sin(i * 2.4) * i * 4, Math.cos(i * 2.4) * i * 4, true), b = a && nav.open(a.x + Math.sin(i) * 40, a.z + Math.cos(i) * 40, true);
    const path = a && b ? nav.path(a.x, a.z, b.x, b.z) : [];
    if (!a || !b || Math.hypot(b.x - a.x, b.z - a.z) < 3) continue;
    asked++;
    if (path.length < 2) continue;
    found++;
    for (let k = 1; k < path.length; k++) for (let t = 0; t <= 1; t += 0.02) {
      const x = path[k - 1].x + (path[k].x - path[k - 1].x) * t, z = path[k - 1].z + (path[k].z - path[k - 1].z) * t, [px, pz] = solids.push(x, z, 0.1);
      expect(Math.hypot(px - x, pz - z)).toBeLessThan(0.02);
    }
  }
  expect(asked).toBeGreaterThan(30);
  expect(found / asked).toBeGreaterThan(0.8);
});
