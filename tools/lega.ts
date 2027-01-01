/**
 * Jalan harus lega. Di OSM garis jalan dan tapak rumah digambar orang yang berbeda dari citra yang berbeda, jadi ribuan
 * rumah menimpa badan jalan. Yang digambar dari survei jalan dipercaya; rumahnya yang mengalah: digeser sedikit kalau
 * muat, kalau tidak dipotong setepi jalan, dan sisanya yang terlalu kecil dibuang.
 */
import clip from 'polygon-clipping';
import type { Road } from '../shared/map-types.ts';
import { clean } from './bentuk.ts';
import { insideRing, signedArea, type Point } from './osm.ts';
import { segmentDistance } from './raster.ts';

export interface Plot { ring: Point[]; /** Tidak boleh digeser (bangunan bernama, bangunan besar). */ fixed: boolean }
export interface Cleared { ring: Point[]; /** Potongan lain dari bangunan besar yang terbelah jalan. */ extra: Point[][] }
type Seg = [ax: number, az: number, bx: number, bz: number, half: number];

const CELL = 40;
const area = (r: Point[]): number => Math.abs(signedArea(r));
const perimeter = (r: Point[]): number => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
/** Titik di sepanjang tepi, paling jarang 1 m. */
const outline = (r: Point[]): Point[] => r.flatMap((p, i) => { const q = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]))); return Array.from({ length: n }, (_, k): Point => [p[0] + ((q[0] - p[0]) * k) / n, p[1] + ((q[1] - p[1]) * k) / n]); });

/** Jarak dari tepi aspal ke tembok: gang hampir menempel, jalan besar punya bahu. */
export const margin = (r: Road): number => (/primary|trunk|secondary/.test(r.kind) ? 1.1 : /tertiary|unclassified/.test(r.kind) ? 0.8 : 0.4);

/** Buang titik yang hampir segaris supaya tembok hasil potongan tidak bergerigi. */
function smooth(ring: Point[], slack: number): Point[] {
  let r = clean(ring);
  for (let more = true; more && r.length > 3;) {
    more = false;
    let best = -1, low = slack;
    r.forEach((p, i) => { const d = segmentDistance(p, r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]); if (d < low) { low = d; best = i; } });
    if (best >= 0) { r = r.filter((_, i) => i !== best); more = true; }
  }
  return r;
}

export function clearRoads(plots: Plot[], roads: Road[]): { out: (Cleared | null)[]; moved: number; cut: number; dropped: number } {
  const segs = new Map<string, Seg[]>(), homes = new Map<string, Set<number>>();
  const each = (x0: number, z0: number, x1: number, z1: number, f: (k: string) => void) => { for (let x = Math.floor(x0 / CELL); x <= Math.floor(x1 / CELL); x++) for (let z = Math.floor(z0 / CELL); z <= Math.floor(z1 / CELL); z++) f(`${x},${z}`); };
  for (const r of roads) if (!r.foot) for (let i = 2; i < r.pts.length; i += 2) {
    const [ax, az, bx, bz] = r.pts.slice(i - 2, i + 2), h = r.width / 2 + margin(r), s: Seg = [ax, az, bx, bz, h], pad = h + 4;
    each(Math.min(ax, bx) - pad, Math.min(az, bz) - pad, Math.max(ax, bx) + pad, Math.max(az, bz) + pad, (k) => { const a = segs.get(k); if (a) a.push(s); else segs.set(k, [s]); });
  }
  const box = (r: Point[]) => { const xs = r.map((p) => p[0]), zs = r.map((p) => p[1]); return [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)] as const; };
  const note = (i: number, r: Point[], on: boolean) => { each(...box(r), (k) => { let s = homes.get(k); if (!s) homes.set(k, s = new Set()); if (on) s.add(i); else s.delete(i); }); };
  const rings: (Point[] | null)[] = plots.map((p) => p.ring);
  plots.forEach((p, i) => note(i, p.ring, true));
  const around = (r: Point[]) => { const o = new Set<Seg>(); each(...box(r), (k) => { for (const s of segs.get(k) ?? []) o.add(s); }); return [...o]; };
  const clash = (r: Point[], near: Seg[], line = outline(r)): boolean => near.some(([ax, az, bx, bz, h]) => {
    if (line.some((p) => segmentDistance(p, [ax, az], [bx, bz]) < h - 0.02)) return true;
    return insideRing([ax, az], r) || insideRing([bx, bz], r) || insideRing([(ax + bx) / 2, (az + bz) / 2], r);
  });
  /** Berapa titik tepi yang masuk ke rumah tetangga. */
  const crowd = (i: number, r: Point[], line = outline(r)): number => {
    const near = new Set<number>(); each(...box(r), (k) => { for (const j of homes.get(k) ?? []) if (j !== i) near.add(j); });
    let n = 0;
    for (const j of near) { const q = rings[j]!; for (const p of line) if (insideRing(p, q)) n++; for (const p of q) if (insideRing(p, r)) n++; }
    return n;
  };
  const sweep = ([ax, az, bx, bz, h]: Seg): clip.Polygon => {
    const a = Math.atan2(bz - az, bx - ax), o: Point[] = [], k = h / Math.cos(Math.PI / 12);
    for (const [cx, cz, from] of [[bx, bz, a - Math.PI / 2], [ax, az, a + Math.PI / 2]]) for (let i = 0; i <= 6; i++) { const t = from + (i / 6) * Math.PI, m = i === 0 || i === 6 ? h : k * 0.985; o.push([cx + Math.cos(t) * m, cz + Math.sin(t) * m]); }
    return [[...o, o[0]]];
  };
  const carve = (ring: Point[], near: Seg[], slack: number): Point[][] => {
    try {
      let left = clip.difference([[...ring, ring[0]]], ...near.map(sweep));
      // Jalan buntu di dalam kompleks menyisakan lubang: buka sampai ke tepi terdekat supaya tapaknya tetap satu garis.
      for (let k = 0; k < 4; k++) {
        const h = left.flatMap((q) => q.slice(1))[0];
        if (!h) break;
        let a = h[0], b = ring[0], d = Infinity;
        for (const u of h) for (const v of outline(ring)) { const l = Math.hypot(u[0] - v[0], u[1] - v[1]); if (l < d) { d = l; a = u; b = v; } }
        const l = d || 1, ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l;
        left = clip.difference(left, sweep([a[0] - ux * 2, a[1] - uz * 2, b[0] + ux * 3, b[1] + uz * 3, 2.2]));
      }
      return left.map((q) => smooth(q[0].slice(0, -1) as Point[], slack)).filter((r) => r.length >= 3 && area(r) > 12 && (2 * area(r)) / perimeter(r) > 1.25).map((r) => (signedArea(r) < 0 ? [...r].reverse() : r));
    } catch { return []; }
  };
  let moved = 0, cut = 0, dropped = 0;
  const out = plots.map((p, i): Cleared | null => {
    const near = around(p.ring);
    if (!near.length || !clash(p.ring, near)) return { ring: p.ring, extra: [] };
    const size = area(p.ring);
    if (!p.fixed && size < 320) {
      const was = crowd(i, p.ring);
      for (let d = 0.3; d <= 3.31; d += 0.3) for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2, r = p.ring.map(([x, z]): Point => [x + Math.cos(a) * d, z + Math.sin(a) * d]), line = outline(r);
        if (clash(r, around(r), line) || crowd(i, r, line) > was) continue;
        note(i, p.ring, false); note(i, r, true); rings[i] = r; moved++;
        return { ring: r, extra: [] };
      }
    }
    note(i, p.ring, false); rings[i] = null;
    let parts: Point[][] = [p.ring];
    // Merapikan sudut bisa menonjolkan tembok lagi ke jalan, jadi diulang dengan perapian yang makin halus.
    for (const slack of [0.14, 0.05, 0.01]) {
      const bad = parts.filter((r) => clash(r, near));
      if (!bad.length) break;
      parts = parts.filter((r) => !bad.includes(r)).concat(bad.flatMap((r) => carve(r, near, slack)));
    }
    parts = parts.sort((a, b) => area(b) - area(a));
    if (!parts.length || (area(parts[0]) < 18 && area(parts[0]) < size * 0.4)) { dropped++; return null; }
    cut++;
    rings[i] = parts[0]; note(i, parts[0], true);
    return { ring: parts[0], extra: size > 200 ? parts.slice(1).filter((r) => area(r) > 30) : [] };
  });
  return { out, moved, cut, dropped };
}
