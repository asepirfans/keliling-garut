import type { MapData, Road } from '../../shared/map-types.ts';
import type { RoadIndex } from './index.ts';
import type { Point } from './nav.ts';
import type { Edge, RoadGraph } from './roads.ts';

export type Kind = 'lurus' | 'kiri' | 'kanan' | 'serong-kiri' | 'serong-kanan' | 'balik' | 'bundaran' | 'sampai';
/** Satu belokan; `at` = jaraknya dari awal rute, `yaw` = arah keluar. */
export interface Turn { at: number; x: number; z: number; kind: Kind; yaw: number; name: string; exit: number }
/** Rute jadi: titik, jarak kumulatif, dan jalan tiap ruas (null = jalan setapak menuju atau dari jalan). */
export interface Trip { pts: Point[]; cum: number[]; road: (Road | null)[]; turns: Turn[]; length: number }
export interface Traveler { x: number; z: number; yaw: number; speed: number }
export interface Advice { kind: Kind; gap: number; text: string; then: string; left: number }

/** Kapan garis rute tampil: otomatis = hanya saat berkendara, selalu, atau hanya sesudah tombol Rute ditekan. */
export type Rute = 'otomatis' | 'selalu' | 'tekan';
export const RUTE: Rute[] = ['otomatis', 'selalu', 'tekan'];
/** Lama rute tampil sesudah tombolnya ditekan, detik. */
export const INTIP = 9;
export const tampil = (mode: Rute, driving: boolean, peek: number): boolean => mode === 'selalu' || peek > 0 || (mode === 'otomatis' && driving);

interface Snap { x: number; z: number; d: number; road: Road; a: number; b: number; t: number; length: number }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a)), KNEE = 15;
const called = (r: Road | null): string => r?.name ?? (r && r.width < 6.8 ? 'jalan kecil' : '');
/** "350 m" atau "1,2 km". */
export const meters = (d: number): string => (d >= 1000 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${d > 200 ? Math.round(d / 50) * 50 : Math.max(Math.round(d / 10) * 10, 10)} m`);

/**
 * Penunjuk jalan. Pemain dan tujuan ditempelkan ke ruas jalan (bukan ke titik OSM terdekat), arah hadap kendaraan dan jalan
 * satu arah diperhitungkan, lalu rutenya dipegang sampai pemain benar-benar keluar jalur.
 */
export class Navigator {
  trip: Trip | null = null;
  /** Sudah sejauh mana di rute, dalam meter. */
  at = 0;
  private readonly graph: RoadGraph;
  private readonly index: RoadIndex;
  private readonly rounds: { x: number; z: number; r: number }[];
  private readonly walk: (ax: number, az: number, bx: number, bz: number) => Point[];
  private readonly cost: Float64Array;
  private readonly prev: Int32Array;
  private readonly mark: Uint32Array;
  private stamp = 0;
  private aim: Point | null = null;
  private driving = false;
  private lost = 0;
  private peak = 0;
  private wait = 0;

  /** `walk` = jalur pejalan kaki bebas rintangan untuk jarak dekat; kosong kalau tidak ada. */
  constructor(map: MapData, graph: RoadGraph, index: RoadIndex, walk: (ax: number, az: number, bx: number, bz: number) => Point[]) {
    this.graph = graph; this.index = index; this.walk = walk;
    this.rounds = map.luar?.rounds ?? [];
    const n = graph.nodes.length;
    this.cost = new Float64Array(n); this.prev = new Int32Array(n); this.mark = new Uint32Array(n);
  }

  clear(): void { this.trip = null; this.aim = null; this.wait = 0; }

  update(dt: number, p: Traveler, goal: Point | null, driving: boolean): void {
    if (!goal || Math.hypot(goal.x - p.x, goal.z - p.z) < 4) { this.clear(); return; }
    this.wait -= dt;
    const moved = !this.aim || Math.hypot(goal.x - this.aim.x, goal.z - this.aim.z) > (this.trip && this.trip.length > 400 ? 12 : 4);
    if (this.trip && !moved && driving === this.driving) {
      const off = this.follow(p);
      this.lost = off > (driving ? 7 : 9) ? this.lost + dt : 0;
      this.peak = Math.max(this.peak, this.at);
      if (this.lost < (driving ? 0.6 : 1.2) && this.peak - this.at < (driving ? 22 : 40)) return;
    }
    const fresh = !this.aim || Math.hypot(goal.x - this.aim.x, goal.z - this.aim.z) > 25;
    if (this.wait > 0 && !fresh && driving === this.driving && this.trip) return;
    this.wait = 1;
    this.aim = { x: goal.x, z: goal.z }; this.driving = driving; this.lost = 0;
    this.trip = this.plan(p, goal, driving);
    this.at = this.peak = 0;
    this.follow(p);
  }

  /** Majukan posisi di rute; mengembalikan jarak pemain dari tepi jalurnya. */
  private follow(p: Traveler): number {
    const t = this.trip!, lo = this.at - 45, hi = this.at + 50 + Math.abs(p.speed) * 2;
    let best = Infinity, off = Infinity, at = this.at;
    for (let i = Math.max(this.leg(lo), 1); i < t.pts.length && t.cum[i - 1] <= hi; i++) {
      const a = t.pts[i - 1], b = t.pts[i], dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1, k = Math.min(Math.max(((p.x - a.x) * dx + (p.z - a.z) * dz) / l, 0), 1);
      const d = Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z), s = t.cum[i - 1] + (t.cum[i] - t.cum[i - 1]) * k, v = d + Math.abs(s - this.at) * 0.06;
      if (v < best) { best = v; at = s; off = d - (t.road[i]?.width ?? 3) / 2; }
    }
    this.at = at;
    return off;
  }
  /** Ruas ke-i tempat jarak ini berada: antara pts[i-1] dan pts[i]. */
  private leg(s: number): number {
    const c = this.trip!.cum;
    let a = 1, b = c.length - 1;
    while (a < b) { const m = (a + b) >> 1; if (c[m] < s) a = m + 1; else b = m; }
    return a;
  }
  /** Titik di jarak ini, beserta jalannya. */
  point(s: number): Point & { road: Road | null } {
    const t = this.trip!, v = Math.min(Math.max(s, 0), t.length), i = this.leg(v), a = t.pts[i - 1], b = t.pts[i], k = (v - t.cum[i - 1]) / (t.cum[i] - t.cum[i - 1] || 1);
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, road: t.road[i] };
  }
  /** Sisa rute mulai dari posisi sekarang, untuk digambar di peta. */
  ahead(): Point[] { if (!this.trip) return []; const { x, z } = this.point(this.at); return [{ x, z }, ...this.trip.pts.slice(this.leg(this.at + 0.01))]; }
  next(): Turn | null { return this.trip?.turns.find((q) => q.at > this.at + 1) ?? null; }

  /** Kalimat petunjuk untuk posisi sekarang. */
  advice(p: Traveler): Advice | null {
    const t = this.trip;
    if (!t) return null;
    const left = Math.max(t.length - this.at, 0), a = this.point(this.at), b = this.point(this.at + 7), way = Math.atan2(b.x - a.x, b.z - a.z), turn = this.next();
    const second = turn && t.turns.find((q) => q.at > turn.at), then = turn && second && second.at - turn.at < 70 ? `lalu ${phrase(second).replace(/^./, (c) => c.toLowerCase())}` : '';
    if (left > 9 && Math.abs(wrap(way - p.yaw)) > 2.2) return { kind: 'balik', gap: 0, text: this.driving ? 'Putar balik' : 'Balik arah', then: '', left };
    if (turn) return { kind: turn.kind, gap: turn.at - this.at, text: phrase(turn), then, left };
    // Ruas terakhir: sebutkan tujuannya di sisi mana, atau suruh parkir kalau sisanya hanya bisa jalan kaki.
    const end = t.pts.length - 1, foot = t.road.findLastIndex((r) => r) , rest = t.length - t.cum[Math.max(foot, 0)];
    if (this.driving && foot > 0 && rest > 25 && this.at < t.cum[foot]) return { kind: 'sampai', gap: t.cum[foot] - this.at, text: `Parkir, lalu jalan kaki ${meters(rest)}`, then: '', left };
    if (left < 45) {
      const e = this.aim!, side = wrap(Math.atan2(e.x - a.x, e.z - a.z) - way);
      return { kind: 'sampai', gap: left, text: Math.abs(side) < 0.35 ? 'Tujuan di depan' : `Tujuan di ${side > 0 ? 'kiri' : 'kanan'}`, then: '', left };
    }
    return { kind: 'lurus', gap: left, text: t.road[end] || foot > 0 ? ['Lurus', called(a.road ?? t.road[Math.max(foot, 0)])].filter(Boolean).join(' di ') : 'Ikuti garis biru', then: '', left };
  }

  // --- Menghitung rute
  /** Ruas jalan terdekat, masing-masing dengan proyeksi titiknya. */
  private snap(x: number, z: number, driving: boolean, many: number): Snap[] {
    for (const reach of [60, 240, 1200, 5000]) {
      const out: Snap[] = [], seen = new Set<string>();
      for (const { road, i } of this.index.near(x, z, reach)) {
        if (driving && road.foot) continue;
        const k = `${road.id}:${i}`;
        if (seen.has(k)) continue;
        seen.add(k);
        const ax = road.pts[i - 2], az = road.pts[i - 1], dx = road.pts[i] - ax, dz = road.pts[i + 1] - az, l = Math.hypot(dx, dz) || 1, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (l * l), 0), 1), px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z);
        if (d > reach) continue;
        const a = this.graph.find(ax, az), b = this.graph.find(ax + dx, az + dz);
        if (a >= 0 && b >= 0 && a !== b) out.push({ x: px, z: pz, d: Math.max(d - road.width / 2, 0) + d * 0.1, road, a, b, t, length: l });
      }
      if (out.length) return out.sort((p, q) => p.d - q.d).slice(0, many);
    }
    return [];
  }

  /** Rute dari pemain ke tujuan; `strict` = patuhi satu arah. */
  plan(p: Traveler, goal: Point, driving: boolean, strict = true): Trip | null {
    const far = Math.hypot(goal.x - p.x, goal.z - p.z);
    // Dekat dan jalan kaki: langsung lewat celah yang bisa dilalui.
    if (!driving && far < 130) {
      const w = this.walk(p.x, p.z, goal.x, goal.z), l = long(w);
      if (w.length > 1 && l < far * 1.9 + 25) return this.finish([...w, goal], w.map(() => null).concat(null), driving);
    }
    const N = this.graph.nodes, from = this.snap(p.x, p.z, driving, 6), to = this.snap(goal.x, goal.z, driving, 4), id = ++this.stamp, { cost, prev, mark } = this;
    if (!from.length || !to.length) return this.finish([p, goal], [null, null], driving);
    const free = (r: Road, forward: boolean) => forward || !r.oneway || !driving || !strict, near = to[0].d, stray = driving ? 9 : 3; // pindah ke jalan sebelah lewat pekarangan hanya kalau terpaksa
    const heap = new Queue(), slack = Math.max(...to.map((q) => Math.hypot(q.x - goal.x, q.z - goal.z))), h = (i: number) => Math.max(Math.hypot(N[i].x - goal.x, N[i].z - goal.z) - slack, 0);
    const back = (s: Snap, forward: boolean): number => { if (!driving) return 0; const w = Math.atan2(N[s.b].x - N[s.a].x, N[s.b].z - N[s.a].z) + (forward ? 0 : Math.PI); return Math.abs(wrap(w - p.yaw)) > 1.9 ? 70 : 0; };
    const relax = (i: number, c: number, via: number) => { if (mark[i] === id && cost[i] <= c) return; mark[i] = id; cost[i] = c; prev[i] = via; heap.push(i, c + h(i)); };
    // Simpul awal ditandai -1 - k: rutenya mulai dari tempelan ke-k.
    let best = Infinity, end = -1, first = -1, last = -1;
    from.forEach((s, k) => {
      const base = (s.d - from[0].d) * stray, w = weight(s.road, driving);
      if (free(s.road, true)) relax(s.b, base + s.length * (1 - s.t) * w + back(s, true), -1 - k);
      if (free(s.road, false)) relax(s.a, base + s.length * s.t * w + back(s, false), -1 - k);
      to.forEach((g, m) => { // awal dan tujuan di ruas yang sama
        if (g.road !== s.road || g.a !== s.a || g.b !== s.b || !free(s.road, g.t >= s.t)) return;
        const c = base + Math.abs(g.t - s.t) * s.length * w + back(s, g.t >= s.t) + (g.d - near) * stray;
        if (c < best) { best = c; end = -1; first = k; last = m; }
      });
    });
    const arrive = new Map<number, { c: number; m: number }[]>();
    to.forEach((g, m) => { const add = (i: number, c: number) => { const a = arrive.get(i); if (a) a.push({ c, m }); else arrive.set(i, [{ c, m }]); }, w = weight(g.road, driving), e = (g.d - near) * stray; if (free(g.road, true)) add(g.a, g.length * g.t * w + e); if (free(g.road, false)) add(g.b, g.length * (1 - g.t) * w + e); });
    while (heap.size) {
      const [i, f] = heap.pop();
      if (f >= best) break;
      const c = cost[i];
      if (f > c + h(i) + 0.01) continue;
      for (const q of arrive.get(i) ?? []) if (c + q.c < best) { best = c + q.c; end = i; first = -1; last = q.m; }
      const v = prev[i], o = v >= 0 ? N[v] : from[-1 - v], ix = N[i].x - o.x, iz = N[i].z - o.z, il = Math.hypot(ix, iz) || 1;
      for (const e of N[i].edges) {
        if ((driving && e.road.foot) || !free(e.road, e.forward)) continue;
        const ox = N[e.to].x - N[i].x, oz = N[e.to].z - N[i].z, cos = (ix * ox + iz * oz) / (il * (e.length || 1)), bend = N[i].edges.length < 3 || il < 0.5 ? 0 : cos < -0.8 ? (driving ? 90 : 0) : cos < 0.64 ? 14 : 0;
        relax(e.to, c + e.length * weight(e.road, driving) + bend, i);
      }
    }
    if (best === Infinity) return driving && strict ? this.plan(p, goal, driving, false) : this.finish([p, goal], [null, null], driving);
    // Susun titik dari tujuan ke belakang.
    const pts: Point[] = [], chain: number[] = [];
    for (let i = end; i >= 0; i = prev[i]) { chain.unshift(i); if (prev[i] < 0) first = -1 - prev[i]; }
    const s = from[first], g = to[last], road: (Road | null)[] = [null];
    pts.push({ x: s.x, z: s.z });
    chain.forEach((i, k) => { pts.push(N[i]); road.push(k ? link(N[chain[k - 1]].edges, i) : s.road); });
    pts.push({ x: g.x, z: g.z }); road.push(g.road);
    // Sambungan dari tempat berdiri ke jalan, dan dari jalan ke tujuan.
    const lead = Math.hypot(s.x - p.x, s.z - p.z) - s.road.width / 2, tail = Math.hypot(g.x - goal.x, g.z - goal.z) - g.road.width / 2;
    if (lead > 3) { const w = driving ? [] : this.walk(p.x, p.z, s.x, s.z), l = w.length > 1 && long(w) < lead * 3 + 20 ? w : [{ x: p.x, z: p.z }]; pts.unshift(...l); road.unshift(...l.map(() => null)); road[l.length] = null; }
    if (tail > 1.5) { const w = this.walk(g.x, g.z, goal.x, goal.z), l = w.length > 1 && long(w) < tail * 3 + 25 ? w.slice(1) : []; pts.push(...l, { x: goal.x, z: goal.z }); road.push(...l.map(() => null), null); }
    return this.finish(pts, road, driving);
  }

  private finish(pts: Point[], road: (Road | null)[], driving: boolean): Trip {
    const p: Point[] = [], r: (Road | null)[] = [], cum: number[] = [];
    pts.forEach((q, i) => { const o = p[p.length - 1], d = o ? Math.hypot(q.x - o.x, q.z - o.z) : 0; if (o && d < 0.05) return; p.push({ x: q.x, z: q.z }); r.push(p.length > 1 ? road[i] : null); cum.push(o ? cum[cum.length - 1] + d : 0); });
    if (p.length < 2) { p.push({ x: p[0].x, z: p[0].z + 0.1 }); r.push(null); cum.push(0.1); }
    const trip: Trip = { pts: p, road: r, cum, turns: [], length: cum[cum.length - 1] };
    trip.turns = this.turns(trip, driving);
    return trip;
  }

  private circle(a: Point, b: Point, road: Road | null): boolean {
    if (!road?.oneway) return false;
    const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1;
    return this.rounds.some((q) => { const rx = x - q.x, rz = z - q.z, d = Math.hypot(rx, rz) || 1; return d < q.r + 7 && Math.abs(rx * dx + rz * dz) / (d * l) < 0.55; });
  }

  /** Belokan yang perlu diucapkan: hanya di persimpangan, bukan di tikungan. */
  private turns(t: Trip, driving: boolean): Turn[] {
    const { pts, road, cum } = t, N = this.graph.nodes, out: Turn[] = [], along = (s: number): Point => { let i = 1; while (i < cum.length - 1 && cum[i] < s) i++; const k = Math.min(Math.max((s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), 0), 1); return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * k, z: pts[i - 1].z + (pts[i].z - pts[i - 1].z) * k }; };
    const head = (a: Point, b: Point) => Math.atan2(b.x - a.x, b.z - a.z), ring = pts.map((q, i) => i > 0 && this.circle(pts[i - 1], q, road[i]));
    const ways = (i: number): Edge[] => { const n = this.graph.find(pts[i].x, pts[i].z); return n < 0 ? [] : N[n].edges.filter((e) => !driving || (!e.road.foot && (e.forward || !e.road.oneway))); };
    for (let i = 1; i < pts.length - 1; i++) {
      if (!road[i] || !road[i + 1]) continue;
      if (ring[i + 1] && !ring[i]) {
        let k = i + 1, exit = 0;
        while (k < pts.length - 1 && ring[k + 1]) { if (ways(k).some((e) => !this.circle(pts[k], N[e.to], e.road))) exit++; k++; }
        out.push({ at: cum[i], x: pts[i].x, z: pts[i].z, kind: 'bundaran', yaw: head(pts[k], along(cum[k] + KNEE)), name: called(road[k + 1] ?? road[k]), exit: exit + 1 });
        i = k;
        continue;
      }
      if (ring[i]) continue;
      const all = ways(i);
      if (all.length < 2 && this.degree(pts[i]) < 3) continue;
      const a = head(along(cum[i] - KNEE), pts[i]), b = head(pts[i], along(cum[i] + KNEE)), d = wrap(b - a), size = Math.abs(d);
      if (size < 0.42) continue;
      const other = all.filter((e) => Math.hypot(N[e.to].x - pts[i + 1].x, N[e.to].z - pts[i + 1].z) > 1 && Math.abs(wrap(head(pts[i], N[e.to]) - a)) < Math.min(size + 0.25, 2.4));
      // Jalannya memang menikung dan tidak ada pilihan yang lebih lurus: bukan belokan.
      if (!other.length && size < 1.1 && road[i]!.name === road[i + 1]!.name) continue;
      if (!other.length && size < 0.75) continue;
      out.push({ at: cum[i], x: pts[i].x, z: pts[i].z, kind: kindOf(d), yaw: b, name: called(road[i + 1]), exit: 0 });
    }
    // Belokan yang berdempetan (jalan kembar, simpang serong) diucapkan sekali.
    const merged: Turn[] = [];
    for (const q of out) {
      const o = merged[merged.length - 1];
      if (o && o.kind !== 'bundaran' && q.kind !== 'bundaran' && q.at - o.at < 16) {
        const d = wrap(q.yaw - head(along(o.at - KNEE), along(o.at)));
        merged.pop();
        if (Math.abs(d) > 0.42) merged.push({ ...q, at: o.at, x: o.x, z: o.z, kind: kindOf(d) });
      } else if (o && (o.kind === 'bundaran') !== (q.kind === 'bundaran') && q.at - o.at < 28 && (q.kind === 'bundaran' ? o : q).kind.startsWith('serong')) { if (q.kind === 'bundaran') { merged.pop(); merged.push(q); } } else merged.push(q);
    }
    return merged;
  }
  private degree(p: Point): number { const n = this.graph.find(p.x, p.z); return n < 0 ? 0 : new Set(this.graph.nodes[n].edges.map((e) => e.to)).size; }
}

const kindOf = (d: number): Kind => (Math.abs(d) > 2.65 ? 'balik' : `${Math.abs(d) < 0.8 ? 'serong-' : ''}${d > 0 ? 'kiri' : 'kanan'}` as Kind);
const phrase = (t: Turn): string => {
  const to = t.name ? ` ke ${t.name}` : '';
  return t.kind === 'bundaran' ? `Bundaran, ambil jalan keluar ke-${t.exit}${to}` : t.kind === 'balik' ? `Putar balik${t.name ? ` di ${t.name}` : ''}` : t.kind.startsWith('serong') ? `Ambil ${t.kind.slice(7)}${to}` : `Belok ${t.kind}${to}`;
};
const long = (p: Point[]): number => { let s = 0; for (let i = 1; i < p.length; i++) s += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); return s; };
const link = (edges: Edge[], to: number): Road | null => edges.filter((e) => e.to === to).sort((a, b) => a.length - b.length)[0]?.road ?? null;
/** Saat mengemudi jalan besar diutamakan, supaya rutenya mudah diikuti. */
const weight = (r: Road, driving: boolean): number => (!driving ? 1 : r.width >= 9 ? 1 : r.width >= 6.8 ? 1.12 : r.width >= 6 ? 1.35 : 1.7);

class Queue {
  private readonly i: number[] = [];
  private readonly f: number[] = [];
  get size(): number { return this.i.length; }
  push(v: number, f: number): void { let k = this.i.length; while (k) { const p = (k - 1) >> 1; if (this.f[p] <= f) break; this.i[k] = this.i[p]; this.f[k] = this.f[p]; k = p; } this.i[k] = v; this.f[k] = f; }
  pop(): [number, number] {
    const out: [number, number] = [this.i[0], this.f[0]], v = this.i.pop()!, f = this.f.pop()!, n = this.i.length;
    if (n) { let k = 0; for (;;) { let c = k * 2 + 1; if (c >= n) break; if (c + 1 < n && this.f[c + 1] < this.f[c]) c++; if (this.f[c] >= f) break; this.i[k] = this.i[c]; this.f[k] = this.f[c]; k = c; } this.i[k] = v; this.f[k] = f; }
    return out;
  }
}
