import type { Person } from '../city/crowd.ts';
import type { Decor } from '../city/decor.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import type { Solids } from '../world/solids.ts';
import type { Deps, Game } from './game.ts';
import { spokenOf } from '../core/voice.ts';

type Parked = NonNullable<ReturnType<Decor['closest']>>;

/** Motor parkir milik warga: bisa dipakai, tetapi pemiliknya tahu. Dikembalikan ke tempatnya memulihkan nama baik. */
export class Borrow {
  private readonly loans: { v: Vehicle; x: number; z: number }[] = [];
  private readonly d: Deps;
  private readonly g: Game;
  private readonly decor: Decor;
  private readonly solids: Solids;

  constructor(d: Deps, g: Game, decor: Decor, solids: Solids) { this.d = d; this.g = g; this.decor = decor; this.solids = solids; }

  /** Benda jalanan lain yang terdekat, mis. tong sampah. */
  near2(kind: 'tong', x: number, z: number, r: number): { x: number; z: number } | null { return this.decor.closest(kind, x, z, r); }
  /** Singkirkan motor parkir dari panggung film. */
  sweep(x: number, z: number, r: number): () => void { return this.decor.sweep('motor', x, z, r); }
  near(x: number, z: number): Parked | null { return this.decor.closest('motor', x, z, 1.35); }

  take(q: Parked): void {
    const { traffic, fleet, player, sound, hud, crowd } = this.d;
    this.decor.take(q);
    this.solids.remove(q.x, q.z);
    const v = traffic.create('motor', q.tint, null, 'matic');
    v.place(q.x, q.z, q.rot);
    fleet.push(v);
    this.solids.movers.add(v.box);
    this.loans.push({ v, x: q.x, z: q.z });
    // Paling banyak tiga motor pinjaman sekaligus; yang terjauh dijemput pemiliknya.
    if (this.loans.length > 3) { const old = this.loans.filter((l) => l.v !== v).sort((a, b) => Math.hypot(b.v.x - q.x, b.v.z - q.z) - Math.hypot(a.v.x - q.x, a.v.z - q.z))[0]; this.drop(old); }
    player.enter(v);
    sound.click();
    this.g.life.rep(-6);
    void sound.speech.say('asep', 'pinjam', null, (s) => { player.actor.talking = s; }).then((s) => hud.subtitle('Asep', spokenOf('asep', 'pinjam'), (s || 2) + 0.4));
    const owner = crowd.people.filter((p) => !p.info.child && !p.puppet && !p.home).sort((a, b) => Math.hypot(a.x - q.x, a.z - q.z) - Math.hypot(b.x - q.x, b.z - q.z))[0];
    if (owner && Math.hypot(owner.x - q.x, owner.z - q.z) < 26) { setTimeout(() => this.chase(owner), 2600); this.g.aksi.crime(26, 'Bawa kabur motor orang'); } else setTimeout(() => hud.toast('Motor pinjaman. Kembalikan ke tempatnya supaya nama baikmu pulih.', 5), 2600);
  }

  /** Pemilik berlari beberapa langkah sambil berteriak. */
  private chase(p: Person): void {
    const { player, sound, hud } = this.d;
    if (p.puppet || !this.d.crowd.people.includes(p)) return;
    void sound.speech.say(p.info.model, 'motor', p.actor.root, (s) => { p.actor.talking = s; });
    hud.subtitle(p.info.name, spokenOf(p.info.model, 'motor'), 2.6);
    let left = 4.5;
    p.puppet = (dt) => {
      left -= dt;
      const dx = player.position.x - p.x, dz = player.position.z - p.z, d = Math.hypot(dx, dz) || 1;
      if (left < 0) { p.puppet = null; p.path = []; p.pause = 3; p.actor.play('marah', false, 0.2); setTimeout(() => { if (p.actor.posing === 'marah') p.actor.play(null); }, 2900); return null; }
      if (d > 2.2) { p.want.x = (dx / d) * 3.8; p.want.z = (dz / d) * 3.8; }
      return Math.atan2(dx, dz);
    };
    setTimeout(() => hud.toast('Motor pinjaman. Kembalikan ke tempatnya supaya nama baikmu pulih.', 5), 3200);
  }

  /** Turun dari kendaraan: kalau motor pinjaman sudah di tempatnya, pinjamannya selesai. */
  back(v: Vehicle): void {
    const l = this.loans.find((q) => q.v === v);
    if (!l || Math.hypot(l.x - v.x, l.z - v.z) > 7) return;
    this.loans.splice(this.loans.indexOf(l), 1);
    this.g.life.rep(7);
    this.d.hud.toast('Motor dikembalikan. Pemiliknya lega.');
  }

  private drop(l: { v: Vehicle }): void {
    const { fleet } = this.d;
    this.loans.splice(this.loans.findIndex((q) => q.v === l.v), 1);
    this.solids.movers.delete(l.v.box);
    fleet.splice(fleet.indexOf(l.v), 1);
    l.v.remove();
  }
}
