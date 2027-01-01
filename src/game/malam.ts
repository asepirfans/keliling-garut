import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicNodeMaterial } from 'three/webgpu';
import type { Person } from '../city/crowd.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import { RING } from '../world/singgah.ts';
import type { Game } from './game.ts';
import type { LifeDeps } from './life.ts';

interface Jaga { p: Person; post: { x: number; z: number }[]; leg: number; wait: number; yaw: number; lure: { x: number; z: number; t: number } | null; cone: Mesh }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a)), FAR = 8.5, HALF = 0.5;

/**
 * Malam di pamidangan: Juragan Iwan melatih Si Sultan, kuitansi kelima ada di laci mobilnya. Menyelinap lewat dua penjaga
 * bersenter, lalu kabur setelah telepon dari Emak membangunkan semua orang.
 */
export class Malam {
  private readonly d: LifeDeps;
  private readonly g: Game;
  private guards: Jaga[] = [];
  car: Vehicle | null = null;
  /** 0-1: seberapa curiga para penjaga. */
  alarm = 0;
  chase = 0;
  private meow = 0;
  private meows = 0;
  private dodols = 3;
  private quiet = 0;
  /** Tertangkap: dipanggil sekali, lalu ceritanya mengulang. */
  onCaught: ((where: 'masuk' | 'kabur') => void) | null = null;
  constructor(d: LifeDeps, g: Game) { this.d = d; this.g = g; }
  get on(): boolean { return this.guards.length > 0; }
  private at(side: number, front: number): { x: number; z: number } { const o = this.g.kriya.at.pamidangan; return { x: o.x + Math.cos(o.yaw) * side + Math.sin(o.yaw) * front, z: o.z - Math.sin(o.yaw) * side + Math.cos(o.yaw) * front }; }
  /** Laci mobil dibuka dari samping kirinya. */
  get drawer(): { x: number; z: number } { const v = this.car; return v ? { x: v.x + Math.cos(v.yaw) * 1.5, z: v.z - Math.sin(v.yaw) * 1.5 } : this.at(0, 0); }

  start(): void {
    this.stop();
    const { crowd, traffic, terrain, scene } = this.d, k = this.g.kriya, f = k.at.pamidangan;
    this.car = traffic.create('mpv', new Color(0x15171a), null); { const q = this.at(0, 0); this.car.place(q.x, q.z, f.yaw + Math.PI / 2); traffic.onSpawn?.(this.car); }
    this.alarm = this.chase = 0; this.dodols = 3; this.meows = 0; this.meow = 0;
    // Penjaga berkeliling di dalam dan di luar gelanggang, berlawanan arah.
    const ring = (r: number, n: number, dir: number, off: number) => Array.from({ length: n }, (_, i) => { const a = off + (dir * i * 6.28319) / n; return this.at(Math.sin(a) * r, Math.cos(a) * r); }).filter((q) => this.g.satwa!.free(q.x, q.z, 0.35));
    for (const [m, post] of [['satpam', ring(3.9, 6, 1, 2.4)], ['parkir', ring(RING - 1.6, 5, -1, 4)]] as const) {
      const q = post[0] ?? this.at(2, 0), p = crowd.cast(m, q.x, q.z, 0, 'jaga', null), pos: number[] = [0, 0, 0], idx: number[] = [], tone: number[] = [1, 1, 1];
      for (let i = 0; i <= 14; i++) { const a = -HALF + (i / 14) * HALF * 2; pos.push(Math.sin(a) * FAR, 0, Math.cos(a) * FAR); tone.push(0.05, 0.05, 0.05); if (i) idx.push(0, i, i + 1); }
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(pos, 3)); g.setAttribute('color', new Float32BufferAttribute(tone, 3)); g.setIndex(idx);
      const cone = new Mesh(g, new MeshBasicNodeMaterial({ color: 0xffdf8a, vertexColors: true, transparent: true, opacity: 0.26, blending: AdditiveBlending, depthWrite: false, side: DoubleSide })); cone.position.y = terrain.height(q.x, q.z) + 0.09; scene.add(cone);
      const j: Jaga = { p, post, leg: 0, wait: 0, yaw: 0, lure: null, cone };
      p.puppet = (dt) => this.walk(j, dt); this.guards.push(j);
    }
    const s = this.at(-2.6, 2.2); Object.assign(k.sultan, { x: s.x, z: s.z, y: terrain.height(s.x, s.z), yaw: f.yaw }); k.nightly = true;
    k.alat.open('Menyelinap ke mobil Juragan', [
      { id: 'meong', label: 'Ngeong', key: 'KeyQ', icon: 'meong', side: 'kiri' }, { id: 'dodol', label: 'Lempar dodol (3)', key: 'KeyR', icon: 'dodol', side: 'kiri' },
    ]);
    document.body.classList.add('mengendap');
    k.alat.say('Jalan pelan di belakang penjaga. Lari bikin berisik.');
  }
  stop(): void {
    for (const j of this.guards) { j.p.puppet = null; this.d.crowd.drop(j.p); j.cone.removeFromParent(); j.cone.geometry.dispose(); (j.cone.material as MeshBasicNodeMaterial).dispose(); }
    this.guards = [];
    if (this.car) { this.car.remove(); this.d.traffic.onRemove?.(this.car); this.car = null; }
    if (this.g.kriya.nightly) { this.g.kriya.nightly = false; this.g.kriya.home(); this.g.kriya.alat.close(); }
    document.body.classList.remove('mengendap');
  }
  /** Telepon berdering: semua penjaga berlari ke arah pemain. */
  wake(): void { this.chase = 0.01; this.alarm = 1; this.g.kriya.alat.close(); this.g.kriya.alat.open('KABUR ke kandang Mang Odang!', []); document.body.classList.add('mengendap'); this.d.sound.crash(4); }

  private walk(j: Jaga, dt: number): number | null {
    const { p } = j, me = this.d.player.position;
    let to: { x: number; z: number }, v = 1.05;
    // Kaget dulu oleh dering telepon, baru mengejar.
    if (this.chase && this.chase < 2.3) { if (!p.actor.posing) p.actor.play('look', false, 0.1); return j.yaw; }
    if (this.chase) { if (p.actor.posing) p.actor.play(null, false, 0.1); to = me; v = 3.3; p.scare = 0.2; }
    else if (j.lure) { to = j.lure; j.lure.t -= dt; if (Math.hypot(to.x - p.x, to.z - p.z) < 0.7) { if (!p.actor.posing) p.actor.play('eat', false, 0.2); if (j.lure.t < 0) { j.lure = null; p.actor.play(null); } return j.yaw; } if (j.lure.t < -6) j.lure = null; v = 1.5; }
    else {
      if (j.wait > 0) { j.wait -= dt; j.yaw += Math.sin(j.wait * 2.2) * dt * 0.9; p.actor.yaw = j.yaw; return j.yaw; }
      to = j.post[j.leg % j.post.length] ?? p;
      if (Math.hypot(to.x - p.x, to.z - p.z) < 0.5) { j.leg++; j.wait = 0.8 + Math.random() * 1.6; }
    }
    const dx = to.x - p.x, dz = to.z - p.z, d = Math.hypot(dx, dz) || 1;
    p.want.x = (dx / d) * v; p.want.z = (dz / d) * v; j.yaw = Math.atan2(dx, dz);
    if (v < 1.4) p.actor.yaw += wrap(j.yaw - p.actor.yaw) * Math.min(dt * 5, 1);
    return j.yaw;
  }

  update(dt: number): void {
    if (!this.on) return;
    const { player, hud, sound, terrain } = this.d, me = player.position, A = this.g.kriya.alat, noise = player.velocity;
    for (const j of this.guards) { j.cone.position.set(j.p.x, terrain.height(j.p.x, j.p.z) + 0.09, j.p.z); j.cone.rotation.y = j.p.actor.yaw; j.cone.visible = !this.chase; }
    if (hud.talking || this.g.cerita.playing) return;
    if (this.chase) {
      this.chase += dt;
      if (this.chase > 2.6 && this.guards.some((j) => Math.hypot(j.p.x - me.x, j.p.z - me.z) < 0.85)) { this.chase = 0; this.onCaught?.('kabur'); }
      return;
    }
    // Terlihat dalam cahaya senter, terdengar kalau berlari, dan Si Sultan ikut ribut kalau dikagetkan.
    let see = 0, close = 99;
    for (const j of this.guards) {
      const dx = me.x - j.p.x, dz = me.z - j.p.z, d = Math.hypot(dx, dz), off = Math.abs(wrap(Math.atan2(dx, dz) - j.p.actor.yaw)); close = Math.min(close, d);
      const hid = this.car && this.blocked(j.p, me);
      if (!hid && !j.lure && d < FAR && off < HALF + 0.06) see = Math.max(see, 0.42 + (1 - d / FAR) * 1.5);
      if (noise > 2.6 && d < 11) see = Math.max(see, 0.5); if (d < 1.1) see = Math.max(see, 1.4);
    }
    const s = this.g.kriya.sultan; if (noise > 2.4 && Math.hypot(s.x - me.x, s.z - me.z) < 4.5) { see = Math.max(see, 0.9); if (this.quiet <= 0) { this.quiet = 5; hud.toast('Si Sultan mendengus keras! Jangan lari di dekatnya.', 2.6); sound.drop(); } }
    this.quiet -= dt; this.meow -= dt;
    this.alarm = see ? Math.min(this.alarm + see * dt * 0.62, 1) : Math.max(this.alarm - dt * 0.16, 0);
    if (A.take('meong')) {
      if (this.meow > 0) A.say('Tunggu sebentar. Kucing tidak mengeong terus-terusan.');
      else {
        this.meow = 9; this.meows++; player.actor.talking = 1; const good = this.meows < 4;
        if (good) this.alarm = Math.max(this.alarm - 0.6, 0); else this.alarm = Math.min(this.alarm + 0.25, 1);
        A.say(['Asep: "Meong..." Penjaga: "Oh, ucing."', 'Asep: "Meong?" Penjaga: "Ucingna asa ngora." Kucingnya kok muda.', 'Asep: "Meong, punten..." Penjaga: "Sopan pisan ieu ucing."', 'Asep: "Meong!" Penjaga: "Naha ucing make jakét?!"'][Math.min(this.meows - 1, 3)]);
      }
    }
    if (A.take('dodol')) {
      if (!this.dodols) A.say('Dodolnya habis.');
      else {
        this.dodols--; A.label('dodol', `Lempar dodol (${this.dodols})`); player.actor.play('punch', true, 0.1); setTimeout(() => { if (player.actor.posing === 'punch') player.actor.play(null); }, 600); sound.whoosh();
        const y = player.camYaw, spot = { x: me.x + Math.sin(y) * 7, z: me.z + Math.cos(y) * 7 }, j = [...this.guards].sort((a, b) => Math.hypot(a.p.x - spot.x, a.p.z - spot.z) - Math.hypot(b.p.x - spot.x, b.p.z - spot.z))[0];
        j.lure = { ...spot, t: 5 }; this.alarm = Math.max(this.alarm - 0.25, 0); A.say('Penjaga: "Éh, dodol Téh Euis! Rejeki peuting."');
      }
    }
    A.gauge('Curiga', this.alarm, undefined, this.alarm > 0.6 ? 'bahaya' : ''); A.gauge('Penjaga', Math.max(1 - close / 14, 0), undefined, close < 3 ? 'bahaya' : '');
    if (this.alarm >= 1) { this.alarm = 0; this.onCaught?.('masuk'); }
  }
  /** Terhalang badan mobil. */
  private blocked(a: { x: number; z: number }, b: { x: number; z: number }): boolean {
    const v = this.car!, c = Math.cos(v.yaw), s = Math.sin(v.yaw), [hx, hz] = [v.spec.half[0], v.spec.half[2]];
    for (let i = 1; i < 12; i++) { const t = i / 12, x = a.x + (b.x - a.x) * t - v.x, z = a.z + (b.z - a.z) * t - v.z; if (Math.abs(x * c - z * s) < hx && Math.abs(x * s + z * c) < hz) return true; }
    return false;
  }
}
