import { BoxGeometry, Color, Group, Mesh, MeshStandardNodeMaterial, PlaneGeometry, type MeshStandardMaterial, type Scene } from 'three/webgpu';
import { attribute, color, float, fract, mix, normalMap, positionWorld, sin, smoothstep, texture, uv, vec2, vec3 } from 'three/tsl';
import { loadVehicle } from '../core/assets.ts';
import { env } from '../core/env.ts';
import type { Collider, Physics } from '../core/physics.ts';
import { Mesher } from './buildings.ts';
import type { Layer } from './citytex.ts';
import { Kit, type V } from './landmarks.ts';
import { Acara } from './acara.ts';

/** Interior dibangun jauh dari kota, di titik ini; hanya satu yang ada pada satu waktu. */
export const ROOM = { x: 8192, z: 8192 };
export interface Hot { x: number; z: number; r: number; text: string; run: () => void }
export interface Guest { model: number; x: number; z: number; yaw: number; pose: string | null; lift: number; path?: { x: number; z: number }[] }
interface Opening { at: number; w: number; y0: number; y1: number; glass?: boolean }
type Side = 'n' | 's' | 'w' | 'e';
export interface Lamp { x: number; y: number; z: number; power: number; color?: number }

/** Material perabot dibagi per jenis dan tidak pernah dibuang. */
const furniture = new Map<string, MeshStandardNodeMaterial>();
export function furnitureMaterial(m: MeshStandardMaterial): MeshStandardNodeMaterial {
  let o = furniture.get(m.uuid);
  if (!o) {
    const d = texture(m.normalMap!);
    o = new MeshStandardNodeMaterial();
    o.colorNode = texture(m.map!).rgb;
    o.normalNode = normalMap(vec3(d.xy, 1), vec2(0.8, 0.8));
    o.roughnessNode = d.z;
    furniture.set(m.uuid, o);
  }
  return o;
}

/** Perakit satu ruangan: dinding berlubang jendela, perabot, titik interaksi, lampu, dan penghuni. */
export class RoomBuild {
  readonly group = new Group();
  readonly hots: Hot[] = [];
  readonly lamps: Lamp[] = [];
  readonly guests: Guest[] = [];
  /** Tempat duduk di perabot, dalam koordinat dunia. */
  readonly seats: { x: number; z: number; y: number; yaw: number }[] = [];
  readonly w: number;
  readonly d: number;
  readonly h: number;
  /** Tempat pemain muncul, menghadap ke dalam. */
  spawn = { x: 0, z: 0, yaw: Math.PI };
  music = 'rumah';
  private readonly solid = new Mesher();
  private readonly shine = new Mesher();
  readonly k: Kit;
  readonly glow: Kit;
  private readonly wait: Promise<void>[] = [];
  private readonly colliders: Collider[] = [];
  private readonly physics: Physics;

  constructor(physics: Physics, w: number, d: number, h: number) {
    this.physics = physics; this.w = w; this.d = d; this.h = h;
    this.k = new Kit(this.solid, ROOM.x, 0, ROOM.z, 0);
    this.glow = new Kit(this.shine, ROOM.x, 0, ROOM.z, 0);
    this.spawn = { x: 0, z: d / 2 - (d > 12 ? 1.6 : 0.9), yaw: Math.PI };
  }

  /** Kotak padat dalam koordinat ruangan. */
  block(x: number, y: number, z: number, hx: number, hy: number, hz: number, rot = 0, small = false): void { this.colliders.push(this.physics.cuboid(ROOM.x + x, y, ROOM.z + z, rot, [hx, hy, hz], small)); }

  shell(floor: Layer, wall: Color, o: { floorTint?: Color; ceiling?: Color; open?: Partial<Record<Side, Opening[]>>; skirt?: Color } = {}): void {
    const { w, d, h, k } = this, x = w / 2, z = d / 2;
    k.tiles([[-x, 0, z], [x, 0, z], [x, 0, -z], [-x, 0, -z]], floor, o.floorTint ?? new Color(0xffffff), 1, floor === 'keramik' || floor === 'kayu' ? 4.8 : 2.8);
    k.tiles([[-x, h, -z], [x, h, -z], [x, h, z], [-x, h, z]], 'polos', o.ceiling ?? new Color(0xf3efe6));
    k.quad([[-x - 0.3, h + 0.15, z + 0.3], [x + 0.3, h + 0.15, z + 0.3], [x + 0.3, h + 0.15, -z - 0.3], [-x - 0.3, h + 0.15, -z - 0.3]], 'dak', new Color(0x8c8a84)); // menahan sinar matahari dari atas
    const door: Opening = { at: 0, w: 1.0, y0: 0, y1: 2.15 };
    this.wall([-x, z], [x, z], h + 0.16, wall, [door, ...(o.open?.s ?? [])], o.skirt);
    this.wall([x, z], [x, -z], h + 0.16, wall, o.open?.e ?? [], o.skirt);
    this.wall([x, -z], [-x, -z], h + 0.16, wall, o.open?.n ?? [], o.skirt);
    this.wall([-x, -z], [-x, z], h + 0.16, wall, o.open?.w ?? [], o.skirt);
    // Daun pintu kayu setengah terbuka tidak perlu: pintu tertutup, keluar lewat tombol aksi.
    k.box(0, 0, z + 0.05, 0.98, 2.13, 0.06, 'kayu', new Color(0x9a6b43)); k.box(-0.38, 1.0, z - 0.0, 0.05, 0.12, 0.06, 'polos', new Color(0xc9a24a));
    this.block(0, 1, z + 0.1, 0.6, 1.1, 0.12);
    this.block(0, h + 0.1, 0, x + 0.3, 0.1, z + 0.3); // kamera tidak menembus langit-langit
    this.outside();
  }

  /** Dinding dari a ke b (ruang di kanan arah itu), tebal 15 cm, dengan bukaan. */
  wall(a: [number, number], b: [number, number], h: number, c: Color, open: Opening[] = [], skirt = new Color(0x7a5a3e)): void {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / l, uz = (b[1] - a[1]) / l, nx = -uz, nz = ux, t = 0.15, rot = Math.atan2(-uz, ux), { k } = this;
    const p = (s: number, y: number, o: number): V => [a[0] + ux * s + nx * o, y, a[1] + uz * s + nz * o];
    const slab = (s0: number, s1: number, y0: number, y1: number) => {
      if (s1 - s0 < 0.01 || y1 - y0 < 0.01) return;
      k.tiles([p(s1, y0, 0), p(s0, y0, 0), p(s0, y1, 0), p(s1, y1, 0)], 'polos', c); k.quad([p(s0, y0, t), p(s1, y0, t), p(s1, y1, t), p(s0, y1, t)], 'polos', c, 0.92);
      const m = (s0 + s1) / 2;
      this.block(a[0] + ux * m + nx * t / 2, (y0 + y1) / 2, a[1] + uz * m + nz * t / 2, (s1 - s0) / 2, (y1 - y0) / 2, t / 2, rot);
      if (y0 === 0) k.beam(p(s0, 0.05, -0.012), p(s1, 0.05, -0.012), 0.024, skirt, 'polos', 0.1);
    };
    const holes = open.map((o) => ({ ...o, s: l / 2 + o.at })).sort((q, r) => q.s - r.s);
    let from = 0;
    for (const o of holes) {
      const s0 = o.s - o.w / 2, s1 = o.s + o.w / 2;
      slab(from, s0, 0, h); slab(s0, s1, 0, o.y0); slab(s0, s1, o.y1, h);
      const frame = new Color(o.glass ? 0xe9e4d8 : 0x8a5f3c);
      for (const [u, v, q, r] of [[s0, o.y0, s0, o.y1], [s1, o.y0, s1, o.y1], [s0, o.y1, s1, o.y1], ...(o.y0 > 0 ? [[s0, o.y0, s1, o.y0]] : [])]) k.beam(p(u, v, t / 2), p(q, r, t / 2), 0.07, frame, 'polos', t + 0.06);
      if (o.glass) { k.beam(p((s0 + s1) / 2, o.y0, t / 2), p((s0 + s1) / 2, o.y1, t / 2), 0.045, frame); k.beam(p(s0, (o.y0 + o.y1) / 2, t / 2), p(s1, (o.y0 + o.y1) / 2, t / 2), 0.045, frame); this.block(a[0] + ux * o.s, (o.y0 + o.y1) / 2, a[1] + uz * o.s, o.w / 2, (o.y1 - o.y0) / 2, 0.06, rot); }
      from = s1;
    }
    slab(from, l, 0, h);
  }

  /** Lis dinding keliling untuk ruang besar: papan bawah berwarna dan garis di atasnya. */
  dado(y0: number, y1: number, c: Color, line: Color, layer: Layer = 'polos'): void {
    const { k } = this, x = this.w / 2 - 0.03, z = this.d / 2 - 0.03;
    for (const [cx, cz, w, d] of [[0, -z, x * 2, 0.05], [x, 0, 0.05, z * 2], [-x, 0, 0.05, z * 2], [-this.w / 4 - 0.4, z, this.w / 2 - 0.85, 0.05], [this.w / 4 + 0.4, z, this.w / 2 - 0.85, 0.05]]) { k.box(cx, y0, cz, w, y1 - y0, d, layer, c); k.box(cx, y1, cz, w + 0.02, 0.07, d + 0.03, 'polos', line); }
  }

  /** Halaman di balik jendela: rumput, pagar tembok, dan tanaman. */
  private outside(): void {
    const { k } = this, r = Math.max(this.w, this.d) / 2 + 5, y = -0.12;
    k.quad([[-r - 8, y, r + 8], [r + 8, y, r + 8], [r + 8, y, -r - 8], [-r - 8, y, -r - 8]], 'rumput', new Color(0xffffff));
    for (const [x, z, w, d] of [[0, r, r * 2, 0.2], [0, -r, r * 2, 0.2], [r, 0, 0.2, r * 2], [-r, 0, 0.2, r * 2]]) { k.box(x, y, z, w, 1.9, d, 'polos', new Color(0xd8cbb0)); k.box(x, y + 1.9, z, w + 0.1, 0.1, d + 0.1, 'polos', new Color(0x9b5a44)); }
  }

  /** Perabot dari katalog. solid = setengah ukuran penghalang [x, tinggi, z]. */
  put(name: string, x: number, z: number, rot = 0, o: { y?: number; size?: number; solid?: [number, number, number] } = {}): void {
    const y = o.y ?? 0;
    const places = name === 'sofa' ? [-0.45, 0.45] : name === 'bangku_kayu' ? [-0.4, 0.4] : null;
    if (places) for (const s of places) this.seats.push({ x: ROOM.x + x + Math.cos(rot) * s * (o.size ?? 1), z: ROOM.z + z - Math.sin(rot) * s * (o.size ?? 1), y: y + (name === 'sofa' ? 0.43 : 0.45), yaw: rot });
    if (o.solid) this.block(x, y + o.solid[1], z, o.solid[0], o.solid[1], o.solid[2], rot, o.solid[1] < 0.75);
    this.wait.push(loadVehicle(name, 'perabot').then(({ parts, source }) => {
      const m = new Mesh(parts[0].near, furnitureMaterial(source));
      m.position.set(ROOM.x + x, y, ROOM.z + z); m.rotation.y = rot; m.scale.setScalar(o.size ?? 1); m.castShadow = m.receiveShadow = true; m.name = name;
      this.group.add(m);
    }));
  }

  /** Kain bermotif garis: sajadah, karpet, tikar. */
  cloth(x: number, z: number, w: number, d: number, a: number, b: number, rot = 0): void {
    const m = new MeshStandardNodeMaterial({ roughness: 0.95 }), u = uv(), e = smoothstep(0.03, 0.05, u.x.min(float(1).sub(u.x)).min(u.y.mul(d / w)).min(float(1).sub(u.y).mul(d / w)));
    const inner = smoothstep(0.08, 0.09, u.x.min(float(1).sub(u.x)).min(u.y.mul(d / w)).min(float(1).sub(u.y).mul(d / w)));
    m.colorNode = mix(color(b), mix(color(a).mul(0.6), color(a), inner), e).mul(fract(sin(positionWorld.x.mul(911).add(positionWorld.z.mul(613))).mul(43758)).mul(0.14).add(0.88));
    const q = new Mesh(new PlaneGeometry(w, d).rotateX(-Math.PI / 2), m);
    q.position.set(ROOM.x + x, 0.012, ROOM.z + z); q.rotation.y = rot; q.receiveShadow = true;
    this.group.add(q);
  }

  /** Layar atau papan menyala. */
  screen(x: number, y: number, z: number, w: number, h: number, rot: number, hex = 0x8fb8e8): void {
    const m = new MeshStandardNodeMaterial({ roughness: 0.2 }), t = env.time;
    m.colorNode = vec3(0.02);
    m.emissiveNode = color(hex).mul(sin(t.mul(3.1).add(uv().y.mul(3))).mul(0.2).add(sin(t.mul(7.7)).mul(0.1)).add(0.75)).mul(mix(float(0.5), float(1.3), uv().y));
    const q = new Mesh(new BoxGeometry(w, h, 0.01), m);
    q.position.set(ROOM.x + x, y, ROOM.z + z); q.rotation.y = rot;
    this.group.add(q);
  }

  /** TV yang benar-benar menyiarkan sesuatu. */
  tv: Acara | null = null;
  telly(x: number, y: number, z: number, w: number, h: number, rot: number): void { const t = this.tv = new Acara(w, h); t.mesh.position.set(ROOM.x + x, y, ROOM.z + z); t.mesh.rotation.y = rot; this.group.add(t.mesh); }

  /** Perakit yang diputar di satu titik ruangan, mis. untuk papan nama di dinding samping. */
  turned(k: Kit, x: number, z: number, rot: number): Kit { return new Kit(k === this.glow ? this.shine : this.solid, ROOM.x + x, 0, ROOM.z + z, rot); }
  seat(x: number, z: number, y: number, yaw: number): void { this.seats.push({ x: ROOM.x + x, z: ROOM.z + z, y, yaw }); }
  /** Pengunjung yang berjalan bolak-balik lewat titik-titik ini. */
  walker(model: number, path: [number, number][]): void { const p = path.map(([x, z]) => ({ x: ROOM.x + x, z: ROOM.z + z })); this.guests.push({ model, ...p[0], yaw: 0, pose: null, lift: 0, path: p }); }
  hot(x: number, z: number, text: string, run: () => void, r = 1.15): void { this.hots.push({ x: ROOM.x + x, z: ROOM.z + z, r, text, run }); }
  lamp(x: number, y: number, z: number, power = 9, hex?: number): void { this.lamps.push({ x: ROOM.x + x, y, z: ROOM.z + z, power, color: hex }); }
  /** Bola lampu di langit-langit, sekalian sumber cahayanya. */
  bulb(x: number, z: number, power = 9): void { this.k.box(x, this.h - 0.06, z, 0.16, 0.06, 0.16, 'polos', new Color(0xdedad0)); this.glow.lathe(x, z, [[0.03, this.h - 0.07], [0.075, this.h - 0.13], [0.06, this.h - 0.2], [0.0005, this.h - 0.22]], 12, 'polos', new Color(0xfff1d4)); this.lamp(x, this.h - 0.45, z, power); }
  guest(model: number, x: number, z: number, yaw: number, pose: string | null, lift = 0): void { this.guests.push({ model, x: ROOM.x + x, z: ROOM.z + z, yaw, pose, lift }); }

  async finish(scene: Scene, city: MeshStandardNodeMaterial): Promise<void> {
    await Promise.all(this.wait);
    const lit = new MeshStandardNodeMaterial({ roughness: 0.4 }), paint = attribute<'vec3'>('paint', 'vec3');
    lit.colorNode = paint; lit.emissiveNode = paint.mul(2.4);
    for (const [m, mat] of [[this.solid, city], [this.shine, lit]] as const) if (m.idx.length) { const q = new Mesh(m.geometry(), mat); q.castShadow = q.receiveShadow = mat === city; this.group.add(q); }
    scene.add(this.group);
  }

  remove(): void {
    this.group.removeFromParent();
    for (const o of this.group.children) if (o instanceof Mesh && !furniture.has(o.uuid) && ![...furniture.values()].includes(o.material as MeshStandardNodeMaterial)) o.geometry.dispose();
    for (const c of this.colliders) this.physics.drop(c);
  }
}
