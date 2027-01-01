import { Color, type Vector3 } from 'three/webgpu';
import type { RoadGraph } from '../city/roads.ts';
import type { Bike, Traffic } from '../city/traffic.ts';
import { clamp, wrap } from '../core/spring.ts';
import type { Push, Vehicle } from '../vehicle/vehicle.ts';
import type { Solids } from '../world/solids.ts';

/** Lintasan mulus: titik tiap 2 m dan laju aman di tiap titik. */
export interface Track { pts: { x: number; z: number }[]; top: number[]; length: number }
const STEP = 2, GRIP = 8.2, BRAKE = 6.5;

/** Haluskan rute graf jalan menjadi lintasan yang bisa dibalapkan. */
export function trackOf(graph: RoadGraph, nodes: number[]): Track {
  const raw = nodes.map((i) => graph.nodes[i]), pts: { x: number; z: number }[] = [];
  let left = 0;
  for (let i = 1; i < raw.length; i++) {
    const a = raw[i - 1], b = raw[i], l = Math.hypot(b.x - a.x, b.z - a.z);
    let t = left;
    for (; t < l; t += STEP) pts.push({ x: a.x + ((b.x - a.x) * t) / l, z: a.z + ((b.z - a.z) * t) / l });
    left = t - l;
  }
  for (let pass = 0; pass < 2; pass++) {
    const old = pts.map((p) => ({ ...p }));
    for (let i = 1; i < pts.length - 1; i++) { let x = 0, z = 0, n = 0; for (let k = -2; k <= 2; k++) { const q = old[clamp(i + k, 0, old.length - 1)]; x += q.x; z += q.z; n++; } pts[i] = { x: x / n, z: z / n }; }
  }
  const top = pts.map((p, i) => {
    const a = pts[Math.max(i - 3, 0)], b = pts[Math.min(i + 3, pts.length - 1)], u = Math.atan2(p.x - a.x, p.z - a.z), v = Math.atan2(b.x - p.x, b.z - p.z), bend = Math.abs(wrap(v - u)) / (3 * STEP);
    return bend < 0.004 ? 40 : Math.max(Math.sqrt(GRIP / bend), 5.5);
  });
  for (let i = top.length - 2; i >= 0; i--) top[i] = Math.min(top[i], Math.sqrt(top[i + 1] ** 2 + 2 * BRAKE * STEP));
  return { pts, top, length: pts.length * STEP };
}
/** Panjang rute lewat titik-titik ini, urut. */
export function through(graph: RoadGraph, stops: [number, number][]): number[] {
  const ids = stops.map(([x, z]) => graph.nearest(x, z, (n) => n.edges.some((e) => !e.road.foot && e.road.width >= 6))), out: number[] = [];
  for (let i = 1; i < ids.length; i++) { const r = graph.route(ids[i - 1], ids[i], true); if (!r.length) return []; out.push(...(out.length ? r.slice(1) : r)); }
  return out;
}

export interface Hazard { x: number; z: number; r: number }
/** Pengendara motor yang benar-benar menyetir: memakai fisika motor yang sama dengan pemain. */
export class Racer {
  readonly v: Vehicle;
  readonly name: string;
  track: Track | null = null;
  /** Indeks titik lintasan terdekat. */
  at = 0;
  /** 0,8-1,1: seberapa berani di tikungan. */
  nerve = 0.95;
  limit = 24;
  private side = 0;
  private want = 0;
  private stuck = 0;
  /** Goyah habis dipukul, detik. */
  daze = 0;
  private rider: { sync(v: Vehicle, dt: number, far?: boolean): void; dispose(): void } | null;
  private readonly solids: Solids;

  constructor(traffic: Traffic, solids: Solids, name: string, color: number, bike: Bike = 'sport', who?: number) {
    this.name = name; this.solids = solids;
    this.v = traffic.create('motor', new Color(color), null, bike);
    this.rider = traffic.crew('motor', who);
    solids.movers.add(this.v.box);
  }
  dispose(): void { this.solids.movers.delete(this.v.box); this.rider?.dispose(); this.v.remove(); }
  /** Pengendaranya terlempar; motornya rebah. */
  unseat(): void { this.rider?.dispose(); this.rider = null; this.v.topple(1); this.v.speed = 0; }
  /** Tempatkan di lintasan, `side` meter dari tengah (positif = kiri). */
  put(track: Track, at: number, side: number): void {
    this.track = track; this.at = at; this.side = this.want = side; this.stuck = 0;
    const p = this.point(at, side), q = track.pts[Math.min(at + 2, track.pts.length - 1)], o = track.pts[at];
    this.v.place(p.x, p.z, Math.atan2(q.x - o.x, q.z - o.z));
  }
  private point(i: number, side: number): { x: number; z: number } {
    const { pts } = this.track!, k = clamp(Math.round(i), 0, pts.length - 1), a = pts[Math.max(k - 1, 0)], b = pts[Math.min(k + 1, pts.length - 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { x: pts[k].x + ((b.z - a.z) / l) * side, z: pts[k].z - ((b.x - a.x) / l) * side };
  }
  /** Titik lintasan terdekat dari posisi ini, dicari di sekitar indeks terakhir. */
  static locate(track: Track, x: number, z: number, from: number, reach = 30): number {
    let best = Infinity, at = from;
    for (let i = Math.max(from - 6, 0); i < Math.min(from + reach, track.pts.length); i++) { const d = (track.pts[i].x - x) ** 2 + (track.pts[i].z - z) ** 2; if (d < best) { best = d; at = i; } }
    return at;
  }
  get done(): boolean { return !!this.track && this.at >= this.track.pts.length - 4; }

  /** Ikuti lintasan. `hold` = tahan di garis start. */
  follow(dt: number, wet: number, push: Push, hazards: Hazard[], eye: Vector3, hold = false): void {
    const { v, track } = this;
    if (!track) return;
    this.at = Racer.locate(track, v.x, v.z, this.at);
    // Hindari yang ada di depan: pindah ke sisi yang lebih kosong.
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    let near = 16 + v.speed * 0.5, block: Hazard | null = null, across = 0;
    for (const h of hazards) { const dx = h.x - v.x, dz = h.z - v.z, f = dx * s + dz * c, u = dx * c - dz * s; if (f > 0.8 && f < near && Math.abs(u) < h.r + 0.75) { near = f; block = h; across = u; } }
    if (block) this.want = clamp(this.side + (across > 0 ? -1 : 1) * (block.r + 1.1), -3, 3); else if (Math.random() < dt * 0.25) this.want = (Math.random() - 0.5) * 3;
    this.side += clamp(this.want - this.side, -3.4 * dt, 3.4 * dt);
    const t = this.point(this.at + (4.5 + v.speed * 0.5) / STEP, this.side), err = wrap(Math.atan2(t.x - v.x, t.z - v.z) - v.yaw);
    const goal = hold ? 0 : Math.min(this.limit, track.top[Math.min(this.at + 1, track.top.length - 1)] * this.nerve, block && near < 5 ? 5 : 99);
    this.steer(goal, err, dt, wet, push, eye, hold);
  }
  /** Kejar titik ini langsung, tanpa lintasan. */
  toward(x: number, z: number, speed: number, dt: number, wet: number, push: Push, eye: Vector3): void { this.steer(speed, wrap(Math.atan2(x - this.v.x, z - this.v.z) - this.v.yaw), dt, wet, push, eye, speed < 0.2); }

  private steer(goal: number, err: number, dt: number, wet: number, push: Push, eye: Vector3, still: boolean): void {
    const { v } = this, d = Math.hypot(v.x - eye.x, v.z - eye.z), turn = clamp(err * 2.3 + (this.daze > 0 ? Math.sin(this.daze * 17) * 0.8 : 0), -1, 1), slow = Math.abs(err) > 0.9 ? Math.min(goal, 5) : goal;
    this.daze = Math.max(this.daze - dt, 0);
    v.drive(still ? 0 : v.speed < slow - 0.4 ? 1 : v.speed > slow + 1.2 ? -1 : 0.25, turn, still, dt, wet, push);
    this.stuck = !still && v.speed < 1.2 ? this.stuck + dt : 0;
    if (this.stuck > 2.4) { // tersangkut: mundur kembali ke lintasan
      this.stuck = 0;
      if (this.track) { const i = Math.min(this.at + 2, this.track.pts.length - 2), side = (Math.random() - 0.5) * 2; this.put(this.track, i, side); } else v.place(v.x - Math.sin(v.yaw) * 1.5, v.z - Math.cos(v.yaw) * 1.5, v.yaw + Math.sign(err || 1) * 1.2);
    }
    v.setLod(d < 9 ? 0 : d < 32 ? 1 : 2);
    this.rider?.sync(v, dt, d > 45);
  }
}
