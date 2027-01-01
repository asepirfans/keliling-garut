import { notice } from '../actor/perhatian.ts';
import { BoxGeometry, Color, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicNodeMaterial, Quaternion, SphereGeometry, Vector3, type Scene } from 'three/webgpu';
import { attribute, float, normalView, positionViewDirection, saturate, dot, vec3 } from 'three/tsl';
import type { Person } from '../city/crowd.ts';
import type { Driver } from '../city/traffic.ts';
import { env } from '../core/env.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import type { Deps, Game } from './game.ts';
import { change } from './outfit.ts';
import { rupiah } from './state.ts';

interface Bit { p: Vector3; v: Vector3; life: number; max: number; size: number; spin: number; kind: 0 | 1 }
const BITS = 110, PUFFS = 26, m4 = new Matrix4(), q4 = new Quaternion(), s3 = new Vector3(), axis = new Vector3(), UP = new Vector3(0, 0, 1), white = new Color();
const SHOUT: [string, string][] = [['Woy! Panonna dipaké, atuh!', 'Woy! Matanya dipakai, dong!'], ['Astagfirullah! Cicilan can lunas, euy!', 'Astagfirullah! Cicilannya belum lunas!'], ['Saha nu méré SIM ka manéh?!', 'Siapa yang kasih SIM ke kamu?!'], ['Éh! Karék diseuseuh ieu téh!', 'Eh! Ini baru dicuci!']];

/** Percikan, serpihan, debu, dan asap. Dua kali gambar untuk semuanya. */
class Serpih {
  private readonly bits: Bit[] = [];
  private readonly puffs: Bit[] = [];
  private readonly a: InstancedMesh;
  private readonly b: InstancedMesh;
  private readonly fade = new InstancedBufferAttribute(new Float32Array(PUFFS), 1);
  constructor(scene: Scene) {
    const hot = new MeshBasicNodeMaterial(); hot.toneMapped = true;
    this.a = new InstancedMesh(new BoxGeometry(1, 1, 1), hot, BITS);
    const g = new SphereGeometry(1, 10, 7), soft = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    g.setAttribute('pudar', this.fade); this.fade.setUsage(DynamicDrawUsage);
    soft.opacityNode = attribute<'float'>('pudar', 'float').mul(saturate(dot(normalView, positionViewDirection)).pow(3));
    soft.colorNode = vec3(float(1).sub(env.night.mul(0.82))); // dikali warna per butir oleh InstancedMesh
    this.b = new InstancedMesh(g, soft, PUFFS); this.b.renderOrder = 4;
    for (const m of [this.a, this.b]) { m.frustumCulled = false; m.count = 0; m.setColorAt(0, white); m.instanceMatrix.setUsage(DynamicDrawUsage); scene.add(m); }
  }
  /** Percik logam dan serpihan cat dari titik benturan. */
  burst(p: Vector3, nx: number, nz: number, v: number, paint: Color): void {
    const n = Math.min(Math.round(v * 3), 38);
    for (let i = 0; i < n && this.bits.length < BITS; i++) {
      const hot = i % 5 < 3, a = Math.random() * 6.28, k = 1.4 + Math.random() * v * 0.5;
      this.bits.push({ p: p.clone(), v: new Vector3(nx * k + Math.sin(a) * k * 0.7, 1 + Math.random() * 3.4, nz * k + Math.cos(a) * k * 0.7), life: 0, max: hot ? 0.25 + Math.random() * 0.4 : 1.5 + Math.random(), size: hot ? 0.012 : 0.02 + Math.random() * 0.045, spin: Math.random() * 20, kind: hot ? 0 : 1 });
      this.a.setColorAt(Math.min(this.bits.length - 1, BITS - 1), hot ? white.setRGB(6, 3.2, 0.9) : i % 2 ? paint : white.setRGB(0.05, 0.05, 0.055));
      this.tint[this.bits.length - 1] = hot ? [6, 3.2, 0.9] : i % 2 ? [paint.r, paint.g, paint.b] : [0.05, 0.05, 0.055];
    }
    this.puff(p, 3 + Math.min(Math.round(v / 3), 4), [0.62, 0.55, 0.46], 0.4);
  }
  private readonly tint: [number, number, number][] = [];
  private readonly smoke: [number, number, number][] = [];
  puff(p: Vector3, n: number, tone: [number, number, number], rise = 0.8): void {
    for (let i = 0; i < n && this.puffs.length < PUFFS; i++) { this.smoke[this.puffs.length] = tone; this.puffs.push({ p: p.clone().add(new Vector3((Math.random() - 0.5) * 0.5, Math.random() * 0.2, (Math.random() - 0.5) * 0.5)), v: new Vector3((Math.random() - 0.5) * 1.2, rise * (0.6 + Math.random() * 0.8), (Math.random() - 0.5) * 1.2), life: 0, max: 0.8 + Math.random() * 0.9, size: 0.16 + Math.random() * 0.16, spin: 0, kind: 1 }); }
  }
  update(dt: number, floor: (x: number, z: number) => number): void {
    const run = (l: Bit[], c: [number, number, number][], mesh: InstancedMesh, each: (b: Bit, i: number, k: number) => void) => {
      for (let i = l.length - 1; i >= 0; i--) if ((l[i].life += dt) > l[i].max) { l[i] = l[l.length - 1]; c[i] = c[l.length - 1]; l.pop(); }
      l.forEach((b, i) => { each(b, i, b.life / b.max); mesh.setColorAt(i, white.setRGB(...c[i])); });
      if (!l.length && !mesh.count) return;
      mesh.count = l.length; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    run(this.bits, this.tint, this.a, (b, i, k) => {
      b.v.y -= 9.8 * dt; b.p.addScaledVector(b.v, dt); const y = floor(b.p.x, b.p.z) + 0.02;
      if (b.p.y < y) { b.p.y = y; b.v.y *= -0.32; b.v.x *= 0.6; b.v.z *= 0.6; b.spin *= 0.5; }
      if (b.kind) { q4.setFromAxisAngle(axis.set(0.4, 0.7, 0.6).normalize(), b.life * b.spin); s3.set(b.size, b.size * 0.3, b.size * 0.8).multiplyScalar(Math.min((1 - k) * 4, 1)); }
      else { q4.setFromUnitVectors(UP, axis.copy(b.v).normalize()); s3.set(b.size, b.size, 0.05 + b.v.length() * 0.018).multiplyScalar(1 - k); }
      this.a.setMatrixAt(i, m4.compose(b.p, q4, s3));
    });
    run(this.puffs, this.smoke, this.b, (b, i, k) => { b.v.multiplyScalar(1 - dt * 1.4); b.p.addScaledVector(b.v, dt); this.b.setMatrixAt(i, m4.compose(b.p, q4.identity(), s3.setScalar(b.size * (1 + k * 3.4)))); this.fade.setX(i, 0.3 * (1 - k) * Math.min(k * 8, 1)); });
    this.fade.needsUpdate = true;
  }
}

/** Akibat tabrakan: bodi penyok, serpihan beterbangan, pengendara terpental, dan orang yang tersenggol jatuh lalu mengomel. */
export class Tabrak {
  private readonly d: Deps;
  private readonly g: Game;
  readonly fx: Serpih;
  private bike: Vehicle | null = null;
  private hush = 0;
  private down = 0;
  private told = false;
  private smoke = 0;
  private readonly sore = new WeakMap<Person, number>();
  private readonly shaken = new Map<Driver, number>();
  private clock = 0;
  private readonly floor: (x: number, z: number) => number;
  constructor(d: Deps, g: Game, floor: (x: number, z: number) => number) { this.d = d; this.g = g; this.floor = floor; this.fx = new Serpih(d.scene); }
  /** Pemain sedang terkapar. */
  get lying(): boolean { return this.down > 0; }

  update(dt: number): void {
    const { player } = this.d, v = player.vehicle;
    this.clock += dt; this.hush -= dt;
    this.fx.update(dt, this.floor);
    for (const [d, t] of this.shaken) if (this.clock > t) { this.shaken.delete(d); if (!d.keep) d.hold = false; }
    if (this.down > 0) { this.recover(dt); return; }
    if (this.g.indoor.room || player.cine) return;
    if (v) { this.crash(v); this.graze(v); this.fume(v, dt); } else if (!player.passenger && !player.resting && !this.g.laku.on) this.struck();
    for (const o of this.g.aksi.cars) if (o.hit) { if (o.hit.v > 3) this.mark(o, o.hit); o.hit = null; }
  }

  private mark(v: Vehicle, h: { x: number; z: number; nx: number; nz: number; v: number }): Vector3 {
    const at = new Vector3(h.x, v.y + 0.55 + Math.random() * 0.25, h.z);
    v.dent(at.x, at.y, at.z, h.nx, h.nz, h.v);
    this.fx.burst(at, h.nx, h.nz, h.v, v.tone);
    return at;
  }
  /** Kendaraan pemain membentur sesuatu. */
  private crash(v: Vehicle): void {
    const h = v.hit; v.hit = null;
    if (!h || h.v < 2.4 || this.hush > 0) return;
    this.hush = 0.4;
    const { hud, sound, player, traffic } = this.d;
    this.mark(v, h);
    notice(v.x, v.y + 0.8, v.z, 5, 2.8, 28); sound.crash(h.v * 1.3); if (h.v > 5) sound.shatter();
    player.rig.shake = Math.min(h.v * 0.035, 0.4);
    // Lawannya ikut penyok, berhenti, dan sopirnya mengomel.
    const near = (o: Vehicle) => o !== v && Math.hypot(o.x - h.x, o.z - h.z) < o.spec.half[2] + 0.9 && o.distance(h.x, h.z) < 0.55, d = traffic.drivers.find((q) => near(q.v)), o = d?.v ?? [...this.d.fleet, ...this.g.aksi.cars].find(near);
    if (o) o.dent(h.x, o.y + 0.65, h.z, -h.nx, -h.nz, h.v);
    if (d && d.v.kind !== 'delman' && !this.shaken.has(d)) {
      d.speed *= 0.2; d.hold = true; this.shaken.set(d, this.clock + 3.2); sound.horn(d.v.kind === 'motor');
      const [a, b] = SHOUT[Math.floor(Math.random() * SHOUT.length)]; setTimeout(() => hud.subtitle(d.v.kind === 'angkot' ? 'Sopir angkot' : 'Pengendara', a, 3, b), 500);
    }
    if (v.damage > 0.55 && !this.told) { this.told = true; hud.toast('Kendaraanmu mulai ngos-ngosan. Bawa ke tambal ban, bisa ketok magic.', 5); }
    // Motor: benturan keras melempar pengendaranya.
    if (v.kind === 'motor' && h.v > 8.2 && !this.g.aksi.racing) this.fling(v, h.nx, h.nz, Math.min(h.v * 0.42, 5.5));
  }
  private fling(v: Vehicle, nx: number, nz: number, push: number): void {
    const { player, sound } = this.d, yaw = v.yaw;
    if (this.g.job?.kind === 'ojek') this.g.cancel('Penumpangmu kabur ketakutan.');
    player.leave(); v.topple(1); this.bike = this.g.aksi.mounted ? v : null;
    player.actor.yaw = yaw; player.shove(nx * push * 0.5 + Math.sin(yaw) * push * 0.4, nz * push * 0.5 + Math.cos(yaw) * push * 0.4);
    this.fall('Aduh! Asep terpental dari motor.', 0.16); sound.drop();
  }
  private fall(text: string, cost: number): void {
    const { player, hud } = this.d;
    this.down = 3.3; player.actor.play('fall', true, 0.08); player.actor.express('disgusted', 4);
    change(this.g.save, { energi: -cost, segar: -0.12 }); hud.toast(text, 3);
  }
  private recover(dt: number): void {
    const { player } = this.d, was = this.down; this.down -= dt;
    player.frozen = true;
    if (was > 1.7 && this.down <= 1.7) player.actor.play('getup', true, 0.2);
    if (this.down <= 0) { this.down = 0; if (player.actor.posing === 'getup' || player.actor.posing === 'fall') player.actor.play(null, false, 0.2); const b = this.bike; this.bike = null; if (b && this.g.aksi.mounted && !player.vehicle) player.enter(b); } // di mode seru langsung naik lagi
  }

  /** Orang dewasa yang tersenggol jatuh sebentar; anak-anak dan orang tua selalu sempat menghindar. */
  private graze(v: Vehicle): void {
    const sp = Math.abs(v.speed); if (sp < 3.6 || v.air > 0.4) return;
    const { crowd, hud, sound } = this.d, s = Math.sin(v.yaw), c = Math.cos(v.yaw), [hx, , hz] = v.spec.half;
    for (const p of crowd.people) {
      const dx = p.x - v.x, dz = p.z - v.z; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      const u = dx * c - dz * s, f = dx * s + dz * c; if (Math.abs(u) > hx + 0.42 || Math.abs(f) > hz + 0.5) continue;
      const side = Math.sign(u) || 1;
      if (p.info.child || p.info.old) { p.x += c * side * 0.5; p.z -= s * side * 0.5; p.scare = 1; p.flee = 2; continue; }
      if (p.puppet || p.role === 'tokoh' || (this.sore.get(p) ?? -9) > this.clock - 8) continue;
      this.sore.set(p, this.clock); v.speed *= 0.72; sound.thump(); this.g.aksi.bump(16 + sp * 2);
      this.tumble(p, c * side * 1.6 + s * sp * 0.22, -s * side * 1.6 + c * sp * 0.22);
      hud.subtitle(p.info.name, 'Aduuuh! Tukang ngebut siah!', 2.6, 'Aduuuh! Dasar tukang ngebut!'); this.g.life.rep(-6);
      return;
    }
  }
  private tumble(p: Person, vx: number, vz: number): void {
    const a = p.actor; let t = 0; p.path = []; a.play('fall', true, 0.08);
    if (p.home) p.away = true;
    p.puppet = (dt) => {
      const was = t; t += dt; const k = Math.max(1 - t * 1.6, 0); p.want.x = vx * k; p.want.z = vz * k;
      if (was < 1.9 && t >= 1.9) a.play('getup', true, 0.2);
      if (was < 3.4 && t >= 3.4) { a.yaw = Math.atan2(this.d.player.position.x - p.x, this.d.player.position.z - p.z); a.play('omel2', false, 0.25); }
      if (t > 6) { a.play(null); p.puppet = null; }
      return null;
    };
  }

  /** Pejalan kaki (pemain) yang menyeberang sembarangan bisa tersenggol kendaraan lewat. */
  private struck(): void {
    const { player, traffic, sound } = this.d, p = player.position;
    if (this.g.fight.active || this.g.cerita.playing || this.d.hud.talking) return;
    for (const v of [...traffic.drivers.map((q) => q.v), ...this.g.aksi.cars]) {
      if (Math.abs(v.speed) < 3.4) continue;
      const dx = p.x - v.x, dz = p.z - v.z; if (Math.abs(dx) > 4 || Math.abs(dz) > 4) continue;
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw), u = dx * c - dz * s, f = dx * s + dz * c;
      if (Math.abs(u) > v.spec.half[0] + 0.28 || f < 0 || f > v.spec.half[2] + 0.42) continue;
      sound.crash(4); sound.horn(v.kind === 'motor'); player.rig.shake = 0.3;
      this.fx.puff(new Vector3(p.x, p.y + 0.4, p.z), 5, [0.62, 0.55, 0.46]);
      player.shove(s * v.speed * 0.45 + c * Math.sign(u || 1) * 1.4, c * v.speed * 0.45 - s * Math.sign(u || 1) * 1.4);
      const d = traffic.drivers.find((q) => q.v === v); if (d) { d.speed = 0; d.hold = true; this.shaken.set(d, this.clock + 3.5); }
      this.fall('Ketabrak! Lihat kiri kanan dulu sebelum menyeberang.', 0.2);
      return;
    }
  }
  private fume(v: Vehicle, dt: number): void {
    if (v.damage < 0.6) return;
    this.smoke -= dt; if (this.smoke > 0) return;
    this.smoke = 0.34 - v.damage * 0.2;
    const f = v.kind === 'motor' ? -0.4 : v.spec.half[2] * 0.8; this.fx.puff(new Vector3(v.x + Math.sin(v.yaw) * f, v.y + 0.75, v.z + Math.cos(v.yaw) * f), 1, v.damage > 0.85 ? [0.07, 0.07, 0.075] : [0.42, 0.42, 0.43], 1.5);
  }
  /** Ongkos ketok magic. */
  static price(v: Vehicle): number { return Math.round((v.damage * 90000 + v.dents.length * 12000) / 5000) * 5000; }
  static label(v: Vehicle): string { return `Ketok magic, bodi mulus ${rupiah(Tabrak.price(v))}`; }
}
