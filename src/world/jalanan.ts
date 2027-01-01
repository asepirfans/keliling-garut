import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Group, Mesh, MeshStandardNodeMaterial, SRGBColorSpace, type Scene } from 'three/webgpu';
import { attribute, cameraPosition, float, mix, positionWorld, smoothstep, texture, transformNormalToView, normalize, vec2, vec3 } from 'three/tsl';
import type { MapData } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';
import type { RoadGraph } from '../city/roads.ts';
import { env } from '../core/env.ts';
import { reflects } from '../core/pantul.ts';
import { sharedNoise } from '../core/noise.ts';
import type { Physics } from '../core/physics.ts';
import { Mesher, cityMaterial } from './buildings.ts';
import type { CityTextures } from './citytex.ts';
import { Kit } from './landmarks.ts';
import type { Luar } from './luar.ts';
import type { Solids } from './solids.ts';

const hex = (h: number) => new Color(h), WHITE = hex(0xf1eee4), DARK = hex(0x25272a), STEEL = hex(0x8f959a), CONCRETE = hex(0xb4afa4);
/** Satu benda jalan yang baru dibuat saat pemain mendekat. */
interface Item { x: number; z: number; far: number; make: () => Group; group: Group | null; ready: boolean; solid?: () => void }
/** Persimpangan berlampu: arah tiap lengan, dan kelompok fasenya. */
export interface Junction { x: number; z: number; arms: { yaw: number; w: number; phase: 0 | 1 }[] }
const CYCLE = 34, GREEN = 13, YELLOW = 2.4;

/** Perlengkapan jalan dari data OSM: jembatan, sungai, lampu merah, pulau bundaran, rel, dan papan nama jalan. */
export class Jalanan {
  readonly junctions: Junction[] = [];
  private readonly items: Item[] = [];
  private readonly scene: Scene;
  private readonly terrain: Terrain;
  private readonly city: MeshStandardNodeMaterial;
  private readonly glow: MeshStandardNodeMaterial;
  private readonly signs: { x: number; z: number; plates: { text: string; yaw: number }[] }[] = [];
  private readonly plate: Mesh;
  private readonly paper: HTMLCanvasElement;
  private plateAt = { x: 1e9, z: 0 };
  private clock = 0;
  private readonly lamps: { mesh: Mesh; phase: 0 | 1; shown: number }[] = [];
  private readonly bulb: Record<number, MeshStandardNodeMaterial>;

  constructor(scene: Scene, map: MapData, terrain: Terrain, tex: CityTextures, physics: Physics, solids: Solids, luar: Luar, graph: RoadGraph, free: (x: number, z: number, m: number) => boolean) {
    this.scene = scene; this.terrain = terrain; this.city = cityMaterial(tex);
    this.glow = new MeshStandardNodeMaterial({ roughness: 0.5 }); this.glow.colorNode = attribute<'vec3'>('paint', 'vec3');
    this.bulb = Object.fromEntries([[0, 0xff2a1c], [1, 0xffb21a], [2, 0x2bff7a]].map(([k, c]) => [k, new MeshStandardNodeMaterial({ color: c, emissive: c, emissiveIntensity: 2.2, roughness: 0.4 })])) as Record<number, MeshStandardNodeMaterial>;
    const out = map.luar;
    for (const d of terrain.decks) this.bridge(d, luar, physics, solids);
    const water = waterMaterial();
    for (const r of out?.rivers ?? []) for (let i = 0; i < r.pts.length - 2; i += 24) this.river(r.pts.slice(i, i + 26), r.w, water);
    for (const r of out?.rails ?? []) for (let i = 0; i < r.pts.length - 2; i += 16) this.rail(r.pts.slice(i, i + 18), r.live, graph);
    for (const q of out?.rounds ?? []) this.island(q, graph, physics, solids);
    this.lights(out?.signals ?? [], graph, physics, solids, free);
    this.names(graph, free);
    this.paper = document.createElement('canvas'); this.paper.width = 512; this.paper.height = 1024;
    const t = new CanvasTexture(this.paper); t.colorSpace = SRGBColorSpace; t.anisotropy = 4;
    this.plate = new Mesh(new BufferGeometry(), new MeshStandardNodeMaterial({ map: t, roughness: 0.45, side: DoubleSide, emissiveMap: t, emissive: new Color(0x222222) }));
    this.plate.frustumCulled = false; this.plate.castShadow = true; this.plate.visible = false;
    scene.add(this.plate);
  }

  /** 0 merah, 1 kuning, 2 hijau. */
  private state(phase: 0 | 1): 0 | 1 | 2 { const t = (this.clock + (phase ? CYCLE / 2 : 0)) % CYCLE; return t < GREEN ? 2 : t < GREEN + YELLOW ? 1 : 0; }
  /** Jarak ke garis henti kalau lampu di depan menyuruh berhenti; Infinity kalau boleh jalan. */
  stop(x: number, z: number, yaw: number): number {
    let best = Infinity;
    const s = Math.sin(yaw), c = Math.cos(yaw);
    for (const j of this.junctions) {
      const dx = j.x - x, dz = j.z - z;
      if (Math.abs(dx) > 48 || Math.abs(dz) > 48) continue;
      const ahead = dx * s + dz * c, side = Math.abs(dx * c - dz * s);
      if (ahead < 6 || side > 13) continue;
      const arm = j.arms.reduce((a, b) => (Math.cos(b.yaw - yaw - Math.PI) > Math.cos(a.yaw - yaw - Math.PI) ? b : a));
      if (Math.cos(arm.yaw - yaw - Math.PI) < 0.6) continue;
      const line = ahead - 12, now = this.state(arm.phase);
      if (line > -1.5 && (now === 0 || (now === 1 && line > 7))) best = Math.min(best, Math.max(line, 0));
    }
    return best;
  }

  update(x: number, z: number, dt: number): void {
    this.clock += dt;
    let budget = 2;
    for (const i of this.items) {
      const d = Math.hypot(i.x - x, i.z - z), near = d < i.far;
      if (near && !i.group && budget > 0) { budget--; i.group = i.make(); this.scene.add(i.group); }
      if (near && d < 140 && !i.ready) { i.ready = true; i.solid?.(); }
      if (!i.group) continue;
      i.group.visible = near;
      if (d > i.far + 260) { this.scene.remove(i.group); i.group.traverse((o) => { if (o instanceof Mesh && !o.userData.shared) o.geometry.dispose(); const k = this.lamps.findIndex((l) => l.mesh === o); if (k >= 0) this.lamps.splice(k, 1); }); i.group = null; }
    }
    for (const l of this.lamps) { const s = this.state(l.phase); if (l.shown !== s) { l.shown = s; l.mesh.material = this.bulb[s]; l.mesh.position.y = [0.3, 0, -0.3][s]; } }
    if (Math.hypot(x - this.plateAt.x, z - this.plateAt.z) > 30) { this.plateAt = { x, z }; this.board(x, z); }
  }
  /** Buat semua yang dekat seketika, setelah pemain dipindahkan. */
  settle(x: number, z: number): void { for (let i = 0; i < 60; i++) this.update(x, z, 0); }

  private mesh(m: Mesher, mat: MeshStandardNodeMaterial, shadow = true): Mesh { const o = new Mesh(m.geometry(), mat); o.castShadow = shadow; o.receiveShadow = true; return o; }

  /** Lantai aspal, trotoar, pagar beton, balok, dan pilar. */
  private bridge(d: Terrain['decks'][number], luar: Luar, physics: Physics, solids: Solids): void {
    const { pts, w } = d, t = this.terrain, n = pts.length, mid = Math.floor(n / 4) * 2, road = w - 2.6, big = d.length > 14 && w > 7;
    this.items.push({ x: pts[mid], z: pts[mid + 1], far: 300, group: null, ready: false, make: () => {
      const g = new Group(), m = new Mesher(), k = new Kit(m, 0, 0, 0, 0), top = (x: number, z: number) => t.deck(x, z) ?? t.height(x, z);
      const tone = big ? hex(0xe9e4d6) : hex(0xd9d3c4);
      for (let i = 2; i < n; i += 2) {
        const ax = pts[i - 2], az = pts[i - 1], l = Math.hypot(pts[i] - ax, pts[i + 1] - az), ux = (pts[i] - ax) / l, uz = (pts[i + 1] - az) / l, steps = Math.max(1, Math.round(l / 2.4));
        const at = (s: number, o: number, y: number): [number, number, number] => { const cx = ax + ux * s, cz = az + uz * s; return [cx + uz * o, top(cx, cz) + y, cz - ux * o]; };
        for (let j = 0; j < steps; j++) {
          const a = (l * j) / steps, b = (l * (j + 1)) / steps;
          for (const s of [-1, 1]) {
            const e = (w / 2) * s, q = (road / 2) * s;
            // trotoar jembatan, sisi luar, dan pagar
            const F = (p: [number, number, number][]) => { k.quad(s > 0 ? p : [...p].reverse(), 'dak', CONCRETE); };
            F([at(a, q, 0.14), at(b, q, 0.14), at(b, e, 0.14), at(a, e, 0.14)].reverse()); F([at(a, q, 0), at(b, q, 0), at(b, q, 0.14), at(a, q, 0.14)].reverse()); F([at(a, e, -0.75), at(b, e, -0.75), at(b, e, 0.14), at(a, e, 0.14)]);
            k.beam(at(a, e * 0.985, 1.05), at(b, e * 0.985, 1.05), 0.13, tone); k.beam(at(a, e * 0.985, 0.62), at(b, e * 0.985, 0.62), 0.07, tone);
            k.beam(at(a, e * 0.985, 0.1), at(a, e * 0.985, big ? 1.22 : 1.1), 0.15, j % 2 ? tone : hex(big ? 0x2f6db5 : 0xc9a13a));
          }
          k.quad([at(a, -w / 2, -0.75), at(b, -w / 2, -0.75), at(b, w / 2, -0.75), at(a, w / 2, -0.75)], 'dak', hex(0x77736a), 0.7);
        }
        if (big) for (let s = 9; s < l - 6; s += 13) { const p = at(s, 0, 0), y0 = t.ground(p[0], p[2]) - 1; if (p[1] - y0 > 2.4) for (const o of [-0.3, 0.3]) { const q = at(s, o * w, 0); k.box(q[0], y0, q[2], 0.9, p[1] - 0.75 - y0, 0.9, 'dak', hex(0x9a958a)); } }
      }
      g.add(this.mesh(m, this.city)); g.add(luar.strip(pts, road));
      return g;
    }, solid: () => {
      for (let i = 2; i < n; i += 2) {
        const ax = pts[i - 2], az = pts[i - 1], l = Math.hypot(pts[i] - ax, pts[i + 1] - az), ux = (pts[i] - ax) / l, uz = (pts[i + 1] - az) / l, steps = Math.max(1, Math.round(l / 3)), rot = Math.atan2(ux, uz);
        for (let j = 0; j < steps; j++) for (const s of [-1, 1]) { const f = (l * (j + 0.5)) / steps, x = ax + ux * f + uz * (w / 2 - 0.05) * s, z = az + uz * f - ux * (w / 2 - 0.05) * s; physics.box(x, z, rot, [0.12, 0.6, l / steps / 2 + 0.05], 0, true); solids.add(x, z, rot, 0.12, l / steps / 2 + 0.05); }
      }
    } });
  }

  /** Permukaan air di dasar alur; alur kecil di kota digambar sebagai saluran di permukaan. */
  private river(pts: number[], w: number, mat: MeshStandardNodeMaterial): void {
    if (pts.length < 4) return;
    const mid = Math.floor(pts.length / 4) * 2, big = w >= 10;
    this.items.push({ x: pts[mid], z: pts[mid + 1], far: big ? 650 : 260, group: null, ready: true, make: () => {
      const t = this.terrain, pos: number[] = [], nor: number[] = [], idx: number[] = [], line: [number, number, number, number][] = [];
      for (let i = 2; i < pts.length; i += 2) { const ax = pts[i - 2], az = pts[i - 1], l = Math.hypot(pts[i] - ax, pts[i + 1] - az), n = Math.max(1, Math.ceil(l / 9)); for (let k = i > 2 ? 1 : 0; k <= n; k++) line.push([ax + ((pts[i] - ax) * k) / n, az + ((pts[i + 1] - az) * k) / n, (pts[i] - ax) / (l || 1), (pts[i + 1] - az) / (l || 1)]); }
      const raw = line.map(([x, z]) => (big ? t.base(x, z) - Math.min(1.1 + w * 0.14, 4.4) * 0.6 : t.height(x, z) + 0.035)), y = raw.map((v, i) => (big ? raw.slice(Math.max(i - 4, 0), i + 5).reduce((a, b) => a + b, 0) / Math.min(i + 5, raw.length, 9, raw.length - i + 4) : v)), half = big ? w * 0.62 : w * 0.3;
      line.forEach(([x, z, dx, dz], i) => { for (const s of [-1, 0, 1]) { pos.push(x + dz * half * s, big ? y[i] : t.ground(x + dz * half * s, z - dx * half * s) + 0.035, z - dx * half * s); nor.push(0, 1, 0); } if (i) { const a = (i - 1) * 3, b = i * 3; for (const c of [0, 1]) idx.push(a + c, b + c, a + c + 1, a + c + 1, b + c, b + c + 1); } });
      const g = new BufferGeometry(), o = new Group();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx); g.computeBoundingSphere();
      const mesh = new Mesh(g, mat); mesh.receiveShadow = true; o.add(mesh);
      return o;
    } });
  }

  /** Rel: balas, bantalan, dan dua batang rel. Jalur yang sudah tidak dipakai tertutup rumput. */
  private rail(pts: number[], live: boolean, graph: RoadGraph): void {
    if (pts.length < 4) return;
    const mid = Math.floor(pts.length / 4) * 2;
    void graph;
    if (Math.max(Math.abs(pts[mid]), Math.abs(pts[mid + 1])) < 505) return; // di pusat kota sudah digambar pada tanahnya
    this.items.push({ x: pts[mid], z: pts[mid + 1], far: 260, group: null, ready: true, make: () => {
      const m = new Mesher(), k = new Kit(m, 0, 0, 0, 0), t = this.terrain, g = new Group();
      for (let i = 2; i < pts.length; i += 2) {
        const ax = pts[i - 2], az = pts[i - 1], l = Math.hypot(pts[i] - ax, pts[i + 1] - az), ux = (pts[i] - ax) / l, uz = (pts[i + 1] - az) / l, n = Math.max(1, Math.round(l / 6)), at = (s: number, o: number, y: number): [number, number, number] => { const x = ax + ux * s + uz * o, z = az + uz * s - ux * o; return [x, t.height(x, z) + y, z]; };
        for (let j = 0; j < n; j++) {
          const a = (l * j) / n, b = (l * (j + 1)) / n;
          k.quad([at(a, -1.6, 0.03), at(a, 1.6, 0.03), at(b, 1.6, 0.03), at(b, -1.6, 0.03)].reverse(), live ? 'tanah' : 'rumput', hex(live ? 0x8a8378 : 0xb8b89a));
          for (const o of [-0.53, 0.53]) k.beam(at(a, o, 0.1), at(b, o, 0.1), 0.07, hex(live ? 0x9aa0a4 : 0x6e4a34), 'polos', 0.14);
        }
        if (live) for (let s = 0.4; s < l; s += 0.95) { const p = at(s, 0, 0.0); k.box(p[0], p[1], p[2], 1.9, 0.07, 0.22, 'dak', hex(0x8d8a83), Math.atan2(ux, uz)); }
      }
      g.add(this.mesh(m, this.city, false));
      return g;
    } });
  }

  /** Pulau di tengah bundaran: kerb, rumput, bunga; yang bernama diberi tugu dan tulisan (bentuknya perkiraan). */
  private island(q: { x: number; z: number; r: number; name: string }, graph: RoadGraph, physics: Physics, solids: Solids): void {
    let wide = 0;
    for (const i of graph.within(q.x, q.z, q.r + 6)) for (const e of graph.nodes[i].edges) if (e.road.oneway && Math.hypot(graph.nodes[e.to].x - q.x, graph.nodes[e.to].z - q.z) < q.r + 6) wide = Math.max(wide, e.road.width);
    const r = q.r - (wide || 8) / 2 - 0.3;
    if (r < 1.6 || Math.hypot(q.x, q.z) < 480) return;
    this.items.push({ x: q.x, z: q.z, far: 380, group: null, ready: false, make: () => {
      const t = this.terrain, y = t.height(q.x, q.z), m = new Mesher(), k = new Kit(m, q.x, 0, q.z, 0), l = new Mesher(), kl = new Kit(l, q.x, 0, q.z, 0), n = Math.max(16, Math.round(r * 5)), h = (x: number, z: number) => t.height(q.x + x, q.z + z), g = new Group();
      const p = (a: number, s: number, up: number): [number, number, number] => [Math.sin(a) * s, h(Math.sin(a) * s, Math.cos(a) * s) + up, Math.cos(a) * s];
      for (let i = 0; i < n; i++) {
        const a = (i / n) * 6.2832, b = ((i + 1) / n) * 6.2832, c = i % 2 ? WHITE : DARK;
        k.quad([p(a, r, -0.1), p(b, r, -0.1), p(b, r, 0.24), p(a, r, 0.24)], 'polos', c); k.quad([p(a, r, 0.24), p(b, r, 0.24), p(b, r - 0.3, 0.24), p(a, r - 0.3, 0.24)], 'polos', c);
        k.quad([p(a, r - 0.3, 0.22), p(b, r - 0.3, 0.22), p(b, r * 0.45, 0.42), p(a, r * 0.45, 0.42)], 'rumput', hex(0xffffff)); k.quad([p(a, r * 0.45, 0.42), p(b, r * 0.45, 0.42), [0, h(0, 0) + 0.5, 0]], 'rumput', hex(0xf4ffe6));
        if (r > 3 && i % 2) k.lathe(Math.sin(a) * r * 0.72, Math.cos(a) * r * 0.72, [[0.02, h(Math.sin(a) * r * 0.72, Math.cos(a) * r * 0.72) + 0.25], [0.34, h(Math.sin(a) * r * 0.72, Math.cos(a) * r * 0.72) + 0.52], [0.02, h(Math.sin(a) * r * 0.72, Math.cos(a) * r * 0.72) + 0.78]], 6, 'rumput', hex([0xd8485a, 0xf0c040, 0x6fae4a][i % 3]));
      }
      if (q.name) {
        const base = h(0, 0), short = q.name.replace('Bundaran ', '');
        if (short === 'Suci') {
          // Bundaran Suci: bak tanaman hijau muda bertingkat, tiang hijau, dan patung lidah api abu-abu krem (foto Desember 2023)
          const lime = hex(0x86bf1e), stone = hex(0xb9b09c);
          k.lathe(0, 0, [[r * 0.78, base + 0.2], [r * 0.78, base + 0.72], [r * 0.7, base + 0.72], [r * 0.7, base + 0.5]], 28, 'polos', lime);
          k.lathe(0, 0, [[r * 0.46, base + 0.4], [r * 0.46, base + 1.25], [r * 0.38, base + 1.25], [r * 0.38, base + 1.0], [0.02, base + 1.05]], 22, 'polos', (_, v) => (v > 0.7 ? hex(0x5e7f33) : lime));
          for (let i = 0; i < 34; i++) { const a = i * 2.4, d = r * (0.5 + (i % 5) * 0.035); k.lathe(Math.sin(a) * d, Math.cos(a) * d, [[0.02, base + 0.45], [0.36, base + 0.72], [0.02, base + 1.05]], 5, 'rumput', hex([0x7fb04a, 0x9a4a3a, 0xc9d06a][i % 3])); }
          k.lathe(0, 0, [[0.42, base + 1.0], [0.42, base + 3.5], [0.95, base + 3.6], [0.95, base + 3.85], [0.05, base + 3.9]], 14, 'polos', lime);
          const blade = (path: [number, number][], fat: number, z: number) => { for (let i = 1; i < path.length; i++) { const w = fat * Math.sin((Math.PI * (i - 0.2)) / path.length) + 0.07; k.beam([path[i - 1][0], base + 3.8 + path[i - 1][1], z], [path[i][0], base + 3.8 + path[i][1], z], w, stone, 'polos', 0.42); } };
          const curve = (f: (t: number) => [number, number], m = 13) => Array.from({ length: m + 1 }, (_, i) => f(i / m));
          blade(curve((t) => [Math.sin(t * 5.2) * 0.95 * (1 - t * 0.55) - 0.1, 0.4 + t * 6.6]), 0.62, 0);
          for (const [e, z] of [[1, 0.26], [-1, -0.26]] as const) { blade(curve((t) => [e * Math.sin(t * 2.5 - 0.35) * 1.9, 0.15 + (1 - Math.cos(t * 2.3)) * 1.15]), 0.5, z); blade(curve((t) => [e * Math.sin(t * 2.7 - 0.2) * 1.2, 0.75 + (1 - Math.cos(t * 2.4)) * 1.1]), 0.36, z); }
        } else if (short === 'Simpang Lima') {
          // Simpang Lima: huruf GARUT besar, G merah lainnya putih, dan lampu taman hitam (foto pengunjung)
          for (const turn of [0.6, 0.6 + Math.PI]) {
            const kk = new Kit(m, q.x, 0, q.z, turn), size = 2.6;
            kk.box(0, base + 0.25, r * 0.5, 14.5, 0.55, 1.5, 'dak', hex(0xb9b2a6));
            [...'GARUT'].forEach((c, i) => kk.text(c, (i - 2) * 2.75, base + 0.95, r * 0.5, size, 0.7, i ? hex(0xf4f2ec) : hex(0xc8241c), 0.26));
          }
          k.lathe(0, 0, [[2.2, base + 0.3], [2.2, base + 0.9], [1.6, base + 0.9], [1.6, base + 1.5], [0.6, base + 1.7], [0.36, base + 7.6], [0.7, base + 7.8], [0.02, base + 8.8]], 10, 'polos', WHITE);
          for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.1, x = Math.sin(a) * r * 0.8, z = Math.cos(a) * r * 0.8, y0 = h(x, z); k.lathe(x, z, [[0.2, y0 + 0.2], [0.12, y0 + 0.8], [0.06, y0 + 0.9], [0.05, y0 + 4]], 8, 'polos', DARK); for (const e of [-1, 1]) { k.beam([x, y0 + 3.6, z], [x + e * 0.62, y0 + 3.95, z], 0.05, DARK); kl.lathe(x + e * 0.62, z, [[0.05, y0 + 3.62], [0.17, y0 + 3.74], [0.13, y0 + 3.96], [0.02, y0 + 4.02]], 8, 'polos', hex(0xfff1d4)); } }
        } else {
          const text = short.toUpperCase(), s = Math.min(r / 12, 1);
          k.lathe(0, 0, [[2.6 * s, base + 0.3], [2.6 * s, base + 1.1], [2.1 * s, base + 1.1], [2.1 * s, base + 1.7], [0.7 * s, base + 1.9], [0.45 * s, base + 7 * s + 1], [0.9 * s, base + 7.3 * s + 1], [0.02, base + 8.4 * s + 1]], 10, 'polos', WHITE);
          for (const turn of [0, 2.094, 4.189]) { const kk = new Kit(l, q.x, 0, q.z, turn); kk.text(text, 0, base + 0.62, r * 0.6, Math.min(0.75, (r * 1.15) / text.length), 0.14, hex(0xc8302a), 0.27); }
        }
      }
      void y;
      g.add(this.mesh(m, this.city)); if (l.idx.length) g.add(this.mesh(l, this.glow));
      return g;
    }, solid: () => { const n = Math.max(6, Math.round(r * 1.6)); for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 6.2832, x = q.x + Math.sin(a) * (r - 0.25), z = q.z + Math.cos(a) * (r - 0.25), half = (Math.PI * r) / n; solids.add(x, z, a, half, 0.3); } if (q.name) physics.pole(q.x, q.z, 1.6, 6); } });
  }

  /** Tiang lampu merah di tiap lengan persimpangan yang bertanda lampu di OSM. */
  private lights(list: number[], graph: RoadGraph, physics: Physics, solids: Solids, free: (x: number, z: number, m: number) => boolean): void {
    const spots = Array.from({ length: list.length / 2 }, (_, i) => ({ x: list[i * 2], z: list[i * 2 + 1] }));
    while (spots.length) {
      const group = [spots.pop()!];
      for (let i = spots.length - 1; i >= 0; i--) if (group.some((q) => Math.hypot(q.x - spots[i].x, q.z - spots[i].z) < 45)) group.push(...spots.splice(i, 1));
      const cx = group.reduce((s, q) => s + q.x, 0) / group.length, cz = group.reduce((s, q) => s + q.z, 0) / group.length;
      const centre = graph.nearest(cx, cz, (n) => n.edges.filter((e) => !e.road.foot && e.road.width > 5).length > 2);
      if (centre < 0 || Math.hypot(graph.nodes[centre].x - cx, graph.nodes[centre].z - cz) > 45) continue;
      const n = graph.nodes[centre], arms: Junction['arms'] = [];
      for (const e of n.edges) {
        if (e.road.foot || e.road.width < 5) continue;
        // Arah lengan diambil 15 m dari pusat, supaya belokan kecil di mulut jalan tidak menipu.
        let at = e.to, len = e.length, from = centre;
        while (len < 15) { const next = graph.nodes[at].edges.find((q) => q.to !== from && q.road === e.road); if (!next) break; from = at; at = next.to; len += next.length; }
        const yaw = Math.atan2(graph.nodes[at].x - n.x, graph.nodes[at].z - n.z);
        if (arms.every((a) => Math.cos(a.yaw - yaw) < 0.85)) arms.push({ yaw, w: e.road.width, phase: 0 });
      }
      if (arms.length < 3) continue;
      for (const a of arms) a.phase = Math.abs(Math.cos(a.yaw - arms[0].yaw)) > 0.7 ? 0 : 1;
      if (arms.every((a) => a.phase === 0)) arms[arms.length - 1].phase = 1;
      this.junctions.push({ x: n.x, z: n.z, arms });
      const poles = arms.map((a) => { const s = Math.sin(a.yaw), c = Math.cos(a.yaw); for (const side of [1, -1]) for (const o of [0.7, 1.3, 2]) { const x = n.x + s * 12.5 - c * (a.w / 2 + o) * side, z = n.z + c * 12.5 + s * (a.w / 2 + o) * side; if (free(x, z, 0.12)) return { x, z, a }; } return null; }).filter((q) => q !== null);
      this.items.push({ x: n.x, z: n.z, far: 150, group: null, ready: false, make: () => {
        const m = new Mesher(), g = new Group();
        for (const q of poles) {
          const y = this.terrain.height(q.x, q.z), k = new Kit(m, q.x, y, q.z, q.a.yaw);
          k.lathe(0, 0, [[0.09, 0], [0.07, 3.1]], 8, 'polos', STEEL); k.box(0, 0, 0, 0.3, 0.35, 0.3, 'polos', hex(0xd9b01e)); k.box(0, 2.95, 0.02, 0.36, 1.05, 0.22, 'polos', DARK);
          for (const dy of [0.3, 0, -0.3]) k.box(0, 3.4 + dy, 0.13, 0.25, 0.25, 0.015, 'polos', hex(0x141517));
          const lamp = new Mesh(disc(), this.bulb[0]), hold = new Group(); lamp.userData.shared = true;
          hold.position.set(q.x + Math.sin(q.a.yaw) * 0.155, y + 3.525, q.z + Math.cos(q.a.yaw) * 0.155); hold.rotation.y = q.a.yaw; hold.add(lamp); g.add(hold);
          this.lamps.push({ mesh: lamp, phase: q.a.phase, shown: -1 });
        }
        g.add(this.mesh(m, this.city));
        return g;
      }, solid: () => { for (const q of poles) { physics.pole(q.x, q.z, 0.14, 3.6); solids.add(q.x, q.z, 0, 0.14, 0.14); } } });
    }
  }

  /** Papan nama di pertemuan dua jalan bernama. */
  private names(graph: RoadGraph, free: (x: number, z: number, m: number) => boolean): void {
    const used = new Map<string, { x: number; z: number }[]>();
    graph.nodes.forEach((n) => {
      const arms = n.edges.filter((e) => e.road.name && !e.road.foot);
      if (arms.length < 2) return;
      const a = arms[0], b = arms.find((e) => e.road.name !== a.road.name);
      if (!b) return;
      const key = [a.road.name, b.road.name].sort().join('|'), old = used.get(key) ?? [];
      if (old.some((q) => Math.hypot(q.x - n.x, q.z - n.z) < 220)) return;
      const dir = (e: typeof a) => { const t = graph.nodes[e.to]; return [(t.x - n.x) / e.length, (t.z - n.z) / e.length]; }, [ax, az] = dir(a), [bx, bz] = dir(b);
      if (Math.abs(ax * bx + az * bz) > 0.85) return;
      const sin = Math.abs(ax * bz - az * bx), ka = (b.road.width / 2 + 1.25) / sin, kb = (a.road.width / 2 + 1.25) / sin;
      for (const [s, t] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        const x = n.x + ax * ka * s + bx * kb * t, z = n.z + az * ka * s + bz * kb * t;
        if (!free(x, z, 0.1)) continue;
        old.push({ x: n.x, z: n.z }); used.set(key, old);
        this.signs.push({ x, z, plates: [{ text: a.road.name!, yaw: Math.atan2(-az, ax) }, { text: b.road.name!, yaw: Math.atan2(-bz, bx) }] });
        break;
      }
    });
  }
  get signCount(): number { return this.signs.length; }

  /** Papan-papan terdekat digambar dalam satu tekstur dan satu geometri. */
  private board(x: number, z: number): void {
    const near = this.signs.map((s) => ({ s, d: Math.hypot(s.x - x, s.z - z) })).filter((q) => q.d < 170).sort((a, b) => a.d - b.d).slice(0, 7).map((q) => q.s), g = this.paper.getContext('2d')!, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
    this.plate.visible = near.length > 0;
    if (!near.length) return;
    g.fillStyle = '#7f868b'; g.fillRect(0, 0, 512, 1024);
    let row = 0;
    const quad = (p: number[][], n: number[], u0: number, v0: number, u1: number, v1: number) => { const a = pos.length / 3; for (const q of p) { pos.push(...q); nor.push(...n); } uv.push(u0, v1, u1, v1, u1, v0, u0, v0); idx.push(a, a + 1, a + 2, a, a + 2, a + 3); };
    for (const s of near) {
      const y = this.terrain.height(s.x, s.z);
      for (let k = 0; k < 4; k++) { const a = (k / 4) * 6.2832, b = ((k + 1) / 4) * 6.2832, r = 0.045, P = (t: number, h: number) => [s.x + Math.sin(t) * r, y + h, s.z + Math.cos(t) * r]; quad([P(a, 0), P(b, 0), P(b, 2.95), P(a, 2.95)], [Math.sin((a + b) / 2), 0, Math.cos((a + b) / 2)], 0.02, 0.985, 0.04, 0.99); }
      s.plates.forEach((q, i) => {
        const top = row * 68;
        g.fillStyle = '#0f6b3a'; g.fillRect(0, top, 512, 64); g.strokeStyle = '#f4f6f2'; g.lineWidth = 4; g.strokeRect(5, top + 5, 502, 54);
        g.fillStyle = '#ffffff'; g.font = '700 36px "Barlow Condensed", "Arial Narrow", system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(q.text.replace(/^Jalan /, 'Jl. ').replace('Jenderal ', 'Jend. '), 256, top + 34, 476);
        const h = 2.62 + (1 - i) * 0.24, w = 0.72, c = Math.cos(q.yaw), n = Math.sin(q.yaw), v0 = 1 - top / 1024, v1 = 1 - (top + 64) / 1024;
        for (const f of [1, -1]) quad([[-w, 0], [w, 0], [w, 0.19], [-w, 0.19]].map(([u, e]) => [s.x + c * u * f + n * 0.03 * f, y + h + e, s.z - n * u * f + c * 0.03 * f]), [n * f, 0, c * f], 0, v0, 1, v1);
        row++;
      });
    }
    const b = new BufferGeometry();
    b.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); b.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); b.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); b.setIndex(idx);
    this.plate.geometry.dispose(); this.plate.geometry = b;
    ((this.plate.material as MeshStandardNodeMaterial).map as CanvasTexture).needsUpdate = true;
  }
}

let round: BufferGeometry | null = null;
/** Kaca lampu lalu lintas menghadap +Z. */
function disc(): BufferGeometry {
  if (round) return round;
  const pos = [0, 0, 0], nor = [0, 0, 1], idx: number[] = [];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * 6.2832; pos.push(Math.cos(a) * 0.115, Math.sin(a) * 0.115, 0); nor.push(0, 0, 1); if (i) idx.push(0, i, i + 1); }
  round = new BufferGeometry();
  round.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); round.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); round.setIndex(idx);
  return round;
}

/** Air sungai: keruh kecokelatan, mengilap, beriak. */
export function waterMaterial(): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), noise = sharedNoise(), xz = positionWorld.xz, flow = env.time.mul(0.35);
  const a = texture(noise, xz.add(vec2(flow, flow.mul(0.6))).div(5.3)), b = texture(noise, xz.sub(vec2(flow.mul(0.7), flow)).div(2.1)), far = smoothstep(120, 30, positionWorld.sub(cameraPosition).length());
  m.colorNode = mix(vec3(0.155, 0.125, 0.07), vec3(0.235, 0.2, 0.12), a.r.mul(0.6).add(b.g.mul(0.4))).mul(mix(float(1), float(0.8), env.wet));
  m.roughnessNode = mix(float(0.5), float(0.36), a.b);
  m.normalNode = transformNormalToView(normalize(vec3(a.g.sub(0.5).add(b.r.sub(0.5)).mul(far).mul(0.22), 1, a.b.sub(0.5).add(b.b.sub(0.5)).mul(far).mul(0.22))));
  reflects(m, float(0.72));
  return m;
}
