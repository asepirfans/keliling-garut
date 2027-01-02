import { Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { Actor } from '../actor/actor.ts';
import { env } from '../core/env.ts';
import { byId } from '../ui/hud.ts';
import type { Look } from '../world/look.ts';
import type { Game } from './game.ts';
import type { LifeDeps } from './life.ts';

/** Menu yang memakai kotak dialog tetapi bukan orang: kameranya tidak pindah. */
const BENDA = /^(Kasur|Lemari|Dapur|Laptop|Rak|Meja|Studio|Mesin|Dompet|Pilih|Bengkel)/;
const damp = (a: number, b: number, k: number, dt: number) => a + (b - a) * (1 - Math.exp(-k * dt));
const soft = (k: number) => { k = Math.min(Math.max(k, 0), 1); return k * k * (3 - 2 * k); };
const S = new Vector3(), P = new Vector3(), D = new Vector3(), E = new Vector3(), V = new Vector3(), F = new Vector3();
/** Sudut kamera dari garis pandang lawan bicara (radian); dicoba dari yang paling enak dilihat. */
const ANGLES = [0.44, 0.66, 0.3, 0.92, 1.2];
/** Lensa 85 mm di sensor penuh: 16 derajat tegak. Di layar tegak dilebarkan supaya wajah tetap muat. */
export const LENS = (aspect: number): number => Math.max(16.1, (Math.atan(Math.tan((13.5 * Math.PI) / 360) / aspect) * 360) / Math.PI);
/** Getar tangan memegang kamera: beberapa ayunan pelan yang tidak berulang seirama. */
export const hand = (t: number, k: number): number => Math.sin(t * 0.73 + k * 2.1) * 0.5 + Math.sin(t * 1.37 + k * 5.3) * 0.32 + Math.sin(t * 2.9 + k * 1.7) * 0.13 + Math.sin(t * 5.1 + k) * 0.05;

/**
 * Kamera dan cahaya sinema. Saat ngobrol: potret dada ke atas dengan lensa 85 mm, latar lebur, kamera mendekat pelan dengan
 * getar tangan halus. Di film, kegiatan, dan mode foto: fokus mengikuti tokoh, lampu utama lembut, dan cahaya tepi.
 */
export class Sinema {
  private readonly d: LifeDeps;
  private readonly g: Game;
  private readonly look: Look;
  private readonly camera: PerspectiveCamera;
  /** Setelan pemain. */
  on = true;
  private who: Actor | null = null;
  private line = '';
  private side = 1;
  private angle = ANGLES[0];
  private far = 2.7;
  private t = 0;
  private shots = 0;
  private lens = 50;
  private amount = 0;
  private focus = 3;
  private readonly spot = new Vector3();
  private readonly subject = new Vector3();
  private readonly was = new Vector3();
  private tele = 1;
  private readonly lit = new Set<Actor>();
  private readonly view = (dt: number) => this.shoot(dt);
  constructor(d: LifeDeps, g: Game, look: Look, camera: PerspectiveCamera) { this.d = d; this.g = g; this.look = look; this.camera = camera; }

  /** Kamera adegan sedang menyala: gambar jalan 24 bingkai per detik seperti film. */
  get film(): boolean { return this.on && (!!this.who || this.g.cerita.film.on); }
  private get cast(): Actor[] { const { crowd, player } = this.d; return this.g.indoor.room ? [...this.g.indoor.guests.map((q) => q.a), player.actor] : [...crowd.people.filter((p) => p.actor.root.visible).map((p) => p.actor), player.actor]; }

  /** Orang yang sedang bicara di kotak dialog, kalau memang ada orangnya di dekat sini. */
  private speaker(name: string): Actor | null {
    const { player, crowd } = this.d, g = this.g, me = player.position;
    if (BENDA.test(name)) return null;
    if (name === 'Asep') return player.actor;
    const near = (a: Actor) => Math.hypot(a.root.position.x - me.x, a.root.position.z - me.z);
    if (g.indoor.room) return g.indoor.guests.map((q) => q.a).filter((a) => near(a) < 4).sort((a, b) => near(a) - near(b))[0] ?? null;
    if (g.speaker && near(g.speaker) < 6) return g.speaker;
    const first = name.split(/[ ,]/), all = crowd.people.filter((p) => near(p.actor) < 5).sort((a, b) => near(a.actor) - near(b.actor));
    return (all.find((p) => p.info.name === name) ?? all.find((p) => first.some((w) => w.length > 3 && p.info.name.includes(w))) ?? all.find((p) => near(p.actor) < 2.4))?.actor ?? null;
  }

  /** Dipanggil sebelum pemain diperbarui: mulai, ganti, atau lepaskan kamera dialog. */
  direct(): void {
    const { hud, player } = this.d, g = this.g, name = byId('dialog-nama').textContent ?? '';
    const can = this.on && hud.talking && !player.cine && !player.vehicle && !player.passenger && !player.free && !g.laku.on && !g.fight.active && !g.usil.hiding && (!player.view || player.view === this.view);
    const a = can ? this.speaker(name) : null;
    if (!a) { if (this.who) { this.who = null; this.line = ''; if (player.view === this.view) { player.view = null; this.camera.fov = 50; this.camera.updateProjectionMatrix(); } document.body.classList.remove('adegan'); } return; }
    const line = `${name}|${byId('dialog-sunda').textContent}`;
    if (a !== this.who || line !== this.line) {
      // Kalimat baru: ganti sisi kamera paling cepat tiap dua kalimat, supaya tidak pusing.
      const cut = a !== this.who || this.shots++ % 2 === 1; this.line = line;
      if (a !== this.who) this.shots = 0;
      this.who = a; if (cut) this.frame(a);
      player.view = this.view; document.body.classList.add('adegan');
    }
  }
  /** Pilih sisi dan sudut yang tidak terhalang dinding atau orang lain. */
  private frame(a: Actor): void {
    const { player } = this.d, me = a === player.actor; a.bones.Head.getWorldPosition(S);
    const other = me ? this.cast.filter((q) => q !== a).sort((p, q) => p.root.position.distanceToSquared(a.root.position) - q.root.position.distanceToSquared(a.root.position))[0] : player.actor;
    const face = other && other.root.position.distanceTo(a.root.position) < 4 ? Math.atan2(other.root.position.x - S.x, other.root.position.z - S.z) : a.yaw, want = 2.7, others = this.cast.filter((q) => q !== a);
    this.side = -this.side; let best = -1;
    // Yang duduk di delman difoto dari luar delmannya, bukan dari sela tiang atapnya; kendaraan lain diperlakukan seperti tembok.
    const mobil = this.d.traffic.drivers.map((q) => q.v).filter((v) => Math.hypot(v.x - S.x, v.z - S.z) < 7);
    const potong = (v: (typeof mobil)[number]): [number, number] | null => {
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw), ox = S.x - v.x, oz = S.z - v.z, o = [ox * c - oz * s, ox * s + oz * c], d = [D.x * c - D.z * s, D.x * s + D.z * c]; let m = -1e9, k = 1e9;
      for (const i of [0, 1]) { const h = v.spec.half[i * 2] + 0.15; if (Math.abs(d[i]) < 1e-4) { if (Math.abs(o[i]) > h) return null; continue; } const p = (-h - o[i]) / d[i], q = (h - o[i]) / d[i]; m = Math.max(m, Math.min(p, q)); k = Math.min(k, Math.max(p, q)); }
      return k > Math.max(m, 0) ? [m, k] : null;
    };
    for (const k of ANGLES) for (const s of [this.side, -this.side]) {
      const w = face + k * s; D.set(Math.sin(w), 0.02, Math.cos(w)).normalize();
      const lubang = mobil.map(potong).filter((q) => q !== null), keluar = Math.max(0, ...lubang.filter(([m]) => m < 0).map(([, q]) => q + 0.55)), jauh = Math.max(want, keluar);
      let f = Math.min(player.rig.free(S, D, jauh + 0.15, player.mover), jauh + 0.15) - 0.15;
      for (const [m] of lubang) if (m > 0) f = Math.min(f, Math.max(m - 0.2, 0.4));
      for (const q of others) { q.bones.Head.getWorldPosition(P); const u = (P.x - S.x) * D.x + (P.z - S.z) * D.z, off = Math.abs((P.x - S.x) * D.z - (P.z - S.z) * D.x); if (u > 0.25 && u < f + 0.3 && off < 0.42 * Math.min(1, (f - u + 0.5) / 1.6) + 0.1) f = Math.min(f, Math.max(u - 0.4, 0.4)); }
      const score = f / jauh - k * 0.12 - (s === this.side ? 0 : 0.04) - keluar * 0.12 - (f < keluar ? 0.6 : 0); if (score > best) { best = score; this.angle = face + k * s; this.far = Math.max(f, 0.75); }
    }
    this.t = 0; this.spot.copy(S);
  }
  private shoot(dt: number): void {
    const a = this.who; if (!a) return;
    const c = this.camera, base = LENS(c.aspect); this.t += dt; a.bones.Head.getWorldPosition(S);
    // Kamera menahan kepala dengan lembut, bukan menempel, jadi gerak kecil badannya tetap terlihat.
    this.spot.lerp(S, 1 - Math.exp(-3.5 * dt)); if (this.spot.distanceTo(S) > 0.5) this.spot.copy(S);
    const push = 1 - 0.13 * soft(this.t / 11), room = Math.min(this.far / 2.7, 1), t = this.t, w = this.angle + 0.05 * soft(t / 14) * this.side, r = this.far * push;
    this.lens = Math.min((Math.atan(Math.tan((base * Math.PI) / 360) / room) * 360) / Math.PI, 58);
    const tall = c.aspect < 1, y = this.spot.y + (tall ? -0.2 : -0.055);
    c.position.set(this.spot.x + Math.sin(w) * r + hand(t, 1) * 0.007, this.spot.y + 0.07 + hand(t, 2) * 0.006, this.spot.z + Math.cos(w) * r + hand(t, 3) * 0.007);
    c.up.set(0, 1, 0); c.rotation.order = 'YXZ'; c.lookAt(this.spot.x, y, this.spot.z);
    c.rotation.x += hand(t, 4) * 0.0026; c.rotation.y += hand(t, 5) * 0.0026; c.rotation.z += hand(t, 6) * 0.0022;
    if (Math.abs(c.fov - this.lens) > 0.01) { c.fov = this.lens; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }

  /** Orang yang paling di tengah gambar dan cukup dekat: ke sanalah fokus ditarik. */
  private star(max: number): Actor | null {
    const c = this.camera; let best: Actor | null = null, low = 1e9; c.getWorldDirection(D);
    for (const a of this.cast) {
      if (!a.root.visible) continue; a.bones.Head.getWorldPosition(P); V.copy(P).sub(c.position); const z = V.dot(D); if (z < 0.35 || z > max) continue;
      const off = V.addScaledVector(D, -z).length() / z / Math.tan((c.fov * Math.PI) / 360); if (off > 1.25) continue; const k = off + z * 0.11; if (k < low) { low = k; best = a; }
    }
    return best;
  }
  /** Film pembuka memakai lensa panjang juga: kamera mundur sambil lensanya menyempit, jadi ukuran tokohnya tetap. */
  private compress(a: Actor): void {
    const c = this.camera; if (c.position.distanceTo(this.was) > 0.6) this.tele = 0; this.was.copy(c.position);
    // Mundur lurus di sumbu lensa sejauh bidang wajahnya: semua yang sejajar wajah tetap di tempatnya di layar.
    a.bones.Head.getWorldPosition(P); c.getWorldDirection(D); const z = V.copy(P).sub(c.position).dot(D); if (z > 5 || z < 0.5) return; V.copy(D).negate();
    if (!this.tele) { const f = z * 0.9, free = this.d.player.rig.free(c.position, V, f + 0.2, this.d.player.mover) - 0.2; this.tele = 1 + Math.max(Math.min(free, f), 0) / z; for (let k = 0; k < 8; k++) { const m = z * (this.tele - 1), x = c.position.x + V.x * m, y = c.position.y + V.y * m, q = c.position.z + V.z * m; if (y > this.d.terrain.height(x, q) + 0.2) break; this.tele = 1 + (this.tele - 1) * 0.75; if (k === 7) this.tele = 1; } }
    const k = this.tele; if (k < 1.03) return;
    c.position.addScaledVector(V, z * (k - 1));
    c.fov = (Math.atan(Math.tan((c.fov * Math.PI) / 360) / k) * 360) / Math.PI; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }

  /** Tepat sebelum menggambar: fokus, bukaan, cahaya adegan, dan helai rambut. `title` = halaman depan. */
  render(dt: number, title = false): void {
    const { player, atmosphere } = this.d, g = this.g, q = this.look.lensa, inside = !!g.indoor.room;
    const staged = this.on && !title && (!!this.who || !!player.cine || (!!player.view && !player.unseen) || player.free);
    const a = staged ? this.who ?? this.star(player.free ? 7 : 9) : null;
    if (a && g.cerita.film.on) this.compress(a);
    this.amount = a ? (this.amount < 0.02 ? 1 : damp(this.amount, 1, 6, dt)) : staged ? damp(this.amount, 0, 5, dt) : 0;
    if (a) { a.bones.Head.getWorldPosition(this.subject); this.camera.getWorldDirection(D); F.copy(this.subject).sub(this.camera.position); const z = Math.max(F.dot(D) - 0.04, 0.4); this.focus = Math.abs(z - this.focus) > 2.5 ? z : damp(this.focus, z, 7, dt); }
    q.focus = this.focus; q.open = this.amount;
    // Cahaya: lampu utama 40 derajat dari kamera di sisi matahari, cahaya tepi dari belakang di sisi seberangnya.
    const night = inside ? 0 : env.night.value, k = this.amount, sun = env.sun.value as Vector3; this.camera.getWorldDirection(D); D.negate(); const w = Math.atan2(D.x, D.z), s = Math.sin(Math.atan2(sun.x, sun.z) - w) >= 0 ? 1 : -1, el = 0.52;
    const key = E.set(Math.sin(w + 0.72 * s) * Math.cos(el), Math.sin(el), Math.cos(w + 0.72 * s) * Math.cos(el)); (env.key.value as Vector3).copy(key);
    (env.rim.value as Vector3).set(Math.sin(w - 2.45 * s) * 0.82, 0.57, Math.cos(w - 2.45 * s) * 0.82);
    const gold = atmosphere.mood.gold * (1 - night), mix = (x: number, y: number, z: number) => (inside ? z : x * (1 - night) + y * night);
    const p = mix(0.15 + 0.13 * (1 - env.sunDisk.value), 0.13, 0.28) * k; env.keyTone.value.setRGB(p, p * (0.95 - gold * 0.08 - night * 0.1), p * (0.88 - gold * 0.22 - night * 0.24));
    const r = mix(0.11, 0.022, 0.05) * (1 - k) + mix(1.5, 0.42, 0.8) * k; env.rimTone.value.setRGB(r * (1 - night * 0.45), r * (0.95 - gold * 0.14 - night * 0.22), r * (0.9 - gold * 0.36 + night * 0.12));
    const b = mix(0.075, 0.012, 0.05) * (0.35 + 0.65 * k); env.bounce.value.setRGB(b, b * 0.88, b * 0.72);
    if (a) env.stage.value.set(this.subject.x, this.subject.y - 0.3, this.subject.z, 0.27); else if (k < 0.02) env.stage.value.set(0, 0, 0, 0);
    q.light.copy(k > 0.5 || inside ? key : sun); q.contact = k > 0.5 ? 1 : inside ? 0.45 : 0.6 * (1 - night) * (0.35 + 0.65 * env.sunDisk.value);
    // Helai rambut lepas untuk dua orang terdekat dari kamera.
    const near = k > 0.3 ? this.cast.filter((o) => o.root.visible && o.root.position.distanceTo(this.camera.position) < 5.5).sort((x, y) => x.root.position.distanceToSquared(this.camera.position) - y.root.position.distanceToSquared(this.camera.position)).slice(0, 2) : [];
    if (a && !near.includes(a)) near.push(a);
    for (const o of this.lit) if (!near.includes(o)) { o.strands(false); this.lit.delete(o); }
    for (const o of near) { o.strands(true); this.lit.add(o); }
  }
}
