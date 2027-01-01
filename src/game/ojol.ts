import type { Actor } from '../actor/actor.ts';
import { ADULTS, PEOPLE } from '../city/crowd.ts';
import { spokenOf, textOf } from '../core/voice.ts';
import { byId } from '../ui/hud.ts';
import { sitOnMotor } from '../vehicle/rider.ts';
import type { Deps, Game } from './game.ts';
import type { Dish } from './food.ts';
import { DODGE, pick } from './lines.ts';
import { rupiah } from './state.ts';

type Kind = 'orang' | 'makan' | 'paket';
export interface Order { kind: Kind; title: string; from: { x: number; z: number; name: string }; to: { x: number; z: number; name: string }; pay: number; far: number; dish?: Dish; left: number }
export interface Run { kind: 'ojek'; o: Order; stage: 'jemput' | 'tunggu' | 'antar'; who: Actor; info: number; riding: boolean; clock: number; limit: number; mood: number; chat: number; wait: number; said: number }
const WORK = '#8fe08a', LEVEL = ['Anyar', 'Rajin', 'Andelan', 'Kasohor', 'Juragan Aspal'];
export const levelOf = (n: number): number => Math.min(Math.floor(Math.sqrt(n / 3)), LEVEL.length - 1);

/** Kerja ojol: pesanan penumpang, makanan, dan paket masuk ke HP, dinilai dengan bintang. */
export class Ojol {
  on = false;
  offer: Order | null = null;
  private at = 3;
  private readonly d: Deps;
  private readonly g: Game;

  constructor(d: Deps, g: Game) {
    this.d = d; this.g = g;
    byId('order-ya').textContent = d.input.touch ? 'Terima' : 'Terima (Y)';
    byId('order-ya').addEventListener('click', () => this.accept());
    byId('order-tidak').addEventListener('click', () => this.reject('Pesanan dilewati.'));
  }
  private get s() { return this.g.save.ojol; }
  get stars(): string { return this.s.nilai.length ? (this.s.nilai.reduce((a, b) => a + b, 0) / this.s.nilai.length).toFixed(1).replace('.', ',') : 'baru'; }
  get level(): string { return LEVEL[levelOf(this.s.n)]; }

  toggle(): void {
    const { hud } = this.d;
    if (this.g.job?.kind === 'ojek') { this.g.cancel('Pesanan dibatalkan. Bintangmu turun.'); this.rate(2); this.on = false; return; }
    if (this.g.job) { hud.toast('Selesaikan pekerjaan sekarang dulu.'); return; }
    if (this.g.save.cerita.m < 3 && !this.g.save.cerita.f.motor) { hud.toast('Motormu masih di bengkel. Lanjutkan ceritanya dulu.'); return; }
    this.on = !this.on;
    this.at = 2.5;
    if (!this.on) this.show(null);
    hud.toast(this.on ? 'Kamu online. Naik motor dan tunggu pesanan masuk.' : 'Kamu offline.');
  }

  /** Berhenti menunggu pesanan karena memulai kegiatan lain. */
  rest(): void { this.on = false; this.show(null); }

  private spot(cx: number, cz: number, a: number, b: number): { x: number; z: number } | null {
    const c = [...this.d.graph.within(cx, cz, b)].map((i) => this.d.graph.nodes[i]).filter((n) => Math.hypot(n.x - cx, n.z - cz) > a && n.edges.some((e) => !e.road.foot && e.road.width >= 4));
    if (!c.length) return null;
    const n = pick(c); return this.d.roadside(n.x, n.z);
  }
  private name(x: number, z: number): string { return this.d.hud.streetAt(x, z) || this.d.map.places.map((p) => ({ p, d: Math.hypot(p.x - x, p.z - z) })).sort((a, b) => a.d - b.d)[0].p.name; }

  private compose(): Order | null {
    const { player, graph } = this.d, p = player.position, r = Math.random(), first = this.g.save.cerita.m === 3, kind: Kind = first || r < 0.5 ? 'orang' : r < 0.82 ? 'makan' : 'paket';
    let from: { x: number; z: number; name: string } | null = null, dish: Dish | undefined;
    if (kind === 'makan') {
      const c = this.g.life.d.carts.map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).filter((q) => q.d < 420).sort((a, b) => a.d - b.d).slice(0, 7);
      if (c.length) { const { q } = pick(c); dish = q.dish; const s = this.d.roadside(q.x, q.z); from = { x: s.x, z: s.z, name: `Penjual ${q.dish.name}` }; }
    }
    if (!from) { const q = this.spot(p.x, p.z, 45, 200); if (q) from = { ...q, name: kind === 'paket' ? `Toko di ${this.name(q.x, q.z)}` : this.name(q.x, q.z) }; }
    if (!from) return null;
    const long = !first && Math.random() < 0.16, to = this.spot(from.x, from.z, long ? 1500 : 190, long ? 4200 : 620) ?? this.spot(from.x, from.z, 120, 620);
    if (!to) return null;
    const route = graph.route(graph.nearest(from.x, from.z), graph.nearest(to.x, to.z), true);
    let far = 0;
    for (let i = 1; i < route.length; i++) far += Math.hypot(graph.nodes[route[i]].x - graph.nodes[route[i - 1]].x, graph.nodes[route[i]].z - graph.nodes[route[i - 1]].z);
    if (far < 90) return null;
    const pay = Math.round(((kind === 'orang' ? 5000 : 6000) + far * (far > 1500 ? 4.5 : 7)) * this.g.life.bonus * (1 + levelOf(this.s.n) * 0.06) / 500) * 500;
    return { kind: kind === 'makan' && !dish ? 'paket' : kind, title: kind === 'makan' && dish ? `Antar ${dish.name}` : kind === 'paket' || kind === 'makan' ? 'Antar paket' : 'Antar penumpang', from, to: { ...to, name: this.name(to.x, to.z) }, pay, far, dish, left: 14 };
  }

  private show(o: Order | null): void {
    this.offer = o;
    byId('order').hidden = !o;
    if (!o) return;
    byId('order-judul').textContent = o.title; byId('order-isi').textContent = `${o.from.name} ke ${o.to.name}, ${(o.far / 1000).toFixed(1).replace('.', ',')} km`; byId('order-bayar').textContent = rupiah(o.pay);
  }
  reject(why = ''): void { if (!this.offer) return; this.show(null); this.at = 5 + Math.random() * 5; if (why) this.d.hud.toast(why, 2); }

  accept(): void {
    const o = this.offer;
    if (!o || this.g.job) return;
    this.show(null);
    const info = pick(ADULTS), who = this.d.crowd.actor(info), stand = o.kind === 'orang' ? o.from : o.to, s = this.d.roadside(stand.x, stand.z);
    who.root.position.set(s.x, this.d.terrain.height(s.x, s.z), s.z); who.yaw = s.yaw;
    if (o.kind === 'orang') who.play('wave'); else who.play('text');
    this.d.scene.add(who.root);
    this.g.job = { kind: 'ojek', o, stage: 'jemput', who, info, riding: false, clock: 0, limit: o.far / 6 + (o.far > 1500 ? 60 : 45), mood: 5, chat: 7, wait: 0, said: Math.floor(Math.random() * 3) };
    this.d.hud.markers.set('ojek', { x: o.from.x, z: o.from.z, color: WORK, label: o.kind === 'orang' ? `Jemput ${PEOPLE[info].name}` : o.from.name });
    this.brief(this.g.job);
    this.d.sound.done(); this.g.reroute();
    void this.d.sound.speech.say('asep', 'order');
  }
  private brief(j: Run): void {
    const { hud } = this.d, o = j.o, name = PEOPLE[j.info].name;
    if (j.stage === 'jemput') hud.mission(o.title, o.kind === 'orang' ? `Jemput ${name} di ${o.from.name}.` : `Ambil ${o.dish ? o.dish.name.toLowerCase() : 'paket'} di ${o.from.name}.`, 2, 0, `Ongkos ${rupiah(o.pay)}`);
    else hud.mission(o.title, o.kind === 'orang' ? `Antar ${name} ke ${o.to.name}. Jangan menabrak.` : `Antar ke ${name} di ${o.to.name}${o.dish ? ' selagi hangat' : ''}.`, 2, 1, `Ongkos ${rupiah(o.pay)}`);
  }

  private line(j: Run, key: string): number {
    const m = PEOPLE[j.info].model, text = spokenOf(m, key);
    if (!text) return 0;
    void this.d.sound.speech.say(m, key, j.who.root, (s) => { j.who.talking = s; });
    this.d.hud.subtitle(PEOPLE[j.info].name, text, 1.8 + text.length * 0.06, textOf(m, key));
    return 1;
  }

  /** Tombol aksi di titik ambil dan antar barang. */
  target(x: number, z: number): { text: string; run: () => void } | null {
    const j = this.g.job;
    if (j?.kind !== 'ojek' || j.o.kind === 'orang' || this.d.player.vehicle) return null;
    if (j.stage === 'jemput' && Math.hypot(j.o.from.x - x, j.o.from.z - z) < 3.6) return { text: j.o.dish ? `Ambil pesanan ${j.o.dish.name}` : 'Ambil paket', run: () => this.collect(j) };
    if (j.stage === 'antar' && Math.hypot(j.who.root.position.x - x, j.who.root.position.z - z) < 3) return { text: `Serahkan ke ${PEOPLE[j.info].name}`, run: () => this.deliver(j) };
    return null;
  }
  private collect(j: Run): void {
    const { player, crowd, hud } = this.d, seller = crowd.closest(j.o.from.x, j.o.from.z, 5);
    if (seller && textOf(seller.info.model, 'siap.pesan')) { this.g.voice(seller, 'siap.pesan'); hud.bubble(seller.actor.bones.Head, spokenOf(seller.info.model, 'siap.pesan'), 3, textOf(seller.info.model, 'siap.pesan')); }
    player.frozen = true; j.stage = 'tunggu';
    if (seller && !seller.actor.posing) { seller.actor.play('work'); setTimeout(() => { if (seller.actor.posing === 'work') seller.actor.play(null); }, 3000); }
    setTimeout(() => {
      player.frozen = false; j.stage = 'antar'; j.clock = 0;
      player.carrying = j.o.dish ? 2 : 3;
      hud.markers.set('ojek', { x: j.who.root.position.x, z: j.who.root.position.z, color: WORK, label: PEOPLE[j.info].name });
      this.brief(j); this.d.sound.click(); this.g.reroute();
    }, seller ? 3100 : 900);
  }
  private deliver(j: Run): void {
    const late = j.clock > j.limit;
    this.d.player.carrying = 0;
    j.who.play('talk'); j.who.hold('kresek', j.o.dish ? 1 : 2);
    this.line(j, late ? 'nampi.tiis' : 'nampi') || this.line(j, 'terima');
    this.finish(j, late ? 3 : j.clock < j.limit * 0.6 ? 5 : 4.5);
  }

  private rate(n: number): void { this.s.nilai.push(n); if (this.s.nilai.length > 20) this.s.nilai.shift(); }
  private finish(j: Run, stars: number): void {
    const { hud } = this.d, n = Math.max(1, Math.min(5, Math.round(stars))), tip = n === 5 ? Math.round((1000 + j.o.pay * 0.08) / 500) * 500 : 0, before = levelOf(this.s.n);
    this.g.job = null;
    this.rate(n); this.s.n++; this.s.hari = this.s.tanggal === this.g.save.hari ? this.s.hari + 1 : 1; this.s.tanggal = this.g.save.hari;
    this.g.save.misi.ojek++; this.g.harian.mark('ojol');
    this.g.life.rep(n > 3 ? 8 : 2);
    hud.markers.delete('ojek'); hud.timer(null);
    this.g.earn(j.o.pay + tip, `${j.o.title.toLowerCase()}, bintang ${n}${tip ? `, tip ${rupiah(tip)}` : ''}`);
    if (this.s.hari === 5) setTimeout(() => this.g.earn(15000, 'bonus lima pesanan hari ini'), 1800);
    if (levelOf(this.s.n) > before) setTimeout(() => { hud.reward(`Ojol ${this.level}`, ['Ongkos naik 6%']); this.d.sound.music.sting('sukses'); }, 2600);
    const who = j.who;
    setTimeout(() => { who.dispose(); }, 7000);
    this.leaving = { who, left: 6.8 };
    this.at = 7 + Math.random() * 5;
    this.g.idle();
  }
  private leaving: { who: Actor; left: number } | null = null;
  drop(j: Run): void { j.who.dispose(); this.d.hud.markers.delete('ojek'); this.d.hud.timer(null); this.d.player.carrying = 0; }

  update(dt: number): void {
    const { player, hud, input } = this.d, p = player.position, v = player.vehicle, j = this.g.job;
    if (this.leaving) { this.leaving.left -= dt; if (this.leaving.left > 0) { this.leaving.who.root.visible = true; this.leaving.who.update(dt); } else this.leaving = null; }
    if (this.offer) { this.offer.left -= dt; byId('order-sisa').style.width = `${(this.offer.left / 14) * 100}%`; if (input.take('terima')) this.accept(); else if (this.offer.left <= 0) this.reject('Pesanan diambil pengemudi lain.'); }
    if (this.on && !j && !this.offer && !this.g.cerita.playing && (v?.kind === 'motor' || this.g.save.cerita.m !== 3) && !this.g.indoor.room && !hud.talking && !player.passenger) { this.at -= dt; if (this.at < 0) { this.at = 9; const o = this.compose(); if (o) { this.show(o); this.d.sound.ping(); } } }
    if (j?.kind !== 'ojek') return;
    j.clock += dt;
    const w = j.who.root.position, near = Math.hypot(w.x - p.x, w.z - p.z);
    if (!j.riding) { j.who.root.visible = near < 90; if (near < 90) { j.who.lookAt = near < 8 ? player.actor.bones.Head.getWorldPosition(p.clone()) : null; j.who.setLod(near < 10 ? 0 : 1); j.who.update(dt, near > 30); } }
    if (j.stage === 'antar') { const left = j.limit - j.clock; if (left < 40) hud.timer(Math.max(left, 0), left / 40); else hud.timer(null); }
    if (j.o.kind !== 'orang') return;
    if (j.stage === 'jemput' && v?.kind === 'motor' && Math.abs(v.speed) < 0.8 && near < 5) {
      j.stage = 'antar'; j.riding = true; j.clock = 0; j.who.lookAt = null; j.who.root.visible = true;
      j.who.play('sit', false, 0.14);
      hud.markers.set('ojek', { x: j.o.to.x, z: j.o.to.z, color: WORK, label: `Turunkan di ${j.o.to.name}` });
      this.brief(j); this.g.reroute();
      this.line(j, 'ojek.naik');
    } else if (j.stage === 'antar') {
      if (!v) { hud.prompt('Penumpangmu menunggu di motor'); return; }
      if (v.bump > 3) { j.mood -= 1; const o = pick(DODGE); this.line(j, textOf(PEOPLE[j.info].model, 'numpang.4') ? 'numpang.4' : o[2]!); }
      if (v.surgeNow < -8.5) j.mood -= dt * 1.2;
      j.chat -= dt;
      // Penumpang mengajak ngobrol di jalan.
      if (j.chat < 0 && !this.d.sound.speech.speaking) { j.chat = 13; const keys = ['numpang.0', 'numpang.1', 'numpang.2', 'hidup.persib', 'hidup.bandung', 'hidup.hajat', 'hidup.mogok', 'hidup.online', 'hidup.tani', 'crita.iwan', 'di.tiis'].filter((k) => textOf(PEOPLE[j.info].model, k)); if (keys.length) this.line(j, keys[(j.said += 2) % keys.length]); }
      if (Math.abs(v.speed) < 0.8 && Math.hypot(j.o.to.x - p.x, j.o.to.z - p.z) < 5.5) {
        j.riding = false; j.who.rig = null;
        const s = this.d.roadside(p.x, p.z);
        j.who.root.position.set(s.x, this.d.terrain.height(s.x, s.z), s.z); j.who.yaw = s.yaw; j.who.play('wave');
        this.line(j, j.mood > 4 && textOf(PEOPLE[j.info].model, 'numpang.3') ? 'numpang.3' : 'ojek.turun');
        this.finish(j, j.mood - (j.clock > j.limit ? 1 : 0) - (this.g.save.segar < 0.15 ? 1 : 0));
      }
    }
  }
  /** Penumpang di jok belakang; dipanggil setelah motor bergerak. */
  carry(dt: number): void { const j = this.g.job, v = this.d.player.vehicle ?? this.d.motor; if (j?.kind === 'ojek' && j.riding) sitOnMotor(j.who, v, dt, true, true); }
}
