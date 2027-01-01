import { notice } from '../actor/perhatian.ts';
import { by, type Person } from '../city/crowd.ts';
import { sitOnMotor } from '../vehicle/rider.ts';
import type { Actor } from '../actor/actor.ts';
import type { Animal } from '../world/satwa.ts';
import { daerahAt } from './daerah.ts';
import type { Game } from './game.ts';
import type { LifeDeps } from './life.ts';
import { change } from './outfit.ts';

export type Jenis = 'nebeng' | 'balap' | 'jambret' | 'hujan' | 'domba' | 'foto';
const TONE = '#ffb63d', HITCH = ['agus', 'santi', 'cecep', 'lia', 'dadang', 'neng'];
interface Now { kind: Jenis; x: number; z: number; clock: number; stage: number; p?: Person; who?: Actor; gone?: number; flock?: { a: Animal; to: { x: number; z: number }; wait: number }[]; scared?: boolean }

/** Kejadian di jalan raya: yang membuat keliling Garut tidak cuma pindah titik. Selesai satu = isi halaman daerahnya. */
export class Kejadian {
  private readonly d: LifeDeps;
  private readonly g: Game;
  private readonly route: number[];
  private now: Now | null = null;
  private far = 0;
  private next = 1500;
  private last: Jenis | null = null;
  private readonly was = { x: 0, z: 0 };
  constructor(d: LifeDeps, g: Game, route: number[]) { this.d = d; this.g = g; this.route = route; }
  get active(): boolean { return !!this.now; }
  get kind(): Jenis | null { return this.now?.kind ?? null; }

  /** Titik di jalan raya `m` meter dari sini, searah hadap `yaw`. */
  private ahead(x: number, z: number, yaw: number, m: number): { x: number; z: number; yaw: number } | null {
    const r = this.route; let k = -1, best = 90; for (let i = 0; i < r.length; i += 2) { const l = Math.hypot(r[i] - x, r[i + 1] - z); if (l < best) { best = l; k = i; } }
    if (k < 0) return null;
    const j = Math.min(k + 2, r.length - 2), way = Math.sin(yaw) * (r[j] - r[Math.max(j - 4, 0)]) + Math.cos(yaw) * (r[j + 1] - r[Math.max(j - 4, 0) + 1]) >= 0 ? 2 : -2;
    let left = m, i = k; for (; i + way >= 0 && i + way < r.length && left > 0; i += way) left -= Math.hypot(r[i + way] - r[i], r[i + way + 1] - r[i + 1]);
    const p = Math.min(Math.max(i - way, 0), r.length - 2); return left > 0 ? null : { x: r[i], z: r[i + 1], yaw: Math.atan2(r[i] - r[p], r[i + 1] - r[p + 1]) };
  }

  /** Mulai satu kejadian di sekitar titik ini. */
  start(kind: Jenis | null, at: { x: number; z: number }): void {
    if (this.now) return;
    const { player, hud, atmosphere, crowd } = this.d, v = player.vehicle, id = daerahAt(at.x, at.z).id, yaw = v?.yaw ?? player.actor.yaw;
    const list = (['nebeng', 'balap', 'jambret', 'hujan', 'domba', ...(this.g.buku.has('foto', id) ? [] : ['foto'])] as Jenis[]).filter((k) => k !== this.last && (v?.kind === 'motor' || k === 'hujan' || k === 'foto' || k === 'domba') && (k !== 'domba' || !!this.g.satwa?.loaded) && !(k === 'hujan' && (atmosphere.rain > 0.2 || this.g.save.hari < 3 || Math.random() < 0.75)));
    kind ??= list[Math.floor(Math.random() * list.length)];
    this.last = kind; this.far = 0; this.next = 2300 + Math.random() * 1500;
    const n: Now = this.now = { kind, ...at, clock: 0, stage: 0 };
    const spot = (m: number) => this.ahead(at.x, at.z, yaw, m) ?? { ...at, yaw };
    if (kind === 'nebeng') {
      const q = spot(38), s = this.d.roadside(q.x + Math.cos(q.yaw) * 7, q.z - Math.sin(q.yaw) * 7); // di sisi kiri, sisi jalannya motor n.x = s.x; n.z = s.z;
      n.p = crowd.cast(HITCH[Math.floor(Math.random() * HITCH.length)], s.x, s.z, Math.atan2(at.x - s.x, at.z - s.z), 'tokoh', 'wave');
      hud.markers.set('jalan', { x: s.x, z: s.z, color: TONE, label: 'Mau nebeng' }); hud.toast('Ada yang melambai di depan. Berhenti di dekatnya.', 5);
    } else if (kind === 'balap') {
      const q = spot(1150);
      hud.say('Rian Knalpot', 'Wih, motor kolot! Wani balap nepi ka hareup?', 'Wih, motor tua! Berani balap sampai depan?', [
        { text: 'Hayu! Kalah jangan nangis', run: () => { n.stage = 1; this.g.aksi.begin({ id: 'jalan', name: 'Balap Jalan Raya', stops: [[at.x, at.z], [q.x, q.z]], prize: 35000, rivals: 1, nerve: 0.84, pace: 17.5 }); } },
        { text: 'Tidak, saya bawa titipan Bapa', run: () => { hud.toast('Rian: "Ah, cemen." Lalu motornya mogok sendiri.', 4); this.done(); } },
      ]);
    } else if (kind === 'jambret') this.g.aksi.steal();
    else if (kind === 'hujan') {
      atmosphere.raining = true; atmosphere.weather = 50;
      hud.say('Tukang warung', 'Hujan, Sép! Neduh heula, kopi panas!', 'Hujan, Sep! Neduh dulu, kopi panas!', [
        { text: 'Neduh sambil ngopi', run: () => { atmosphere.hour = (atmosphere.hour + 0.6) % 24; atmosphere.raining = false; atmosphere.rain = 0.15; change(this.g.save, { energi: 0.18, haus: 0.2, segar: 0.05 }); hud.toast('Hujannya reda. Tukang warung cerita: Bapa dulu juga suka neduh di sini.', 6); this.done(); } },
        { text: 'Terobos!', run: () => { change(this.g.save, { segar: -0.25, energi: -0.05 }); hud.toast('Basah kuyup, tapi sampai duluan. Jalannya licin, awas!', 5); this.done(); } },
      ]);
    } else if (kind === 'domba') {
      const q = spot(26), c = Math.cos(q.yaw), s = Math.sin(q.yaw); n.x = q.x; n.z = q.z; n.flock = [];
      for (let i = 0; i < 7; i++) { const b = i * 0.9 - 2.7, a = this.g.satwa!.make('domba', q.x + c * (9.5 + (i % 3)) + s * b, q.z - s * (9.5 + (i % 3)) + c * b, q.yaw - Math.PI / 2); a.tone = 0.7 + (i % 4) * 0.12; a.size *= 0.82 + (i % 3) * 0.1; this.g.satwa!.guests.push(a); n.flock.push({ a, to: { x: q.x - c * 13 + s * b, z: q.z + s * 13 + c * b }, wait: 1 + i * 0.9 }); }
      const w = { x: q.x + c * 13, z: q.z - s * 13 }; n.p = crowd.cast('jamu', w.x, w.z, q.yaw - Math.PI / 2, 'tokoh'); n.p.puppet = () => { const t = n.clock > 6 && n.clock < 27 ? 1.05 : 0; n.p!.want.x = -c * t; n.p!.want.z = s * t; return q.yaw - Math.PI / 2; };
      hud.toast('Rombongan domba menyeberang! Tunggu, atau klakson kalau tega.', 6);
    } else { hud.markers.set('jalan', { x: at.x, z: at.z, color: TONE, label: 'Pemandangan bagus', area: 60 }); hud.toast(`Pemandangannya bagus. ${this.d.input.touch ? 'Buka kamera di HP' : 'Tekan P'} dan ambil satu foto buat Buku Bapa.`, 7); }
  }

  /** Tombol aksi di dekat kejadian. */
  offer(x: number, z: number): { text: string; run: () => void } | null {
    const n = this.now; if (n?.kind !== 'nebeng' || n.stage || !n.p || Math.hypot(n.x - x, n.z - z) > 8) return null;
    const { hud } = this.d, name = n.p.info.name;
    return { text: `Tanya ${name}`, run: () => hud.say(name, 'Punten, tiasa ngiring? Angkotna pinuh waé.', 'Permisi, boleh ikut? Angkotnya penuh terus.', [
      { text: 'Hayu, naik!', run: () => { const i = by(n.p!.info.model); this.d.crowd.drop(n.p!); n.p = undefined; n.who = this.d.crowd.actor(i); this.d.scene.add(n.who.root); n.stage = 1; n.gone = 0; hud.markers.delete('jalan'); hud.toast(`${name} ikut sampai depan. Jangan ngebut-ngebut amat.`, 4); } },
      { text: 'Punten, buru-buru', run: () => { hud.toast(`${name}: "Teu sawios. Ati-ati di jalan."`, 3); this.done(false); } },
    ]) };
  }
  /** Foto diambil; true kalau ini yang ditunggu. */
  shot(): void { if (this.now?.kind === 'foto') this.done(); }
  honk(): void { const v = this.d.player.vehicle; if (v) notice(v.x, v.y + 1, v.z, 3.4, 1.2, 20); const n = this.now; if (n?.flock && !n.scared) { n.scared = true; this.d.hud.toast('Dombanya kocar-kacir! Penggembalanya ngomel sampai Bandung.', 4); this.g.life.rep(-4); } }

  private done(good = true): void {
    const n = this.now; if (!n) return; this.now = null;
    this.d.hud.markers.delete('jalan');
    if (n.p) { const p = n.p; p.puppet = null; setTimeout(() => this.d.crowd.drop(p), 9000); }
    n.who?.dispose();
    if (n.flock) { const f = n.flock.map((q) => q.a), l = this.g.satwa!.guests; setTimeout(() => { for (const a of f) { const i = l.indexOf(a); if (i >= 0) l.splice(i, 1); } }, 9000); }
    if (good) { const p = this.d.player.position; this.g.buku.mark('jalan', daerahAt(p.x, p.z).id); this.g.jadwal.catat('bebas', 2); this.g.persist(); }
  }

  update(dt: number): void {
    const { player, hud } = this.d, p = player.position, v = player.vehicle, n = this.now;
    if (!n) {
      const step = Math.hypot(p.x - this.was.x, p.z - this.was.z); this.was.x = p.x; this.was.z = p.z;
      // Menyetir sendiri di luar kota: sesekali ada kejadian.
      if (v?.kind === 'motor' && step < 6 && p.z < -1750 && this.g.buku.owned && this.g.jalan.free) { this.far += step; if (this.far > this.next && v.speed > 4) this.start(null, { x: p.x, z: p.z }); }
      return;
    }
    n.clock += dt;
    const gap = Math.hypot(n.x - p.x, n.z - p.z);
    if (n.kind === 'nebeng') {
      if (!n.stage && (gap > 130 || n.clock > 150)) this.done(false);
      if (n.stage && n.who) {
        if (v?.kind !== 'motor') { hud.toast('Penumpangmu turun dan jalan kaki.', 3); this.done(false); return; }
        sitOnMotor(n.who, v, dt, true, true); n.gone! += Math.abs(v.speed) * dt;
        if (n.gone! > 650 && Math.abs(v.speed) > 2 && n.stage === 1) { n.stage = 2; hud.toast('"Kiri, A!" Berhenti sebentar.', 5); }
        if (n.stage === 2 && Math.abs(v.speed) < 1) { this.g.jalanan(7000, 'uang bensin dari yang nebeng'); this.g.life.rep(8); this.done(); }
      }
    } else if (n.kind === 'balap') { if (n.stage && !this.g.aksi.racing) this.done(); else if (!n.stage && !hud.talking && n.clock > 1) this.done(false); }
    else if (n.kind === 'jambret') { if (!this.g.aksi.chasing) this.done(this.g.aksi.caught); }
    else if (n.kind === 'hujan') { if (!hud.talking && n.clock > 1) this.done(false); }
    else if (n.kind === 'foto') { if (gap > 400 || n.clock > 240) this.done(false); }
    else if (n.flock) {
      let left = 0;
      for (const f of n.flock) {
        if (n.clock < f.wait && !n.scared) { this.g.satwa!.rest(f.a, dt); left++; continue; }
        const l = Math.hypot(f.to.x - f.a.x, f.to.z - f.a.z); if (l < 0.8) { this.g.satwa!.rest(f.a, dt, 'makan'); continue; }
        left++; this.g.satwa!.steer(f.a, dt, f.to.x, f.to.z, n.scared ? 4.4 : 1.25, true);
        if (v && Math.abs(v.speed) > 1.5 && Math.hypot(f.a.x - v.x, f.a.z - v.z) < 1.5) { v.speed *= -0.2; this.d.sound.thump(); player.rig.shake = 0.2; hud.subtitle('Domba', 'MBEEEEE!', 1.6, '(Kesal, tapi tidak apa-apa)'); }
      }
      if (!left || gap > 200 || n.clock > 45) { if (!n.scared && gap < 60) { this.g.jalanan(3000, 'oleh-oleh dari penggembala'); hud.toast('Penggembala: "Nuhun, Sép, sabar pisan!" Kamu dikasih telur asin.', 5); change(this.g.save, { lapar: 0.15 }); } this.done(gap < 200); }
    }
  }
  /** Bersihkan saat ganti mode atau kembali ke halaman depan. */
  drop(): void { this.done(false); }
}
