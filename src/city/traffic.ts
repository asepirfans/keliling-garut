import { CanvasTexture, Color, Mesh, MeshStandardNodeMaterial, PlaneGeometry, SRGBColorSpace, type Scene, type Vector3 } from 'three/webgpu';
import type { VehicleModel } from '../core/assets.ts';
import type { Physics } from '../core/physics.ts';
import { propMaterial, vehicleMaterial } from '../core/materials.ts';
import { Vehicle, type Surface, type VehicleKind } from '../vehicle/vehicle.ts';
import type { Edge, RoadGraph } from './roads.ts';

// Warna umum kendaraan. Warna trayek angkot Garut menunggu foto referensi, jadi sengaja putih netral.
const PAINT: Record<VehicleKind, number[]> = {
  motor: [0x1c1d20, 0xb3261e, 0xe8e6e0, 0x23407a, 0x3b3d42], mpv: [0xe9e8e4, 0x9a9da1, 0x1e2024, 0x6d1f22, 0x4a5560], hatch: [0xb9bcc0, 0x9c1f24, 0x25406e, 0xe6e4df, 0x2b2d30], angkot: [0xe4e2da], pikap: [0x1f2226, 0xdad8d1, 0x2f4d7a], delman: [0xffffff],
};
const pickOf = <T>(l: T[]): T => l[Math.floor(Math.random() * l.length)];
export const paintOf = (k: VehicleKind, r = Math.random()): Color => new Color(PAINT[k][Math.floor(r * PAINT[k].length)]);

export type Bike = 'matic' | 'bebek' | 'sport' | 'patroli' | 'skuter';
/** Motor yang lalu-lalang di kota. */
export type Body = 'keluarga' | 'besar' | 'suv' | 'lcgc' | 'kotak' | 'bak' | 'terpal' | 'boks';
const BODIES: Partial<Record<VehicleKind, Body[]>> = { mpv: ['keluarga', 'keluarga', 'suv', 'besar'], hatch: ['lcgc', 'kotak'], pikap: ['bak', 'bak', 'terpal', 'boks'] };
const MIX: Bike[] = ['matic', 'matic', 'bebek', 'matic', 'bebek', 'skuter', 'sport'];
export interface Route { no: string; to: string; body: number; top: number }
/** Trayek yang lewat pusat kota, dari tabel Terminal Guntur (Wikipedia Indonesia). "Putih - X" dibaca atap putih, badan X. */
export const ROUTES: Route[] = [
  { no: '01', to: 'SUKAREGANG', body: 0x2f8f3e, top: 0x2f8f3e }, { no: '02', to: 'SUKADANA', body: 0xc2501a, top: 0xc2501a }, { no: '03', to: 'RSU', body: 0x5aaed6, top: 0x5aaed6 }, { no: '04', to: 'CIPANAS', body: 0x6b4426, top: 0x6b4426 },
  { no: '06', to: 'CILAWU', body: 0x5aaed6, top: 0xe9e7e0 }, { no: '07', to: 'SUKAWENING', body: 0xb3211f, top: 0xe9e7e0 }, { no: '09', to: 'SAMARANG', body: 0x2f8f3e, top: 0xe9e7e0 }, { no: '10', to: 'KADUNGORA', body: 0x7fc4b0, top: 0x7fc4b0 }, { no: '12', to: 'KARANGPAWITAN', body: 0x7a1a20, top: 0xe9e7e0 },
];
const boards = new Map<string, MeshStandardNodeMaterial>();
const plate = new PlaneGeometry(0.62, 0.2);
/** Papan trayek di kaca depan dan belakang. */
function board(r: Route): Mesh[] {
  let m = boards.get(r.no);
  if (!m) {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = 192; c.height = 64;
    g.fillStyle = '#f4f1e4'; g.fillRect(0, 0, 192, 64); g.fillStyle = '#b3211f'; g.fillRect(0, 0, 58, 64);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = '800 42px system-ui'; g.fillText(r.no, 29, 35);
    g.fillStyle = '#1b1d1f'; g.font = `800 ${Math.min(30, 215 / r.to.length)}px system-ui`; g.fillText(r.to, 125, 34, 122);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    boards.set(r.no, m = new MeshStandardNodeMaterial({ map: t, emissiveMap: t, emissive: new Color(0x333333), roughness: 0.6 }));
  }
  const a = new Mesh(plate, m), b = new Mesh(plate, m);
  a.position.set(-0.12, 1.42, 1.69); a.rotation.x = -0.49;
  b.position.set(0, 1.42, -1.872); b.rotation.y = Math.PI; b.rotation.x = 0.12;
  return [a, b];
}

export interface Obstacle { x: number; z: number; radius: number }
export interface Driver {
  v: Vehicle; to: number; edge: Edge; speed: number; accel: number; cruise: number; lane: number; wait: number; honked: number; id: number; ignore: number;
  /** Jalur mulus di depan: titik tiap kira-kira 1 m, `at` = jarak yang sudah ditempuh di dalamnya. */
  path: { x: number; z: number }[]; at: number;
  /** Ujung persis dan arah jalur terakhir, tempat ruas berikutnya disambung. */
  end: { x: number; z: number }; dir: { x: number; z: number }; shift: number; slide: number; aim: number;
  rider: { sync(v: Vehicle, dt: number, far?: boolean): void; dispose(): void } | null;
  /** Rute yang dipesan penumpang (indeks simpul); kosong = bebas. */
  plan: number[]; hold: boolean; slow: number;
  /** Dipakai cerita: jangan dibuang walau jauh. */
  keep?: boolean;
}

/** Lalu lintas jalur kiri: mengikuti graf jalan, menjaga jarak, berhenti untuk orang, melambat di tikungan. */
export class Traffic {
  readonly drivers: Driver[] = [];
  private readonly materials = new Map<string, MeshStandardNodeMaterial>();
  /** Bentuk kendaraan menurut namanya: jenis motor, dan mobil lain yang menyusul dimuat. */
  bikes: Partial<Record<Bike | Body, VehicleModel>> = {};
  count = 10;
  /** Nomor orang yang harus mengendarai motor berikutnya; null = acak. */
  star: number | null = null;
  onHonk: ((v: Vehicle) => void) | null = null;
  /** Jarak ke garis henti lampu merah di depan. */
  redLight: (x: number, z: number, yaw: number) => number = () => Infinity;
  private readonly graph: RoadGraph;
  private readonly parts: Record<VehicleKind, VehicleModel>;
  private readonly physics: Physics;
  private readonly terrain: Surface;
  private readonly scene: Scene;
  private readonly rider: (kind: VehicleKind) => Driver['rider'];
  private timer = 0;

  constructor(graph: RoadGraph, parts: Record<VehicleKind, VehicleModel>, physics: Physics, terrain: Surface, scene: Scene, rider: (kind: VehicleKind) => Driver['rider']) {
    Object.assign(this, { graph, parts, physics, terrain, scene, rider });
    this.graph = graph; this.parts = parts; this.physics = physics; this.terrain = terrain; this.scene = scene; this.rider = rider;
  }

  /** Angkot memakai warna dan nomor trayek Garut; kendaraan lain warna umum. */
  create(kind: VehicleKind, color = paintOf(kind), route: Route | null = kind === 'angkot' ? ROUTES[Math.floor(Math.random() * ROUTES.length)] : null, bike: Bike | Body = pickOf(BODIES[kind] ?? MIX)): Vehicle {
    if (route) color = new Color(route.body);
    const known = kind === 'motor' || BODIES[kind] ? this.bikes[bike] : undefined, model = known ?? this.parts[kind], key = known ? bike : kind;
    let m = this.materials.get(key);
    if (!m) this.materials.set(key, m = kind === 'delman' ? propMaterial() : vehicleMaterial(model.source, { glass: kind !== 'motor', split: kind === 'angkot' ? 1.16 : undefined }));
    const v = new Vehicle(kind, model.parts, m, color, this.physics, this.terrain, route ? new Color(route.top) : undefined, model.style);
    v.model = known ? bike : kind === 'motor' ? 'skuter' : kind === 'angkot' ? 'angkot' : '';
    if (route) { v.trayek = route; for (const b of board(route)) v.body.add(b); }
    this.scene.add(v.root);
    return v;
  }

  /** Pengendara baru untuk kendaraan di luar lalu lintas (pembalap, patroli). */
  crew(kind: VehicleKind, who?: number): Driver['rider'] { const old = this.star; if (who !== undefined) this.star = who; const r = this.rider(kind); this.star = old; return r; }

  usable(e: Edge): boolean {
    return !e.road.foot && e.road.width >= 3.4 && !/service|track/.test(e.road.kind) && (!e.road.oneway || e.forward);
  }

  private was = { x: 0, z: 0 };
  private since = 0;
  /** Terlihat kamera? Kendaraan baru jangan muncul begitu saja di depan mata. */
  seen: (x: number, z: number) => boolean = () => false;
  /** Kendaraan baru di titik acak pada ruas mana pun di sekitar pemain; jalan besar lebih sering, dan kebanyakan sedang menuju ke arahnya. */
  private spawn(p: Vector3, first: boolean): void {
    const spots: { from: number; edge: Edge; at: number; w: number }[] = [];
    let sum = 0;
    const fast = Math.hypot(p.x - this.was.x, p.z - this.was.z) / Math.max(this.since, 0.05) > 4;
    this.was = { x: p.x, z: p.z }; this.since = 0;
    for (const from of this.graph.within(p.x, p.z, 420)) {
      const n = this.graph.nodes[from];
      for (const edge of n.edges) {
        if (!this.usable(edge)) continue;
        const m = this.graph.nodes[edge.to], dx = (m.x - n.x) / edge.length, dz = (m.z - n.z) / edge.length;
        for (let at = 2; at < Math.max(edge.length - 6, 3); at += 16) {
          const x = n.x + dx * at, z = n.z + dz * at, d = Math.hypot(x - p.x, z - p.z);
          if (d < (first ? 24 : 42) || d > 235) continue;
          // Di depan mata hanya boleh muncul di kejauhan; di belakang kamera boleh lebih dekat.
          const view = this.seen(x, z); if (view ? d < (first ? 60 : 108) || (d > 165 && !fast) : d > 150) continue;
          const toward = ((p.x - x) * dx + (p.z - z) * dz) / d, w = edge.road.width ** 2 * (toward > 0.3 ? 2.4 : 1) * (view && fast ? 3 : d < 95 ? 3 : 1);
          sum += w; spots.push({ from, edge, at, w });
        }
      }
    }
    if (!spots.length) return;
    let pick = Math.random() * sum, k = 0;
    while (k < spots.length - 1 && (pick -= spots[k].w) > 0) k++;
    const { from, edge, at } = spots[k], n = this.graph.nodes[from], m = this.graph.nodes[edge.to], x = n.x + ((m.x - n.x) * at) / edge.length, z = n.z + ((m.z - n.z) * at) / edge.length;
    if (this.drivers.some((d) => Math.hypot(d.v.x - x, d.v.z - z) < 11)) return;
    const main = edge.road.width >= 5.5, few = main && this.drivers.filter((q) => q.v.kind === 'angkot').length < Math.max(2, this.count * 0.16);
    const r = Math.random(), carts = this.drivers.filter((q) => q.v.kind === 'delman').length;
    const kind: VehicleKind = carts < 2 && Math.random() < 0.08 && edge.road.width >= 4 && !edge.road.out ? 'delman' : few && Math.random() < 0.5 ? 'angkot' : r < 0.52 ? 'motor' : r < 0.66 ? 'angkot' : r < 0.78 ? 'mpv' : r < 0.89 ? 'hatch' : 'pikap';
    if (!main && kind !== 'motor' && kind !== 'delman') return;
    this.enter(kind, from, edge, kind === 'angkot' && edge.road.out ? '10' : undefined, at); // di jalan raya Leles-Kadungora yang lewat trayek 10
  }

  /** Masukkan kendaraan ke jalan ini, `at` meter dari awal ruasnya. */
  enter(kind: VehicleKind, from: number, edge: Edge, no?: string, at = 0): Driver {
    const v = no ? this.create(kind, undefined, ROUTES.find((q) => q.no === no)) : this.create(kind);
    const lane = kind === 'motor' ? 0.42 + Math.random() * 0.2 : 0.46;
    const d: Driver = { v, to: edge.to, edge, speed: 0, accel: 0, cruise: kind === 'motor' ? 7 + Math.random() * 3 : kind === 'delman' ? 2.5 + Math.random() * 0.5 : 6 + Math.random() * 2.2, lane, wait: 0, honked: 0, id: this.serial++, ignore: 0, path: [], at: 0, end: { x: 0, z: 0 }, dir: { x: 0, z: 1 }, shift: 0, slide: 0, aim: 0, plan: [], hold: false, slow: 0, rider: kind === 'motor' || kind === 'delman' ? this.rider(kind) : null };
    const a = this.side(from, edge, lane, 0), b = this.side(from, edge, lane, 1);
    d.path.push(a);
    d.end = this.cut(a, b, edge, 1);
    d.dir = { x: (b.x - a.x) / edge.length, z: (b.z - a.z) / edge.length };
    this.lay(d, d.end);
    d.at = at; this.extend(d);
    d.at = Math.min(v.spec.base + at, d.path.length - 12);
    d.speed = at ? d.cruise * 0.8 : 0;
    const s = this.sample(d, 0);
    v.place(s.x, s.z, s.yaw);
    this.drivers.push(d);
    this.onSpawn?.(v);
    return d;
  }
  onSpawn: ((v: Vehicle) => void) | null = null;
  private serial = 0;

  /** Titik pada lajur kiri ruas ini; t 0 awal, 1 akhir. */
  private side(from: number, e: Edge, lane: number, t: number): { x: number; z: number } {
    const a = this.graph.nodes[from], b = this.graph.nodes[e.to], dx = (b.x - a.x) / e.length, dz = (b.z - a.z) / e.length;
    const o = e.road.oneway ? (lane - 0.5) * e.road.width * 0.9 : (e.road.width / 2) * lane;
    return { x: a.x + (b.x - a.x) * t + dz * o, z: a.z + (b.z - a.z) * t - dx * o };
  }
  /** Ruas dipotong sebelum simpul, sisanya diisi tikungan mulus. */
  private cut(a: { x: number; z: number }, b: { x: number; z: number }, e: Edge, end: 0 | 1): { x: number; z: number } {
    const r = Math.min(5.5, e.length * 0.45) / e.length, t = end ? 1 - r : r;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }
  /** Tambah titik tepat tiap 1 m menuju p, jadi indeks jalur = jarak tempuh dan laju selalu rata. */
  private lay(d: Driver, p: { x: number; z: number }): void {
    for (;;) {
      const l = d.path[d.path.length - 1], dx = p.x - l.x, dz = p.z - l.z, k = Math.hypot(dx, dz);
      if (k < 1) return;
      d.path.push({ x: l.x + dx / k, z: l.z + dz / k });
    }
  }

  private extend(d: Driver): boolean {
    let guard = 0;
    while (d.path.length - d.at < 45 && guard++ < 30) {
      const node = d.to, cur = d.edge, back = this.graph.nodes[node].edges;
      const from = back.find((e) => e.road === cur.road && Math.abs(e.length - cur.length) < 1e-6 && e.forward !== cur.forward)?.to ?? -1;
      const all = back.filter((e) => this.usable(e) && !(e.road.width < 5.5 && d.v.kind !== 'motor' && e.road !== cur.road)), next = all.filter((e) => e.to !== from), pool = next.length ? next : all;
      if (!pool.length) return false;
      if (d.plan[0] === node) d.plan.shift();
      const booked = d.plan.length ? back.find((e) => e.to === d.plan[0]) : undefined;
      const pick = booked ?? pool[Math.floor(Math.random() * pool.length)];
      const a = this.side(node, pick, d.lane, 0), b = this.side(node, pick, d.lane, 1), start = this.cut(a, b, pick, 0), end = this.cut(a, b, pick, 1);
      const p = d.end, i = d.dir, o = { x: (b.x - a.x) / pick.length, z: (b.z - a.z) / pick.length }, gap = Math.hypot(start.x - p.x, start.z - p.z), cos = i.x * o.x + i.z * o.z;
      if (gap > 0.05) {
        const k = cos < -0.5 ? Math.max(gap * 0.9, 3.2) : gap * 0.4, n = Math.ceil((gap + k) * 5);
        for (let j = 1; j <= n; j++) {
          const t = j / n, u = 1 - t, A = u * u * u, B = 3 * u * u * t, C = 3 * u * t * t, D = t * t * t;
          this.lay(d, { x: p.x * A + (p.x + i.x * k) * B + (start.x - o.x * k) * C + start.x * D, z: p.z * A + (p.z + i.z * k) * B + (start.z - o.z * k) * C + start.z * D });
        }
      }
      this.lay(d, end);
      d.end = end;
      d.dir = o;
      d.edge = pick;
      d.to = pick.to;
    }
    return true;
  }

  private on(d: Driver, s: number, out: { x: number; z: number }): { x: number; z: number } {
    const f = Math.min(Math.max(s, 0), d.path.length - 1.001), i = Math.floor(f), k = f - i, a = d.path[i], b = d.path[i + 1];
    out.x = a.x + (b.x - a.x) * k; out.z = a.z + (b.z - a.z) * k;
    return out;
  }
  private readonly pa = { x: 0, z: 0 };
  private readonly pb = { x: 0, z: 0 };
  /** Pose kendaraan dari dua sumbunya di jalur, jadi buntut mengikuti dan tikungan selalu mulus. */
  private sample(d: Driver, ahead: number): { x: number; z: number; yaw: number } {
    const e = d.v.spec.base / 2, f = this.on(d, d.at + ahead + e, this.pa), r = this.on(d, d.at + ahead - e, this.pb), yaw = Math.atan2(f.x - r.x, f.z - r.z);
    return { x: (f.x + r.x) / 2 + Math.cos(yaw) * d.shift, z: (f.z + r.z) / 2 - Math.sin(yaw) * d.shift, yaw };
  }

  /** Jarak bebas di sepanjang jalur bila lajurnya digeser sejauh `shift`. */
  private clear(d: Driver, shift: number, reach: number, obstacles: Obstacle[]): number {
    const v = d.v, w = v.spec.half[0] + 0.22, nose = v.spec.half[2];
    let free = reach;
    const near = obstacles.filter((o) => Math.abs(o.x - v.x) < reach + 6 && Math.abs(o.z - v.z) < reach + 6);
    const others = this.drivers.filter((o) => {
      if (o === d || Math.abs(o.v.x - v.x) > reach + 6 || Math.abs(o.v.z - v.z) > reach + 6) return false;
      const c = Math.cos(o.v.yaw - v.yaw), dx = o.v.x - v.x, dz = o.v.z - v.z, ahead = dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw);
      if (ahead < 0) return false;
      if (c > 0.6) return true;                       // searah: selalu jaga jarak
      if (d.ignore > 0) return false;                 // kebuntuan di persimpangan: maju duluan
      return c < -0.6 ? Math.abs(shift) > 0.1 : o.speed > 0.4 ? o.id < d.id : Math.hypot(dx, dz) < 7;
    });
    if (!near.length && !others.length) return free;
    for (let s = 0.5; s < free + nose; s += 1) {
      const p = this.on(d, d.at + s, this.pa), q = this.on(d, d.at + s + 0.5, this.pb), l = Math.hypot(q.x - p.x, q.z - p.z) || 1, x = p.x + ((q.z - p.z) / l) * shift, z = p.z - ((q.x - p.x) / l) * shift;
      for (const o of near) if (Math.hypot(o.x - x, o.z - z) < w + o.radius) free = Math.min(free, s - nose - 0.8);
      for (const o of others) {
        const b = o.v.box, dx = x - b.x, dz = z - b.z;
        if (Math.abs(dx * b.c - dz * b.s) < b.hx + w && Math.abs(dx * b.s + dz * b.c) < b.hz + 0.5) free = Math.min(free, s - nose - 1);
      }
    }
    return free;
  }

  update(dt: number, player: Vector3, obstacles: Obstacle[]): void {
    this.timer -= dt; this.since += dt;
    // Yang dihitung hanya yang benar-benar di sekitar pemain; delman yang mangkal jauh di kota tidak memakan jatah. Di jalan raya luar kota jatahnya ditambah.
    if (this.timer < 0) {
      let near = 0, out = 0; for (const d of this.drivers) { const g = Math.hypot(d.v.x - player.x, d.v.z - player.z); if (g < 150) near++; if (g < 250) out++; }
      const goal = this.count + (Math.hypot(player.x, player.z) > 3500 ? 4 : 0);
      if (near < goal && out < goal + 5) { this.spawn(player, near < goal / 2); this.timer = near < goal * 0.7 ? 0.08 : 0.3; } else this.timer = 0.2;
    }
    for (let i = this.drivers.length - 1; i >= 0; i--) {
      const d = this.drivers[i], v = d.v, gap = Math.hypot(v.x - player.x, v.z - player.z);
      if ((!d.keep && ((gap > (this.seen(v.x, v.z) ? 265 : 172) && !d.hold) || (d.wait > 30 && gap > 45 && !d.hold))) || !this.extend(d)) { d.rider?.dispose(); v.remove(); this.drivers.splice(i, 1); this.onRemove?.(v); continue; }
      d.ignore -= dt;
      const reach = 6 + d.speed * 2.2;
      let free = this.clear(d, d.aim, reach, obstacles);
      // Terhalang benda diam: cari celah di samping, lalu kembali ke lajur setelah lewat.
      const room = (d.edge.road.width / 2) * (v.kind === 'motor' ? 0.62 : 0.3);
      d.slow = d.speed < d.cruise * 0.55 && free < reach * 0.6 ? d.slow + dt : 0; // tertahan kendaraan lambat, mis. delman
      if (free < reach * 0.6 && (d.wait > (v.kind === 'motor' ? 0.4 : 1.6) || d.slow > 2)) {
        for (const s of [-0.9, 0.7, -1.7, -2.3]) if (Math.abs(s) < room + 0.6) { const f = this.clear(d, s, 11, obstacles); if (f > 9) { d.aim = s; free = f; break; } }
      } else if (d.aim !== 0 && d.wait <= 0 && this.clear(d, 0, 12, obstacles) > 11) d.aim = 0;
      d.slide += (Math.min(Math.max((d.aim - d.shift) * 1.6, -1), 1) * Math.min(d.speed * 0.3, 1.1) - d.slide) * (1 - Math.exp(-4 * dt));
      d.shift += d.slide * dt;
      // Laju aman untuk tikungan di depan dan jarak henti yang nyaman.
      let want = d.cruise;
      let a0 = this.sample(d, 0).yaw;
      for (let s = 2.5; s < reach; s += 2.5) {
        const yaw = this.sample(d, s).yaw, bend = Math.abs(Math.atan2(Math.sin(yaw - a0), Math.cos(yaw - a0))) / 2.5, vc = Math.sqrt(2.6 / Math.max(bend, 0.01));
        want = Math.min(want, Math.sqrt(vc * vc + 2 * 2.2 * Math.max(s - 2.5, 0)));
        a0 = yaw;
      }
      want = Math.min(want, Math.sqrt(2 * 2.6 * Math.max(free - 0.4, 0)));
      const line = this.redLight(v.x, v.z, v.yaw) - v.spec.half[2], red = line < 45;
      if (red) want = Math.min(want, Math.sqrt(2 * 2.4 * Math.max(line, 0)));
      if (d.hold) want = 0;
      const acc = Math.min(Math.max((want - d.speed) * 2.4, free < 1.5 ? -9 : -4.5), 2.2);
      d.accel += Math.min(Math.max(acc - d.accel, -22 * dt), 9 * dt); // sentakan dibatasi
      d.speed = Math.max(d.speed + d.accel * dt, 0);
      if (d.hold || red) d.wait = 0;
      if (d.speed < 0.08 && want < 0.3) { d.speed = 0; d.accel = Math.max(d.accel, 0); d.wait += dt; if (d.wait > 3 + (d.id % 5) * 0.8 && d.ignore < -4) d.ignore = 3; } else d.wait = Math.max(d.wait - dt * 2, 0);
      d.honked -= dt;
      if (d.wait > 2.5 && d.honked < 0 && gap < 40 && v.kind !== 'delman') { d.honked = 7 + Math.random() * 7; this.onHonk?.(v); }
      d.at += d.speed * dt;
      if (d.at > 40) { const k = Math.floor(d.at) - 12; d.path.splice(0, k); d.at -= k; }
      const s = this.sample(d, 0);
      // Pindah lajur sedikit memutar badan ke arah geseran.
      const drift = Math.atan2(d.slide, Math.max(d.speed, 1.5));
      v.follow(s.x, s.z, s.yaw + drift, d.speed, dt);
      v.setLod(gap < 9 ? 0 : gap < 30 ? 1 : 2);
      d.rider?.sync(v, dt, gap > (v.kind === 'delman' ? 45 : 24));
    }
  }
  /** Kosongkan jalan di sekitar titik ini, mis. untuk pengambilan gambar. */
  hush(x: number, z: number, r: number): void { for (let i = this.drivers.length - 1; i >= 0; i--) { const d = this.drivers[i]; if (d.keep || d.hold || Math.hypot(d.v.x - x, d.v.z - z) > r) continue; d.rider?.dispose(); d.v.remove(); this.drivers.splice(i, 1); this.onRemove?.(d.v); } }
  onRemove: ((v: Vehicle) => void) | null = null;
}
