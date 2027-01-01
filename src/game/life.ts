import { Tabrak } from './tabrak.ts';
import type { PerspectiveCamera } from 'three/webgpu';
import { Vector3 } from 'three/webgpu';
import type { Person } from '../city/crowd.ts';
import type { NavHub as Nav } from '../city/nav.ts';
import type { Landmarks, Spot } from '../world/landmarks.ts';
import type { Deps, Game } from './game.ts';
import { DISHES, type Dish } from './food.ts';
import { say, sunda } from '../core/voice.ts';
import { line, pick } from './lines.ts';
import { TITLES, levelOf } from './rank.ts';
import { rupiah } from './state.ts';

export interface Cart { x: number; z: number; dish: Dish }
export interface LifeDeps extends Deps { nav: Nav; landmarks: Landmarks; carts: Cart[]; workshop: { x: number; z: number; yaw: number }; stall: { x: number; z: number; yaw: number }; openStall: (level: number) => void; camera: PerspectiveCamera;
  /** Dirikan tenda dan lampu pesta di titik ini; hasilnya fungsi untuk membongkarnya. */
  party: (at: { x: number; z: number }) => () => void }

const nextRep = (l: number): number => (l + 1) ** 2 * 30;

export const PRICE = { gerobak: 250000, warung: 750000, cat: 30000, mesin: [120000, 220000, 350000] };
const RATE = [0, 55, 170], CAP = [0, 60000, 200000];
export const PAINTS: [string, number][] = [['Merah', 0x9a1d18], ['Hitam', 0x17191c], ['Putih', 0xe8e6e0], ['Biru', 0x1f4f9a], ['Hijau tosca', 0x2f9a8a], ['Kuning', 0xd9a21c]];
const ASIDE = '#ffe066', RUN = '#ff7ab8';

type Event =
  | { kind: 'dompet'; stage: 'jatuh' | 'antar'; x: number; z: number; who: Person | null; clock: number }
  | { kind: 'titip'; stage: 'minta' | 'cari' | 'antar'; who: Person; dish: Dish; clock: number }
  | { kind: 'turis'; who: Person; clock: number };
export interface Courier { kind: 'kurir'; stops: { x: number; z: number }[]; next: number; left: number; total: number }

/** Lapisan hidup di atas pekerjaan: cerita, buku jajanan, kartu pos, kejadian acak, kurir, dan usaha sendiri. */
export class Life {
  readonly d: LifeDeps;
  private readonly g: Game;
  event: Event | null = null;
  private eventAt = 45;
  private tick = 0;
  private readonly tmp = new Vector3();

  constructor(d: LifeDeps, g: Game) { this.d = d; this.g = g; }
  get s() { return this.g.save; }

  start(): void {
    if (this.s.usaha.lv) this.d.openStall(this.s.usaha.lv);
    this.tune();
  }

  refresh(): void { if (!this.g.job && !this.event) this.g.idle(); }
  headline(): [string, string] { return this.g.cerita.headline(); }

  rep(n: number): void {
    const before = levelOf(this.s.rep);
    this.s.rep = Math.max(this.s.rep + n, 0);
    const now = levelOf(this.s.rep);
    if (now > before) { this.d.sound.done(); this.d.hud.toast(`Naik tingkat: ${TITLES[now]}! Ongkos kerja +${now * 8}%`, 5); }
  }
  /** Warga yang kenal membayar lebih baik. */
  get bonus(): number { return 1 + levelOf(this.s.rep) * 0.08; }
  status(): string { const l = levelOf(this.s.rep); return `${TITLES[l]}, ${Math.round(this.s.rep)}/${l === TITLES.length - 1 ? 'maks' : nextRep(l)}`; }

  // --- Jajanan
cart(x: number, z: number): Cart | null { return this.d.carts.filter((c) => Math.hypot(c.x - x, c.z - z) < 2.7).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null; }
  taste(dish: Dish): void {
    const e = this.event;
    if (e?.kind === 'titip' && e.stage === 'cari' && e.dish.id === dish.id) this.d.hud.toast(`Untuk titipan: bilang "bungkus" ke penjual.`);
    if (this.s.jajan.includes(dish.id)) return;
    this.s.jajan.push(dish.id);
    this.rep(8);
    this.d.sound.done();
    this.d.hud.toast(`Buku jajanan ${this.s.jajan.length}/${DISHES.length}: ${dish.name}. ${dish.note}`, 6);
    this.refresh();
  }
  /** Pilihan tambahan di gerobak saat membawa titipan. */
  wrap(dish: Dish): { text: string; run: () => void } | null {
    const e = this.event;
    if (e?.kind !== 'titip' || e.stage !== 'cari' || e.dish.id !== dish.id) return null;
    return { text: `Bungkus titipan ${rupiah(dish.price)}`, run: () => { if (!this.g.pay(dish.price)) return; e.stage = 'antar'; this.mark(e.who, `Antar ke ${e.who.info.name}`); this.d.hud.mission('Titipan warga', `Antar ${dish.name} ke ${e.who.info.name}.`); } };
  }

  // --- Foto landmark
  snap(camera: PerspectiveCamera): string {
    let best: { s: Spot; score: number } | null = null;
    for (const s of this.d.landmarks.shots) {
      const d = Math.hypot(s.x - camera.position.x, s.z - camera.position.z);
      if (d > s.range) continue;
      this.tmp.set(s.x, s.y, s.z).applyMatrix4(camera.matrixWorldInverse);
      if (this.tmp.z > 0) continue;
      this.tmp.applyMatrix4(camera.projectionMatrix);
      if (Math.abs(this.tmp.x) > 0.8 || Math.abs(this.tmp.y) > 0.9) continue;
      const score = Math.hypot(this.tmp.x, this.tmp.y) + d / s.range;
      if (!best || score < best.score) best = { s, score };
    }
    if (!best) return '';
    this.g.cerita.set('jepret', this.g.cerita.count('jepret') + 1);
    const { s } = best, first = !this.s.foto.includes(s.id), h = this.d.atmosphere.hour, golden = (h > 5.4 && h < 7.2) || (h > 16.4 && h < 18.2);
    if (first) { this.s.foto.push(s.id); this.rep(12); this.g.earn(golden ? 25000 : 15000, golden ? 'foto kartu pos, cahaya emas' : 'foto kartu pos'); this.refresh(); this.g.persist(); }
    return `${s.name}. ${s.note}${first ? ` Kartu pos ${this.s.foto.length}/${this.d.landmarks.shots.length}.` : ''}`;
  }

  // --- Kurir kilat
  startCourier(): void {
    const { hud, graph, player } = this.d;
    if (this.g.job) { hud.toast('Selesaikan pekerjaan sekarang dulu.'); return; }
    this.g.ojol.rest();
    this.drop();
    const stops: { x: number; z: number }[] = [];
    let { x, z } = player.position, total = 14;
    for (let i = 0; i < 4; i++) {
      const c = graph.nodes.filter((n) => { const d = Math.hypot(n.x - x, n.z - z); return d > 80 && d < 190 && n.edges.some((e) => !e.road.foot && e.road.width >= 3.4) && !stops.some((s) => Math.hypot(s.x - n.x, s.z - n.z) < 70); });
      if (!c.length) break;
      const n = pick(c), route = graph.route(graph.nearest(x, z), graph.nearest(n.x, n.z), true);
      let far = 0;
      for (let k = 1; k < route.length; k++) far += Math.hypot(graph.nodes[route[k]].x - graph.nodes[route[k - 1]].x, graph.nodes[route[k]].z - graph.nodes[route[k - 1]].z);
      total += Math.max(far, 80) / 6.4 + 5;
      const s = this.d.roadside(n.x, n.z);
      stops.push({ x: s.x, z: s.z });
      x = n.x; z = n.z;
    }
    if (stops.length < 3) { hud.toast('Belum ada paket di sekitar sini. Coba dari jalan yang lebih besar.'); return; }
    this.g.job = { kind: 'kurir', stops, next: 0, left: total, total };
    hud.markers.set('kurir', { ...stops[0], color: RUN, label: 'Paket 1' });
    this.d.sound.done();
    if (!player.vehicle) hud.toast('Waktu berjalan! Naik motor biar sempat.', 4);
  }
  courier(j: Courier, dt: number): void {
    const { hud, player } = this.d, { x, z } = player.position, s = j.stops[j.next];
    if (!hud.talking) j.left -= dt;
    hud.timer(j.left, j.left / j.total);
    if (this.tick === 0) hud.mission(`Kurir kilat: paket ${j.next + 1}/${j.stops.length}`, player.vehicle ? 'Berhenti pelan di titik merah muda.' : 'Naik motor atau lari!');
    if (Math.hypot(s.x - x, s.z - z) < 5.5 && player.velocity < 4) {
      this.d.sound.cash();
      if (++j.next < j.stops.length) { hud.markers.set('kurir', { ...j.stops[j.next], color: RUN, label: `Paket ${j.next + 1}` }); hud.toast(`Paket ${j.next} sampai. Lanjut!`, 2); return; }
      const f = j.left / j.total, stars = f > 0.24 ? 3 : f > 0.09 ? 2 : 1;
      this.g.job = null; hud.timer(null); hud.markers.delete('kurir');
      this.s.kurir.n++; this.s.kurir.best = Math.max(this.s.kurir.best, stars);
      this.g.earn(Math.round((j.stops.length * 5000 * (0.7 + stars * 0.35) * this.bonus) / 500) * 500, `kurir kilat, ${stars} dari 3 bintang`);
      this.rep(6 * stars); this.d.sound.done(); this.g.idle(); this.g.persist();
    } else if (j.left <= 0) { this.g.job = null; hud.timer(null); hud.markers.delete('kurir'); hud.toast('Waktu habis. Paketnya diambil kurir lain.'); this.g.idle(); }
  }

  // --- Usaha sendiri
  buyStall(): void {
    const { hud } = this.d, u = this.s.usaha;
    if (u.lv >= 2) { this.collect(); return; }
    if (!this.g.pay(u.lv ? PRICE.warung : PRICE.gerobak)) return;
    u.lv++; u.kas = 0;
    this.d.openStall(u.lv);
    this.rep(25);
    hud.markers.set('usaha', { ...this.d.stall, color: '#7fd1ff', label: u.lv > 1 ? 'Warung Asep' : 'Gerobak Asep' });
    hud.toast(u.lv > 1 ? 'Warung Asep dibuka! Setoran makin besar.' : 'Gerobak Asep sudah jalan. Ambil setorannya nanti.', 5);
    this.d.sound.done(); this.refresh(); this.g.persist();
  }
  private collect(): void {
    const u = this.s.usaha, n = Math.floor(u.kas / 500) * 500;
    if (n < 500) { this.d.hud.toast('Belum ada setoran. Kembali lagi nanti.'); return; }
    u.kas -= n;
    this.g.earn(n, 'setoran usaha');
    this.rep(2);
  }

  // --- Bengkel
  /** Letak semua lapak tambal ban. */
  tires: { x: number; z: number }[] = [];
  /** Terapkan ubahan bengkel ke motor Asep. */
  tune(): void { this.g.bengkel?.pakai(this.d.motor); }

  // --- Interaksi: dipanggil Game untuk mencari tombol aksi
  target(x: number, z: number): { text: string; run: () => void } | null {
    const near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - x, p.z - z) < r, e = this.event, { hud } = this.d;
    if (e?.kind === 'dompet' && e.stage === 'jatuh' && near(e, 2)) return { text: 'Ambil dompet', run: () => hud.say('Dompet jatuh', 'Aya dompét murag! Saha nu gaduhna?', 'Ada KTP dan uang di dalamnya. Pemiliknya mungkin belum jauh.', [
      { text: 'Kembalikan ke pemiliknya', run: () => this.owner(e) },
      { text: 'Simpan uangnya Rp50.000', run: () => { this.s.uang += 50000; this.d.sound.cash(); this.rep(-40); hud.toast('Uang bertambah, tapi kabar cepat menyebar. Nama baik turun.'); this.end(); } },
    ]) };
    if (e?.kind === 'dompet' && e.stage === 'antar' && e.who && near(e.who, 2.6)) return { text: 'Kembalikan dompet', run: () => { const w = e.who!; this.end(); this.s.bantu++; this.rep(30); this.g.talk(w, w.info.name, line('dompet'), [{ text: 'Sami-sami', run: () => this.g.earn(20000, 'tanda terima kasih') }]); } };
    if (e?.kind === 'titip' && near(e.who, 2.6)) {
      if (e.stage === 'minta') return { text: `Tanya ${e.who.info.name}`, run: () => this.g.talk(e.who, e.who.info.name, [sunda('titip'), `${say('titip')} Titipannya: ${e.dish.name.toLowerCase()}.`, 'titip'], [
        { text: 'Siap, saya belikan', run: () => { e.stage = 'cari'; e.clock = 210; const c = this.nearestCart(e.dish.id, x, z); hud.markers.delete('warga'); if (c) hud.markers.set('titipan', { x: c.x, z: c.z, color: ASIDE, label: e.dish.name }); hud.mission('Titipan warga', `Beli ${e.dish.name} dan bungkus untuk ${e.who.info.name}.`); } },
        { text: 'Punten, lagi buru-buru', run: () => this.end() },
      ]) };
      if (e.stage === 'antar') return { text: `Serahkan ${e.dish.name}`, run: () => { const w = e.who, pay = e.dish.price + 14000; this.end(); this.s.bantu++; this.rep(18); this.g.talk(w, w.info.name, line('titip.ok'), [{ text: 'Sami-sami', run: () => this.g.earn(pay, 'ganti titipan + tip') }]); } };
    }
    if (e?.kind === 'turis' && near(e.who, 2.6)) return { text: `Bantu ${e.who.info.name}`, run: () => this.quiz(e.who) };
    if (this.s.usaha.lv && near(this.d.stall, 3)) return { text: `Ambil setoran ${rupiah(Math.floor(this.s.usaha.kas / 500) * 500)}`, run: () => this.collect() };
    // Tambal ban di mana pun bisa meluruskan bodi, supaya tidak harus balik ke Kadungora.
    const m = this.d.motor, fix = m.dents.length || m.damage > 0.02 ? this.tires.find((q) => near(q, 3)) : undefined;
    if (fix && Math.hypot(m.x - x, m.z - z) < 14) return { text: Tabrak.label(m), run: () => { if (this.g.pay(Tabrak.price(m))) { m.repair(); this.d.sound.hit(0.5); this.d.sound.done(); hud.toast('Tok! Tok! Tok! Bodinya mulus lagi. "Titip salam ka Mang Ujang!"', 5); } } };
    return null;
  }
  nearestCart(id: string, x: number, z: number): { x: number; z: number } | null {
    if (id === 'dodol') return this.d.spots.dodol;
    return this.d.carts.filter((c) => c.dish.id === id).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null;
  }

  private quiz(w: Person): void {
    const { places } = this.d.map, p = this.d.player.position, far = places.filter((q) => Math.hypot(q.x - p.x, q.z - p.z) > 60), t = pick(far.length ? far : places), dx = t.x - p.x, dz = t.z - p.z;
    const names = ['utara', 'timur', 'selatan', 'barat'], right = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0, wrong = [0, 1, 2, 3].filter((i) => i !== right).sort(() => Math.random() - 0.5).slice(0, 2);
    this.end();
    const reply = (key: string) => void this.d.sound.speech.say(w.info.model, key, w.actor.root, (s) => { w.actor.talking = s; });
    this.g.talk(w, w.info.name, [sunda('turis'), `${say('turis')} Saya cari ${t.name}, ke arah mana ya?`, 'turis'], [right, ...wrong].sort((a, b) => a - b).map((i) => ({ text: `Ke ${names[i]}`, run: () => {
      if (i === right) { this.s.bantu++; this.rep(14); this.g.earn(10000, 'tip wisatawan'); this.d.hud.toast(`Betul! "${say('turis.ya')}"`); reply('turis.ya'); } else { this.rep(-4); reply('turis.salah'); this.d.hud.toast(`Wah, salah arah. ${t.name} ada di ${names[right]}. Cek peta dulu, ya.`, 5); }
    } })));
  }

  // --- Kejadian acak
  private mark(w: Person, label: string): void { this.d.hud.markers.delete('titipan'); this.d.hud.markers.set('warga', { x: w.x, z: w.z, color: ASIDE, label }); }
  private owner(e: Extract<Event, { kind: 'dompet' }>): void {
    const p = this.d.player.position, w = this.d.crowd.people.filter((q) => q.mode === 'walk' && !q.info.child && Math.hypot(q.x - p.x, q.z - p.z) > 16).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    if (!w) { this.d.hud.toast('Pemiliknya sudah tidak kelihatan. Dompet dititipkan ke pos.'); this.rep(10); this.s.bantu++; this.end(); return; }
    e.stage = 'antar'; e.who = w; e.clock = 90;
    this.d.hud.markers.delete('dompet');
    this.mark(w, `Pemilik: ${w.info.name}`);
    this.d.hud.mission('Dompet jatuh', `Kejar ${w.info.name} sebelum terlalu jauh.`);
  }
  private spawn(): void {
    const { crowd, hud, nav, player } = this.d, p = player.position, r = Math.random();
    const folk = crowd.people.filter((q) => q.mode === 'walk' && !q.info.child && !q.refuge && Math.hypot(q.x - p.x, q.z - p.z) < 32);
    if (r < 0.36) {
      for (let i = 0; i < 8; i++) {
        const a = Math.random() * 6.28, at = nav.open(p.x + Math.sin(a) * 16, p.z + Math.cos(a) * 16, true, 8);
        if (!at || nav.isRoad(at.x, at.z)) continue;
        this.event = { kind: 'dompet', stage: 'jatuh', x: at.x, z: at.z, who: null, clock: 70 };
        hud.markers.set('dompet', { x: at.x, z: at.z, color: ASIDE, label: 'Ada yang jatuh' });
        return;
      }
    } else if (folk.length) {
      const w = pick(folk);
      w.pause = 999; w.path = [];
      this.event = r < 0.7 ? { kind: 'titip', stage: 'minta', who: w, dish: pick(DISHES), clock: 60 } : { kind: 'turis', who: w, clock: 60 };
      this.mark(w, r < 0.7 ? `${w.info.name} butuh bantuan` : 'Wisatawan bingung');
      hud.toast(r < 0.7 ? 'Ada warga yang minta tolong di dekatmu.' : 'Ada wisatawan yang kelihatan bingung.');
    } else this.eventAt = 15;
  }
  /** Batalkan kejadian tanpa hukuman. */
  drop(): void { if (this.event) this.end(); }
  private end(): void {
    const e = this.event, { hud } = this.d;
    this.event = null;
    this.eventAt = 75 + Math.random() * 70;
    for (const k of ['dompet', 'warga', 'titipan']) hud.markers.delete(k);
    const w = e && 'who' in e ? e.who : null;
    if (w) w.pause = 1.5;
    if (!this.g.job) this.g.idle();
  }

  update(dt: number): void {
    this.tick = (this.tick + 1) % 15;
    const u = this.s.usaha, h = this.d.atmosphere.hour;
    if (u.lv && h > 6 && h < 22) u.kas = Math.min(u.kas + RATE[u.lv] * dt * this.bonus, CAP[u.lv]);
    const e = this.event, p = this.d.player.position;
    if (this.g.indoor.room) return;
    if (!e) { if (!this.g.job && !this.d.player.vehicle && !this.d.player.passenger && !this.d.hud.talking && this.s.cerita.m > 2 && !this.g.cerita.playing && !this.g.fight.active) { this.eventAt -= dt; if (this.eventAt < 0) { this.eventAt = 20; this.spawn(); } } return; }
    if (!this.d.hud.talking) e.clock -= dt;
    const w = 'who' in e ? e.who : null;
    if (w) {
      const m = this.d.hud.markers.get('warga');
      if (m) { m.x = w.x; m.z = w.z; }
      if (e.kind !== 'dompet') { w.pause = Math.max(w.pause, 5); w.actor.turnTo(Math.atan2(p.x - w.x, p.z - w.z)); if (e.kind !== 'titip' || e.stage === 'minta') { if (!w.actor.posing && Math.hypot(w.x - p.x, w.z - p.z) < 14 && Math.random() < dt * 0.25) { w.actor.play('wave', true); setTimeout(() => { if (w.actor.posing === 'wave') w.actor.play(null); }, 2300); } } }
      if (!this.d.crowd.people.includes(w)) { this.d.hud.toast('Orangnya sudah pergi.'); this.end(); return; }
    }
    if (e.clock <= 0) { if ((e.kind === 'titip' && e.stage !== 'minta') || (e.kind === 'dompet' && e.stage === 'antar')) this.d.hud.toast('Terlambat, orangnya sudah pergi.'); this.end(); }
  }
}
