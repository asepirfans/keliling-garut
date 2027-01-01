import type { Actor } from '../actor/actor.ts';
import { ADULTS, PEOPLE } from '../city/crowd.ts';
import { seat } from '../city/delman.ts';
import { spokenOf, textOf } from '../core/voice.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import type { Deps, Game } from './game.ts';
import { pick } from './lines.ts';
import { rupiah } from './state.ts';

const WORK = '#8fe08a', FULL = 9, RENT = 40000;
/** Tempat duduk yang kelihatan dari luar: dua bangku panjang berhadapan. */
const SEATS: [number, number, number, number][] = [[-0.5, 0.9, -0.3, Math.PI / 2], [0.5, 0.9, -0.55, -Math.PI / 2], [-0.5, 0.9, -0.9, Math.PI / 2], [0.5, 0.9, -1.1, -Math.PI / 2], [-0.5, 0.9, -1.45, Math.PI / 2]];
export interface Halte { x: number; z: number; name: string }
export interface Trayek { no: string; name: string; stops: Halte[]; bus: Vehicle }
interface Rider { a: Actor; info: number; from: number; off: number; state: 'tunggu' | 'naik' | 'duduk'; spot: number }
export interface Shift { kind: 'angkot'; t: Trayek; next: number; aboard: number; earned: number; riders: Rider[]; wait: number; flagAt: number; call: { r: Rider; left: number } | null; missed: number; far: number; last: { x: number; z: number } }

/** Narik angkot: penumpang menunggu dan melambai di pinggir jalan, naik, lalu teriak "Kiri!" di mana saja. */
export class Angkot {
  private readonly d: Deps;
  private readonly g: Game;
  readonly lines: Trayek[];

  constructor(d: Deps, g: Game, lines: Trayek[]) { this.d = d; this.g = g; this.lines = lines; }

  start(): void {
    const { hud, player } = this.d, j = this.g.job;
    if (j?.kind === 'angkot') { this.finish(); return; }
    if (j) { hud.toast('Selesaikan pekerjaan sekarang dulu.'); return; }
    const near = (t: Trayek) => Math.hypot(t.stops[0].x - player.position.x, t.stops[0].z - player.position.z);
    hud.say('Pilih trayek', 'Badé narik ka mana, A?', `Setoran harian ${rupiah(RENT)}, sisanya milikmu.`, [...this.lines.map((t) => ({ text: `${t.no}. ${t.name}`, run: () => this.begin(near(t) > Math.hypot(t.stops[t.stops.length - 1].x - player.position.x, t.stops[t.stops.length - 1].z - player.position.z) ? { ...t, stops: [...t.stops].reverse() } : t) })), { text: 'Tidak jadi', run: () => undefined }]);
  }
  private begin(t: Trayek): void {
    this.g.ojol.rest();
    const a = t.bus, p = this.d.player.position;
    this.g.job = { kind: 'angkot', t, next: 0, aboard: 0, earned: 0, riders: [], wait: 0, flagAt: 10, call: null, missed: 0, far: 0, last: { x: a.x, z: a.z } };
    // Angkot diantar ke dekat pemain kalau jauh, supaya tidak perlu dijemput dulu.
    if (this.d.player.vehicle !== a && Math.hypot(a.x - p.x, a.z - p.z) > 80) { const s = this.d.roadside(p.x + 6, p.z + 6); a.place(s.x, s.z, s.yaw + Math.PI / 2); this.d.hud.toast('Angkotmu sudah diantar ke dekatmu.'); }
    this.g.reroute(); this.brief();
  }
  private brief(): void {
    const j = this.g.job, { hud, player } = this.d;
    if (j?.kind !== 'angkot') return;
    const s = j.t.stops[j.next], driving = player.vehicle === j.t.bus;
    if (driving) { hud.markers.delete('angkot'); hud.markers.set('halte', { x: s.x, z: s.z, color: WORK, label: s.name }); } else { hud.markers.delete('halte'); hud.markers.set('angkot', { x: j.t.bus.x, z: j.t.bus.z, color: WORK, label: 'Angkotmu' }); }
    hud.mission(`Angkot ${j.t.no}: ${j.t.name}`, driving ? (j.call ? 'Ada yang turun! Berhenti di pinggir jalan.' : `Berikutnya ${s.name}. Berhenti juga untuk orang yang melambai.`) : 'Masuk ke angkotmu (F).', j.t.stops.length, j.next, `Penumpang ${j.aboard}/${FULL}, pendapatan ${rupiah(j.earned)}`);
  }

  private spawn(j: Shift, x: number, z: number): void {
    if (j.riders.length >= 9) return;
    const info = pick(ADULTS), a = this.d.crowd.actor(info), s = this.d.roadside(x, z), k = j.riders.filter((r) => r.state === 'tunggu').length;
    a.root.position.set(s.x + Math.cos(s.yaw) * k * 0.7, this.d.terrain.height(s.x, s.z), s.z - Math.sin(s.yaw) * k * 0.7); a.yaw = s.yaw;
    a.play('wave');
    this.d.scene.add(a.root);
    j.riders.push({ a, info, from: 0, off: 0, state: 'tunggu', spot: -1 });
  }
  private say(j: Shift, r: Rider, key: string): void {
    const m = PEOPLE[r.info].model, t = spokenOf(m, key);
    if (!t) return;
    void this.d.sound.speech.say(m, key, j.t.bus.root, (s) => { r.a.talking = s; });
    this.d.hud.subtitle(PEOPLE[r.info].name, t, 1.6 + t.length * 0.06, textOf(m, key));
  }
  private pay(j: Shift, r: Rider): void { const n = Math.min(4000 + Math.round((j.far - r.from) / 1000) * 500, 12000); j.earned += n; this.d.sound.cash(); }

  update(j: Shift, dt: number): void {
    const v = j.t.bus, { player, hud, sound, map } = this.d, p = player.position, driving = player.vehicle === v, stopped = Math.abs(v.speed) < 0.6;
    if (driving !== hud.markers.has('halte')) this.brief();
    j.far += Math.min(Math.hypot(v.x - j.last.x, v.z - j.last.z), 30); j.last = { x: v.x, z: v.z };
    for (const r of [...j.riders]) {
      const w = r.a.root.position, d = Math.hypot(w.x - v.x, w.z - v.z);
      if (r.state === 'duduk') { r.a.root.visible = Math.hypot(p.x - v.x, p.z - v.z) < 40; if (r.a.root.visible) { const s = SEATS[r.spot]; seat(r.a, v, s[0], s[1], s[2], s[3], dt); } continue; }
      if (r.state === 'tunggu') { if (d > 190) { r.a.dispose(); j.riders.splice(j.riders.indexOf(r), 1); continue; } r.a.root.visible = d < 110; if (d < 110) r.a.update(dt, d > 30); if (driving && stopped && d < 9.5 && j.aboard < FULL && !j.call) { r.state = 'naik'; r.a.play(null); this.say(j, r, textOf(PEOPLE[r.info].model, 'naik.0') ? 'naik.0' : 'halo.siang'); } continue; }
      // Berjalan ke pintu belakang lalu masuk.
      const s = Math.sin(v.yaw), c = Math.cos(v.yaw), tx = v.x - s * 0.4 + c * 1.35, tz = v.z - c * 0.4 - s * 1.35, dx = tx - w.x, dz = tz - w.z, l = Math.hypot(dx, dz);
      if (!stopped && l > 2) { r.state = 'tunggu'; r.a.speed = 0; r.a.play('wave'); continue; }
      r.a.yaw = Math.atan2(dx, dz); r.a.speed = 1.5; w.x += (dx / (l || 1)) * Math.min(1.5 * dt, l); w.z += (dz / (l || 1)) * Math.min(1.5 * dt, l); w.y = this.d.terrain.height(w.x, w.z);
      r.a.update(dt);
      r.off += dt; // jaga-jaga: terhalang lama tetap naik
      if (l < 0.25 || r.off > 9) {
        r.a.speed = 0; j.aboard++;
        r.spot = SEATS.findIndex((_, i) => !j.riders.some((q) => q.state === 'duduk' && q.spot === i)); r.from = j.far; r.off = j.far + 260 + Math.random() * (j.t.no === '10' ? 2600 : 420);
        if (r.spot < 0) { r.a.root.visible = false; r.spot = 0; }
        r.state = 'duduk'; r.a.play('sit', false, 0.12);
        sound.door(); this.brief();
      }
    }
    if (!driving) return;
    // "Kiri!"
    const seated = j.riders.filter((r) => r.state === 'duduk');
    if (!j.call) { const r = seated.find((q) => j.far > q.off); if (r) { j.call = { r, left: 16 }; const m = PEOPLE[r.info].model; this.say(j, r, textOf(m, 'kiri.0') ? 'kiri.0' : textOf(m, 'kiri.1') ? 'kiri.1' : 'awas.0'); this.brief(); } }
    if (j.call) {
      const c = j.call;
      c.left -= dt; hud.timer(Math.max(c.left, 0), c.left / 16);
      if (stopped) { this.leave(j, c.r); this.pay(j, c.r); hud.timer(null); j.call = null; this.brief(); } else if (c.left <= 0) { this.say(j, c.r, 'kiri.lewat'); j.missed++; this.leave(j, c.r); hud.timer(null); hud.toast('Kelewatan. Penumpang turun tanpa membayar.'); j.call = null; this.brief(); }
    }
    // Orang melambai di pinggir jalan di depan
    j.flagAt -= dt;
    if (j.flagAt < 0 && j.aboard < FULL && Math.abs(v.speed) > 3) {
      j.flagAt = 11 + Math.random() * 14;
      const ahead = 75, x = v.x + Math.sin(v.yaw) * ahead, z = v.z + Math.cos(v.yaw) * ahead;
      if (map.luar) this.spawn(j, x, z);
    }
    // Halte: ngetem sebentar
    const s = j.t.stops[j.next], gap = Math.hypot(s.x - v.x, s.z - v.z);
    if (gap < 130 && !j.riders.some((r) => r.state !== 'duduk' && Math.hypot(r.a.root.position.x - s.x, r.a.root.position.z - s.z) < 14) && j.wait === 0 && j.next < j.t.stops.length - 1) { j.wait = 1e-3; for (let i = 0; i < 2 + Math.floor(Math.random() * 3); i++) this.spawn(j, s.x, s.z); }
    if (gap < 11 && stopped) {
      if (j.wait < 1) { j.wait = 1; if (j.next < j.t.stops.length - 1) void sound.speech.say('asep', 'ngetem').then((q) => hud.subtitle('Asep', spokenOf('asep', 'ngetem'), (q || 3) + 0.4, textOf('asep', 'ngetem'))); }
      j.wait += dt;
      hud.prompt('Penumpang naik dan turun…');
      if (j.wait > 5.5 && !j.riders.some((r) => r.state === 'naik')) {
        const last = j.next === j.t.stops.length - 1;
        for (const r of seated) if (last || Math.random() < 0.35) { this.leave(j, r); this.pay(j, r); }
        j.wait = 0; j.call = null; hud.timer(null);
        if (last) { this.finish(); return; }
        j.next++; this.brief(); this.g.reroute(); hud.toast(`Lanjut ke ${j.t.stops[j.next].name}.`, 2.4);
      }
    }
  }
  private leave(j: Shift, r: Rider): void {
    const v = j.t.bus, i = j.riders.indexOf(r);
    if (i >= 0) j.riders.splice(i, 1);
    j.aboard = Math.max(j.aboard - 1, 0);
    const s = this.d.roadside(v.x, v.z), a = r.a;
    a.rig = null; a.root.visible = true; a.root.position.set(s.x, this.d.terrain.height(s.x, s.z), s.z); a.yaw = s.yaw; a.play('wave');
    this.d.sound.door();
    this.gone.push({ a, left: 4 });
  }
  private readonly gone: { a: Actor; left: number }[] = [];
  /** Penumpang yang baru turun melambai sebentar. */
  fade(dt: number): void { for (const g of [...this.gone]) { g.left -= dt; if (g.left > 0) g.a.update(dt); else { g.a.dispose(); this.gone.splice(this.gone.indexOf(g), 1); } } }

  finish(): void {
    const j = this.g.job, { hud } = this.d;
    if (j?.kind !== 'angkot') return;
    for (const r of j.riders) r.a.dispose();
    this.g.job = null;
    hud.markers.delete('halte'); hud.markers.delete('angkot'); hud.timer(null);
    if (j.earned) {
      const net = j.earned - Math.min(RENT, Math.round(j.earned * 0.35 / 500) * 500);
      this.g.save.misi.angkot++; this.g.harian.mark('angkot'); this.g.life.rep(Math.max(14 - j.missed * 3, 3));
      this.g.earn(net, `narik angkot ${j.t.no}`);
      hud.reward(`Angkot ${j.t.no} selesai`, [`Pendapatan ${rupiah(j.earned)}`, `Setoran ${rupiah(j.earned - net)}`, `Bersih ${rupiah(net)}`]);
      void this.d.sound.speech.say('asep', 'setor');
    }
    this.g.idle(); this.g.persist();
  }
}
