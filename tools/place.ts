/**
 * Menaruh isi jalan di tempat yang muat: tidak di badan jalan, tidak menembus bangunan, tidak bertumpuk.
 * Semua ini dekorasi hasil aturan, bukan data OSM. Acakannya tetap, jadi hasilnya sama setiap kali dibuat.
 */
import type { Decor, DecorKind, Road } from '../shared/map-types.ts';
import { insideRing, type Point } from './osm.ts';
import { segmentDistance } from './raster.ts';

export interface Site { rings: Point[][]; roads: Road[]; plaza: Point[]; radius: number;
  /** Peta luar kota: kerapatan 0-1 menurut tempat (1 = pusat keramaian), dan batas jumlah benda. */
  busy?: (p: Point) => number; /** Pengali keramaian di jalan permukiman. */ calm?: number; /** Lingkaran yang harus kosong, mis. pulau bundaran. */ avoid?: { x: number; z: number; r: number }[]; limit?: Partial<Record<DecorKind, number>> }

/** Kotak pencarian 20 m supaya cek jarak tidak menyapu seluruh kota. */
class Grid<T> {
  private readonly cells = new Map<string, T[]>();
  add(box: [number, number, number, number], item: T): void {
    for (let i = Math.floor(box[0] / 20); i <= Math.floor(box[2] / 20); i++) for (let j = Math.floor(box[1] / 20); j <= Math.floor(box[3] / 20); j++) {
      const k = `${i},${j}`;
      const c = this.cells.get(k);
      if (c) c.push(item); else this.cells.set(k, [item]);
    }
  }
  near(x: number, z: number, r = 0): Set<T> {
    const out = new Set<T>();
    for (let i = Math.floor((x - r) / 20); i <= Math.floor((x + r) / 20); i++) for (let j = Math.floor((z - r) / 20); j <= Math.floor((z + r) / 20); j++) this.cells.get(`${i},${j}`)?.forEach((t) => out.add(t));
    return out;
  }
}

export const roadPoints = (r: Road): Point[] => Array.from({ length: r.pts.length / 2 }, (_, i) => [r.pts[i * 2], r.pts[i * 2 + 1]]);

export function place(site: Site): { decor: Decor; wires: number[]; dashes: number[] } {
  let seed = 7216139;
  const rnd = (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const walls = new Grid<Point[]>(), lanes = new Grid<{ a: Point; b: Point; w: number; r: Road }>(), taken = new Grid<{ p: Point; r: number }>();
  for (const ring of site.rings) {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    walls.add([Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)], ring);
  }
  for (const r of site.roads) {
    const pts = roadPoints(r);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]];
      lanes.add([Math.min(a[0], b[0]) - 6, Math.min(a[1], b[1]) - 6, Math.max(a[0], b[0]) + 6, Math.max(a[1], b[1]) + 6], { a, b, w: r.width / 2, r });
    }
  }
  const wallGap = (p: Point): number => {
    let d = 20;
    for (const ring of walls.near(p[0], p[1], 6)) {
      if (insideRing(p, ring)) return -1;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, segmentDistance(p, ring[j], ring[i]));
    }
    return d;
  };
  const laneGap = (p: Point): number => {
    let d = 20;
    for (const s of lanes.near(p[0], p[1], 6)) d = Math.min(d, segmentDistance(p, s.a, s.b) - s.w);
    return d;
  };
  const busy = site.busy ?? (() => 1), cap = (k: DecorKind, n: number) => (site.limit?.[k] ?? n) * 3;
  const decor = Object.fromEntries((['tenda', 'gerobak', 'dodol', 'tiang', 'lampu', 'bangku', 'pot', 'tong', 'motor', 'mobil', 'pohon', 'ngobrol', 'sapu', 'kerb'] as DecorKind[]).map((k) => [k, []])) as unknown as Decor;
  /** r: jari-jari benda; lane: jarak minimum ke aspal. */
  const put = (kind: DecorKind, p: Point, rot: number, r: number, lane = 0.1, wall = 0.05): boolean => {
    if (site.avoid?.some((q) => Math.hypot(q.x - p[0], q.z - p[1]) < q.r + 1) || Math.hypot(...p) > site.radius || wallGap(p) < r + wall || laneGap(p) < r + lane) return false;
    for (const t of taken.near(p[0], p[1], 6)) if (Math.hypot(p[0] - t.p[0], p[1] - t.p[1]) < r + t.r + 0.15) return false;
    taken.add([p[0], p[1], p[0], p[1]], { p, r });
    decor[kind].push(Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, Math.round(rot * 1000) / 1000);
    return true;
  };
  /** Titik di tepi jalan setiap `step` meter. side: 1 kiri arah garis, -1 kanan. Arah hasil menghadap jalan. */
  function* along(r: Road, step: number, offset: number, side: number): Generator<{ p: Point; rot: number }> {
    const pts = roadPoints(r);
    let carry = step * (0.3 + rnd() * 0.5);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (l < 0.01) continue;
      const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, nx = dz * side, nz = -dx * side, o = r.width / 2 + offset;
      for (; carry < l; carry += step) yield { p: [a[0] + dx * carry + nx * o, a[1] + dz * carry + nz * o], rot: Math.atan2(-nx, -nz) };
      carry -= l;
    }
  }
  const streets = site.roads.filter((r) => !r.foot && !r.bridge);
  const main = streets.filter((r) => /primary|secondary|tertiary/.test(r.kind));

  // Alun-alun: pohon dan bangku mengelilingi lapangan.
  const n = site.plaza.length;
  const centre: Point = [site.plaza.reduce((s, p) => s + p[0], 0) / (n || 1e-9), site.plaza.reduce((s, p) => s + p[1], 0) / (n || 1e-9)];
  if (n) for (let i = 0; i < n; i++) {
    const a = site.plaza[i], b = site.plaza[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    for (let d = 6; d < l - 4; d += 7) {
      const q: Point = [a[0] + ((b[0] - a[0]) * d) / l, a[1] + ((b[1] - a[1]) * d) / l];
      const c = Math.hypot(centre[0] - q[0], centre[1] - q[1]), ix = (centre[0] - q[0]) / c, iz = (centre[1] - q[1]) / c;
      put('pohon', [q[0] + ix * 3, q[1] + iz * 3], rnd() * 6.28, 0.5);
      if (Math.round(d / 7) % 2 === 0) put('bangku', [q[0] + ix * 5.2 + iz * 3, q[1] + iz * 5.2 - ix * 3], Math.atan2(ix, iz), 0.9);
      if (Math.round(d / 7) % 3 === 0) put('tong', [q[0] + ix * 5 - iz * 2.4, q[1] + iz * 5 + ix * 2.4], 0, 0.3);
    }
  }
  const nearPlaza = (p: Point): boolean => (site.busy ? busy(p) > 0.75 : Math.hypot(p[0] - centre[0], p[1] - centre[1]) < 130);
  for (const r of main) {
    for (const side of [1, -1]) {
      for (const { p, rot } of along(r, 24, 1.75, side)) if ((nearPlaza(p) || rnd() < 0.3 * busy(p)) && decor.tenda.length < cap('tenda', 14)) put('tenda', p, rot, 1.55, 0.05, 0);
      for (const { p, rot } of along(r, 13, 0.95, side)) {
        if (rnd() > (nearPlaza(p) ? 0.75 : 0.35 * busy(p))) continue;
        if (decor.dodol.length < cap('dodol', 5) && rnd() < 0.3) put('dodol', p, rot, 0.85, 0.05, 0);
        else if (decor.gerobak.length < cap('gerobak', 26)) put('gerobak', p, rot, 0.8, 0.05, 0);
      }
    }
  }
  // Tiang listrik di satu sisi, lampu di sisi lain jalan utama.
  const wires: number[] = [];
  for (const r of streets) {
    const isMain = main.includes(r);
    if (!isMain && r.kind !== 'residential') continue;
    let last: Point | null = null;
    for (const { p, rot } of along(r, 34, 0.45, 1)) {
      if (put('tiang', p, rot, 0.17, 0, 0)) {
        if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < 75) wires.push(...last.concat(p).map((v) => Math.round(v * 100) / 100));
        last = p;
      }
    }
    if (isMain) for (const { p, rot } of along(r, 30, 0.45, -1)) if (busy(p) > 0.4) put('lampu', p, rot, 0.14, 0, 0);
  }
  for (const r of streets) {
    const calm = main.includes(r) ? 1 : site.calm ?? 1, lively = (p: Point) => busy(p) * calm;
    for (const side of [1, -1]) {
      // Motor parkir berjajar, moncong ke arah bangunan.
      for (const { p, rot } of along(r, r.width > 6 ? 17 : 38, 1.15, side)) {
        if (rnd() < 0.35 || rnd() > lively(p)) continue;
        const k = 1 + Math.floor(rnd() * 4), tx = Math.cos(rot), tz = -Math.sin(rot);
        for (let i = 0; i < k; i++) put('motor', [p[0] + tx * i * 0.95, p[1] + tz * i * 0.95], rot + Math.PI + (rnd() - 0.5) * 0.35, 0.42, 0.35, 0.3);
      }
      if (r.width >= 4.5) for (const { p, rot } of along(r, 60, 1.25, side)) if (rnd() < 0.45 * lively(p)) put('mobil', p, rot + Math.PI / 2, 1.25, 0, 0.05);
      for (const { p, rot } of along(r, 9, 0.9 + rnd(), side)) if (rnd() < 0.4 * lively(p)) put('pot', p, rot, 0.3, 0.3, 0);
      for (const { p, rot } of along(r, 41, 1.2, side)) if (rnd() < (0.55 + 0.4 * (1 - busy(p))) * (calm < 1 ? 0.6 : 1)) put('pohon', p, rot, 0.45, 0.25, 0.9);
      for (const { p, rot } of along(r, 55, 0.8, side)) if (rnd() < 0.5 * lively(p)) put('tong', p, rot, 0.3, 0.2, 0);
      for (const { p, rot } of along(r, 48, 1.5, side)) if (rnd() < 0.35 * lively(p) && decor.ngobrol.length < cap('ngobrol', 34)) put('ngobrol', p, rot, 0.8, 0.1, 0);
      for (const { p, rot } of along(r, 90, 1.0, side)) if (rnd() < 0.3 && decor.sapu.length < cap('sapu', 9)) put('sapu', p, rot, 0.5, 0.1, 0);
    }
  }
  // Kerb hitam-putih sepanjang jalan utama, putus di mulut jalan lain.
  const dashes: number[] = [];
  for (const r of main) {
    const others = (p: Point, gap: number) => [...lanes.near(p[0], p[1], 6)].some((s) => segmentDistance(p, s.a, s.b) < s.w + gap);
    for (const side of [1, -1]) for (const { p, rot } of along(r, 2, 0.12, side)) if (Math.hypot(...p) < site.radius && busy(p) > 0.6 && !others(p, 0.02)) decor.kerb.push(Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, Math.round(rot * 1000) / 1000);
    if (r.width < 6 || r.oneway) continue;
    for (const { p, rot } of along(r, 6, -r.width / 2, 1)) {
      const crossing = [...lanes.near(p[0], p[1], 8)].some((s) => s.r !== r && !s.r.foot && segmentDistance(p, s.a, s.b) < s.w + 0.5);
      if (!crossing && Math.hypot(...p) < site.radius) dashes.push(Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100, Math.round((rot + Math.PI / 2) * 1000) / 1000);
    }
  }
  return { decor, wires, dashes };
}
