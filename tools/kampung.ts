/**
 * Isi permukiman yang rumahnya belum digambar orang di OSM. Citra satelit menunjukkan blok-blok ini kampung rapat beratap
 * genteng; letak dan bentuk tiap rumah di sini PERKIRAAN (berderet mengikuti jalan terdekat, berlapis ke belakang dengan
 * gang di antaranya), hanya di dalam poligon landuse=residential.
 */
import type { Filler, Road } from '../shared/map-types.ts';
import { margin } from './lega.ts';
import type { Point } from './osm.ts';

export interface Land { box: number[]; homes: Point[][]; roads: Road[]; settled: Point[][]; closed: Point[][]; lines: { pts: Point[]; half: number }[]; spots: { x: number; z: number; r: number }[] }

const S = 2; // sel per meter
export function fillVillages({ box, homes, roads, settled, closed, lines, spots }: Land): Filler[] {
  const [x0, x1, z0, z1] = box, W = (x1 - x0) * S, H = (z1 - z0) * S, taken = new Uint8Array(W * H).fill(1);
  /** Garis pindai: isi poligon dengan nilai. */
  const paint = (ring: Point[], v: number, grow = 0): void => {
    const zs = ring.map((p) => p[1]), a = Math.max(Math.floor((Math.min(...zs) - grow - z0) * S), 0), b = Math.min(Math.ceil((Math.max(...zs) + grow - z0) * S), H - 1);
    for (let j = a; j <= b; j++) {
      const z = z0 + (j + 0.5) / S, xs: number[] = [];
      for (let i = 0, k = ring.length - 1; i < ring.length; k = i++) { const [ax, az] = ring[k], [bx, bz] = ring[i]; if (az > z !== bz > z) xs.push(ax + ((bx - ax) * (z - az)) / (bz - az)); }
      xs.sort((p, q) => p - q);
      for (let i = 1; i < xs.length; i += 2) { const p = Math.max(Math.round((xs[i - 1] - grow - x0) * S), 0), q = Math.min(Math.round((xs[i] + grow - x0) * S), W); if (q > p) taken.fill(v, j * W + p, j * W + q); }
    }
  };
  const stroke = (a: Point, b: Point, h: number): void => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = ((b[0] - a[0]) / l) * h, uz = ((b[1] - a[1]) / l) * h;
    paint([[a[0] - ux - uz, a[1] - uz + ux], [b[0] + ux - uz, b[1] + uz + ux], [b[0] + ux + uz, b[1] + uz - ux], [a[0] - ux + uz, a[1] - uz - ux]], 1);
  };
  for (const r of settled) paint(r, 0);
  for (const r of closed) paint(r, 1, 1);
  for (const r of homes) paint(r, 1, 0.35);
  for (const l of lines) for (let i = 1; i < l.pts.length; i++) stroke(l.pts[i - 1], l.pts[i], l.half);
  for (const s of spots) paint([[s.x - s.r, s.z - s.r], [s.x + s.r, s.z - s.r], [s.x + s.r, s.z + s.r], [s.x - s.r, s.z + s.r]], 1);
  for (const r of roads) for (let i = 2; i < r.pts.length; i += 2) stroke([r.pts[i - 2], r.pts[i - 1]], [r.pts[i], r.pts[i + 1]], r.width / 2 + (r.foot ? 0.3 : margin(r)));

  let seed = 72161;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out: Filler[] = [];
  const free = (cx: number, cz: number, ux: number, uz: number, w: number, d: number): boolean => {
    for (let a = 0; a <= w; a += 0.5) for (const b of a === 0 || a >= w - 0.5 ? [0, 0.25, 0.5, 0.75, 1] : [0, 1, 0.5]) {
      const u = a - w / 2, v = (b - 0.5) * d, i = Math.floor((cx + ux * u - uz * v - x0) * S), j = Math.floor((cz + uz * u + ux * v - z0) * S);
      if (i < 0 || j < 0 || i >= W || j >= H || taken[j * W + i]) return false;
    }
    return true;
  };
  const lanes = roads.filter((r) => !r.foot && r.kind !== 'service' && !r.bridge);
  for (let row = 0; row < 7; row++) for (const r of lanes) {
    const main = /primary|secondary|tertiary|trunk/.test(r.kind);
    for (let i = 2; i < r.pts.length; i += 2) {
      const [ax, az, bx, bz] = r.pts.slice(i - 2, i + 2), l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
      if (l < 3) continue;
      for (const s of [1, -1]) for (let t = 0; t < l;) {
        const w = 5.6 + rnd() * 3.6, d = 6.4 + rnd() * 4, back = r.width / 2 + margin(r) + (row ? row * 10.4 - 1.5 + rnd() * 1.4 : (main ? 1.7 + rnd() * 1.3 : 1.2 + rnd() * 1.8)) + d / 2;
        // Muka rumah menghadap jalan: sumbu lebar searah jalan, kedalaman menjauhinya.
        const cx = ax + ux * (t + w / 2) - uz * back * s, cz = az + uz * (t + w / 2) + ux * back * s;
        if (!free(cx, cz, ux, uz, w, d)) { t += 1; continue; }
        const q = (u: number, v: number): Point => [cx + ux * u - uz * v, cz + uz * u + ux * v];
        paint([q(-w / 2 - 0.15, -d / 2 - 0.6), q(w / 2 + 0.15, -d / 2 - 0.6), q(w / 2 + 0.15, d / 2 + 0.6), q(-w / 2 - 0.15, d / 2 + 0.6)], 1);
        // rot 0: muka ke +z. Muka menghadap jalan, yaitu arah -s dari sumbu.
        out.push({ x: cx, z: cz, rot: Math.atan2(uz * s, -ux * s), w, d, levels: rnd() < (main ? 0.45 : 0.2) ? 2 : 1, shop: row === 0 && rnd() < (main ? 0.7 : 0.09) });
        t += w + (rnd() < 0.55 ? 0.35 : 1.3 + rnd() * 2);
      }
    }
  }
  return out;
}
