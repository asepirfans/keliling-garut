import { Vector3 } from 'three/webgpu';
import type { Scene, WebGPURenderer } from 'three/webgpu';
import type { MapData } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';
import type { Input } from '../core/input.ts';
import type { Sound } from '../core/audio.ts';
import { PEOPLE, type Crowd, type Person, type Post } from '../city/crowd.ts';
import { LAPAK } from '../city/models.ts';
import type { Sentra } from '../world/singgah.ts';
import type { RoadGraph } from '../city/roads.ts';
import type { Traffic } from '../city/traffic.ts';
import type { Player } from '../player/player.ts';
import type { Hud } from '../ui/hud.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import type { Atmosphere } from '../world/atmosphere.ts';
import { INTIP, tampil, type Navigator, type Rute } from '../city/arah.ts';
import { byId } from '../ui/hud.ts';
import type { Indoor } from './indoor.ts';
import type { DelmanRide } from './ride.ts';
import type { Animal, Satwa } from '../world/satwa.ts';
import { change } from './outfit.ts';
import type { Aksi } from './aksi.ts';
import type { Kriya } from './kriya.ts';
import type { Kantuk } from './kantuk.ts';
import type { Tabrak } from './tabrak.ts';
import type { Buku } from './buku.ts';
import type { Actor } from '../actor/actor.ts';
import type { Sinema } from './sinema.ts';
import type { Jadwal } from './jadwal.ts';
import type { Usil } from './usil.ts';
import type { Jawara } from './jawara.ts';
import type { Silat } from './silat.ts';
import type { Kejadian } from './kejadian.ts';
import type { Perjalanan } from './perjalanan.ts';
import type { Tebas } from './tebas.ts';
import type { Fight } from './fight.ts';
import type { Cerita } from './cerita.ts';
import { reply, type Bubble } from './otak.ts';
import type { Borrow } from './borrow.ts';
import { lounging, type Seats } from './seats.ts';
import type { Apotek } from './obat.ts';
import type { Bengkel } from './bengkel.ts';
import type { Courier, Life } from './life.ts';
import { direction, line as spoken, pick, type Line } from './lines.ts';
import type { Angkot, Shift } from './angkot.ts';
import type { Domba } from './domba.ts';
import { Kipas, Sendok, Ulur } from '../actor/laku.ts';
import { Harian } from './harian.ts';
import { Kegiatan, type Script } from './kegiatan.ts';
import { Obrolan } from './obrolan.ts';
import { Ojol, type Run } from './ojol.ts';
import { spokenOf, textOf } from '../core/voice.ts';
import { DISHES, dishAt, type Dish } from './food.ts';
import { rupiah, store, type Save } from './state.ts';

/** Kalimat khusus Teh Euis. */
const own = (key: string): Line => [spokenOf('euis', key), textOf('euis', key), key];

const ORDER = '#ffb63d', HOME = '#7fd1ff';
interface Stop { person: number; name: string; x: number; z: number; near: string; known: boolean; done: boolean }
type Job =
  | { kind: 'dodol'; stops: Stop[]; clock: number }
  | Run
  | Shift
  | Courier;

/** Titik tetap di dunia: rumah, penjual dodol, pangkalan. Letaknya dicari dari data jalan, bukan ditulis tangan. */
export interface Spots { kos: { x: number; z: number; /** Arah pintu rumah menghadap. */ yaw?: number }; dodol: { x: number; z: number; yaw: number }; stops: { x: number; z: number; name: string }[] }

export class Game {
  readonly save: Save;
  job: Job | null = null;
  readonly ojol: Ojol;
  readonly obrolan: Obrolan;
  readonly laku: Kegiatan;
  readonly harian: Harian;
  /** Dipasang setelah Game dibuat. */
  life!: Life;
  bengkel!: Bengkel;
  apotek!: Apotek;
  /** Setelan pemain: darah saat domba bertarung. */
  berdarah = true;
  indoor!: Indoor;
  arah!: Navigator;
  ride!: DelmanRide;
  fight!: Fight;
  aksi!: Aksi;
  satwa: Satwa | null = null;
  cerita!: Cerita;
  kriya!: Kriya;
  kantuk!: Kantuk;
  tabrak!: Tabrak;
  tebas!: Tebas;
  buku!: Buku;
  silat!: Silat;
  sinema!: Sinema;
  jadwal!: Jadwal;
  usil!: Usil;
  jawara!: Jawara;
  jalan!: Perjalanan;
  kejadian!: Kejadian;
  seats!: Seats;
  angkot!: Angkot;
  domba!: Domba;
  /** Simpan bingkai sekarang ke Galeri. */
  onSelfie: ((title: string) => void) | null = null;
  /** Muat dunia di sekitar pemain seketika, setelah dipindahkan jauh. */
  settle: () => void = () => undefined;
  /** Motor orang yang sedang dipinjam: letak asal dan jenis kendaraannya. */
  borrow!: Borrow;
  private readonly d: Deps;
  private saveAt = 10;
  private hintAt = 0;
  private warned = 0;
  private routeAt = 0;
  /** Setelan garis rute, dan sisa detik sesudah tombol Rute ditekan. */
  rute: Rute = 'otomatis';
  private peek = 0;
  /** 0-1: seberapa tampak garis rutenya. */
  tuntun = 0;

  constructor(d: Deps, save: Save) { this.d = d; this.save = save; this.ojol = new Ojol(d, this); this.obrolan = new Obrolan(d, this); this.laku = new Kegiatan(d, this); this.harian = new Harian(this); }
  /** Sedang siap menerima pesanan ojol. */
  get ojekOn(): boolean { return this.ojol.on; }
  toggleOjek(): void { this.ojol.toggle(); }
  startAngkot(): void { this.angkot.start(); }
  carry(dt: number): void { this.ojol.carry(dt); }

  /** Menit permainan per detik nyata: satu hari kira-kira 24 menit. */
  static readonly CLOCK = 1 / 60;

  start(): void {
    const { hud, spots } = this.d;
    hud.markers.set('kos', { ...spots.kos, color: HOME, label: 'Rumah Asep' });
    if (this.cerita.dodol) hud.markers.set('dodol', { ...spots.dodol, color: ORDER, label: 'Dodol Teh Euis' });
    this.life.start(); this.aksi.start();
    this.cerita.start();
  }

  idle(): void {
    if (this.cerita.dodol) this.d.hud.markers.set('dodol', { ...this.d.spots.dodol, color: ORDER, label: 'Dodol Teh Euis' });
    this.cerita.refresh();
  }

  /** Riwayat uang untuk aplikasi Dompet, terbaru di depan. */
  readonly log: { n: number; why: string }[] = [];
  get d2(): Deps { return this.d; }
  earn(n: number, why: string): void {
    this.save.uang += n;
    this.log.unshift({ n, why }); this.log.length = Math.min(this.log.length, 40);
    if (!/^(jadwal|tantangan|usil|halaman|Buku)/.test(why)) this.jadwal?.catat('uang', n);
    this.d.sound.cash();
    this.d.hud.toast(`+${rupiah(n)}  ${why}`);
  }

  pay(n: number): boolean {
    if (this.save.uang < n) { this.d.hud.toast('Uangmu kurang.'); return false; }
    this.save.uang -= n;
    this.log.unshift({ n: -n, why: 'Belanja' }); this.log.length = Math.min(this.log.length, 40);
    this.d.sound.cash();
    return true;
  }

  /** Lawan bicara di kotak dialog sekarang. */
  speaker: Actor | null = null;
  talk(p: Person | null, name: string, line: Line, choices: { text: string; run: () => void }[] = []): void {
    if (p) {
      p.busy = 60;
      p.actor.talking = 1.2 + line[0].length * 0.05;
      this.voice(p, line[2]);
      const { x, z } = this.d.player.position;
      p.home ??= null;
      const yaw = Math.atan2(x - p.x, z - p.z);
      if (p.role !== 'penjual' && !p.home?.lift) p.actor.turnTo(yaw);
      if (!p.home?.lift && !p.actor.posing) p.actor.play(pick(['talk', 'talk2', 'talk3'] as const));
    }
    this.speaker = p?.actor ?? null;
    this.d.hud.say(name, line[0], line[1], choices, () => {
      this.speaker = null;
      if (!p) return;
      p.busy = 1.2;
      if (p.actor.posing?.startsWith('talk')) p.actor.play(p.home?.pose ?? null);
    });
  }

  /** Ucapkan klip orang ini; tanpa rekaman, gumam pendek saja. */
  voice(p: Person, key?: string): void {
    const { sound } = this.d;
    if (key && sound.speech.has(p.info.model, key)) void sound.speech.say(p.info.model, key, p.actor.root, (s) => { p.actor.talking = s; });
    else sound.voice(p.info.female, 4);
  }

  // --- Interaksi tombol aksi
  private target(): { text: string; run: () => void } | null {
    const { player, crowd, spots } = this.d, { x, z } = player.position, j = this.job;
    if (this.indoor.room || this.indoor.busy) return this.indoor.target(x, z);
    if (player.passenger || this.fight.active || player.cine || (this.cerita.playing && !this.job)) return null;
    if (player.resting) return { text: 'Berdiri', run: () => player.rise() };
    if (player.vehicle) {
      if (j?.kind === 'angkot' && player.vehicle.kind === 'angkot') return null;
      return null;
    }
    const order = this.ojol.target(x, z) ?? this.aksi.offer(x, z);
    if (order) return order;
    const story = this.cerita.target(x, z);
    if (story) return story;
    const craft = this.kriya.target(x, z);
    if (craft) return craft;
    const near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - x, p.z - z) < r;
    if (near(spots.dodol, 3) && !this.cerita.repot && (this.cerita.s.m > 0 || this.cerita.over)) return { text: j?.kind === 'dodol' ? 'Tanya Teh Euis' : 'Bicara dengan Teh Euis', run: () => this.dodolStand() };
    if (j?.kind === 'dodol') {
      const s = j.stops.find((q) => !q.done && near(q, 3));
      if (s) return { text: `Serahkan dodol ke ${s.name}`, run: () => this.deliver(s) };
    }
    const cat = this.satwa?.cat(x, z);
    if (cat) return { text: 'Elus kucing', run: () => this.petCat(cat) };
    const master = this.usil.target() ?? this.silat.target(x, z) ?? this.jawara.target(x, z); if (master) return master;
    const extra = this.bengkel.target(x, z) ?? this.apotek.target(x, z) ?? this.life.target(x, z) ?? this.indoor.target(x, z) ?? this.ride.target(x, z);
    if (extra) return extra;
    const cart = this.life.cart(x, z);
    if (cart) return { text: `Beli ${cart.dish.name}`, run: () => this.buy(crowd.people.find((q) => q.role === 'penjual' && Math.hypot(q.x - cart.x, q.z - cart.z) < 2.2) ?? null, cart.dish) };
    const p = crowd.closest(x, z, 2.4);
    if (p && !p.puppet && !this.cerita.musuh(p)) return { text: `Sapa ${p.info.name}`, run: () => this.meet(p) };
    const door = this.indoor.door(x, z);
    if (door) return door;
    const seat = this.seats.near(x, z, player.actor.yaw, crowd);
    return seat ? { text: 'Duduk', run: () => this.sit(seat) } : this.ride.roadside(x, z);
  }

  /** Jongkok sebentar mengelus kucing; hati jadi ringan. */
  private petCat(c: Animal): void {
    const { player, hud } = this.d, a = player.actor;
    this.satwa!.pet(c, player.position.x, player.position.z);
    a.yaw = Math.atan2(c.x - player.position.x, c.z - player.position.z); a.play('work', false, 0.25); a.express('happy', 5);
    setTimeout(() => { if (a.posing === 'work') a.play(null, false, 0.3); }, 2600);
    change(this.save, { energi: 0.04 });
    hud.toast(['Kucingnya mendengkur.', 'Kucingnya manja. Hati jadi adem.', 'Kucingnya merem keenakan.'][Math.floor(Math.random() * 3)], 3);
  }
  /** Duduk santai: energi pulih pelan. */
  sit(s: { x: number; z: number; y: number; yaw: number; low?: boolean }): void {
    this.d.player.rest({ ...s, clip: s.low ? 'sit_low' : lounging() });
    if (Math.random() < 0.5) this.indoor.speak('duduk');
  }

  private buy(p: Person | null, dish: Dish): void {
    const bag = this.life.wrap(dish);
    this.talk(p, p?.info.name ?? `Penjual ${dish.name}`, [(p && spokenOf(p.info.model, `dagang.${dish.id}`)) || dish.sunda, `${p && textOf(p.info.model, `dagang.${dish.id}`) ? `${textOf(p.info.model, `dagang.${dish.id}`)} ` : `${dish.name}. `}${dish.note}`, `dagang.${dish.id}`], [
      ...(bag ? [bag] : []), ...(this.buku.owned ? [{ text: `Petasan isi 5 ${rupiah(5000)}`, run: () => { if (this.pay(5000)) { this.cerita.set('petasan', this.usil.petasan + 5); this.d.hud.toast('Lima petasan masuk saku. Emak jangan sampai tahu.', 3); } } }] : []), ...(this.kantuk.ill ? [{ text: `Jamu tolak angin ${rupiah(6000)}`, run: () => { if (!this.pay(6000)) return; this.laku.run(this.laku.sip('teh'), () => { this.kantuk.medicine(); this.d.hud.toast(this.kantuk.ill ? 'Pahit! Badan mulai hangat. Satu gelas lagi, atau tidur di rumah.' : 'Pahit, tapi badan langsung enteng.', 4); }); } }] : []), { text: `${dish.name} ${rupiah(dish.price)}`, run: () => this.eat(dish.price, dish.food, dish.drink, dish.id, p, () => this.life.taste(dish)) },
      { text: `Teh manis ${rupiah(4000)}`, run: () => this.eat(4000, 0.02, 0.55, 'teh', p) }, { text: 'Tidak jadi', run: () => undefined },
    ]);
  }

  private meet(p: Person): void { this.jadwal.catat('nongkrong'); this.obrolan.open(p); }
  /** Pertanyaan arah untuk penerima dodol yang belum diketahui letaknya. */
  asking(p: Person): { text: string; run: () => void }[] {
    const ask = this.job?.kind === 'dodol' ? this.job.stops.filter((s) => !s.done && !s.known) : [];
    return ask.map((s) => ({ text: `Punten, di mana ${s.name}?`, run: () => {
      s.known = true;
      this.marks();
      this.talk(p, p.info.name, direction(s.x - p.x, s.z - p.z, s.name, s.near));
    } }));
  }

  /** Obrolan bebas: pemain mengetik, warga menjawab. */
  ask(p: Person, past: Bubble[]): void {
    p.busy = 60;
    this.d.hud.ask(p.info.name, past[past.length - 1]?.text ?? 'Mangga, badé naros naon?', (text) => {
      const next: Bubble[] = [...past, { me: true, text }];
      this.d.hud.say(p.info.name, '…', '');
      void reply(this, p.info.model, past, text, 'langsung').then((r) => { if (!this.d.hud.talking) { p.busy = 1; return; } p.actor.talking = 1 + r.length * 0.05; if (!p.actor.posing) p.actor.play(pick(['talk', 'talk2', 'talk3'] as const)); this.d.sound.voice(p.info.female, 5); this.ask(p, [...next, { me: false, text: r }]); });
    }, () => { p.busy = 1.2; if (p.actor.posing?.startsWith('talk')) p.actor.play(p.home?.pose ?? null); });
  }

  /** Jajan: bayar, penjual menyiapkan, lalu benar-benar dimakan atau diminum. */
  private eat(price: number, food: number, drink: number, what: string, seller: Person | null = null, done?: () => void): void {
    if (!this.pay(price)) return;
    this.jadwal.catat('nongkrong');
    const { player } = this.d, k = this.laku, self = this;
    k.run((function* (): Script {
      if (seller) {
        player.actor.yaw = Math.atan2(seller.x - player.position.x, seller.z - player.position.z);
        seller.busy = 30; seller.serving = true;
        k.shot([-0.6, 0.78, -1.35], [0, 0.36, 1.2], 50);
        k.hands(new Ulur('uang')); yield 1.5; k.hands(null);
        if (what !== 'teh' && what !== 'dorokdok' && what !== 'dodol') { const l = what === 'sate' ? new Kipas() : new Sendok(); if (seller.actor.posing) seller.actor.play(null); seller.actor.do(l); self.d.sound.sizzle(what === 'sate' ? 2.2 : 0.6); yield 2.4; l.ending = true; yield 0.3; seller.actor.do(null); }
        seller.busy = 0.5;
      }
      if (what === 'teh') yield* k.sip('teh'); else yield* k.snack(what);
    })(), () => {
      this.save.lapar = Math.min(1, this.save.lapar + food);
      this.save.haus = Math.min(1, this.save.haus + drink);
      if (seller) { seller.actor.do(null); seller.serving = false; seller.busy = 0.5; }
      if (what !== 'teh') this.harian.mark('jajan');
      this.d.hud.toast(food > 0.1 ? 'Kenyang. Raos pisan!' : 'Seger!');
      done?.();
    });
  }

  // --- Misi dodol
  dodolStand(): void {
    const { hud, crowd, spots } = this.d;
    const p = crowd.closest(spots.dodol.x, spots.dodol.z, 3.5);
    const j = this.job;
    if (j?.kind === 'dodol') { this.talk(p, 'Teh Euis', own('misi.tanya')); return; }
    if (j) { this.talk(p, 'Teh Euis', own('misi.sibuk')); return; }
    if (!this.cerita.dodol) {
      this.talk(p, 'Teh Euis', own('misi.jajan'), [
        { text: `Beli dodol ${rupiah(10000)}`, run: () => this.eat(10000, 0.3, 0, 'dodol', p, () => this.life.taste(DISHES[7])) }, { text: 'Nanti saja, Teh', run: () => undefined },
      ]);
      return;
    }
    // Di tengah cerita Teh Euis baru saja mengaduk bersama Asep: jangan menyapa seperti baru bertemu.
    const kisah = this.cerita.mission?.title === 'Ngaduk Dodol' && this.cerita.s.s === 2;
    this.talk(p, 'Teh Euis', kisah ? own('m2.antar') : this.save.misi.dodol || this.cerita.s.m > 0 || this.cerita.over ? own('misi.1') : own('misi.0'), [
      { text: 'Siap, Teh!', run: () => {
        this.job = { kind: 'dodol', stops: this.recipients(), clock: 0 };
        hud.markers.delete('dodol');
        this.marks();
        this.d.sound.done();
        if (p) this.voice(p, 'misi.siap');
      } },
      ...(kisah ? [] : [{ text: `Beli dodol ${rupiah(10000)}`, run: () => this.eat(10000, 0.3, 0, 'dodol', p, () => this.life.taste(DISHES[7])) }, ...(this.life.wrap(DISHES[7]) ? [this.life.wrap(DISHES[7])!] : [])]),
      { text: 'Sebentar, Teh', run: () => undefined },
    ]);
  }

  private recipients(): Stop[] {
    const { map } = this.d;
    const at = (id: string) => map.places.find((p) => p.id === id);
    const list: [number, string][] = [[2, 'masjid'], [0, 'stasiun'], [4, 'pendopo']];
    return list.flatMap(([person, id]) => {
      const p = at(id);
      if (!p) return [];
      const s = this.d.roadside(p.x, p.z);
      return [{ person, name: PEOPLE[person].name, x: s.x, z: s.z, near: p.name, known: person === 2 && (this.cerita.s.m > 1 || this.cerita.over), done: false }]; // Pa Haji sudah ditemui di masjid
    });
  }

  /** Penerima yang belum diketahui tidak ditandai: arahnya harus ditanyakan ke warga. */
  private marks(): void {
    const { hud } = this.d, j = this.job;
    if (j?.kind !== 'dodol') return;
    j.stops.forEach((s, i) => {
      if (s.known && !s.done) hud.markers.set(`antar${i}`, { x: s.x, z: s.z, color: ORDER, label: s.name }); else hud.markers.delete(`antar${i}`);
    });
    const left = j.stops.filter((s) => !s.done), unknown = left.filter((s) => !s.known);
    hud.mission(`Antar dodol (${j.stops.length - left.length}/${j.stops.length})`, unknown.length ? `Tanya warga: di mana ${unknown.map((s) => s.name).join(', ')}?` : `Antar ke ${left.map((s) => s.name).join(', ')}.`);
  }

  private deliver(s: Stop): void {
    const j = this.job;
    if (j?.kind !== 'dodol') return;
    s.done = true;
    const p = this.d.crowd.closest(s.x, s.z, 3);
    this.talk(p, s.name, spoken('terima'), [{ text: 'Sami-sami', run: () => {
      this.earn(12000, 'ongkos antar');
      this.marks();
      if (j.stops.every((q) => q.done)) {
        const fast = j.clock < 420;
        this.job = null;
        this.save.misi.dodol++; this.harian.mark('dodol');
        this.life.rep(15);
        this.earn(fast ? 40000 : 25000, fast ? 'bonus antar cepat' : 'upah Teh Euis');
        this.d.sound.done();
        this.idle();
        this.persist();
      }
    } }]);
  }

  cancel(text: string): void {
    const j = this.job, { hud } = this.d;
    if (!j) return;
    if (j.kind === 'ojek') this.ojol.drop(j);
    if (j.kind === 'angkot') { this.angkot.finish(); return; }
    if (j.kind === 'kurir') { hud.markers.delete('kurir'); hud.timer(null); }
    if (j.kind === 'dodol') j.stops.forEach((_, i) => hud.markers.delete(`antar${i}`));
    this.job = null;
    hud.toast(text);
    this.idle();
  }

  persist(): void {
    if (this.cerita?.film.on) return; // letak dan jam sedang dipinjam film pembuka
    const { atmosphere } = this.d, { x, z } = this.at;
    if (!this.save.mulai || this.aksi.main) { store(this.save); return; } // main cepat: tingkat dan rekor disimpan, tempat dan jam ceritanya tidak berubah
    Object.assign(this.save, { jam: atmosphere.hour, x: Math.round(x), z: Math.round(z) });
    store(this.save);
  }

  /** Letak di kota; saat di dalam bangunan, letak pintunya. */
  get at(): { x: number; z: number } { return this.indoor.back ?? this.d.player.position; }

  // --- Tiap frame
  update(dt: number, input: Input): void {
    const { player, hud, crowd, map, sound } = this.d, s = this.save, { x, z } = this.at, inside = !!this.indoor.room;
    // Film pembuka: waktu, rasa lapar, dan kantuk berhenti dulu.
    if (this.cerita.film.on) { player.frozen = true; for (const k of ['aksi', 'kendaraan', 'klakson', 'pukul', 'tendang', 'duduk', 'jalan', 'buku', 'usil', 'rute'] as const) input.take(k); return; }
    this.laku.update(dt);
    this.tebas.update(dt, input);
    this.fight.update(dt, input);
    if (player.resting && !inside) s.energi = Math.min(s.energi + dt / 260, 1);
    player.lawan = hud.talking && this.speaker ? this.speaker.bones.Head.getWorldPosition(player.lawan ?? new Vector3()) : null;
    player.frozen = hud.talking || !!player.cine || (this.cerita.playing && player.frozen) || this.indoor.busy || this.fight.knocked || this.laku.on || this.aksi.locked || this.tabrak.lying;
    const before = this.d.atmosphere.hour;
    if (before < this.lastHour - 12) s.hari++;
    this.lastHour = before;
    const drain = dt / 60;
    s.lapar = Math.max(s.lapar - drain * 0.030, 0);
    s.haus = Math.max(s.haus - drain * 0.042, 0);
    s.energi = Math.min(Math.max(s.energi - drain * (player.velocity > 3 && !player.vehicle ? 0.10 : 0.012) - (s.lapar === 0 || s.haus === 0 ? drain * 0.12 : 0), 0), 1);
    s.segar = Math.max(s.segar - drain * (player.velocity > 3 && !player.vehicle ? 0.09 : 0.032), 0);
    player.energy = s.energi;
    this.warned -= dt;
    const low = s.lapar < 0.2 ? 'Perutmu lapar. Cari warung atau gerobak.' : s.haus < 0.2 ? 'Kamu haus. Beli teh manis di warung.' : s.energi < 0.12 ? 'Kamu lelah. Tidur dulu di rumah.' : '';
    if (low && this.warned < 0) { this.warned = 60; hud.toast(low, 5); }

    // Naik/turun kendaraan
    let prompt = '';
    if (!hud.talking && !this.laku.on && !this.tabrak.lying) {
      if (player.passenger) {
        prompt = input.touch ? 'Langsung sampai' : 'E: langsung sampai, F: turun';
        if (input.take('aksi')) this.ride.skip(); else if (input.take('kendaraan')) this.ride.stop();
      } else if (player.vehicle) {
        const race = Math.abs(player.vehicle.speed) < 4 ? this.kejadian.offer(x, z) ?? this.aksi.offer(x, z) : null;
        if (race) { prompt = input.touch ? race.text : `E: ${race.text}`; if (input.take('aksi')) race.run(); }
        else         if (input.take('kendaraan') || (input.take('aksi') && Math.abs(player.vehicle.speed) < 1.5)) {
          if (Math.abs(player.vehicle.speed) < 3) { const was = player.vehicle; player.leave(); this.borrow.back(was); } else hud.toast('Berhenti dulu.');
        } else if (Math.abs(player.vehicle.speed) < 1 && !this.aksi.busy) prompt = input.touch ? 'Turun' : 'E: turun';
        if (input.take('klakson')) { sound.klakson(player.vehicle?.klakson ?? 0, player.vehicle?.kind === 'motor'); this.kejadian.honk(); }
      } else {
        if (input.take('duduk')) { if (player.resting) player.rise(); else { const q = inside ? this.indoor.seat(x, z) : this.seats.near(x, z, player.actor.yaw, crowd); if (q) this.sit(q); else hud.toast('Tidak ada tempat duduk di dekatmu.', 2); } }
        const v = inside || this.indoor.busy || player.resting ? undefined : this.d.fleet.filter((q) => q.distance(x, z) < 1.4).sort((a, b) => a.distance(x, z) - b.distance(x, z))[0];
        const t = this.target();
        if (t) { prompt = input.touch ? t.text : `E: ${t.text}`; if (input.take('aksi')) t.run(); }
        if (v) {
          if (!t) prompt = input.touch ? `Naik ${v.spec.label}` : `F: naik ${v.spec.label}`;
          if (input.take('kendaraan') || (!t && input.take('aksi'))) {
            if (this.job?.kind === 'ojek' && v.kind !== 'motor') hud.toast('Ojol harus pakai motor.'); else { player.enter(v); sound.click(); }
          }
        } else if (!inside && !this.indoor.busy && !player.resting) {
          const q = this.borrow.near(x, z);
          if (q) { if (!t) prompt = input.touch ? 'Pinjam motor' : 'F: pinjam motor ini'; if (input.take('kendaraan')) this.borrow.take(q); }
        }
      }
    }
    input.take('aksi'); input.take('kendaraan'); input.take('klakson');
    if (!this.laku.on || hud.talking) hud.prompt(hud.talking ? '' : [prompt, player.vehicle ? '' : this.usil.hint].filter(Boolean).join('   '));

    const j = this.job;
    if (j?.kind === 'dodol') j.clock += dt;
    else if (j?.kind === 'angkot') this.angkot.update(j, dt);
    else if (j?.kind === 'kurir') this.life.courier(j, dt);


    this.aksi.update(dt, input, inside);
    this.ojol.update(dt);
    this.angkot.fade(dt);
    if (!inside) { this.domba.update(dt); if (!this.laku.on) this.obrolan.update(dt); this.kriya.update(dt); this.cerita.malam.update(dt); }
    this.life.update(dt); this.kantuk.update(dt); this.tabrak.update(dt); this.kejadian.update(dt); this.silat.update(dt); this.jawara.update(dt); this.jadwal.update(dt); this.usil.update(dt, input); this.jalan.offer(); if (input.take('jalan')) this.jalan.go();
    this.cerita.update(dt);
    player.carrying = this.job?.kind === 'dodol' ? 1 : inside && this.indoor.id === 'rumah' ? 0 : player.carrying === 1 ? 0 : player.carrying;
    // Tanda di peta hilang setelah sampai
    const mark = hud.markers.get('tanda');
    if (mark && Math.hypot(mark.x - x, mark.z - z) < (player.vehicle ? 9 : 5)) { hud.markers.delete('tanda'); hud.toast(`Sampai: ${mark.label}`); this.routeAt = 0; }
    // Sapaan spontan saat berpapasan
    this.hintAt -= dt;
    if (!player.vehicle && !inside && !hud.talking && !this.laku.on && this.hintAt < 0) {
      const p = crowd.closest(x, z, 2.6);
      if (p && p.greeted < 0 && p.role !== 'penjual' && !p.puppet && !this.fight.active) {
        p.greeted = 45;
        this.hintAt = 7;
        this.obrolan.pass(p);
        if (p.mode === 'walk' && Math.random() < 0.6) { p.busy = 2.2; p.actor.play('wave', true); setTimeout(() => { if (p.actor.posing === 'wave') p.actor.play(null); }, 2300); }
      }
    }
    if (this.save.hari !== this.farDay && map.places.some((q) => q.id.includes('kadungora') && Math.hypot(q.x - x, q.z - z) < 500)) { this.farDay = this.save.hari; this.harian.mark('jauh'); }
    for (const q of map.places) if (!s.tempat.includes(q.id) && Math.hypot(q.x - x, q.z - z) < q.radius) {
      s.tempat.push(q.id);

      hud.toast(`Tempat baru di buku catatan: ${q.name}`, 4.5);
      sound.done();
    }
    // Garis penunjuk arah di peta mini
    const v = player.vehicle ?? player.passenger, me = { x, z, yaw: v ? v.yaw : inside ? 0 : player.camYaw, speed: v ? v.speed : player.velocity }, goal = this.goal();
    this.arah.update(dt, me, inside ? null : goal, !!v);
    this.lead(dt, !!goal && !inside, !!v);
    this.routeAt -= dt;
    if (this.routeAt < 0) {
      this.routeAt = 0.1;
      hud.route = this.arah.ahead();
      hud.guide(this.tuntun < 0.5 || player.passenger || player.cine || hud.talking ? null : this.arah.advice(me), goal?.key ?? '', this.arah.trip ? this.arah.trip.length - this.arah.at : null, this.arah.next());
    }
    this.saveAt -= dt;
    if (this.saveAt < 0) { this.saveAt = 12; this.persist(); }
  }
  /** Jalan kaki cukup ikon di peta kecil dan penanda tujuan; garis rute muncul saat berkendara atau diminta. */
  private lead(dt: number, goal: boolean, driving: boolean): void {
    const { hud, input, player } = this.d, was = this.tuntun > 0.5;
    this.peek = goal ? Math.max(this.peek - dt, 0) : 0;
    if (input.take('rute') && !player.passenger && !player.cine && !hud.talking) {
      if (!goal) hud.toast(input.touch ? 'Belum ada tujuan. Tandai dulu di Peta.' : 'Belum ada tujuan. Tandai dulu di peta (M).', 2.5);
      else if (this.peek) this.peek = 0; else if (!tampil(this.rute, driving, 0)) this.peek = INTIP;
    }
    const on = tampil(this.rute, driving, this.peek);
    this.tuntun = Math.min(Math.max(this.tuntun + (on ? dt : -dt) * 3, 0), 1); hud.showRoute = this.tuntun > 0.5;
    if (was !== hud.showRoute) this.routeAt = 0;
    const b = byId('b-rute'), t = this.peek ? 'Tutup rute' : 'Lihat rute', hide = !goal || !!player.passenger || (on && !this.peek);
    if (b.hidden !== hide) b.hidden = hide; if (b.dataset.t !== t) { b.dataset.t = t; b.textContent = input.touch ? t : `${t} (N)`; }
    // Sekali saja: beri tahu cara memunculkannya.
    if (!hide && !this.cerita.flag('rute.kenal') && this.buku.owned && !hud.talking && !player.cine) { this.cerita.set('rute.kenal', 1); hud.toast(input.touch ? 'Ikuti tanda di peta kecil. Bingung? Tekan Lihat rute.' : 'Ikuti tanda di peta kecil. Bingung? Tekan N.', 5); }
  }
  /** Tujuan yang sedang dituntun: tanda pemain lebih dulu, lalu penanda pekerjaan terdekat. */
  goal(): { x: number; z: number; color: string; key: string } | null {
    const { hud } = this.d, { x, z } = this.at, busy = !!this.job, order = ['garis', 'copet', 'tanda', 'delman', 'ojek', 'halte', 'angkot', 'kurir', 'antar', 'titipan', ...(this.life.event?.kind === 'dompet' ? ['dompet', 'warga'] : []), ...(busy ? [] : ['cerita']), 'warga', 'dompet'];
    for (const o of order) {
      if (hud.only && !hud.only.test(o)) continue;
      const all = [...hud.markers].filter(([k, m]) => !m.area && (k === o || (o === 'antar' && k.startsWith(o))));
      if (!all.length) continue;
      // Beberapa tujuan setara: pegang yang sudah dipilih, jangan loncat-loncat.
      const [key, m] = all.find(([k]) => k === this.chosen) ?? all.sort(([, a], [, b]) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0];
      this.chosen = key;
      return { x: m.x, z: m.z, color: m.color, key };
    }
    return null;
  }
  private chosen = '';
  reroute(): void { this.routeAt = 0; this.arah.clear(); }
  lastHour = 0;
  private farDay = 0;
}

export interface Deps {
  player: Player; crowd: Crowd; traffic: Traffic; graph: RoadGraph; hud: Hud; sound: Sound; atmosphere: Atmosphere; map: MapData; terrain: Terrain; scene: Scene; input: Input;
  spots: Spots; fleet: Vehicle[]; motor: Vehicle; angkot: Vehicle; renderer: WebGPURenderer;
  /** Titik kosong di tepi jalan terdekat, menghadap jalan. */
  roadside: (x: number, z: number) => { x: number; z: number; yaw: number };
}

/** Orang-orang yang selalu ada di tempatnya. */
export function makePosts(map: MapData, spots: Spots, recipients: { person: number; x: number; z: number; yaw: number }[], shut: (x: number, z: number) => boolean, stalls: { x: number; z: number; yaw: number }[], sentra: Sentra): Post[] {
  const posts: Post[] = [];
  let id = 1;
  const add = (p: Omit<Post, 'id'>) => posts.push({ ...p, id: id++ });
  add({ x: spots.dodol.x, z: spots.dodol.z, yaw: spots.dodol.yaw, pose: null, role: 'euis', model: 5 });
  for (const r of recipients) add({ x: r.x, z: r.z, yaw: r.yaw, pose: null, role: 'penerima', model: r.person });
  const each = (k: keyof MapData['decor'], fn: (x: number, z: number, rot: number, i: number) => void) => { const d = map.decor[k]; for (let i = 0; i < d.length; i += 3) fn(d[i], d[i + 1], d[i + 2], i / 3); };
  const off = (x: number, z: number, rot: number, side: number, front: number) => ({ x: x + Math.cos(rot) * side + Math.sin(rot) * front, z: z - Math.sin(rot) * side + Math.cos(rot) * front });
  const carts = map.decor.gerobak.length / 3;
  // Penjaga tempat cerita: Mang Odang di kandang domba, Pa Pardi di lapak jaket.
  { const k = sentra.kandang, j = sentra.jaket; add({ ...off(k.x, k.z, k.yaw, -1.2, 1.5), yaw: k.yaw, pose: null, role: 'peternak', model: 29 }); add({ ...off(j.x, j.z, j.yaw, 0.3, -0.12), yaw: j.yaw, pose: null, role: 'pengrajin', model: 15 }); }
  each('tenda', (x, z, r, i) => {
    add({ ...off(x, z, r, 0.4, -0.3), yaw: r, pose: null, role: 'penjual', model: [6, 0, 5, 1][i % 4], task: dishAt(carts + i).id === 'sate' ? 'sate' : 'kuah' });
    add({ ...off(x, z, r, -0.35, 1.45), yaw: r + Math.PI, pose: 'sit', role: 'pelanggan', lift: 0.03, task: dishAt(carts + i).id === 'liwet' ? 'liwet' : 'mangkuk' });
    if (i % 2) add({ ...off(x, z, r, 0.65, 1.45), yaw: r + Math.PI, pose: 'sit', role: 'pelanggan', lift: 0.03, task: 'teh' });
  });
  each('gerobak', (x, z, r, i) => add({ ...off(x, z, r, 0.1, -0.75), yaw: r, pose: null, role: 'penjual', model: [1, 0, 9][i % 3], task: dishAt(i).id === 'sate' ? 'sate' : 'kuah' }));
  // Penjaga lapak: penjual bensin, tukang tambal ban, tukang cukur, dan warkop dengan pelanggannya.
  if (map.decor.lapak) each('lapak', (x, z, r, i) => {
    const f = LAPAK[i];
    if (f === 0) add({ ...off(x, z, r, -0.2, -0.75), yaw: r, pose: i % 2 ? 'text' : null, role: 'lapak', model: [5, 10, 6][i % 3] });
    else if (f === 1) add({ ...off(x, z, r, -0.1, -0.15), yaw: r + 0.4, pose: null, role: 'lapak', model: [1, 29, 23][i % 3], task: 'montir' });
    // Lapak Kang Jajang di cerita: kursinya kosong, menunggu pelanggan pemain.
    else if (f === 2 && x === sentra.cukur.x && z === sentra.cukur.z) add({ ...off(x, z, r, -0.75, 0.75), yaw: r + 0.4, pose: null, role: 'cukur', model: 9 });
    else if (f === 2) { add({ ...off(x, z, r, -0.75, 0.75), yaw: r + 2.3, pose: 'work', role: 'lapak', model: [10, 9, 23][i % 3] }); add({ ...off(x, z, r, -0.26, 0.4), yaw: r + 0.98, pose: 'sit', role: 'duduk', lift: 0, model: [13, 29, 15][i % 3] }); }
    else { add({ ...off(x, z, r, 0.1, 0.05), yaw: r, pose: null, role: 'lapak', model: [27, 18, 10][i % 3], task: 'kuah' }); add({ ...off(x, z, r, -0.53, 1.57), yaw: r + Math.PI, pose: 'sit', role: 'duduk', lift: 0.02, task: 'kopi' }); if (i % 2) add({ ...off(x, z, r, 0.63, 1.57), yaw: r + Math.PI, pose: 'sit', role: 'duduk', lift: 0.02, task: 'camilan' }); }
  });
  each('ngobrol', (x, z, r, i) => {
    add({ ...off(x, z, r, 0.5, 0), yaw: r - Math.PI / 2, pose: i % 2 ? 'talk' : 'talk3', role: 'ngobrol' });
    add({ ...off(x, z, r, -0.5, 0), yaw: r + Math.PI / 2, pose: i % 3 ? 'listen' : 'laugh', role: 'ngobrol' });
  });
  stalls.forEach((s, i) => { add({ x: s.x - Math.sin(s.yaw) * 0.75, z: s.z - Math.cos(s.yaw) * 0.75, yaw: s.yaw, pose: i % 3 ? null : 'talk', role: 'pedagang', model: [6, 18, 0, 5, 9, 15][i % 6] }); if (i % 2 === 0) add({ x: s.x + Math.sin(s.yaw) * 1.5 + Math.cos(s.yaw) * 0.4, z: s.z + Math.cos(s.yaw) * 1.5 - Math.sin(s.yaw) * 0.4, yaw: s.yaw + Math.PI, pose: i % 4 ? 'listen' : 'look', role: 'ramai', leisure: true }); });
  each('sapu', (x, z, r) => add({ x, z, yaw: r, pose: null, role: 'sapu', model: 9, task: 'sapu' }));
  each('bangku', (x, z, r, i) => { if (i % 3 === 0) add({ ...off(x, z, r, 0.3, 0.02), yaw: r, pose: (['sit', 'sit3', 'sit4', 'sit6', 'text'] as const)[i % 4], role: 'duduk', lift: 0.04, task: ([undefined, 'kopi', 'camilan'] as const)[i % 5] }); });
  // Anak-anak main bola di alun-alun dan lapangan.
  for (const [cx, cz] of [[62, 14], ...map.places.filter((p) => ['tanjung', 'lapkadungora', 'tarogong', 'leles'].includes(p.id)).map((p) => [p.x, p.z])]) {
    for (let i = 0; i < 60; i++) {
      const a = i * 2.4, d = 6 + i * 0.6, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d, ring = [0, 1, 2, 3].map((k) => ({ x: x + Math.sin(k * 1.571 + a) * 3, z: z + Math.cos(k * 1.571 + a) * 3, k }));
      if (shut(x, z) || ring.some((q) => shut(q.x, q.z) || posts.some((p) => Math.hypot(p.x - q.x, p.z - q.z) < 2))) continue;
      for (const q of ring) add({ x: q.x, z: q.z, yaw: Math.atan2(x - q.x, z - q.z), pose: null, role: 'bola', model: [3, 22, 11, 8][q.k] });
      break;
    }
  }
  // Keramaian: kelompok mengobrol, orang menelepon, berfoto, dan anak-anak bersorak di tempat-tempat ramai.
  let r = 7;
  const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, taken: { x: number; z: number }[] = [];
  const free = (x: number, z: number, gap: number) => !shut(x, z) && posts.every((p) => Math.hypot(p.x - x, p.z - z) > 1.6) && taken.every((p) => Math.hypot(p.x - x, p.z - z) > gap);
  for (const [cx, cz, reach, many] of [[62, 14, 20, 13], [66, 14, 44, 24], ...map.places.filter((p) => ['stasiun', 'babancong', 'pendopo', 'masjid', 'tarogong', 'leles'].includes(p.id)).map((p) => [p.x, p.z, 38, 8]), ...map.places.filter((p) => ['pasarleles', 'kadungora', 'leuweungtiis', 'tanjung', 'lapkadungora', 'terminal', 'ciawitali', 'kerkop', 'asia', 'plaza', 'citimall', 'sman1', 'uniga'].includes(p.id)).map((p) => [p.x, p.z, 46, 12]), ...spots.stops.slice(0, 3).map((s) => [s.x, s.z, 30, 6])] as number[][]) {
    for (let i = 0, tries = 0; i < many && tries < 400; tries++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * reach, x = cx + Math.sin(a) * d, z = cz + Math.cos(a) * d;
      if (!free(x, z, 3.8)) continue;
      const kind = i % 5, n = kind === 0 ? 3 : kind === 3 ? 4 : kind === 1 ? 1 : 2, turn = rnd() * 6.283, w = n > 2 ? 0.72 : 0.5, ring = Array.from({ length: n }, (_, k) => { const t = turn + (k / n) * 6.283; return { x: x + (n > 1 ? Math.sin(t) * w : 0), z: z + (n > 1 ? Math.cos(t) * w : 0), t }; });
      if (ring.some((q) => shut(q.x, q.z))) continue;
      taken.push({ x, z });
      ring.forEach((q, k) => add({ x: q.x, z: q.z, yaw: n > 1 ? q.t + Math.PI : turn, pose: kind === 1 ? (['telepon', 'text', 'look'] as const)[i % 3] : kind === 3 ? (['tepuk', 'laugh', 'sorak', 'listen'] as const)[k] : (['talk', 'listen', 'laugh', 'talk3', 'talk2', 'omel'] as const)[(i + k * (kind === 2 ? 3 : 1)) % 5], role: 'ramai', leisure: true }));
      i++;
    }
  }
  return posts;
}
