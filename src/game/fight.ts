import { notice } from '../actor/perhatian.ts';
import type { Vector3 } from 'three/webgpu';
import type { ClipName } from '../actor/actor.ts';
import type { Person } from '../city/crowd.ts';
import type { Input } from '../core/input.ts';
import { clamp, wrap } from '../core/spring.ts';
import { byId } from '../ui/hud.ts';
import { spokenOf } from '../core/voice.ts';
import type { Deps, Game } from './game.ts';
import { rupiah } from './state.ts';

/** Satu pukulan: klip, detik saat kena, jangkauan, dan kerusakannya. */
interface Move { clip: ClipName; from: number; at: number; reach: number; hurt: number; rate: number; end: number; /** Jurus penca: namanya, akibatnya, dan apakah mengenai semua di depan. */ jurus?: string; fall?: boolean; push?: number; wide?: boolean }
const JAB: Move[] = [{ clip: 'punch', from: 0.03, at: 0.19, reach: 1.35, hurt: 9, rate: 1.15, end: 0.5 }, { clip: 'punch2', from: 0.06, at: 0.28, reach: 1.35, hurt: 10, rate: 1.15, end: 0.6 }, { clip: 'hook', from: 0.05, at: 0.33, reach: 1.25, hurt: 15, rate: 1.15, end: 0.72 }];
const KICKS: Move[] = [{ clip: 'kick', from: 0.04, at: 0.27, reach: 1.45, hurt: 15, rate: 1.15, end: 0.64 }, { clip: 'kick2', from: 0.1, at: 0.39, reach: 1.5, hurt: 21, rate: 1.1, end: 0.8 }];

/** Jurus gabungan: urutan tombol (J pukul, K tendang) dalam sedetik terakhir. */
export const JURUS: { id: string; seq: string; name: string; m: Move }[] = [
  { id: 'bareng', seq: 'KKJ', name: 'TONJOK BARENG!', m: { clip: 'punch2', from: 0.06, at: 0.24, reach: 1.7, hurt: 19, rate: 1.05, end: 0.66, push: 3.2, wide: true } },
  { id: 'sapuan', seq: 'JJK', name: 'SAPUAN!', m: { clip: 'kick2', from: 0.1, at: 0.36, reach: 1.6, hurt: 12, rate: 1.2, end: 0.76, fall: true } },
  { id: 'tonjok', seq: 'JJJ', name: 'TONJOK SABEULAH!', m: { clip: 'hook', from: 0.05, at: 0.3, reach: 1.4, hurt: 20, rate: 1.2, end: 0.68, push: 2.2 } },
];
/** Jurus yang cocok dengan ujung urutan ini, dari yang sudah dikuasai. */
export const cocok = (keys: string, knows: (id: string) => boolean): (typeof JURUS)[number] | null => JURUS.find((j) => keys.endsWith(j.seq) && knows(j.id)) ?? null;
/** Tangkisan yang ditekan paling lama sekian detik sebelum pukulan datang dihitung sebagai Kelid. */
export const KELID = 0.34;

export interface Foe {
  /** Goyah setelah kena Kelid, detik. */
  open?: number; /** Jagoan daerah: lebih sering menangkis dan bangkit lagi. */ boss?: boolean; /** Lebih sering memukul, untuk latihan. */ eager?: boolean; /** Dijatuhkan jurus tapi belum kalah. */ up?: boolean; shove?: { x: number; z: number } | null;
  p: Person; name: string; hp: number; max: number; power: number;
  state: 'siap' | 'pukul' | 'kena' | 'jatuh' | 'bangun' | 'lari' | 'nyerah'; t: number; cool: number; move: Move | null; landed: boolean; side: number; stagger: number;
  /** Lawan cerita tidak kabur dan tidak dilerai; dipanggil saat ia menyerah. */
  story: ((f: Foe) => void) | null;
}

/** Berkelahi dengan tangan kosong: tanpa senjata, tanpa darah. Yang kalah duduk, minta ampun, atau lari. */
export class Fight {
  readonly foes: Foe[] = [];
  hp = 100;
  /** Dipanggil saat Asep tumbang; kalau kosong ia terbangun di rumah. */
  onLose: (() => void) | null = null;
  /** Dipanggil tiap jurus penca berhasil; dipakai latihan. */
  onJurus: ((id: string) => void) | null = null;
  /** Latihan: tenaga Asep tidak pernah habis. */
  safe = false;
  /** Tenaga jero 0-1: terisi saat memukul dan Kelid, dipakai untuk Seruduk Domba. */
  jero = 0;
  private keys = '';
  private keyAt = 0;
  private held = 9;
  private slip = 0;
  private clock = 0;
  private combo = 0;
  private legs = 0;
  private swing: { m: Move; t: number; hit: boolean } | null = null;
  private down = 0;
  private calm = 9;
  private fuss = 0;
  private tired = 0;
  /** Jeda sampai teguran berikutnya menurunkan nama baik lagi. */
  private scold = 0;
  private sparred = false;
  private blocked = false;
  private shown = false;
  private readonly d: Deps;
  private readonly g: Game;

  constructor(d: Deps, g: Game) { this.d = d; this.g = g; d.player.dodge = () => this.selup(); }

  get active(): boolean { return this.foes.some((f) => f.state !== 'nyerah' && f.state !== 'lari'); }
  get knocked(): boolean { return this.down > 0; }

  /** Tantang orang ini. Dipakai cerita, dan saat warga membalas. */
  challenge(p: Person, hp: number, power: number, story: Foe['story'] = null): Foe {
    const old = this.foes.find((f) => f.p === p);
    if (old) { if (story) Object.assign(old, { story, hp, max: hp, power, state: 'siap' }); return old; }
    const f: Foe = { p, name: p.info.name, hp, max: hp, power, state: 'siap', t: 0, cool: 0.8 + Math.random(), move: null, landed: false, stagger: 0, side: Math.random() < 0.5 ? 1 : -1, story };
    if (p.actor.posing) p.actor.play(null);
    p.actor.hold(null);
    p.busy = 0; p.away = true; p.path = [];
    p.puppet = (dt) => this.think(f, dt);
    this.foes.push(f);
    return f;
  }

  release(f: Foe): void {
    f.p.puppet = null;
    if (f.p.actor.posing) f.p.actor.play(null);
    const i = this.foes.indexOf(f);
    if (i >= 0) this.foes.splice(i, 1);
  }
  /** Hentikan semua perkelahian tanpa hasil. */
  stop(): void { for (const f of [...this.foes]) this.release(f); this.onLose = null; }

  // --- Penca
  private knows(id: string): boolean { return this.g.silat.knows(id); }
  private cry(id: string, name: string): void { this.g.aksi.shout(name); this.onJurus?.(id); }
  /** Selup: melangkah ke samping, sebentar tidak bisa kena. */
  private selup(): boolean {
    const { player, input } = this.d; if (!this.g.jawara.bisa('tarogong') || !this.active || this.slip > -0.5 || this.down > 0) return false;
    const a = player.actor, side = input.right < -0.2 ? 1 : input.right > 0.2 ? -1 : Math.random() < 0.5 ? 1 : -1, back = input.ahead < -0.2 ? -1 : 0.25;
    player.shove((Math.cos(a.yaw) * side + Math.sin(a.yaw) * back * 0.6) * 4.6, (-Math.sin(a.yaw) * side + Math.cos(a.yaw) * back * 0.6) * 4.6);
    this.slip = 0.42; this.swing = null; if (a.posing) a.play(null, false, 0.06); this.d.sound.whoosh(); return true;
  }
  /** Jatuhkan lawan tanpa mengalahkannya. */
  private topple(f: Foe): void { f.up = f.hp > 0; const hp = f.hp; this.fell(f); f.hp = hp; f.open = 0; }
  private seruduk(): void {
    const { player, sound } = this.d, a = player.actor, p = player.position;
    if (this.jero < 1 || !this.g.jawara.bisa('leles') || this.down > 0) return;
    this.jero = 0; this.swing = null; player.lunge(1.9); a.play('lari', false, 0.05); a.rate = 1.5; sound.whoosh(); this.g.aksi.shout('SERUDUK DOMBA!'); player.rig.shake = 0.25;
    setTimeout(() => {
      if (a.posing === 'lari') a.play('guard', false, 0.1);
      sound.hit(1); sound.drop();
      for (const f of [...this.foes]) { const dx = f.p.x - p.x, dz = f.p.z - p.z, d = Math.hypot(dx, dz) || 1; if (d > 3 || f.state === 'jatuh' || f.state === 'nyerah' || (dx * Math.sin(a.yaw) + dz * Math.cos(a.yaw)) / d < 0.1) continue; this.push(f, dx / d, dz / d, 4.5); f.hp -= 34; if (f.hp <= 0) this.fell(f); else this.topple(f); }
    }, 380);
  }
  /** Dorong lawan sejauh kira-kira `m` meter. */
  private push(f: Foe, x: number, z: number, m: number): void { f.shove = { x: x * m * 2.4, z: z * m * 2.4 }; }

  // --- Pemain
  private strike(kick: boolean): void {
    const { player, crowd } = this.d, a = player.actor, p = player.position;
    if (this.swing && this.swing.t < this.swing.m.end * 0.8) return;
    if (this.tired > 0) return;
    const near = crowd.closest(p.x, p.z, 2.3);
    if (near && (near.info.child || near.info.old) && !this.foes.some((f) => f.p === near)) { this.tired = 0.9; this.spare(near); return; }
    this.keys = (this.clock - this.keyAt < 1.05 ? this.keys : '') + (kick ? 'K' : 'J'); this.keyAt = this.clock;
    // Habis Kelid, tendangan pertama membanting lawan yang goyah.
    const weak = kick && near && this.knows('timpah') ? this.foes.find((f) => f.p === near && (f.open ?? 0) > 0) : undefined, j = weak ? null : cocok(this.keys, (id) => this.knows(id));
    const base: Move = weak ? { ...KICKS[1], at: 0.3, hurt: 30, jurus: 'timpah', fall: true } : j ? { ...j.m, jurus: j.id } : kick ? KICKS[this.legs++ % 2] : JAB[this.combo++ % JAB.length];
    if (j || weak) this.keys = '';
    const quick = this.g.jawara.bisa('tarogong') ? 1.12 : 1, m: Move = { ...base, at: base.at / quick, end: base.end / quick, rate: base.rate * quick, hurt: base.hurt * (this.g.jawara.bisa('alun') ? 1.25 : 1) };
    if (near) { a.yaw += clamp(wrap(Math.atan2(near.x - p.x, near.z - p.z) - a.yaw), -1.6, 1.6); const gap = Math.hypot(near.x - p.x, near.z - p.z); if (gap > 0.95) player.lunge(Math.min(gap - 0.8, 0.5)); }
    this.swing = { m, t: 0, hit: false };
    this.calm = 0;
    a.play(m.clip, true, 0.07, m.from);
    a.rate = m.rate;
    this.d.sound.whoosh();
    if (Math.random() < 0.25) this.shout('asep', 'pukul', null);
  }

  /**
   * Anak-anak dan orang tua tidak pernah kena pukul. Asep mengurungkan niatnya, dan mereka bereaksi: anak kaget lalu lari
   * minta tolong, orang tua mundur sambil menegur, dan orang dewasa di dekatnya ikut memarahi Asep.
   */
  private spare(q: Person): void {
    const { player, crowd, hud } = this.d, a = q.actor, asep = player.actor;
    if (q.puppet) return;
    if (!asep.posing) { asep.play('talk2', false, 0.15); setTimeout(() => { if (asep.posing === 'talk2') asep.play(null, false, 0.25); }, 1300); }
    hud.toast(q.info.child ? 'Eits, Asep tidak memukul anak kecil.' : 'Eits, Asep tidak memukul orang tua.');
    if (this.scold <= 0) { this.g.life.rep(-3); this.scold = 20; }
    this.shout(q.info.model, q.info.child ? 'pukul.1' : 'pukul.0', q);
    a.hit(q.x - player.position.x, q.z - player.position.z, 0.22);
    if (q.info.child) {
      this.act(q, 6.5, (t) => {
        const dx = q.x - player.position.x, dz = q.z - player.position.z, d = Math.hypot(dx, dz) || 1;
        if (t < 0.4) { q.want.x = (dx / d) * 1.5; q.want.z = (dz / d) * 1.5; q.scare = 0.2; return Math.atan2(-dx, -dz); }
        if (t < 4 && d < 15) { q.want.x = (dx / d) * 3.7; q.want.z = (dz / d) * 3.7; q.scare = 0.3; return Math.atan2(dx, dz); }
        // Sudah jauh: menoleh, lalu menertawakan.
        const face = Math.atan2(-dx, -dz);
        if (t > 4.6 && !a.posing) { a.yaw = face; a.play('laugh', false, 0.2); }
        return face;
      });
    } else this.act(q, 4.2, (t) => {
      const dx = q.x - player.position.x, dz = q.z - player.position.z, d = Math.hypot(dx, dz) || 1, face = Math.atan2(-dx, -dz);
      if (t < 0.9 && d < 2.2) { q.want.x = (dx / d) * 0.8; q.want.z = (dz / d) * 0.8; return face; }
      if (!a.posing) { a.yaw = face; a.play('omel2', false, 0.2); }
      return face;
    });
    // Orang dewasa terdekat menegur
    const adult = crowd.people.filter((o) => o !== q && !o.info.child && !o.puppet && !o.home?.lift && Math.hypot(o.x - q.x, o.z - q.z) < 11).sort((o, r) => Math.hypot(o.x - q.x, o.z - q.z) - Math.hypot(r.x - q.x, r.z - q.z))[0];
    if (!adult) return;
    this.act(adult, 5.2, (t) => {
      const dx = player.position.x - adult.x, dz = player.position.z - adult.z, d = Math.hypot(dx, dz) || 1, face = Math.atan2(dx, dz);
      if (t < 1.4 || (d > 2.4 && t < 3)) { if (d > 2.2) { adult.want.x = (dx / d) * 1.7; adult.want.z = (dz / d) * 1.7; } return face; }
      if (!adult.actor.posing) { adult.actor.yaw = face; adult.actor.play('omel', false, 0.2); this.shout(adult.info.model, 'lerai', adult); }
      return face;
    });
  }

  /** Anak kecil meniru kuda-kuda Asep: main silat-silatan, tanpa saling menyentuh. */
  private spar(q: Person): void {
    const a = q.actor, { player, hud } = this.d;
    if (q.puppet) return;
    if (!this.sparred) { this.sparred = true; hud.toast(`${q.info.name} ngajak main silat-silatan!`, 3); }
    let left = 0.9, cheer = 0;
    this.act(q, 9, (t, dt) => {
      const face = Math.atan2(player.position.x - q.x, player.position.z - q.z);
      if (cheer > 0 || !this.d.input.block || t > 7) { // selesai: bersorak
        if (!cheer) { a.yaw = face; a.play('sorak', false, 0.15); }
        cheer += dt;
        return cheer > 1.7 ? null : face;
      }
      left -= dt;
      if (left < 0) { left = 1.3 + Math.random(); a.yaw = face; a.play(Math.random() < 0.5 ? 'punch' : 'kick', true, 0.08); this.d.sound.whoosh(); setTimeout(() => { if (a.posing === 'punch' || a.posing === 'kick') a.play('guard', false, 0.12); }, 620); } else if (!a.posing) { a.yaw = face; a.play('guard', false, 0.12); }
      return face;
    }, () => cheer > 1.7);
  }

  /** Pegang kendali seorang warga selama `long` detik, lalu kembalikan ke kesibukannya. */
  private act(q: Person, long: number, step: (t: number, dt: number) => number | null, over: () => boolean = () => false): void {
    if (q.actor.posing) q.actor.play(null, false, 0.1);
    q.actor.hold(null);
    q.busy = 0; q.flee = 0; q.path = []; q.away = true; q.greeted = 14;
    let t = 0;
    q.puppet = (dt) => {
      t += dt;
      const turn = step(t, dt);
      if (t > long || over()) { q.puppet = null; q.pause = 0; if (q.actor.posing) q.actor.play(null, false, 0.2); }
      return turn;
    };
  }

  private land(m: Move): void {
    const { player, crowd, sound } = this.d, a = player.actor, p = player.position, sx = Math.sin(a.yaw), sz = Math.cos(a.yaw);
    let best: Person | null = null, near = m.reach; const all: Person[] = [];
    for (const q of crowd.people) {
      const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz);
      if (d < near && (dx * sx + dz * sz) / (d || 1) > 0.5 && !q.info.child && !q.info.old) { best = q; near = d; }
      if (m.wide && d < m.reach && this.foes.some((f) => f.p === q)) all.push(q);
    }
    if (!best) return;
    let f = this.foes.find((q) => q.p === best);
    if (f && (f.state === 'jatuh' || f.state === 'bangun' || f.state === 'nyerah')) return;
    // Lawan cerita kadang menangkis lalu langsung membalas.
    if (f?.story && !m.jurus && !(f.open! > 0) && f.state === 'siap' && f.p.actor.posing === 'guard' && Math.random() < (f.boss ? 0.42 : 0.3)) { sound.hit(0.2); best.actor.hit(sx, sz, 0.2); f.cool = 0; f.stagger = 0; return; }
    notice(player.position.x, player.position.y + 1.2, player.position.z, 4, 2, 16); sound.hit(m.hurt / 17);
    player.rig.shake = 0.05;
    best.actor.hit(sx, sz, 0.5 + m.hurt / 34);
    if (!f) {
      // Warga biasa: sebagian melawan, sebagian lari minta tolong. Kabar jeleknya cepat menyebar.
      this.g.life.rep(-12);
      this.g.aksi.crime(32, 'Berkelahi di jalan');
      const brave = !best.info.female && Math.random() < 0.55;
      f = this.challenge(best, brave ? 55 : 30, 7);
      if (!brave) { f.state = 'lari'; f.t = 0; }
      this.shout(best.info.model, brave ? 'pukul.2' : 'pukul.1', best);
      this.panic(best);
    }
    this.jero = Math.min(this.jero + (m.jurus ? 0.16 : 0.07), 1);
    if (m.jurus) { player.rig.shake = 0.14; sound.hit(1); this.cry(m.jurus, m.jurus === 'timpah' ? 'TIMPAH!' : JURUS.find((q) => q.id === m.jurus)!.name); }
    f.hp -= m.hurt * (0.85 + Math.random() * 0.3) * (f.open! > 0 ? 1.4 : 1);
    if (m.push) for (const o of m.wide ? this.foes.filter((q) => all.includes(q.p)) : [f]) { const l = Math.hypot(o.p.x - p.x, o.p.z - p.z) || 1; this.push(o, (o.p.x - p.x) / l, (o.p.z - p.z) / l, m.push); if (o !== f) { o.hp -= m.hurt * 0.7; o.p.actor.hit(sx, sz, 0.8); if (o.hp <= 0) this.fell(o); } }
    if (f.hp <= 0) { f.up = false; this.fell(f); return; }
    if (m.fall) { this.topple(f); return; }
    f.stagger = f.t < 1.3 && f.state === 'kena' ? f.stagger + 1 : 1;
    if (f.stagger > 2) { f.stagger = 0; f.state = 'siap'; f.cool = 0; f.t = 0; return; } // tidak bisa dihajar tanpa henti
    if (f.state !== 'lari') { f.state = 'kena'; f.t = 0; if (f.p.actor.posing) f.p.actor.play('guard', false, 0.06); }
  }

  private fell(f: Foe): void {
    f.hp = 0; f.state = 'jatuh'; f.t = 0;
    const p = this.d.player.position;
    f.p.actor.yaw = Math.atan2(p.x - f.p.x, p.z - f.p.z);
    f.p.actor.play('fall', true, 0.08);
    f.p.actor.rate = 1.25;
    setTimeout(() => this.d.sound.drop(), 620);
  }

  /** Orang di sekitar menjauh, menonton, atau melerai. */
  private panic(from: Person): void {
    for (const q of this.d.crowd.people) {
      const d = Math.hypot(q.x - from.x, q.z - from.z);
      if (q === from || d > 11 || q.puppet || q.home) continue;
      if (q.info.child || Math.random() < 0.5) { q.path = []; q.pause = 0; q.scare = 1.4; q.want.x = ((q.x - from.x) / d) * 3; q.want.z = ((q.z - from.z) / d) * 3; q.flee = 3.5; } else { q.pause = 8; q.path = []; q.actor.turnTo(Math.atan2(from.x - q.x, from.z - q.z)); }
    }
  }

  private shout(who: string, key: string, p: Person | null): void {
    const { sound, player, hud } = this.d;
    if (sound.speech.has(who, key)) void sound.speech.say(who, key, (p?.actor ?? player.actor).root, (s) => { (p?.actor ?? player.actor).talking = s; });
    if (p) hud.subtitle(p.info.name, spokenOf(who, key), 2);
  }

  /** Pukulan lawan mengenai Asep. */
  private struck(f: Foe, m: Move): void {
    const { player, sound, input } = this.d, p = player.position, dx = p.x - f.p.x, dz = p.z - f.p.z, d = Math.hypot(dx, dz) || 1;
    if (this.down > 0 || d > m.reach + 0.1 || this.slip > 0) return;
    const block = input.block && Math.abs(wrap(Math.atan2(-dx, -dz) - player.actor.yaw)) < 1.2;
    if (block && this.held < KELID && this.knows('kelid')) { // Kelid: pukulannya disingkirkan
      f.state = 'kena'; f.t = -0.9; f.open = 1.6; f.cool = 1.2; f.p.actor.play('guard', false, 0.06); f.p.actor.hit(-dx / d, -dz / d, 0.9);
      this.jero = Math.min(this.jero + 0.22, 1); this.calm = 0; sound.hit(0.5); sound.kendang(true); player.rig.shake = 0.06; this.cry('kelid', 'KELID!'); return;
    }
    this.hp -= f.power * (m.hurt / 10) * (block ? 0.15 : 1) * (this.g.jawara.bisa('sukaregang') ? 0.7 : 1);
    if (this.safe) this.hp = Math.max(this.hp, 25);
    this.calm = 0;
    sound.hit(block ? 0.25 : 0.7);
    player.rig.shake = block ? 0.03 : 0.1;
    player.actor.hit(dx / d, dz / d, block ? 0.2 : 0.65);
    if (!block && Math.random() < 0.4) this.shout('asep', 'sakit', null);
    if (this.hp <= 0) this.lose();
  }

  private lose(): void {
    const { player, hud } = this.d;
    this.hp = 0;
    this.down = 1e-3;
    this.swing = null;
    player.actor.play('fall', true, 0.08);
    this.shout('asep', 'kalah', null);
    const after = this.onLose;
    setTimeout(() => {
      this.stop();
      this.hp = 60;
      if (after) { player.actor.play('getup', true, 0.15); setTimeout(() => { if (player.actor.posing === 'getup') player.actor.play(null); this.down = 0; after(); }, 2300); return; }
      this.down = 0;
      const cost = Math.min(Math.round(this.g.save.uang * 0.1 / 500) * 500, 50000);
      this.g.save.uang -= cost;
      player.actor.play(null);
      void this.g.indoor.enter('rumah', { ...this.d.spots.kos, yaw: 0 }, 0, true).then(() => hud.toast(`Warga mengantarmu pulang.${cost ? ` Biaya berobat ${rupiah(cost)}.` : ''}`, 6));
    }, 2600);
  }

  // --- Lawan
  private think(f: Foe, dt: number): number | null {
    const { player } = this.d, q = f.p, a = q.actor, p = player.position, dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz) || 1, face = Math.atan2(dx, dz);
    f.t += dt; f.open = Math.max((f.open ?? 0) - dt, 0);
    if (f.shove) { q.want.x = f.shove.x; q.want.z = f.shove.z; const k = Math.exp(-5 * dt); f.shove.x *= k; f.shove.z *= k; if (Math.hypot(f.shove.x, f.shove.z) < 0.4) f.shove = null; else if (f.state === 'siap' || f.state === 'kena') return face; }
    if (f.state === 'jatuh') {
      if (f.t > 3.1) { const m = a.rebase(); q.x += m.x; q.z += m.z; f.state = 'bangun'; f.t = 0; a.play('getup', true, 0.2); }
      return null;
    }
    if (f.state === 'bangun') {
      if (f.t < 2.15) return null;
      a.play(null);
      f.t = 0;
      if (f.up && f.hp > 0) { f.up = false; f.state = 'siap'; f.cool = 0.5; return face; }
      if (f.story) { f.state = 'nyerah'; const done = f.story; f.story = null; done(f); } else f.state = 'lari';
      return null;
    }
    if (f.state === 'nyerah') return face;
    if (f.state === 'lari') {
      if (f.t > 5 || d > 24) { this.release(f); q.pause = 0; return null; }
      q.want.x = (-dx / d) * 3.6; q.want.z = (-dz / d) * 3.6; q.scare = 0.3;
      return Math.atan2(-dx, -dz);
    }
    if (f.state === 'kena') { q.want.x = (-dx / d) * 0.5; q.want.z = (-dz / d) * 0.5; if (f.t > 0.42) { f.state = 'siap'; f.cool = Math.max(f.cool, 0.25); } return face; }
    if (f.state === 'pukul') {
      if (f.move && !f.landed && f.t > f.move.at) { f.landed = true; this.struck(f, f.move); }
      if (f.move && f.t > f.move.end) { f.state = 'siap'; f.cool = f.eager ? 0.55 + Math.random() * 0.5 : (f.boss ? 0.45 : 0.7) + Math.random() * (f.boss ? 0.8 : 1.1); if (a.posing) a.play('guard', false, 0.12); }
      return face;
    }
    if (this.down > 0 || this.d.hud.talking) return face;
    // Bergantian: hanya satu yang maju, yang lain mengitari.
    const turn = this.foes.filter((o) => o.state === 'siap' || o.state === 'pukul').sort((o, r) => o.cool - r.cool)[0] === f || this.foes.length < 2, gap = turn ? 1.08 : 2.4;
    f.cool -= dt;
    if (d > gap + 0.25) { const v = d > 5 ? 3.4 : d > 2.4 ? 2.1 : 1.2; if (a.posing) a.play(null, false, 0.08); q.want.x = (dx / d) * v; q.want.z = (dz / d) * v; } else if (!turn) {
      if (a.posing) a.play(null, false, 0.08);
      q.want.x = (dz / d) * f.side * 0.7 - (d < gap - 0.3 ? (dx / d) * 0.8 : 0); q.want.z = (-dx / d) * f.side * 0.7 - (d < gap - 0.3 ? (dz / d) * 0.8 : 0);
    } else {
      if (!a.posing) a.play('guard', false, 0.12);
      if (f.cool < 0) { f.move = Math.random() < 0.25 ? KICKS[Math.floor(Math.random() * 2)] : JAB[Math.floor(Math.random() * 3)]; f.landed = false; f.state = 'pukul'; f.t = 0; a.play(f.move.clip, true, 0.07, f.move.from); a.rate = f.move.rate; this.d.sound.whoosh(); }
    }
    return face;
  }

  update(dt: number, input: Input): void {
    const { player, hud, crowd } = this.d, a = player.actor, free = !player.vehicle && !player.passenger && !player.resting && !hud.talking && !player.jumping && !this.g.indoor.busy;
    this.tired -= dt; this.scold -= dt; this.clock += dt; this.slip -= dt; this.held = input.block ? (this.blocked ? this.held + dt : 0) : 9;
    const block = input.block && free && !player.frozen;
    if (block && !this.blocked && !this.active) { const q = crowd.closest(player.position.x, player.position.z, 2.8); if (q?.info.child) this.spar(q); }
    this.blocked = block;
    // Menangkis selalu menghadap lawan yang sedang menyerang atau yang terdekat.
    if (block && this.active && !this.swing) { const p = player.position, t = this.foes.filter((f) => f.state === 'siap' || f.state === 'pukul').sort((u, v) => Number(v.state === 'pukul') - Number(u.state === 'pukul') || Math.hypot(u.p.x - p.x, u.p.z - p.z) - Math.hypot(v.p.x - p.x, v.p.z - p.z))[0]; if (t && Math.hypot(t.p.x - p.x, t.p.z - p.z) < 4) a.yaw += wrap(Math.atan2(t.p.x - p.x, t.p.z - p.z) - a.yaw) * (1 - Math.exp(-22 * dt)); }
    const jab = input.take('pukul'), kick = input.take('tendang');
    if (this.down > 0) { this.down += dt; player.frozen = true; } else if (free && !player.frozen && (jab || kick)) this.strike(kick);
    if (this.active && this.down === 0 && free && input.take('ganti')) this.seruduk();
    const s = this.swing;
    if (s) {
      s.t += dt;
      if (!s.hit && s.t > s.m.at) { s.hit = true; this.land(s.m); }
      if (s.t > s.m.end) { this.swing = null; if (a.posing === s.m.clip) a.play(null, false, 0.12); }
    }
    this.calm += dt;
    for (const f of [...this.foes]) if (!crowd.people.includes(f.p)) this.foes.splice(this.foes.indexOf(f), 1);
    const active = this.active;
    if (this.calm > 6 && !active) this.hp = Math.min(this.hp + dt * 7, 100);
    player.fighting = active && this.down === 0 && free || (input.block && free);
    // Tangkisan dilepas dan tidak ada lawan: turunkan tangan, jangan mematung di kuda-kuda.
    if (!player.fighting && !this.swing && this.down === 0 && a.posing === 'guard') a.play(null, false, 0.15);
    // Perkelahian dengan warga dilerai setelah beberapa saat.
    const plain = this.foes.filter((f) => !f.story && f.state !== 'lari' && f.state !== 'nyerah');
    this.fuss = plain.length ? this.fuss + dt : 0;
    if (this.fuss > 13 && !this.foes.some((f) => f.story)) {
      const w = crowd.people.filter((q) => !q.puppet && !q.info.child).sort((q, r) => Math.hypot(q.x - player.position.x, q.z - player.position.z) - Math.hypot(r.x - player.position.x, r.z - player.position.z))[0];
      if (w) this.shout(w.info.model, 'lerai', w);
      for (const f of plain) this.release(f);
      hud.toast('Perkelahian dilerai warga. Nama baikmu turun.', 4);
      this.fuss = 0;
    }
    const show = active || this.hp < 99;
    if (show !== this.shown) { this.shown = show; byId('gelut').hidden = !show; }
    document.body.classList.toggle('gelut', active); document.body.classList.toggle('selup', active && this.g.jawara.bisa('tarogong')); { const t = active ? 'Selup' : 'Lompat', b = byId('b-lompat'); if (b.textContent !== t) b.textContent = t; }
    if (show) {
      byId('gelut-aku').style.width = `${this.hp}%`;
      const jero = this.g.jawara.bisa('leles'); byId('gelut-jero').hidden = !jero; (byId('gelut-jero').firstElementChild as HTMLElement).style.width = `${this.jero * 100}%`; byId('gelut-jero').classList.toggle('penuh', this.jero >= 1); byId('b-seruduk').hidden = !(jero && active && this.jero >= 1);
      const f = this.foes.filter((q) => q.state !== 'lari' && q.state !== 'nyerah').sort((q, r) => Math.hypot(q.p.x - player.position.x, q.p.z - player.position.z) - Math.hypot(r.p.x - player.position.x, r.p.z - player.position.z))[0];
      byId('gelut-lawan').hidden = !f;
      if (f) { byId('gelut-nama').textContent = f.name; byId('gelut-dia').style.width = `${(f.hp / f.max) * 100}%`; }
    }
  }
  /** Ada orang dalam jangkauan, untuk memunculkan tombol pukul di layar sentuh. */
  within(p: Vector3): boolean { return !!this.d.crowd.closest(p.x, p.z, 2.4); }
}
