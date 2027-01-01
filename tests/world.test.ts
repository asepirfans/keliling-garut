import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Heightfield, Terrain } from '../shared/heightfield.ts';
import type { Building, MapData, TerrainMeta } from '../shared/map-types.ts';
import { FrameLimiter } from '../src/frame-limiter.ts';
import { pushOut } from '../src/player/collide.ts';
import { buildingGeometry } from '../src/world/buildings.ts';

const dir = new URL('../public/map/', import.meta.url).pathname;
const json = <T>(f: string): T => JSON.parse(readFileSync(dir + f, 'utf8')) as T;
const meta = json<TerrainMeta>('terrain.json');
const grid = (g: TerrainMeta['near']) => {
  const b = readFileSync(dir + g.file);
  return new Heightfield(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), g.size, g.half, g.unit);
};
const terrain = new Terrain(grid(meta.near), grid(meta.far), grid(meta.mid!));

describe('terrain', () => {
  it('titik nol setinggi 0 dan kota tidak bergerigi', () => {
    expect(Math.abs(terrain.height(0, 0))).toBeLessThan(0.02);
    for (let a = 0; a < 6.28; a += 0.1) for (let r = 10; r < 500; r += 10) {
      const g = Math.abs(terrain.height(r * Math.cos(a), r * Math.sin(a)) - terrain.height((r + 10) * Math.cos(a), (r + 10) * Math.sin(a))) / 10;
      expect(g).toBeLessThan(0.15);
    }
  });
  it('kisi dekat menyambung mulus ke kisi jauh', () => {
    for (let t = -999; t < 999; t += 37) for (const [x, z] of [[999.9, t], [-999.9, t], [t, 999.9], [t, -999.9]]) {
      expect(Math.abs(terrain.near.sample(x, z) - terrain.mid!.sample(x, z))).toBeLessThan(0.6);
    }
  });
  // Pembanding: elevasi puncak yang umum dikutip. DEM 30 m memang sedikit memangkas puncak.
  it.each([['Gunung Guntur', 2249, 270, 360], ['Gunung Cikuray', 2821, 180, 225], ['Gunung Papandayan', 2665, 225, 270]])('%s: tinggi dan arah', (name, mdpl, from, to) => {
    const p = meta.peaks.find((q) => q.name === name)!;
    expect(Math.abs(p.elevation - mdpl)).toBeLessThan(40);
    expect(p.bearing).toBeGreaterThan(from);
    expect(p.bearing).toBeLessThan(to);
  });
});

const box: Building = { id: 'way/1', type: 'yes', h: 3.2, levels: 1, hSource: 'estimate', roof: 'hip', area: 200, walls: 'ssss', ring: [0, 0, 20, 0, 20, 10, 0, 10] };
describe('bangunan', () => {
  it.each(['hip', 'flat'] as const)('sisi luar atap %s dan dinding menghadap keluar', (roof) => {
    const g = buildingGeometry([{ ...box, roof }], terrain);
    const p = g.getAttribute('position'), n = g.getAttribute('normal');
    let up = 0;
    for (let i = 0; i < p.count; i++) {
      const out = (p.getX(i) - 10) * n.getX(i) + (p.getZ(i) - 5) * n.getZ(i);
      const edge = Math.min(p.getX(i), 20 - p.getX(i), p.getZ(i), 10 - p.getZ(i));
      const parapet = roof === 'flat' && p.getY(i) > 2.6 - 0.05; // sisi dalam pagar atap memang menghadap ke dalam
      if (Math.abs(n.getY(i)) < 0.01 && !parapet && edge < 0.01) expect(out).toBeGreaterThan(0);
      if (n.getY(i) > 0.5) up++;
    }
    expect(up).toBeGreaterThan(5);
  });
  it('atap piramida (tapak bujur sangkar) punya normal yang sah', () => {
    const n = buildingGeometry([{ ...box, ring: [0, 0, 8, 0, 8, 8, 0, 8] }], terrain).getAttribute('normal');
    for (let i = 0; i < n.count; i++) expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 5);
  });
  it('pemain didorong keluar dari tapak', () => {
    const [x, z] = pushOut(10, 1, 0.35, [box]);
    expect(x).toBeCloseTo(10);
    expect(z).toBeCloseTo(-0.35);
    expect(pushOut(10, -5, 0.35, [box])).toEqual([10, -5]);
  });
});

describe.skipIf(!existsSync(`${dir}map.json`))('peta hasil', () => {
  const map = existsSync(`${dir}map.json`) ? json<MapData>('map.json') : null;
  it('semua bangunan masuk akal', () => {
    const all = Object.values(map!.chunks).flatMap((c) => c.buildings);
    expect(all.length).toBeGreaterThan(0);
    for (const b of all) {
      expect(b.ring.length).toBeGreaterThanOrEqual(6);
      expect(b.ring.every(Number.isFinite)).toBe(true);
      expect(b.h).toBeGreaterThanOrEqual(2);
      if (b.hSource === 'estimate') expect(b.levels).toBeLessThanOrEqual(3);
    }
    expect(new Set(all.map((b) => b.id)).size).toBeGreaterThan(all.length * 0.98);
  });
});

describe('kunci FPS', () => {
  it.each([[60, 60, 60], [90, 60, 60], [120, 60, 60], [144, 60, 60], [60, 30, 30], [120, 30, 30], [45, 60, 45]])('layar %i Hz, batas %i -> %i FPS', (hz, cap, expected) => {
    const l = new FrameLimiter();
    let n = 0;
    for (let i = 0; i < hz * 10; i++) if (l.ready(5000 + (i * 1000) / hz, cap)) n++;
    expect(Math.abs(n / 10 - expected)).toBeLessThan(1);
  });
});

it('tabel langit: siang biru, senja memerah, malam gelap', () => {
  const N = 32, raw = new Uint16Array(readFileSync('public/map/langit.bin').buffer.slice(0)), info = JSON.parse(readFileSync('public/map/langit.json', 'utf8')) as { gain: number[]; sinar: number[][] };
  expect(raw.length).toBe(N ** 3 * 4);
  const at = (x: number, y: number, z: number) => [0, 1, 2].map((c) => (raw[((z * N + y) * N + x) * 4 + c] / 65535) ** 2 * info.gain[z]);
  const noon = at(0, N - 1, 28), dusk = at(2, 1, 9), night = at(0, N - 1, 0);
  expect(noon[2]).toBeGreaterThan(noon[0] * 2);
  expect(dusk[0]).toBeGreaterThan(dusk[2] * 2);
  expect(night[2]).toBeLessThan(noon[2] / 20);
  expect(info.sinar[9][0] / info.sinar[9][2]).toBeGreaterThan((info.sinar[28][0] / info.sinar[28][2]) * 2);
});
