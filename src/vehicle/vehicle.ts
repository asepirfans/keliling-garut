import { Color, Group, Mesh, Quaternion, Vector3, Vector4, type BufferGeometry, type MeshStandardNodeMaterial, type Object3D } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clamp, damp, wrap } from '../core/spring.ts';
import type { Box } from '../world/solids.ts';
import type { BikeStyle, PropPart } from '../core/assets.ts';
import { glassMaterial } from '../core/materials.ts';
import type { Mover, Physics } from '../core/physics.ts';

/** Permukaan pijakan roda, termasuk kerb. */
export interface Surface { height(x: number, z: number): number }
export type VehicleKind = 'motor' | 'mpv' | 'hatch' | 'angkot' | 'pikap' | 'delman';
interface Spec { half: [number, number, number]; base: number; top: number; accel: number; brake: number; steer: number; wheel: number; seat: [number, number, number]; label: string }
export const SPECS: Record<VehicleKind, Spec> = {
  motor: { half: [0.34, 0.5, 0.88], base: 1.19, top: 20, accel: 5.4, brake: 12, steer: 0.8, wheel: 0.221, seat: [0, 0.74, -0.12], label: 'motor' },
  mpv: { half: [0.88, 0.75, 2.2], base: 2.69, top: 21, accel: 4.4, brake: 10, steer: 0.55, wheel: 0.341, seat: [-0.38, 0.62, 0.05], label: 'mobil' },
  hatch: { half: [0.87, 0.7, 1.9], base: 2.4, top: 21, accel: 4.6, brake: 10, steer: 0.55, wheel: 0.314, seat: [-0.36, 0.55, 0], label: 'mobil' },
  angkot: { half: [0.84, 0.95, 1.98], base: 1.98, top: 19, accel: 3.6, brake: 9, steer: 0.6, wheel: 0.272, seat: [-0.36, 0.78, 0.78], label: 'angkot' },
  pikap: { half: [0.84, 0.95, 2.1], base: 1.89, top: 17, accel: 3.8, brake: 9, steer: 0.6, wheel: 0.265, seat: [-0.36, 0.78, 0.78], label: 'pikap' },
  delman: { half: [0.72, 1.0, 2.1], base: 2.3, top: 4, accel: 1.2, brake: 3, steer: 0.4, wheel: 0.56, seat: [0.41, 1.07, -1.15], label: 'delman' },
};
/** Motor lama (dipakai kalau modelnya tidak membawa ukuran sendiri). */
const PLAIN: BikeStyle = { setang: [0, 0.8, 0.424], roda: 0.221, duduk: [0, 0.8, -0.14], bonceng: [0, 0.83, -0.5], pegang: [0.305, 1.075, 0.19], pijak: [0.1, 0.35, 0.15] };
/** Sumbu kemudi motor miring ke belakang mengikuti garpu. */
const RAKE = new Vector3(0, 0.94, -0.34).normalize();
const X = new Vector3(1, 0, 0), up = new Vector3(), fwd = new Vector3(), n = new Vector3(), side = new Vector3(), m3 = new Vector3();
const q = new Quaternion(), qy = new Quaternion();
const cache = new WeakMap<PropPart[], BufferGeometry>();
function merged(parts: PropPart[]): BufferGeometry {
  let g = cache.get(parts);
  if (!g) { g = mergeGeometries(parts.filter((p) => p.name !== 'kaca').map((p) => p.far)); cache.set(parts, g); }
  return g;
}
const toward = (v: number, to: number, by: number): number => (v < to ? Math.min(v + by, to) : Math.max(v - by, to));
/** Mengembalikan posisi lingkaran setelah didorong keluar dari benda padat. */
export type Push = (x: number, z: number, r: number, skip: Box | null) => [number, number];

/** Kendaraan: bodi, roda berputar, setang, suspensi sederhana. Dipakai pemain maupun lalu lintas. */
export class Vehicle {
  readonly kind: VehicleKind;
  readonly spec: Spec;
  /** Letak jok, setang, dan pijakan motor ini. */
  readonly style: BikeStyle;
  private readonly pivot: Vector3;
  readonly root = new Group();
  readonly body = new Group();
  readonly mover: Mover;
  x = 0; z = 0; y = 0; yaw = 0; speed = 0; steer = 0;
  throttle = 0;
  /** Pengali tenaga mesin dari bengkel. */
  power = 1;
  /** Dari bengkel: pengali rem dan cengkeraman ban, seberapa licin saat basah, dan tinggi bodi (m). */
  rem = 1; ban = 1; basah = 1; sag = 0;
  /** Knalpot 0 standar, 1 racing, 2 brong; klakson 0 standar, 1 telolet, 2 domba. */
  suara = 0; klakson = 0;
  /** Lapisan cat (pengali kasar, logam, motor), corak (rgb, jenis), dan velg (rgb, kuat); dibaca material kendaraan. */
  readonly rupa = { coat: new Vector4(1, 0.12, 0, 0), livery: new Vector4(0, 0, 0, 0), rims: new Vector4(0, 0, 0, 0) };
  /** Benda yang dipasang bengkel. */
  readonly tempelan: Object3D[] = [];
  /** Bentuk bodi, untuk menaruh benda di atap. */
  badan: BufferGeometry | null = null;
  /** Turbo menyala, 0-1. */
  turbo = 0;
  /** Sedang melayang: tinggi di atas tanah, laju tegak, lama, dan jarak loncatan ini. */
  air = 0; airV = 0; airTime = 0; airFar = 0;
  /** Loncatan yang baru mendarat: jarak (m) dan lama (dtk); dibaca lalu dihapus oleh Aksi. */
  landed: { far: number; time: number } | null = null;
  private groundOld = 0;
  private climb = 0;
  lean = 0;
  /** Laju benturan terakhir, untuk suara dan getaran kamera. */
  bump = 0;
  /** Titik dan arah benturan terakhir di dunia; dibaca lalu dikosongkan oleh Tabrak. */
  hit: { x: number; z: number; nx: number; nz: number; v: number } | null = null;
  /** Penyok bodi di ruang jala: letak, arah tekan, dalam (m), dan jari-jari. Dibaca material kendaraan. */
  readonly dents: { p: Vector3; d: Vector3; deep: number; wide: number }[] = [];
  /** Nama bentuknya, mis. 'matic' atau 'keluarga'. */
  model = '';
  /** Pasang benda di bodi, atau di setang yang ikut berbelok; letak menurut ruang jala. */
  attach(o: Object3D, x: number, y: number, z: number, stang = false): void { if (stang && this.fork) { o.position.set(x, y, z).sub(this.pivot); this.fork.add(o); } else { o.position.set(x, y, z); this.body.add(o); } }
  /** Trayek angkot. */
  trayek: { no: string; to: string } | null = null;
  /** Kerusakan mesin dan bodi 0-1. */
  damage = 0;
  /** Motor rebah di tanah, 0-1. */
  fallen = 0;
  private readonly fork: Group | null = null;
  private readonly wheels: { spin: Group; turn: Group | null }[] = [];
  private readonly swaps: { mesh: Mesh; part: PropPart }[] = [];
  private readonly terrain: Surface;
  /** Laju menyamping (m/dtk) dan putaran (rad/dtk). */
  private slip = 0;
  spin = 0;
  /** Percepatan maju, untuk angguk bodi. */
  private surge = 0;
  private wait = 0;
  private leanV = 0;
  private driven = false;
  /** Tapak untuk dihindari orang dan kendaraan lain. */
  readonly box: Box;
  private angle = 0;
  private dive = 0;
  private diveV = 0;
  private heave = 0;
  private heaveV = 0;
  private liftOld = 0;
  private pitch = 0;
  private roll = 0;
  private lod = -1;
  private readonly whole: Mesh;
  private pane: Mesh | null = null;
  /** Kaca bening (pemain di dalam) atau kaca film. */
  set clear(on: boolean) { if (this.pane) this.pane.userData.bening = on ? 1 : 0; }

  constructor(kind: VehicleKind, parts: PropPart[], material: MeshStandardNodeMaterial, color: Color, physics: Physics, terrain: Surface, upper?: Color, style?: BikeStyle) {
    this.kind = kind;
    this.style = style ?? PLAIN;
    this.pivot = new Vector3(...(this.style.setang as [number, number, number]));
    this.spec = kind === 'motor' ? { ...SPECS.motor, wheel: this.style.roda } : style ? { ...SPECS[kind], wheel: style.roda, base: style.base!, seat: style.duduk as [number, number, number], half: [SPECS[kind].half[0], SPECS[kind].half[1], style.panjang!] } : SPECS[kind];
    this.terrain = terrain;
    this.root.add(this.body);
    this.body.rotation.order = 'YXZ';
    const mesh = (p: PropPart, pivot: Vector3): Mesh => {
      const m = new Mesh(p.near, material);
      m.position.copy(pivot).negate();
      m.castShadow = m.receiveShadow = true;
      m.userData.tint = color;
      m.userData.tint2 = upper; m.userData.rupa = this.rupa; if (p.name.startsWith('roda')) { m.userData.roda = true; p.near.computeBoundingBox(); const b = p.near.boundingBox!; m.userData.hub = new Vector4((b.max.y + b.min.y) / 2, (b.max.z + b.min.z) / 2, (b.max.y - b.min.y) / 2, 0); }
      if (p.name === 'bodi') { m.userData.dents = this.dents; this.badan = p.near; }
      this.swaps.push({ mesh: m, part: p });
      return m;
    };
    if (kind === 'motor') {
      this.fork = new Group();
      this.fork.position.copy(this.pivot);
      this.body.add(this.fork);
    }
    for (const p of parts) {
      if (p.name.startsWith('roda')) {
        const front = p.name.includes('depan') || p.name.startsWith('roda_d'), spin = new Group(), turn = kind === 'motor' ? null : new Group();
        spin.add(mesh(p, p.centre));
        if (kind === 'motor') {
          spin.position.copy(p.centre);
          if (front) { spin.position.sub(this.pivot); this.fork!.add(spin); } else this.body.add(spin);
        } else {
          turn!.position.copy(p.centre);
          turn!.add(spin);
          this.root.add(turn!);
        }
        this.wheels.push({ spin, turn: front ? turn : null });
      } else if (p.name === 'kaca') { this.pane = new Mesh(p.near, glassMaterial()); this.pane.renderOrder = 2; this.pane.userData.dents = this.dents; this.body.add(this.pane); }
      else if (p.name === 'stang') this.fork!.add(mesh(p, this.pivot));
      else this.body.add(mesh(p, new Vector3()));
    }
    this.whole = new Mesh(merged(parts), material);
    this.whole.userData.tint = color;
    this.whole.userData.tint2 = upper; this.whole.userData.rupa = this.rupa;
    this.whole.userData.dents = this.dents;
    this.body.add(this.whole);
    this.mover = physics.body(this.spec.half);
    this.box = { x: 0, z: 0, c: 1, s: 0, hx: this.spec.half[0], hz: this.spec.half[2] };
    this.setLod(1);
  }

  /** Penyokkan bodi di titik dunia ini, ditekan ke arah (dx, dz). `v` = laju benturan (m/dtk). */
  dent(x: number, y: number, z: number, dx: number, dz: number, v: number): void {
    const p = this.body.worldToLocal(new Vector3(x, y, z)), s = Math.sin(this.yaw), c = Math.cos(this.yaw), d = new Vector3(dx * c - dz * s, -0.12, dx * s + dz * c).normalize(), [hx, hy, hz] = this.spec.half;
    p.set(clamp(p.x, -hx, hx), clamp(p.y, 0.3, hy * 2 - 0.35), clamp(p.z, -hz, hz));
    const bike = this.kind === 'motor', deep = clamp((v - 1.6) * (bike ? 0.012 : 0.026), 0.02, bike ? 0.09 : 0.3), wide = (bike ? 0.24 : 0.5) + Math.min(v, 14) * (bike ? 0.008 : 0.035);
    this.damage = Math.min(this.damage + Math.max(v - 2.5, 0) * 0.022, 1);
    // Benturan di tempat yang sama memperdalam penyok yang sudah ada.
    const near = this.dents.find((q) => q.p.distanceTo(p) < wide * 0.7);
    if (near) { near.deep = Math.min(near.deep + deep * 0.6, bike ? 0.12 : 0.38); near.wide = Math.max(near.wide, wide); near.d.lerp(d, 0.4).normalize(); return; }
    if (this.dents.length >= 4) this.dents.sort((a, b) => a.deep - b.deep).shift();
    this.dents.push({ p, d, deep, wide });
  }
  /** Rebahkan motor di tanah (1) atau tegakkan lagi (0). */
  topple(k: number): void { this.fallen = k; this.body.rotation.set(this.dive, 0, -this.lean - k * 1.28); this.body.position.y = this.heave * 0.6 + k * 0.2; }
  get tone(): Color { return this.whole.userData.tint as Color; }
  /** Bodi mulus lagi. */
  repair(): void { this.dents.length = 0; this.damage = 0; }

  paint(c: number): void { (this.whole.userData.tint as Color).set(c); }

  /** 0 dekat, 1 sedang, 2 jauh: seluruh kendaraan satu mesh, roda tidak berputar. */
  setLod(l: 0 | 1 | 2): void {
    if (l === this.lod) return;
    this.lod = l;
    this.whole.visible = l === 2;
    if (this.pane) this.pane.visible = l === 0;
    for (const { mesh, part } of this.swaps) { mesh.visible = l < 2; mesh.geometry = l ? part.far : part.near; }
  }

  place(x: number, z: number, yaw: number): void {
    Object.assign(this, { x, z, yaw, speed: 0, steer: 0, slip: 0, spin: 0, surge: 0, dive: 0, diveV: 0, heave: 0, heaveV: 0, liftOld: 0, lean: 0, air: 0, airV: 0, climb: 0, groundOld: this.terrain.height(x, z), y: this.terrain.height(x, z) });
    this.pose(1);
    this.heave = this.heaveV = this.liftOld = 0;
    this.settle(0.016);
  }

  /**
   * Dikemudikan pemain. gas -1..1, belok -1 (kanan) .. 1 (kiri).
   * Model sepeda dengan batas cengkeraman ban, lalu benturan diselesaikan sebagai impuls di titik kontak.
   */
  drive(gas: number, turn: number, handbrake: boolean, dt: number, wet: number, push: Push): void {
    const s = this.spec, bike = this.kind === 'motor', henti = s.brake * this.rem, before = this.speed, power = this.power * (1 + this.turbo * 0.8) * (1 - this.damage * 0.38);
    this.bump = 0;
    this.throttle = Math.max(gas, 0);
    // Belok dibatasi cengkeraman: makin kencang makin landai, bukan tergelincir berputar.
    const grip = (bike ? 11.5 : 7.4) * this.ban * (1 - wet * 0.3 * this.basah), v0 = Math.abs(this.speed), limit = Math.min(s.steer, Math.atan((s.base * grip) / Math.max(v0 * v0, 0.1)));
    // Motor: setang dibuka bertahap; makin kencang makin halus, jadi masuk tikungan terasa merebah, bukan patah.
    const quick = bike ? 11 - Math.min(v0, 14) * 0.25 : Math.abs(turn) > 0.05 ? 7 : 9;
    // Tikungan tajam: gas dikendurkan sendiri sampai laju yang bisa dibelokkan, seperti pengendara sungguhan.
    const cap = Math.abs(turn) > 0.45 ? ((bike ? 8.2 : 7.4) + (1 - Math.abs(turn)) * 9) * this.ban : Infinity;
    this.steer = damp(this.steer, turn * limit, quick, dt);
    this.wait = Math.abs(this.speed) < 0.15 ? this.wait + dt : 0;
    const steps = Math.max(1, Math.ceil(Math.max((v0 * dt) / 0.22, dt / 0.02))), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      let v = this.speed;
      const drag = 0.25 + v * v * (s.accel / (s.top * s.top)) * 0.55;
      if (handbrake) v = toward(v, 0, henti * 1.1 * (1 - wet * 0.25 * this.basah) * h);
      else if (gas > 0.02) v = v < -0.05 ? toward(v, 0, henti * h) : v + (this.air > 0.3 ? 0 : s.accel * power * gas * Math.max(0, 1 - Math.max(v, 0) / (s.top * (0.5 + power / 2))) * 1.3 * h);
      else if (gas < -0.02) v = v > 0.05 ? toward(v, 0, henti * -gas * (1 - wet * 0.25 * this.basah) * h) : this.wait > 0.18 || v < -0.05 ? Math.max(v + s.accel * 0.55 * gas * h, -3.2) : 0; // jeda pendek sebelum mundur
      else v = toward(v, 0, (0.9 + drag * 0.4) * h);
      if (v > cap) v = toward(v, cap, 7.5 * h);
      v = toward(v, 0, drag * 0.35 * h);
      this.speed = v;
      const hold = handbrake && !bike && Math.abs(v) > 5 ? 2.2 : 9;
      this.slip *= Math.exp(-hold * h);
      const wish = (v * Math.tan(this.steer)) / s.base;
      if (bike) {
        // Badan motor merebah lebih dulu, lalu arah mengikuti rebahnya (g tan(rebah) / v). Di laju rendah, setang yang menentukan.
        const goal = clamp(Math.atan((v * wish) / 9.81), -0.8, 0.8);
        this.leanV += ((goal - this.lean) * 150 - this.leanV * 21) * h;
        this.lean += this.leanV * h;
        const k = clamp((Math.abs(v) - 2.2) / 3, 0, 1), flow = (9.81 * Math.tan(this.lean)) / (Math.abs(v) < 0.5 ? 0.5 * Math.sign(v || 1) : v);
        this.spin = damp(this.spin, wish * (1 - k * 0.45) + flow * k * 0.45, 22, h);
      } else this.spin = damp(this.spin, wish, handbrake ? 5 : 13, h);
      if (handbrake && !bike && Math.abs(v) > 5) this.slip -= this.spin * v * 0.35 * h;
      this.yaw += this.spin * h;
      const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
      this.x += (sin * v + cos * this.slip) * h;
      this.z += (cos * v - sin * this.slip) * h;
      if (this.air < 1.1) this.collide(push); // cukup tinggi: melompati kendaraan di bawahnya
    }
    this.surge = (this.speed - before) / Math.max(dt, 1e-3);
    this.driven = true;
    this.settle(dt);
    this.driven = false;
  }

  /** Badan kendaraan = beberapa lingkaran sepanjang sumbunya; tiap kontak mendorong keluar dan meredam laju ke arah dinding. */
  private collide(push: Push): void {
    const [hx, , hz] = this.spec.half, r = hx, reach = hz - r, count = reach > 1 ? 4 : 3, inertia = (hx * hx + hz * hz) / 3;
    let mx = 0, mz = 0, most = 0;
    for (let i = 0; i < count; i++) {
      const o = -reach + (2 * reach * i) / (count - 1), sin = Math.sin(this.yaw), cos = Math.cos(this.yaw), px = this.x + sin * o, pz = this.z + cos * o;
      const [qx, qz] = push(px, pz, r, this.box), dx = qx - px, dz = qz - pz, d = Math.hypot(dx, dz);
      if (d < 1e-4) continue;
      if (d > most) { most = d; mx = dx; mz = dz; }
      const nx = dx / d, nz = dz / d, vx = sin * this.speed + cos * this.slip + cos * o * this.spin, vz = cos * this.speed - sin * this.slip - sin * o * this.spin, vn = vx * nx + vz * nz;
      if (vn >= 0) continue;
      const arm = o * (cos * nx - sin * nz), j = (-1.12 * vn) / (1 + (arm * arm) / inertia);
      if (-vn > this.bump) { this.bump = -vn; if (-vn > 1.6) this.hit = { x: px - nx * r, z: pz - nz * r, nx, nz, v: -vn }; }
      let wx = sin * this.speed + cos * this.slip + nx * j, wz = cos * this.speed - sin * this.slip + nz * j;
      const tx = -nz, tz = nx, vt = wx * tx + wz * tz, rub = Math.min(Math.abs(vt), j * 0.22) * Math.sign(vt);
      wx -= tx * rub; wz -= tz * rub;
      this.speed = wx * sin + wz * cos;
      this.slip = wx * cos - wz * sin;
      this.spin = clamp(this.spin + (arm * j) / inertia, -2.6, 2.6);
    }
    this.x += mx; this.z += mz;
  }

  /** Digerakkan lalu lintas mengikuti jalur. */
  follow(x: number, z: number, yaw: number, speed: number, dt: number): void {
    const spin = wrap(yaw - this.yaw) / Math.max(dt, 1e-3);
    this.spin = damp(this.spin, clamp(spin, -2.5, 2.5), 10, dt);
    this.steer = damp(this.steer, speed > 0.5 ? clamp(Math.atan((this.spin * this.spec.base) / speed), -0.6, 0.6) : this.steer, 8, dt);
    this.surge = damp(this.surge, (speed - this.speed) / Math.max(dt, 1e-3), 8, dt);
    this.throttle = speed > 1 ? 0.4 : 0;
    Object.assign(this, { x, z, yaw, speed });
    this.settle(dt);
  }

  private settle(dt: number): void {
    this.angle += (this.speed / this.spec.wheel) * dt;
    this.pose(dt);
    const b = this.mover.body, y = this.y + this.spec.half[1] + 0.25;
    b.setTranslation({ x: this.x, y, z: this.z }, true);
    b.setNextKinematicTranslation({ x: this.x, y, z: this.z });
    this.mover.turn(this.yaw);
    Object.assign(this.box, { x: this.x, z: this.z, c: Math.cos(this.yaw), s: Math.sin(this.yaw) });
  }

  private pose(dt: number): void {
    const h = (x: number, z: number) => this.terrain.height(x, z), e = this.spec.base / 2, bike = this.kind === 'motor';
    // Roda depan dan belakang menapak sendiri-sendiri; tinggi roda diredam, bodi mengayun di atas pegasnya.
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), w = bike ? 0 : this.spec.half[0] * 0.8;
    const at = (f: number, l: number) => h(this.x + s * f * e + c * l * w, this.z + c * f * e - s * l * w), k = 1 - Math.exp(-26 * dt);
    const fl = at(1, 1), fr = w ? at(1, -1) : fl, bl = at(-1, 1), br = w ? at(-1, -1) : bl, goal = (fl + fr + bl + br) / 4;
    const old = this.y;
    if (this.driven && dt > 0.001 && bike) {
      const rate = clamp((goal - this.groundOld) / dt, -30, 9);
      if (this.air > 0) {
        this.airV -= 11.5 * dt; this.airTime += dt; this.airFar += Math.abs(this.speed) * dt;
        this.y += this.airV * dt; this.air = Math.max(this.y - goal, 0);
        if (this.y <= goal || this.airTime > 4) { this.landed = { far: this.airFar, time: this.airTime }; this.air = 0; this.y = goal; this.heaveV -= 1.6; this.diveV += 0.8; }
      } else if (this.climb > 1.1 && rate < -4 && this.speed > 5) { this.airV = Math.min(this.climb, 7.5); this.air = 0.05; this.airTime = this.airFar = 0; this.y = Math.max(this.y, this.groundOld); }
      this.climb = rate > 0 ? Math.max(rate, this.climb * Math.exp(-6 * dt)) : this.climb * Math.exp(-9 * dt);
    } else if (!this.driven) this.air = 0;
    this.groundOld = goal;
    if (this.air <= 0) this.y += (goal - this.y) * k;
    this.pitch += ((this.air > 0 ? clamp(this.airV * 0.045, -0.22, 0.26) : (fl + fr - bl - br) / (4 * e)) - this.pitch) * (this.air > 0 ? 1 - Math.exp(-7 * dt) : k);
    this.roll += ((w ? (fl + bl - fr - br) / (4 * w) : 0) - this.roll) * k;
    // Pegas bodi (2 Hz) terdorong gundukan, gas, dan rem.
    const n0 = Math.min(Math.ceil(dt / 0.012), 12), q0 = dt / n0, lift = clamp((this.y - old) / Math.max(dt, 1e-3), -2.5, 2.5);
    const nose = clamp(this.surge * (bike ? -0.0045 : -0.0052), -0.05, 0.05);
    for (let i = 0; i < n0; i++) {
      this.heaveV += (-this.heave * 170 - this.heaveV * 15 - (lift - this.liftOld) / Math.max(dt, 1e-3) * 0.35) * q0;
      this.heave = clamp(this.heave + this.heaveV * q0, -0.06, 0.06);
      this.diveV += ((nose - this.dive) * 150 - this.diveV * 15) * q0;
      this.dive += this.diveV * q0;
    }
    this.liftOld = lift;
    n.set(-s * this.pitch - c * this.roll, 1, -c * this.pitch + s * this.roll).normalize();
    qy.setFromAxisAngle(up.set(0, 1, 0), this.yaw);
    q.setFromUnitVectors(up.set(0, 1, 0), n);
    this.root.position.set(this.x, this.y, this.z);
    this.root.quaternion.copy(q).multiply(qy);
    const side = this.speed * this.spin;
    if (bike) {
      if (!this.driven) this.lean = damp(this.lean, clamp(Math.atan(side / 9.81), -0.62, 0.62), 5.5, dt);
      this.body.rotation.set(this.dive, 0, -this.lean - this.fallen * 1.28);
      // Setang melawan arah sedikit saat mulai rebah (countersteer), dan bergetar halus di jalan.
      this.fork!.quaternion.setFromAxisAngle(RAKE, this.steer * 0.85 - clamp(this.leanV * 0.05, -0.09, 0.09) * Math.min(Math.abs(this.speed) / 6, 1));
      this.body.position.y = this.heave * 0.6 + this.fallen * 0.2;
    } else {
      this.lean = damp(this.lean, clamp(side * 0.007, -0.05, 0.05), 6, dt);
      this.body.rotation.set(this.dive, 0, this.lean);
      this.body.position.y = this.heave + this.sag;
    }
    for (const w of this.wheels) {
      w.spin.quaternion.setFromAxisAngle(X, this.angle);
      if (w.turn) w.turn.rotation.y = this.steer;
    }
    this.root.updateMatrixWorld(true);
  }

  /** Titik di ruang bodi (ikut miring) menjadi titik dunia. */
  point(x: number, y: number, z: number, out = new Vector3()): Vector3 {
    return this.body.localToWorld(out.set(x, y, z));
  }

  /** Titik pada setang motor yang ikut berputar. */
  grip(x: number, y: number, z: number, out = new Vector3()): Vector3 {
    return this.fork ? this.fork.localToWorld(out.set(x, y, z).sub(this.pivot)) : this.point(x, y, z, out);
  }

  get surgeNow(): number { return this.surge; }
  get forward(): Vector3 { return fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  distance(x: number, z: number): number {
    // Jarak ke kotak bodi, bukan ke titik tengah: mobil panjang tetap mudah dimasuki.
    side.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    m3.set(x - this.x, 0, z - this.z);
    return Math.hypot(Math.max(Math.abs(m3.dot(side)) - this.spec.half[0], 0), Math.max(Math.abs(m3.dot(this.forward)) - this.spec.half[2], 0));
  }

  remove(): void {
    this.mover.remove();
    this.root.removeFromParent();
  }
}
