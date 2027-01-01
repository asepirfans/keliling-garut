import { DoubleSide, Light, Mesh, MeshStandardNodeMaterial, PlaneGeometry, type Object3D } from 'three/webgpu';
import { abs, color, fract, mix, smoothstep, uv } from 'three/tsl';
import { Actor, loadModel } from '../actor/actor.ts';
import { PEOPLE } from '../city/crowd.ts';
import type { Physics } from '../core/physics.ts';
import type { Rest } from '../player/player.ts';
import { DOORS, cityMaterial, type Door } from '../world/buildings.ts';
import type { CityTextures } from '../world/citytex.ts';
import { ROOM, RoomBuild } from '../world/room.ts';
import type { Song } from '../core/music.ts';
import { Aduk, Basuh, Gigit, Gitar, Ketik, Makan, Potong, Remote, Sedekap, Ulur } from '../actor/laku.ts';
import { CHANNELS } from '../world/acara.ts';
import type { Deps, Game } from './game.ts';
import { di, type Script } from './kegiatan.ts';
import { DISHES } from './food.ts';
import { OUTFITS, change, slumber } from './outfit.ts';
import { NAMES, PARENT, ROOMS, SIZE, type Acts, type RoomId, type Shelf } from './rooms.ts';
import { rupiah } from './state.ts';
import { damp, wrap } from '../core/spring.ts';

/** Isi rak swalayan: nama, harga, dan jumlah porsi bahan masak yang didapat. */
interface Good { name: string; price: number; food: number; tag?: 'beras' | 'minyak' }
const SHELVES: Record<Shelf, Good[]> = {
  pokok: [{ name: 'Beras 5 kg', price: 72000, food: 6, tag: 'beras' }, { name: 'Minyak goreng 2 L', price: 36000, food: 2, tag: 'minyak' }, { name: 'Telur 1 kg', price: 28000, food: 3 }, { name: 'Gula 1 kg', price: 17500, food: 1 }],
  camilan: [{ name: 'Mi instan 5 bungkus', price: 15500, food: 3 }, { name: 'Biskuit', price: 9500, food: 1 }, { name: 'Keripik', price: 11000, food: 1 }],
  dingin: [{ name: 'Susu 1 L', price: 21000, food: 1 }, { name: 'Jus kotak', price: 8500, food: 0 }, { name: 'Yoghurt', price: 10500, food: 0 }],
  segar: [{ name: 'Sayur sop', price: 9000, food: 2 }, { name: 'Jeruk 1 kg', price: 24000, food: 1 }, { name: 'Tomat dan cabai', price: 12500, food: 2 }, { name: 'Ayam potong', price: 38000, food: 4 }],
  rumah: [],
};

/** Tempat duduk bangku dan kursi tamu di ruangan. */
const SEAT = 0.44;
export interface Gate { id: RoomId; x: number; z: number; yaw: number; seed: number; text: string }
type Target = { text: string; run: () => void };

/** Masuk-keluar bangunan dan semua kegiatan di dalamnya, terutama rumah Asep. */
export class Indoor {
  room: RoomBuild | null = null;
  id: RoomId | null = null;
  /** Tempat pemain di kota selama ia di dalam; dipakai peta, simpanan, dan status. */
  back: { x: number; z: number; yaw: number } | null = null;
  busy = false;
  /** Pintu landmark dan rumah sendiri, dipasang dari luar. */
  readonly gates: Gate[] = [];
  guests: { a: Actor; pose: string | null; path?: { x: number; z: number }[]; leg: number }[] = [];
  /** Belanjaan yang belum dibayar. */
  private basket: Good[] = [];
  private hidden: Object3D[] = [];
  private readonly d: Deps;
  private readonly g: Game;
  private readonly physics: Physics;
  private readonly city: MeshStandardNodeMaterial;
  private readonly home: (d: Door) => boolean;
  private host = '';
  private worn = 'asep';
  private nagAt = 25;

  constructor(d: Deps, g: Game, physics: Physics, tex: CityTextures, home: (d: Door) => boolean) { this.d = d; this.g = g; this.physics = physics; this.home = home; this.city = cityMaterial(tex); }
  private get s() { return this.g.save; }
  get music(): Song { return (this.room?.music as Song | undefined) ?? 'rumah'; }

  /** Pintu atau benda yang bisa dipakai dari titik ini. */
  target(x: number, z: number): Target | null {
    if (this.busy) return null;
    if (this.room) {
      if (this.d.player.resting) return { text: 'Bangun', run: () => this.d.player.rise() };
      const s = this.room.spawn, all = [...this.room.hots, { x: ROOM.x + s.x, z: ROOM.z + s.z + 0.35, r: this.id === 'rumah' || this.id === 'warga' ? 1.15 : 1.9, text: this.id && PARENT[this.id] ? 'Kembali ke atrium' : 'Keluar', run: () => this.exit() }];
      return all.map((h) => ({ h, d: Math.hypot(h.x - x, h.z - z) })).filter((q) => q.d < q.h.r + 0.25).sort((a, b) => a.d / a.h.r - b.d / b.h.r)[0]?.h ?? this.bench(x, z);
    }
    const gate = this.gates.find((q) => Math.hypot(q.x - x, q.z - z) < (q.id === 'rumah' ? 2.4 : 3.2));
    if (gate) return { text: gate.text, run: () => { const h = this.d.atmosphere.hour; if ((gate.id === 'ciplaz' && (h < 9 || h >= 22)) || (gate.id === 'swalayan' && (h < 8 || h >= 21.5))) { this.d.hud.toast(gate.id === 'ciplaz' ? 'Malnya tutup. Buka jam 09.00 sampai 22.00.' : 'Sudah tutup. Datang lagi besok pagi.'); return; } void this.enter(gate.id, gate, gate.seed); } };
    return null;
  }
  private bench(x: number, z: number): Target | null { const s = this.seat(x, z); return s ? { text: 'Duduk', run: () => this.g.sit(s) } : null; }
  /** Tempat duduk kosong di ruangan ini. */
  seat(x: number, z: number): { x: number; z: number; y: number; yaw: number } | null {
    return this.room?.seats.filter((s) => Math.hypot(s.x - x, s.z - z) < 1.35 && !this.guests.some((g) => Math.hypot(g.a.root.position.x - s.x, g.a.root.position.z - s.z) < 0.42)).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0] ?? null;
  }
  /** Pintu bangunan biasa; prioritasnya di bawah orang dan pedagang. */
  door(x: number, z: number): Target | null {
    if (this.busy || this.room) return null;
    let best: Door | null = null, near = 1.9;
    for (const list of DOORS.values()) for (const q of list) {
      if (Math.abs(q.x - x) > 2.5 || Math.abs(q.z - z) > 2.5 || (x - q.x) * q.nx + (z - q.z) * q.nz < -0.2) continue;
      const d = Math.hypot(q.x - x, q.z - z);
      if (d < near) { near = d; best = q; }
    }
    if (!best) return null;
    const q = best, h = this.d.atmosphere.hour, at = { x: q.x + q.nx * 0.9, z: q.z + q.nz * 0.9, yaw: Math.atan2(q.nx, q.nz) };
    if (this.home(q)) return { text: 'Masuk rumah', run: () => void this.enter('rumah', at, 0) };
    if (q.kind === 'masjid') return { text: 'Masuk masjid', run: () => void this.enter('masjid', at, q.seed) };
    if (q.kind === 'warga') return { text: 'Ketuk pintu', run: () => (h < 6 || h > 21 ? this.d.hud.toast('Penghuninya sudah tidur. Datang lagi siang hari.') : void this.enter('warga', at, q.seed)) };
    return { text: q.kind === 'distro' ? 'Masuk toko baju' : 'Masuk toko', run: () => (h < 7 || h > 21 ? this.d.hud.toast('Tokonya tutup. Buka jam 07.00 sampai 21.00.') : void this.enter(q.kind === 'distro' ? 'distro' : 'toko', at, q.seed)) };
  }

  private veil(on: boolean): Promise<void> {
    document.getElementById('gelap')!.classList.toggle('tampak', on);
    return new Promise((r) => setTimeout(r, on ? 480 : 60));
  }

  async enter(id: RoomId, from: { x: number; z: number; yaw: number }, seed: number, quiet = false): Promise<void> {
    if (this.busy || this.room) return;
    const { player, scene, crowd, sound, hud, atmosphere } = this.d;
    this.busy = true;
    player.frozen = true;
    if (!quiet) sound.door();
    await this.veil(true);
    hud.hush();
    try {
      await crowd.rest();
      const r = new RoomBuild(this.physics, ...SIZE[id]);
      ROOMS[id](r, this.acts(), seed);
      await r.finish(scene, this.city);
      this.back = { x: from.x, z: from.z, yaw: from.yaw };
      this.room = r; this.id = id;
      const keep = new Set<Object3D>([r.group, player.actor.root]);
      this.hidden = scene.children.filter((o) => o.visible && !keep.has(o) && !(o instanceof Light) && !(o as { isLight?: boolean }).isLight);
      for (const o of this.hidden) o.visible = false;
      this.guests = r.guests.map((q) => {
        const a = crowd.actor(q.model), sit = q.pose?.startsWith('sit');
        a.root.position.set(q.x, sit ? SEAT + q.lift + 0.075 - 0.655 * a.hip : 0, q.z);
        a.yaw = q.yaw;
        if (q.pose) a.play(q.pose as 'sit', false, 0.01); else a.ground = () => 0;
        a.setLod(1);
        scene.add(a.root);
        return { a, pose: q.pose, path: q.path, leg: 0 };
      });
      this.host = r.guests.length ? PEOPLE[r.guests[0].model].model : '';
      atmosphere.room = { lamps: r.lamps, big: ['masjid', 'stasiun', 'pendopo', 'ciplaz', 'ramayana', 'xxi'].includes(id) };
      sound.indoors = true;
      player.rig.indoors = true;
      player.place(ROOM.x + r.spawn.x, ROOM.z + r.spawn.z, r.spawn.yaw);
      player.camYaw = r.spawn.yaw;
      player.camPitch = 0.14;
      document.body.classList.add('dalam');
      for (const k of [30, 1]) atmosphere.update(1 / k / 1000, 0, player.position, 0, [], this.d.renderer, { top: () => 99, ground: () => 0 });
      if (id === 'rumah' && !quiet) this.speak('rumah'); else if (this.host && id === 'warga') setTimeout(() => this.greet('warga'), 700); else if (id === 'masjid') setTimeout(() => this.speak('masjid'), 900); else if (id === 'ciplaz' && !quiet) { setTimeout(() => this.greet('mal'), 600); setTimeout(() => this.speak('mall'), 4200); }
      if (id !== 'rumah') hud.toast(id === 'masjid' ? 'Alas kaki dilepas di pintu.' : NAMES[id][0].toUpperCase() + NAMES[id].slice(1), 2.4);
    } finally {
      player.frozen = false;
      await this.veil(false);
      this.busy = false;
    }
  }

  /** Keluar lewat pintu ruangan ini: ke atrium kalau sedang di dalam mal, ke jalan kalau tidak. */
  private exit(): void {
    if (this.basket.length) { this.d.hud.toast('Belanjaannya belum dibayar. Barang dikembalikan ke rak.'); this.basket = []; }
    const up = this.id && PARENT[this.id];
    if (up) void this.move(up); else void this.leave();
  }
  /** Pindah ke ruangan lain di gedung yang sama. */
  async move(id: RoomId): Promise<void> {
    if (this.busy || !this.back) return;
    this.busy = true;
    this.d.player.rise(true);
    await this.veil(true);
    const back = this.back;
    this.clear();
    this.busy = false;
    await this.enter(id, back, 1, true);
    this.greet(id === 'robinson' ? 'kasir' : id === 'ramayana' ? 'spg' : 'mal');
  }

  async leave(): Promise<void> {
    const { player, sound, atmosphere } = this.d;
    if (this.busy || !this.room || !this.back) return;
    this.busy = true;
    player.rise(true);
    player.frozen = true;
    sound.door();
    if (this.id === 'rumah' && Math.random() < 0.6) this.speak('keluar');
    await this.veil(true);
    this.clear();
    atmosphere.room = null;
    const b = this.back;
    this.back = null;
    player.place(b.x, b.z, b.yaw);
    player.camYaw = b.yaw;
    player.frozen = false;
    this.g.reroute();
    await this.veil(false);
    this.busy = false;
  }

  private clear(): void {
    for (const { a } of this.guests) a.dispose();
    this.guests = [];
    for (const o of this.hidden) o.visible = true;
    this.hidden = [];
    this.room?.tv?.dispose();
    this.room?.remove();
    this.room = null; this.id = null;
    this.d.sound.indoors = false;
    this.d.player.rig.indoors = false;
    document.body.classList.remove('dalam');
  }

  update(dt: number): void {
    const { player, sound } = this.d;
    if (this.room) {
      this.room.tv?.update(dt);
      const order = this.guests.map((q) => Math.hypot(q.a.root.position.x - player.position.x, q.a.root.position.z - player.position.z)).sort((a, b) => a - b), cut = order[Math.min(2, order.length - 1)] ?? 0;
      for (const g of this.guests) {
        const { a, pose } = g, p = player.position, r = a.root.position, gap = Math.hypot(p.x - r.x, p.z - r.z), near = gap < 4.5;
        a.setLod(gap <= cut + 0.01 && gap < 7 ? 0 : 1);
        if (g.path) {
          const t = g.path[g.leg], dx = t.x - r.x, dz = t.z - r.z, d = Math.hypot(dx, dz), stop = gap < 0.95 || this.guests.some((o) => o !== g && o.path && Math.hypot(o.a.root.position.x - r.x, o.a.root.position.z - r.z) < 0.7 && this.guests.indexOf(o) < this.guests.indexOf(g));
          if (d < 0.3) g.leg = (g.leg + 1) % g.path.length;
          const w = wrap(Math.atan2(dx, dz) - a.yaw);
          a.speed = damp(a.speed, stop || Math.abs(w) > 1.2 ? 0 : 1.15, 5, dt);
          a.yaw += w * (1 - Math.exp(-4 * dt));
          r.x += Math.sin(a.yaw) * a.speed * dt; r.z += Math.cos(a.yaw) * a.speed * dt;
        }
        a.lookAt = near ? player.actor.bones.Head.getWorldPosition(p.clone()) : null;
        a.smile = near ? 0.5 : 0.1;
        if (!pose && !g.path && near) a.turnTo(Math.atan2(p.x - r.x, p.z - r.z));
        a.update(dt);
      }
      if (player.resting?.clip === 'sit' && this.id === 'rumah') change(this.s, { energi: dt / 220 });
    }
    // Asep mengeluh sendiri kalau ada kebutuhan yang mendesak.
    this.nagAt -= dt;
    if (this.nagAt < 0 && !this.d.hud.talking && !sound.speech.speaking && !player.vehicle) {
      this.nagAt = 95;
      const s = this.s, k = s.lapar < 0.2 ? 'lapar' : s.haus < 0.2 ? 'haus' : s.energi < 0.15 ? 'capek' : s.segar < 0.15 ? 'bau' : null;
      if (k) this.speak(k); else this.nagAt = 12;
    }
  }

  /** Asep bicara sendiri. */
  speak(key: string): void {
    const { sound, player, hud } = this.d;
    void sound.speech.say('asep', key, null, (s) => { player.actor.talking = s; }).then((s) => { if (s) hud.subtitle('Asep', sound.speech.text('asep', key), s + 0.6); });
  }
  private greet(key: string): void {
    const a = this.guests[0]?.a, { sound, hud } = this.d;
    if (!a || !sound.speech.has(this.host, key)) return;
    void sound.speech.say(this.host, key, a.root, (s) => { a.talking = s; }).then((s) => { if (s) hud.subtitle(PEOPLE.find((p) => p.model === this.host)!.name, sound.speech.text(this.host, key), s + 0.6); });
  }

  /** Gelapkan layar, lakukan sesuatu, terang lagi. */
  private async skip(job: () => void, seconds = 0.9): Promise<void> {
    const { player } = this.d;
    this.busy = true;
    player.frozen = true;
    await this.veil(true);
    job();
    await new Promise((r) => setTimeout(r, seconds * 1000));
    await this.veil(false);
    player.frozen = false;
    this.busy = false;
  }
  private rest(r: Omit<Rest, 'x' | 'z'> & { x: number; z: number }): void { this.d.player.rest({ ...r, x: ROOM.x + r.x, z: ROOM.z + r.z }); }
  private get k() { return this.g.laku; }
  /** Berdiri di titik ruangan ini, menghadap `yaw`. */
  private stand(x: number, z: number, yaw: number): void { this.d.player.rise(true); this.d.player.place(ROOM.x + x, ROOM.z + z, yaw); this.d.player.actor.play('breathe', false, 0.2); }
  /** Duduk, dan tunggu sampai benar-benar duduk. */
  private *sitDown(x: number, z: number, y: number, yaw: number): Script { const p = this.d.player; this.rest({ x, z, y, yaw, clip: 'sit' }); yield () => p.actor.posing === 'sit'; this.k.reframe(); yield 0.25; }
  /** Bunyi, uang keluar, lalu barangnya diterima. */
  private *hand(item: 'uang' | 'bungkus' | 'botol', back = false): Script { this.k.shot([0.8, 0.5, 0.9], [0, 0.3, 0.3], 42); this.k.hands(new Ulur(item, null, back)); yield 1.5; this.k.hands(null); }

  /** Memasak sungguhan: memotong bumbu, menjaga api, lalu mengangkat. */
  private *cooking(name: string, dishes: number, energy: number, soup: boolean): Script {
    const { k } = this, { sound, player, hud } = this.d, a = player.actor;
    this.stand(1.38, -2.93, Math.PI);
    k.shot([0.62, 0.72, 0.62], [0.02, 0.06, 0.42], 40);
    const cut = new Potong(di(ROOM.x + 1.38, 0.905, ROOM.z - 3.42));
    cut.onBeat = () => sound.chop();
    k.hands(cut);
    yield 0.5;
    this.speak('potong');
    let idle = 0;
    k.tap = () => { idle = 0; cut.chop(); };
    while (cut.count < 6) { k.hint = `${this.d.input.touch ? 'Ketuk' : 'E'}: potong bumbu ${cut.count}/6`; idle += 0.05; if (idle > 1.5) { idle = 0.7; cut.chop(); } yield 0.05; }
    k.hint = ''; k.tap = null;
    yield 0.5;
    this.stand(0.02, -2.92, Math.PI);
    k.shot([-0.62, 0.72, 0.6], [0, 0.06, 0.45], 42);
    const pan = new Aduk(di(ROOM.x + 0.02, 0.925, ROOM.z - 3.42), soup);
    k.hands(pan);
    this.speak('aduk');
    let score = 0, pos = 0;
    for (let round = 0; round < 3; round++) {
      const at = 0.22 + Math.random() * 0.42, wide = 0.24 - round * 0.04;
      let hit: number | null = null, time = 0;
      k.tap = () => { hit = pos; };
      while (hit === null && time < 9) {
        time += 0.033; pos = 0.5 + 0.5 * Math.sin(time * (2.1 + round * 0.7) - 1.5);
        k.meter(true, pos, at, at + wide, soup ? ['Air mendidih, masukkan mi', 'Masukkan telur', 'Angkat pas matang'][round] : ['Tumis bumbunya', 'Masukkan nasi dan telur', 'Angkat pas matang'][round]);
        k.hint = `${this.d.input.touch ? 'Ketuk' : 'E'} saat jarum di hijau`;
        pan.heat = 0.8 + pos * 0.5; pan.speed = 0.45;
        if (Math.random() < 0.16) sound.sizzle(0.2);
        yield 0.033;
      }
      const good = hit !== null && hit >= at && hit <= at + wide;
      if (good) { score++; sound.done(); } else sound.thump();
      k.meter(false); k.hint = ''; k.tap = null;
      pan.speed = 1.1; pan.heat = good ? 1 : 1.15;
      sound.sizzle(1.5);
      yield 1.5;
    }
    a.lookAt = null;
    yield* k.finish();
    const got = Math.max(dishes + (score === 3 ? 1 : 0) - (score === 0 ? 1 : 0), 1);
    this.g.harian.mark('masak'); this.s.masakan += got; this.s.menu = soup ? 'mi' : 'nasi'; this.s.raos = score;
    change(this.s, { energi: -energy, segar: -0.04 });
    this.speak(score === 0 ? 'gosong' : 'masak');
    hud.toast(`${name} ${['agak gosong', 'matang', 'matang dan wangi', 'sempurna'][score]}: ${got} porsi. Makan di meja makan.`, 4.5);
  }

  async wear(id: string): Promise<void> {
    if (!OUTFITS.some((o) => o.id === id)) id = 'asep';
    const m = await loadModel(id === 'asep' ? 'asep' : `asep_${id}`, 'm', 0.935);
    this.d.player.actor.dress(m);
    // Tekstur baju lama dilepas dari GPU; diunggah lagi kalau dipakai lagi.
    const old = this.worn === id ? null : await loadModel(this.worn === 'asep' ? 'asep' : `asep_${this.worn}`, 'm', 0.935);
    this.worn = id;
    for (const t of old?.textures ?? []) t.dispose();
    this.s.baju = id;
  }

  private acts(): Acts {
    const { hud, player, sound, atmosphere } = this.d, no = { text: 'Nanti saja', run: () => undefined }, clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}.${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
    return {
      sleep: () => {
        const go = (to: number) => {
          this.busy = true;
          this.rest({ x: -3.45, y: 0.66, z: -2.06, yaw: 0, clip: 'breathe', flat: true });
          player.actor.asleep = true; this.cover(true);
          const { camera } = this.g.life.d, t0 = performance.now();
          player.view = () => { const k = Math.min((performance.now() - t0) / 9000, 1); camera.position.set(ROOM.x - 2.35 - k * 0.25, 1.75 - k * 0.12, ROOM.z - 1.95 - k * 0.3); camera.rotation.order = 'YXZ'; camera.lookAt(ROOM.x - 3.45, 0.66, ROOM.z - 3.3); camera.fov = 44; camera.updateProjectionMatrix(); camera.updateMatrixWorld(); };
          this.speak('tidur');
          setTimeout(() => void this.skip(() => {
            const h = slumber(this.s, atmosphere.hour, to);
            atmosphere.hour = this.g.lastHour = to; this.g.kantuk.slept(h);
            if (h > 3) atmosphere.raining = false;
            this.g.persist();
          }, 1.6).then(() => { player.actor.asleep = false; player.view = null; this.cover(false); player.rise(true); if (to < 8) this.speak('bangun'); hud.toast(`Jam ${clock(to)}. Permainan tersimpan.`); }), 3200);
          this.busy = true;
        };
        const h = atmosphere.hour;
        hud.say('Kasur', `Jam ${clock(h)}`, 'Mau tidur sampai kapan? Permainan disimpan setelah bangun.', [{ text: 'Sampai subuh (05.00)', run: () => go(5) }, { text: 'Tidur siang 2 jam', run: () => go((h + 2) % 24) }, ...(h > 5 && h < 17 ? [{ text: 'Sampai malam (19.00)', run: () => go(19) }] : []), no]);
      },
      wardrobe: () => hud.say('Lemari', 'Badé nganggo nu mana?', 'Pilih baju. Yang lain bisa dibeli di toko baju.', [...OUTFITS.filter((o) => this.s.lemari.includes(o.id)).map((o) => ({ text: o.name + (o.id === this.s.baju ? ' (dipakai)' : ''), run: () => { if (o.id !== this.s.baju) void this.skip(() => { void this.wear(o.id); this.g.persist(); }, 0.6).then(() => this.speak('baju')); } })), no]),
      cook: () => {
        if (this.s.bahan < 1) { this.speak('bahan'); hud.toast('Bahan masak habis. Belanja di toko kelontong.'); return; }
        const make = (name: string, use: number, dishes: number, energy: number) => ({ text: `${name} (${use} bahan)`, run: () => {
          if (this.s.bahan < use) { hud.toast('Bahannya kurang.'); return; }
          this.s.bahan -= use;
          this.k.run(this.cooking(name, dishes, energy, name.startsWith('Mi')), () => this.g.persist());
        } });
        hud.say('Dapur', 'Badé masak naon?', `Bahan: ${this.s.bahan}. Masakan jadi: ${this.s.masakan} porsi.`, [make('Mi rebus telur', 1, 1, 0.01), make('Nasi goreng', 2, 3, 0.04), no]);
      },
      eat: () => {
        if (!this.s.masakan) { hud.toast(this.s.bahan ? 'Meja masih kosong. Masak dulu di dapur.' : 'Meja masih kosong, dan bahan masak habis.'); return; }
        this.s.masakan--;
const self = this, plate = di(ROOM.x + 2.55, 0.765, ROOM.z + 0.95), tasty = this.s.raos ?? 2;
        this.k.run((function* (): Script {
          self.k.shot([0.7, 0.62, 1.0], [0, 0.34, 0.22], 42);
          yield* self.sitDown(2.13, 0.95, 0.44, Math.PI / 2);
          yield* self.k.bites(new Makan(self.s.menu === 'mi' ? 'mi' : 'nasigoreng', 6, plate), 6, 'clink');
          yield* self.k.finish();
        })(), () => { change(this.s, { lapar: 0.5 + tasty * 0.05, haus: 0.1 }); hud.toast(`Kenyang. Sisa masakan: ${this.s.masakan} porsi.`); this.speak(tasty > 2 ? 'enak' : 'makan'); player.rise(); });
      },
      bath: () => {
        const self = this;
        this.k.run((function* (): Script {
          self.stand(3.62, -2.72, Math.PI);
          self.k.shot([0.5, 0.52, 0.85], [0, 0.55, 0.05], 38);
          const b = new Basuh(di(ROOM.x + 3.86, 0.8, ROOM.z - 3.3));
          b.onBeat = () => (b.stage === 'sikat' ? sound.brush() : sound.water(0.6));
          self.k.hands(b); self.speak('sikat');
          yield 3.8;
          b.stage = 'gayung'; b.t = 0; self.k.shot([0.75, 0.6, 0.8], [0, 0.42, 0.15], 44, false);
          yield 4.6;
          sound.water(2.6); void self.veil(true);
          yield 2.3;
          change(self.s, { segar: 1, energi: 0.04 }); atmosphere.hour = (atmosphere.hour + 0.25) % 24;
          b.stage = 'handuk'; b.t = 0; self.k.shot([0.45, 0.62, 1.0], [0, 0.5, 0.05], 40); void self.veil(false);
          yield 2.6;
          yield* self.k.finish();
        })(), () => { player.actor.smile = 0; player.actor.wet = 0.2; void this.veil(false); this.speak('mandi'); });
      },
      tv: () => {
        const self = this, tv = this.room!.tv!, words = ['Berita: kereta ke Garut penuh akhir pekan ini.', 'Pertandingan persahabatan, babak kedua.', 'Dapur Emak: burayot digantung supaya melar.', 'Iklan sabun, iklan sampo, iklan kopi.'];
        this.k.run((function* (): Script {
          self.k.shot([-0.95, 0.75, -0.55], [0, 0.22, 1.4], 52);
          yield* self.sitDown(-1.62, 1.7, 0.43, -Math.PI / 2);
          const l = new Remote();
          self.k.hands(l); self.speak('tv');
          self.k.tap = () => { l.press(); sound.click(); tv.channel = (tv.channel + 1) % CHANNELS.length; hud.toast(words[tv.channel], 3.5); };
          self.k.hint = self.d.input.touch ? 'Ganti saluran. Jalan untuk berdiri' : 'E: ganti saluran, jalan untuk berdiri';
          hud.toast(words[tv.channel], 4);
          yield 1;
          yield () => { change(self.s, { energi: 1 / 60 / 220 }); return Math.hypot(self.d.input.right, self.d.input.ahead) > 0.4; };
          yield* self.k.finish();
        })(), () => player.rise());
      },
      guitar: () => {
        const self = this, own = this.room!.group.getObjectByName('gitar') as Mesh | undefined;
        if (!own) return;
        this.k.run((function* (): Script {
          own.visible = false;
          self.k.shot([0.5, 0.5, 1.7], [0, 0.24, 0.1], 40);
          yield* self.sitDown(-1.62, 2.15, 0.43, -Math.PI / 2);
          const copy = own.clone(); copy.visible = true;
          const l = new Gitar(copy);
          let n = 0;
          l.onBeat = () => sound.chord(n++);
          self.k.hands(l); sound.chord(n++);
          yield 2.2; self.speak('gitar');
          yield () => n > 8;
          yield* self.k.finish();
        })(), () => { own.visible = true; change(this.s, { energi: 0.05 }); this.g.harian.mark('gitar'); player.rise(); });
      },
      drink: () => {
        const self = this;
        this.k.run((function* (): Script {
          self.stand(0.72, -1.5, -Math.PI / 2); self.k.shot([0.95, 0.5, 0.35], [0, 0.35, 0.25], 44); sound.click();
          self.k.hands(new Ulur('botol', di(ROOM.x + 0.24, 1.15, ROOM.z - 1.4), true)); yield 1.35;
          yield* self.k.sip('botol', 3);
        })(), () => { change(this.s, { haus: 0.45 }); hud.toast('Segar! Air di kulkas selalu dingin.'); });
      },
      pray: () => {
        const self = this;
        this.k.run((function* (): Script {
          self.stand(-2.0, -1.75, Math.PI + 0.35); self.k.shot([0.9, 0.75, -1.5], [0, 0.35, 0], 42);
          self.k.hands(new Sedekap()); yield 3.6; void self.veil(true); yield 1.6;
          atmosphere.hour = (atmosphere.hour + 0.2) % 24; change(self.s, { energi: 0.06 }); self.k.hands(null); void self.veil(false); yield 0.4;
        })(), () => { void this.veil(false); hud.toast('Selesai salat. Hati terasa tenang.'); });
      },
      rest: () => void this.skip(() => { atmosphere.hour = (atmosphere.hour + 0.35) % 24; change(this.s, { energi: 0.12 }); }, 1.1).then(() => { this.speak('masjid'); hud.toast('Energi pulih sedikit.'); }),
      laptop: () => {
        const self = this;
        this.k.run((function* (): Script {
          self.k.shot([0.75, 0.62, 0.35], [0, 0.32, 0.4], 44);
          yield* self.sitDown(3.32, 2.47, 0.44, Math.PI / 2);
          const l = new Ketik(di(ROOM.x + 3.8, 0.79, ROOM.z + 2.46)); l.onBeat = () => sound.key();
          self.k.hands(l); yield 2.4; yield* self.k.finish();
        })(), () => { player.rise(); const [a, b] = this.g.life.headline(), s = this.s; hud.say('Laptop', a, `${b} Tabungan ${rupiah(s.uang)}. Dodol ${s.misi.dodol} kali, ojek ${s.misi.ojek} kali, angkot ${s.misi.angkot} rit, jajanan ${s.jajan.length} dari ${DISHES.length}.`); });
      },
      shop: () => {
        this.greet('toko');
        const buy = (text: string, price: number, run: () => void) => ({ text: `${text} ${rupiah(price)}`, run: () => { if (!this.g.pay(price)) { this.speak('kurang'); return; } run(); this.greet('toko.ok'); } });
        hud.say(PEOPLE.find((p) => p.model === this.host)?.name ?? 'Penjaga toko', 'Badé mésér naon?', sound.speech.text(this.host, 'toko'), [
          buy('Bahan masak 3 porsi', 18000, () => { this.s.bahan += 3; hud.toast(`Bahan masak: ${this.s.bahan}. Masak di dapur rumah.`); }), buy('Bahan masak 8 porsi', 42000, () => { this.s.bahan += 8; hud.toast(`Bahan masak: ${this.s.bahan}. Masak di dapur rumah.`); }),
          buy('Air mineral', 4000, () => this.k.run(this.k.sip('botol'), () => change(this.s, { haus: 0.35 }))), buy('Roti', 7000, () => this.k.run(this.k.snack('burayot'), () => change(this.s, { lapar: 0.22 }))), no]);
      },
      clothes: () => {
        this.greet('distro');
        hud.say('Kang Jajang', 'Mangga ditingali heula.', sound.speech.text('jajang', 'distro'), [...OUTFITS.filter((o) => !this.s.lemari.includes(o.id)).map((o) => ({ text: `${o.name} ${rupiah(o.price)}`, run: () => {
          if (!this.g.pay(o.price)) { this.speak('kurang'); return; }
          this.s.lemari.push(o.id);
          void this.skip(() => void this.wear(o.id), 0.7).then(() => { this.greet('distro.ok'); setTimeout(() => this.speak('baju.baru'), 3600); hud.toast(`${o.name} dipakai. ${o.note}.`); this.g.persist(); });
        } })), { text: 'Lihat-lihat saja', run: () => undefined }]);
      },
      host: () => {
        const p = PEOPLE.find((q) => q.model === this.host)!;
        this.greet(`chat.${Math.floor(Math.random() * 10)}`);
        hud.say(p.name, 'Mangga, dileueut heula entéhna.', 'Silakan, diminum dulu tehnya.', [{ text: 'Minum teh', run: () => this.k.run(this.k.sip('cangkir'), () => { change(this.s, { haus: 0.2 }); if (!this.visited.has(this.s.hari * 1000 + (this.back?.x ?? 0))) { this.visited.add(this.s.hari * 1000 + (this.back?.x ?? 0)); this.g.life.rep(3); } }) }, { text: 'Hatur nuhun, pamit dulu', run: () => void this.leave() }]);
      },
      schedule: () => { this.greet('stasiun'); hud.say('Petugas stasiun', 'Wilujeng sumping di Stasion Garut.', 'Kereta ke arah Cibatu dan Padalarang berangkat dari peron ini. Dalam permainan, keretanya belum bisa dinaiki.'); },
      look: (text) => hud.toast(text, 5),
      go: (id) => void this.move(id),
      shelf: (kind) => hud.say('Rak swalayan', `Keranjang: ${this.basket.length} barang`, 'Pilih yang mau diambil, lalu bayar di kasir.', [...SHELVES[kind].map((q) => ({ text: `${q.name} ${rupiah(q.price)}`, run: () => { this.basket.push(q); this.k.run(this.hand(kind === 'dingin' ? 'botol' : 'bungkus', true)); hud.toast(`${q.name} masuk keranjang. Total ${rupiah(this.basket.reduce((t, b) => t + b.price, 0))}.`); } })), no]),
      till: () => {
        const total = this.basket.reduce((t, b) => t + b.price, 0);
        if (!total) { this.greet('kasir'); hud.toast('Keranjangmu masih kosong. Ambil barang dari rak dulu.'); return; }
        const i = this.guests.findIndex((q) => PEOPLE.some((p) => p.model === 'santi' && q.a.root.position.x < ROOM.x));
        hud.say(i >= 0 ? 'Santi, kasir' : 'Kasir', sound.speech.spoken('santi', 'kasir.ok'), `${this.basket.map((b) => b.name).join(', ')}. Totalnya ${rupiah(total)}.`, [{ text: `Bayar ${rupiah(total)}`, run: () => {
          if (!this.g.pay(total)) { this.speak('kurang'); return; }
          const food = this.basket.reduce((t, b) => t + b.food, 0);
          this.s.bahan += food;
          this.basket = [];
          this.k.run(this.hand('uang'));
          player.carrying = 3;
          this.greet('kasir.ok');
          hud.toast(`Belanjaan masuk kresek. Bahan masak di rumah bertambah ${food} porsi.`, 5);
          this.g.persist();
        } }, { text: 'Kembalikan semua', run: () => { this.basket = []; } }, no]);
      },
      fashion: () => {
        this.greet('spg');
        const list = OUTFITS.filter((o) => !this.s.lemari.includes(o.id));
        hud.say('Lia, pramuniaga', sound.speech.spoken('lia', 'spg'), list.length ? sound.speech.text('lia', 'spg') : 'Semua model sudah kamu punya, Kak!', [...list.map((o) => { const price = Math.round(o.price * 0.5 / 1000) * 1000; return { text: `${o.name} ${rupiah(price)}`, run: () => {
          if (!this.g.pay(price)) { this.speak('kurang'); return; }
          this.s.lemari.push(o.id);
          void this.skip(() => void this.wear(o.id), 0.7).then(() => { this.greet('spg.ok'); hud.toast(`${o.name} dipakai. ${o.note}.`); this.g.persist(); });
        } }; }), { text: 'Lihat-lihat dulu', run: () => undefined }]);
      },
      gift: () => hud.say('Meja kado', 'Kado hajatan', 'Seprai, set gelas, atau mukena, sudah dibungkus rapi.', [{ text: `Set gelas ${rupiah(45000)}`, run: () => { if (this.g.pay(45000)) { player.carrying = 3; hud.toast('Kado dibungkus dan masuk kresek.'); } } }, { text: `Seprai batik ${rupiah(65000)}`, run: () => { if (this.g.pay(65000)) { player.carrying = 3; hud.toast('Kado dibungkus dan masuk kresek.'); } } }, no]),
      film: () => hud.say('Studio 1', 'Film hari ini: Pulang ka Garut', `Tiket ${rupiah(40000)}, durasi dua jam.`, [{ text: `Nonton ${rupiah(40000)}`, run: () => {
        if (!this.g.pay(40000)) { this.speak('kurang'); return; }
        const s = this.seat(ROOM.x - 1.5, ROOM.z + 1.4) ?? this.room!.seats[4];
        this.g.sit(s);
        setTimeout(() => player.actor.do(new Gigit('popcorn')), 2600);
        setTimeout(() => void this.skip(() => { atmosphere.hour = (atmosphere.hour + 2) % 24; change(this.s, { energi: 0.22, lapar: -0.02, haus: -0.08 }); player.actor.do(null); }, 1.8).then(() => { player.rise(); hud.toast('Filmnya selesai. Energi pulih.', 4); }), 6500);
      } }, no]),
      claw: () => hud.say('Mesin capit', `Koin ${rupiah(5000)}`, 'Capitnya lemah, tapi siapa tahu.', [{ text: `Main ${rupiah(5000)}`, run: () => {
        if (!this.g.pay(5000)) return;
        player.actor.play('work', false, 0.15);
        this.busy = true;
        setTimeout(() => { this.busy = false; player.actor.play(null); if (Math.random() < 0.3) { this.s.boneka = (this.s.boneka ?? 0) + 1; sound.done(); this.speak('bagus'); hud.toast(`Dapat boneka domba! Koleksi: ${this.s.boneka}.`); } else { this.speak('gagal'); hud.toast('Lepas lagi. Sedikit lagi padahal.'); } }, 3200);
      } }, no]),
      coffee: () => hud.say('Rizki, barista', sound.speech.spoken('rizki', 'hai'), 'Kopi susu gula aren, dingin atau panas.', [{ text: `Kopi susu ${rupiah(18000)}`, run: () => { if (this.g.pay(18000)) this.k.run(this.k.sip('kopi'), () => { change(this.s, { haus: 0.35, energi: 0.12 }); this.g.kantuk.coffee(); hud.toast('Segar. Mata langsung melek.'); }); } }, no]),
    };
  }
  private blanket: Mesh | null = null;
  /** Selimut menutup badan saat tidur. */
  private cover(on: boolean): void {
    this.blanket?.removeFromParent();
    if (!on) return;
    if (!this.blanket) {
      const g = new PlaneGeometry(1.3, 1.32, 30, 26).rotateX(-Math.PI / 2), p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), body = Math.exp(-((Math.abs(x) / 0.35) ** 4)) * (0.255 + Math.max(-z, 0) * 0.07 + Math.exp(-(((z - 0.52) / 0.16) ** 2)) * 0.09); p.setY(i, 0.012 + body + Math.sin(x * 21 + z * 7) * 0.006 + Math.sin(z * 17 - x * 9) * 0.006 - Math.max(Math.abs(x) - 0.56, 0) * 1.4); }
      g.computeVertexNormals();
      const m = new MeshStandardNodeMaterial({ roughness: 0.95, side: DoubleSide }), u = uv();
      m.colorNode = mix(color(0x2f5f8a), color(0xe6dcc2), smoothstep(0.42, 0.46, abs(fract(u.x.mul(5)).sub(0.5))).max(smoothstep(0.42, 0.46, abs(fract(u.y.mul(5)).sub(0.5)))));
      this.blanket = new Mesh(g, m);
      this.blanket.castShadow = this.blanket.receiveShadow = true;
    }
    this.blanket.position.set(ROOM.x - 3.45, 0.56, ROOM.z - 2.6);
    this.d.scene.add(this.blanket);
  }
  private readonly visited = new Set<number>();
}
