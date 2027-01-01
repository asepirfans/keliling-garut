import { Perhatian, type Hal } from '../actor/perhatian.ts';
import { Quaternion, Vector3, type PerspectiveCamera, type Vector4 } from 'three/webgpu';
import type { Building } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';
import type { Actor, ClipName } from '../actor/actor.ts';
import { seat } from '../city/delman.ts';
import type { Input } from '../core/input.ts';
import type { Mover, Physics } from '../core/physics.ts';
import type { Sound } from '../core/audio.ts';
import { sitInCar, sitOnMotor } from '../vehicle/rider.ts';
import type { Push, Vehicle } from '../vehicle/vehicle.ts';
import { Glide, clamp, damp, wrap } from '../core/spring.ts';
import { UMBRELLA } from '../actor/held.ts';
import { env } from '../core/env.ts';
import { inYard } from '../world/mall.ts';
import { ChaseCamera } from './camera.ts';
import { pushOut } from './collide.ts';

/** Duduk atau rebah di perabot: titik badan, arah, dan pose. */
export interface Rest { x: number; y: number; z: number; yaw: number; clip: ClipName; flat?: boolean; quick?: boolean; low?: boolean; done?: () => void }
/** Tinggi pinggul pose duduk, dalam satuan tinggi pinggul berdiri. */
const SIT = 0.655, FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2), UP = new Vector3(0, 1, 0);
/** Interior berada jauh di luar kota; batas dan tinggi tanah kota tidak berlaku di sana. */
export const isRoom = (x: number): boolean => x > 6000;
const RADIUS = 0.31, HALF = 0.52, LIMIT = 492;
const v1 = new Vector3();

/** Pemain orang ketiga: jalan, lari, naik kendaraan, dan kamera yang mengikutinya. */
export class Player {
  readonly actor: Actor;
  readonly position = new Vector3();
  readonly mover: Mover;
  vehicle: Vehicle | null = null;
  /** Menumpang di bangku kendaraan orang lain, mis. delman. */
  passenger: Vehicle | null = null;
  resting: Rest | null = null;
  private stage: 'turun' | 'duduk' | 'bangun' = 'duduk';
  /** Lompatan yang sedang berjalan: menunggu tolakan, lalu di udara. */
  private hop: { wait: number; air: boolean } | null = null;
  private grade = 0;
  /** Kuda-kuda: tangan terangkat saat diam. */
  fighting = false;
  /** Lompat saat berantem jadi gerak menghindar, kalau sudah dikuasai. */
  dodge: (() => boolean) | null = null;
  /** Daerah di luar kota yang boleh didatangi. */
  beyond: (x: number, z: number) => boolean = () => false;
  /** Dipanggil saat tombol lompat ditekan dan lompatan jadi. */
  onJump: (() => void) | null = null;
  /** Sisa langkah maju saat memukul, meter. */
  private step2 = 0;
  lunge(m: number): void { this.step2 = m; }
  /** Terlempar: laju tambahan yang cepat luruh. */
  shove(x: number, z: number): void { this.thrown.x = x; this.thrown.z = z; }
  private readonly thrown = { x: 0, z: 0 };
  /** Gerak dikunci saat dialog atau menu. */
  frozen = false;
  energy = 1;
  /** Seberapa lemas karena ngantuk atau sakit, 0-1. */
  slug = 0;
  /** Setang meleng saat mata terpejam, -1 sampai 1. */
  nod = 0;
  readonly rig: ChaseCamera;
  /** Payung terbuka. */
  umbrella = false;
  /** Bawaan di tangan: 0 kosong, 1 kresek merah, 2 hitam, 3 putih. */
  carrying = 0;
  /** Mode foto: kamera lepas. */
  free = false;
  private vy = 0;
  private readonly glide = new Glide();
  private turn = 0;
  private blend = 1;
  private from = new Vector3();
  private stepped = 0;
  private readonly camera: PerspectiveCamera;
  private readonly input: Input;
  private readonly terrain: Terrain;
  private readonly sound: Sound;
  private readonly near: (x: number, z: number) => Building[];
  private readonly onRoad: (x: number, z: number) => boolean;
  readonly floor: (x: number, z: number) => number;
  private readonly exposed: (x: number, y: number, z: number) => boolean;
  private hush = 0;
  /** Benturan kendaraan dengan dunia. */
  push: Push = (x, z) => [x, z];
  /** Dorongan dari orang lain, supaya tidak saling menembus. */
  separate: (x: number, z: number, r: number) => { x: number; z: number } = () => ({ x: 0, z: 0 });

  constructor(actor: Actor, camera: PerspectiveCamera, input: Input, physics: Physics, terrain: Terrain, sound: Sound, near: (x: number, z: number) => Building[], onRoad: (x: number, z: number) => boolean, floor: (x: number, z: number) => number, exposed: (x: number, y: number, z: number) => boolean) {
    this.actor = actor; this.camera = camera; this.input = input; this.terrain = terrain; this.sound = sound; this.near = near; this.onRoad = onRoad; this.floor = floor; this.exposed = exposed;
    this.rig = new ChaseCamera(camera, physics, (x, z) => (isRoom(x) ? -1 : terrain.height(x, z)));
    this.mover = physics.person(RADIUS, HALF);
    actor.ground = floor;
    actor.setLod(0);
  }

  get velocity(): number { return this.vehicle ? Math.abs(this.vehicle.speed) : this.actor.speed; }
  get jumping(): boolean { return !!this.hop; }
  get camYaw(): number { return this.rig.yaw; }
  set camYaw(v: number) { this.rig.yaw = v; }
  get camPitch(): number { return this.rig.pitch; }
  set camPitch(v: number) { this.rig.pitch = v; }
  set fov(v: number) { this.rig.fov = v; }

  place(x: number, z: number, yaw = this.actor.yaw): void {
    if (!isRoom(x)) [x, z] = pushOut(x, z, 0.4, this.near(x, z));
    this.position.set(x, this.floor(x, z), z);
    this.actor.yaw = yaw;
    this.mover.place(x, this.position.y + RADIUS + HALF + 0.05, z);
    this.actor.root.position.copy(this.position);
    this.rig.snap(this.position);
    this.actor.speed = 0;
    this.glide.reset();
    this.turn = 0;
  }

  /** Naik sebagai penumpang; turun dengan alight(). */
  board(v: Vehicle): void {
    this.passenger = v;
    this.mover.enabled = false;
    this.actor.ground = null;
    this.actor.play('sit', false, 0.16);
  }
  alight(x: number, z: number, yaw: number): void {
    if (this.passenger) this.passenger.clear = false;
    this.passenger = null;
    this.stand();
    this.place(x, z, yaw);
  }
  rest(r: Rest): void {
    const a = this.actor;
    this.resting = r;
    this.hop = null;
    a.ground = null;
    this.glide.reset();
    a.speed = 0;
    this.from.copy(a.root.position);
    this.blend = 0;
    if (r.flat || r.quick) { this.stage = 'duduk'; a.play(r.clip, false, 0.16); return; }
    this.stage = 'turun';
    a.play('sit_down', true, 0.1);
    a.rate = 1.15;
  }
  private stand(): void {
    this.stage = 'duduk';
    this.actor.rig = null;
    this.actor.play(null);
    this.actor.ground = this.floor;
    this.mover.enabled = true;
  }
  /** Berdiri dari duduk; `now` = langsung, tanpa gerakan bangun. */
  rise(now = false): void {
    const r = this.resting;
    if (!r) return;
    if (!now && !r.flat && !r.quick) { if (this.stage === 'duduk') { this.stage = 'bangun'; this.actor.play('stand_up', true, 0.1); this.actor.rate = 0.85; } return; }
    this.resting = null;
    this.stand();
    const b = this.mover.body.translation();
    this.actor.root.position.set(b.x, b.y - RADIUS - HALF - 0.05, b.z);
    r.done?.();
  }

  enter(v: Vehicle): void {
    this.vehicle = v; v.topple(0);
    this.mover.enabled = false;
    this.from.copy(this.position);
    this.blend = 0;
    this.actor.ground = null;
    this.actor.play(v.kind === 'motor' ? 'motor' : 'sit', false, 0.14);
    this.camYaw = v.yaw + wrap(this.camYaw - v.yaw) * 0.6;
  }

  leave(): void {
    const v = this.vehicle!;
    v.clear = false;
    v.speed = 0;
    v.throttle = 0;
    this.vehicle = null;
    this.actor.root.visible = true;
    this.actor.rig = null;
    this.actor.play(null);
    this.actor.ground = this.floor;
    this.mover.enabled = true;
    // Turun di sisi yang kosong: kiri dulu.
    const lx = Math.cos(v.yaw), lz = -Math.sin(v.yaw), w = v.spec.half[0] + 0.45;
    const free = [1, -1].find((s) => { const x = v.x + lx * w * s, z = v.z + lz * w * s, [a, b] = pushOut(x, z, 0.35, this.near(x, z)); return Math.hypot(a - x, b - z) < 0.05; }) ?? 1;
    this.place(v.x + lx * w * free, v.z + lz * w * free, v.yaw);
  }

  /** Kamera adegan; selama terisi, pemain hanya diam dan bergerak di tempat. */
  cine: ((dt: number) => void) | null = null;
  /** Kamera kegiatan: badan tetap bergerak seperti biasa, hanya pandangannya yang diatur. */
  view: ((dt: number) => void) | null = null;
  /** Kamera memandang dari mata pemain: badannya sendiri disembunyikan. */
  unseen = false;
  update(dt: number, wet: number): void {
    const i = this.input;
    if (this.cine) { this.actor.lookAt = null; i.lookX = i.lookY = i.zoom = 0; this.actor.root.visible = true; this.actor.speed = this.stride; this.actor.update(dt); this.cine(dt); return; }
    if (this.free) {
      this.photo(dt);
      if (this.vehicle?.kind === 'motor') sitOnMotor(this.actor, this.vehicle, dt, false, true); else this.actor.update(dt);
      return;
    }
    this.rig.look(i.lookX, i.lookY, i.zoom); if (this.vehicle || this.passenger || this.resting || this.pinned) this.actor.lookAt = this.pinned && this.lawan ? this.lirik.copy(this.lawan) : null;
    if (this.vehicle) this.ride(this.vehicle, dt, wet); else if (this.passenger) this.sitting(this.passenger, dt); else if (this.resting) this.lounge(this.resting, dt); else if (this.pinned) this.hold(dt); else this.walk(dt, wet);
    i.lookX = i.lookY = i.zoom = 0;
    this.soak(dt);
    if (this.view) { this.actor.root.visible = !this.unseen; this.view(dt); return; }
    const v = this.vehicle ?? this.passenger;
    this.rig.update({ position: v ? this.position : this.actor.root.position, lean: v?.kind === 'motor' ? v.lean : 0, spin: v?.spin ?? 0, heading: v ? v.yaw : this.actor.yaw, speed: this.velocity, kind: v ? (v.kind === 'motor' ? 'motor' : 'mobil') : 'kaki', body: v ? v.mover : this.mover, idleLook: i.idleLook, reverse: !!v && v.speed < 0 }, dt);
    if (v && this.cabin && v.kind !== 'delman') this.seat(v);
    // Di ruang sempit kamera masuk ke kepala: sembunyikan badan.
    if (!v) this.actor.root.visible = this.rig.distance > 0.75;
  }

  /** Gerak tambahan di atas motor, mis. memukul; dipasang setelah pose duduk. */
  strike: ((a: Actor) => void) | null = null;
  /** Langsung duduk di kendaraan, tanpa ayunan naik. */
  seated(): void { this.blend = 1; }
  /** Laju langkah di adegan film. */
  stride = 0;
  /** Kamera kemudi: memandang dari mata pengendara, jadi setang dan spionnya kelihatan. */
  cabin = false;
  private seat(v: Vehicle): void {
    const c = this.camera, b = this.actor.bones, bike = v.kind === 'motor', s = Math.sin(v.yaw), k = Math.cos(v.yaw), sway = Math.max(this.rig.shake, 0);
    b.Head.getWorldPosition(v1);
    c.position.set(v1.x + s * (bike ? 0.15 : 0.13), v1.y + (bike ? 0.13 : 0.09), v1.z + k * (bike ? 0.15 : 0.13));
    c.rotation.set(-(this.rig.pitch - (bike ? -0.3 : 0.12)) + (Math.random() - 0.5) * sway * 0.2, this.rig.yaw + Math.PI, bike ? v.lean * 0.55 : 0, 'YXZ');
    const fov = (bike ? 78 : 70) + this.rig.rush * 10; if (Math.abs(c.fov - fov) > 0.05) { c.fov = fov; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }

  /** Berdiri tetap di satu titik untuk adegan, walau mepet perabot; dilepas dengan mengosongkannya. */
  pinned: { x: number; z: number; yaw: number } | null = null;
  private hold(dt: number): void {
    const { x, z, yaw } = this.pinned!, a = this.actor, y = this.floor(x, z);
    a.speed = 0; a.yaw = yaw; this.glide.reset();
    this.position.set(x, y, z); a.root.position.copy(this.position); this.mover.place(x, y + RADIUS + HALF + 0.05, z);
    a.update(dt);
  }

  private sitting(v: Vehicle, dt: number): void {
    const a = this.actor, l = v.spec.seat;
    this.position.set(v.x, v.y, v.z);
    if (v.kind === 'angkot') { seat(a, v, 0.5, 0.9, -0.5, -Math.PI / 2, dt); v.clear = true; v.setLod(0); return; }
    seat(a, v, l[0], l[1], l[2], -Math.PI / 2, dt);
    for (const [limb, s] of [['LeftUpLeg', 1], ['RightUpLeg', -1]] as const) { v.point(l[0] - 0.4, 0.86, l[2] + s * 0.13, v1); a.reach(limb, v1.clone(), v.point(l[0] - 2, 3, l[2] + s * 0.13, v1).sub(a.root.position).normalize().clone()); }
  }

  private lounge(r: Rest, dt: number): void {
    const a = this.actor;
    a.speed = 0;
    a.yaw = r.yaw;
    if (this.stage === 'turun' || this.stage === 'bangun') {
      // Titik berdiri di depan kursi dihitung dari letak pinggul di ujung klip.
      const down = this.stage === 'turun', e = a.hipAt(down ? 'sit_down' : 'stand_up', true), s = Math.sin(r.yaw), c = Math.cos(r.yaw), t = Math.min(a.clock01 / a.length(down ? 'sit_down' : 'stand_up'), 1), k = down ? t : 1 - t, low = r.y + 0.075 - (r.low ? 0.365 : SIT) * a.hip, floor = this.floor(this.position.x, this.position.z);
      if (down) {
        this.blend = Math.min(this.blend + dt / 0.4, 1);
        const q = this.blend * this.blend * (3 - 2 * this.blend), x = r.x - (e.x * c + e.z * s), z = r.z - (e.z * c - e.x * s);
        a.root.position.set(this.from.x + (x - this.from.x) * q, 0, this.from.z + (z - this.from.z) * q);
      } else a.root.position.set(r.x, 0, r.z);
      a.root.position.y = floor + (low - floor) * k * k * (3 - 2 * k);
      a.update(dt);
      if (t < 0.985) return;
      if (down) { a.rebase(); this.stage = 'duduk'; a.play(r.clip, false, 0.2); return; }
      const m = a.rebase();
      this.resting = null;
      this.stand();
      const [x, z] = isRoom(r.x) ? [r.x + m.x, r.z + m.z] : pushOut(r.x + m.x, r.z + m.z, 0.34, this.near(r.x, r.z)), y = this.floor(x, z);
      this.position.set(x, y, z);
      this.mover.place(x, y + RADIUS + HALF + 0.05, z);
      a.root.position.copy(this.position);
      this.glide.reset();
      r.done?.();
      return;
    }
    if (!this.frozen && (Math.hypot(this.input.right, this.input.ahead) > 0.4)) { this.rise(); return; }
    a.rig = r.flat ? (a.rig ?? new Quaternion()).setFromAxisAngle(UP, r.yaw).multiply(FLAT) : null;
    a.root.position.set(r.x, r.flat ? r.y : r.y + 0.075 - (r.low ? 0.365 : SIT) * a.hip, r.z);
    a.update(dt);
  }

  private readonly mata = new Perhatian();
  private readonly lirik = new Vector3();
  /** Orang di dekat pemain, diisi main; kepalanya melirik mereka, kendaraan lewat, dan keributan. */
  sekitar: Hal[] = [];
  /** Kepala lawan bicara; selama terisi, pemain menatapnya. */
  lawan: Vector3 | null = null;
  private walk(dt: number, wet: number): void {
    this.actor.lookAt = this.fighting || this.frozen || this.actor.posing ? null : this.mata.update(dt, this.position.x, this.position.z, this.actor.yaw, () => this.sekitar, this.lirik);
    if (this.lawan) this.actor.lookAt = this.lirik.copy(this.lawan);
    const i = this.input, a = this.actor;
    let mx = this.frozen ? 0 : i.right, mz = this.frozen ? 0 : i.ahead;
    const l = Math.hypot(mx, mz);
    if (l > 1) { mx /= l; mz /= l; }
    const push = Math.min(l, 1), sin = Math.sin(this.camYaw), cos = Math.cos(this.camYaw);
    const dx = sin * mz - cos * mx, dz = cos * mz + sin * mx;
    if (this.fighting && !this.hop && (!a.posing || a.posing === 'guard')) { if (push > 0.05) { if (a.posing) a.play(null, false, 0.07); } else if (a.speed < 0.3 && !a.posing) a.play('guard', false, 0.1); }
    if (i.jump && this.fighting && this.dodge?.()) i.jump = false;
    if (!this.hop && !this.frozen && i.jump && !a.posing && this.vy === 0) this.leap(a);
    i.jump = false;
    // Kemiringan searah hadap, dari pijakan di depan dan di belakang badan.
    const s0 = Math.sin(a.yaw), c0 = Math.cos(a.yaw), px = this.position.x, pz = this.position.z, ahead = this.floor(px + s0 * 0.36, pz + c0 * 0.36), behind = this.floor(px - s0 * 0.36, pz - c0 * 0.36);
    const rise = Math.abs(ahead - behind) < 0.62 ? (ahead - behind) / 0.72 : 0;
    this.grade = damp(this.grade, rise, 9, dt);
    a.slope = this.hop ? 0 : this.grade;
    const stairs = clamp((Math.abs(this.grade) - 0.15) / 0.25, 0, 1);
    const top = (a.posing && !this.hop) || push < 0.05 ? 0 : (i.run && this.energy > 0.05 ? 4.2 : 1.5 * Math.max(push, 0.45)) * (1 - stairs * 0.42) * (1 - this.slug * (i.run ? 0.5 : 0.35));
    // Laju mengikuti tombol lewat pegas; badan berputar menyusul, jadi respons cepat tanpa gerak patah.
    // Badan melaju ke arah hadapnya, bukan menyamping: belokan tajam melambat dulu, berputar, lalu melaju lagi.
    const want = Math.atan2(dx, dz), off = push > 0.05 ? wrap(want - a.yaw) : 0, steer = this.hop ? want : a.yaw + clamp(off, -0.5, 0.5), bend = this.hop ? 1 : Math.max(Math.cos(Math.min(Math.max(Math.abs(off) - 0.5, 0) * 1.15, Math.PI / 2)), 0.08);
    this.glide.toward(push > 0 ? Math.sin(steer) * top * bend : 0, push > 0 ? Math.cos(steer) * top * bend : 0, top === 0 ? (this.glide.speed > 2.4 ? 0.2 : 0.12) : top > 2 ? 0.18 : 0.12, dt);
    if (push > 0.05 && (!a.posing || this.hop)) {
      const d = wrap(Math.atan2(dx, dz) - a.yaw);
      this.turn = damp(this.turn, clamp(d * 10, -9.5, 9.5), 24, dt);
    } else this.turn = damp(this.turn, 0, 18, dt);
    a.yaw += this.turn * dt;
    const room = this.separate(this.position.x, this.position.z, RADIUS);
    // Tinggi badan mengikuti permukaan pijakan (tanah, kerb, tangga, dek); Rapier hanya mengurus dinding.
    // Permukaan di depan dibaca lebih dulu, jadi undakan sampai 42 cm dinaiki tanpa tersangkut.
    const stand = RADIUS + HALF + 0.05, b0 = this.mover.body.translation(), feet = b0.y - stand, sp = this.glide.speed || 1, fx = this.glide.x / sp, fz = this.glide.z / sp;
    let support = this.floor(b0.x, b0.z);
    if (support > feet + 0.42) support = feet; // lantai di atas kepala, bukan pijakan
    if (this.glide.speed > 0.05) for (const k of [0.16, 0.3, 0.44]) { const h = this.floor(b0.x + fx * k, b0.z + fz * k); if (h - feet < 0.42 && h > support) support = h; }
    const h = this.hop;
    if (h && !h.air) { h.wait -= dt; if (h.wait <= 0) { h.air = true; this.vy = 3.05; } }
    if (h?.air) this.vy -= 9.81 * dt; else this.vy = feet > support + 0.02 ? Math.max(this.vy - 9.81 * dt, -20) : 0;
    const level = Math.max(feet + this.vy * dt, support);
    if (h?.air && this.vy < 0 && level <= support + 0.005) {
      this.hop = null; this.vy = 0;
      this.sound.foot(wet, this.onRoad(b0.x, b0.z)); this.sound.foot(wet, true);
      if (this.glide.speed > 0.6) a.play(null, false, 0.09); else setTimeout(() => { if (a.posing === 'jump' || a.posing === 'leap') a.play(null, false, 0.16); }, 420);
    }
    if ((a.posing === 'jump' || a.posing === 'leap') && !this.hop && push > 0.05) a.play(null, false, 0.09);
    if (Math.abs(level - feet) > 1e-4) this.mover.lift(level + stand);
    const go = Math.min(this.step2, dt * 3.2), fl = Math.exp(-2.6 * dt); this.thrown.x *= fl; this.thrown.z *= fl;
    this.step2 -= go;
    const wantX = this.glide.x * dt + s0 * go + this.thrown.x * dt, wantZ = this.glide.z * dt + c0 * go + this.thrown.z * dt, m = this.mover.move({ x: wantX + room.x * 0.5, y: 0, z: wantZ + room.z * 0.5 });
    // Tertahan dinding: laju dan langkah ikut mengecil, bukan jalan di tempat.
    const gx = (m.x - room.x * 0.5) / dt, gz = (m.z - room.z * 0.5) / dt, real = Math.hypot(gx, gz);
    if (this.glide.speed > 0.4 && real < this.glide.speed * 0.8) this.glide.reset(damp(this.glide.x, gx, 16, dt), damp(this.glide.z, gz, 16, dt));
    // Mentok di tembok: berhenti melangkah, bukan jalan di tempat.
    a.speed = this.glide.speed < 0.03 ? 0 : damp(a.speed, real < 0.2 ? Math.min(real, this.glide.speed) : Math.min(this.glide.speed, real + 0.1), 30, dt); if (a.speed < 0.02) a.speed = 0;
    const p = this.mover.body.translation();
    const r = Math.hypot(p.x, p.z);
    if (r > LIMIT && !isRoom(p.x) && !inYard(p.x, p.z) && !this.beyond(p.x, p.z)) this.mover.place(this.position.x, p.y, this.position.z);
    const ground = isRoom(p.x) ? 0 : this.terrain.height(p.x, p.z);
    if (p.y < ground - 0.5) this.mover.place(p.x, ground + RADIUS + HALF + 0.05, p.z);
    this.position.set(p.x, p.y - RADIUS - HALF - 0.05, p.z);
    // Naik kerb terasa mulus; IK kaki menapak ke undakan.
    const y = a.root.position.y;
    a.root.position.copy(this.position);
    // Di tangga badan mengikuti garis miring rata, bukan melompat per anak tangga.
    const mean = stairs > 0 ? this.position.y * (1 - stairs) + ((ahead + behind + this.floor(p.x, p.z)) / 3) * stairs : this.position.y;
    if (this.hop) a.root.position.y = this.position.y; else if (Math.abs(y - this.position.y) < 0.6) a.root.position.y = damp(y, mean, stairs > 0 ? 12 : 16, dt);
    a.update(dt);
    const s = Math.floor(a.step * 2 + 0.3);
    if (s !== this.stepped && a.speed > 0.5) this.sound.foot(wet, this.onRoad(p.x, p.z));
    this.stepped = s;
  }

  private leap(a: Actor): void {
    const fast = a.speed > 2.2;
    this.hop = { wait: fast ? 0.07 : 0.2, air: false };
    a.play(fast ? 'leap' : 'jump', true, 0.06, fast ? 0.06 : 0.27);
    if (fast) a.rate = 0.76; // melayang di game sedikit lebih lama daripada rekamannya
    this.onJump?.();
  }

  private ride(v: Vehicle, dt: number, wet: number): void {
    const i = this.input;
    v.drive(this.frozen ? 0 : i.ahead, this.frozen ? 0 : Math.min(Math.max(-i.right + this.nod, -1), 1), i.brake || this.frozen, dt, wet, this.push);
    const r = Math.hypot(v.x, v.z);
    if (r > LIMIT && !inYard(v.x, v.z) && !this.beyond(v.x, v.z)) { v.place(this.position.x, this.position.z, v.yaw + Math.PI); }
    if (v.bump > 1.8 && this.hush < 0) { this.sound.crash(v.bump); this.rig.shake = Math.min(v.bump * 0.02, 0.25); this.hush = 0.35; }
    this.hush -= dt;
    this.position.set(v.x, v.y, v.z);
    const a = this.actor;
    this.blend = Math.min(this.blend + dt / 0.45, 1);
    if (v.kind === 'motor') {
      sitOnMotor(a, v, dt, false, true); this.strike?.(a);
      if (this.blend < 1) { a.root.position.lerpVectors(this.from, a.root.position.clone(), this.blend); a.root.updateMatrixWorld(true); }
    } else if (v.style.base) { sitInCar(a, v, dt, true); v.clear = true; } else a.root.visible = this.blend < 0.5;
    v.setLod(0);
  }

  /** Kebasahan badan, payung, dan titik jatuh hujan di kepala atau payung. */
  private soak(dt: number): void {
    const a = this.actor, rain = env.rain.value, p = a.root.position, dry = (this.vehicle && this.vehicle.kind !== 'motor') || !!this.passenger || isRoom(p.x);
    if (this.vehicle || this.passenger || isRoom(p.x)) this.umbrella = false;
    a.hold(this.umbrella ? 'umbrella' : this.carrying && !this.vehicle ? 'kresek' : null, this.umbrella ? 0 : this.carrying - 1);
    const outside = !dry && this.exposed(p.x, p.y + 1.7, p.z);
    a.wet = Math.min(Math.max(a.wet + (rain > 0.1 && outside && !this.umbrella ? (dt * rain) / 10 : -dt / 45), 0), 1);
    const s = env.shield.value as Vector4;
    if (dry) { s.y = -1000; return; }
    a.bones.Head.getWorldPosition(v1);
    if (this.umbrella) { a.bones.LeftHand.getWorldPosition(v1); s.set(v1.x, v1.y + UMBRELLA.top, v1.z, UMBRELLA.radius); } else s.set(v1.x, v1.y + 0.16, v1.z, 0.24);
    env.shieldKind.value = this.umbrella ? 1 : 0;
  }

  private photo(dt: number): void {
    const i = this.input, c = this.camera;
    this.camYaw -= i.lookX * 0.7;
    this.camPitch = Math.min(Math.max(this.camPitch + i.lookY * 0.7, -1.4), 1.4);
    c.fov = Math.min(Math.max(c.fov + i.zoom * 3, 15), 85);
    c.updateProjectionMatrix();
    i.lookX = i.lookY = i.zoom = 0;
    c.rotation.set(-this.camPitch, this.camYaw + Math.PI, 0, 'YXZ');
    const s = (i.run ? 7 : 2.4) * dt, sin = Math.sin(this.camYaw), cos = Math.cos(this.camYaw), y = -Math.sin(this.camPitch);
    c.position.x += (sin * i.ahead - cos * i.right) * s;
    c.position.z += (cos * i.ahead + sin * i.right) * s;
    c.position.y += (y * i.ahead + i.up) * s;
    const dx = c.position.x - this.position.x, dz = c.position.z - this.position.z, d = Math.hypot(dx, dz);
    if (d > 40) { c.position.x = this.position.x + (dx * 40) / d; c.position.z = this.position.z + (dz * 40) / d; }
    if (isRoom(this.position.x)) { c.position.x = this.position.x + clamp(dx, -4, 4); c.position.z = this.position.z + clamp(dz, -4, 4); c.position.y = clamp(c.position.y, 0.3, 2.4); } else c.position.y = Math.min(Math.max(c.position.y, this.terrain.height(c.position.x, c.position.z) + 0.3), this.position.y + 30);
    c.updateMatrixWorld();
  }
}
