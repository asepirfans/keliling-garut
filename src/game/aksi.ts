import { upahGaya } from './upah.ts';
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide, Mesh, MeshStandardNodeMaterial, Vector3, type Scene } from 'three/webgpu';
import { attribute } from 'three/tsl';
import { env } from '../core/env.ts';
import type { Input } from '../core/input.ts';
import { clamp, damp } from '../core/spring.ts';
import { by, type Person } from '../city/crowd.ts';
import { Tebas } from './tebas.ts';
import { byId } from '../ui/hud.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import type { Solids } from '../world/solids.ts';
import type { Deps, Game } from './game.ts';
import { Racer, through, trackOf, type Hazard, type Track } from './pembalap.ts';
import { rupiah } from './state.ts';

export type Mode = 'balap' | 'kabur' | 'copet' | 'gaspol' | 'domba';
/** Tingkatan tiap permainan: sasaran per tingkat, 1 sampai 5. Lewat semua, main tanpa batas untuk rekor. */
export const TINGKAT: Record<Mode, { goal: number; text: string }[]> = {
  balap: [1, 2, 3, 4, 5].map((goal) => ({ goal, text: 'Juara 1' })),
  kabur: [40, 70, 105, 150, 200].map((goal) => ({ goal, text: `Bertahan ${goal} detik` })),
  copet: [1, 2, 3, 4, 5].map((goal) => ({ goal, text: `Tangkap ${goal} copet` })),
  gaspol: [2000, 5000, 9000, 15000, 24000].map((goal) => ({ goal, text: `${goal.toLocaleString('id-ID')} poin` })),
  domba: ['Si Kukut', 'Si Sultan', 'Si Baron', 'Si Gagah', 'Si Raja'].map((n, i) => ({ goal: i + 1, text: `Kalahkan ${n}` })),
};
export const PANGKAT = ['Pemula', 'Jagoan Lembur', 'Jawara Kota', 'Raja Jalanan', 'Legenda Garut'];
/** Mode seru di halaman depan: langsung main, tanpa cerita. */
export const MODES: { id: Mode; name: string; note: string; unit: (n: number) => string }[] = [
  { id: 'balap', name: 'Balapan', note: 'Salip semua lawan sampai garis finis', unit: (n) => `${n} kali juara` },
  { id: 'kabur', name: 'Kabur dari Patroli', note: 'Bertahan selama mungkin sebelum tertangkap', unit: (n) => `${n} detik` },
  { id: 'copet', name: 'Kejar Copet', note: 'Tangkap sebanyak-banyaknya sebelum waktu habis', unit: (n) => `${n} copet` },
  { id: 'gaspol', name: 'Gaspol 2 Menit', note: 'Nyalip mepet, loncat, dan sambung combo', unit: (n) => `${n.toLocaleString('id-ID')} poin` },
  { id: 'domba', name: 'Adu Domba', note: 'Tarung di pamidangan: sundul, sabet, seruduk, dan jurus gabungan', unit: (n) => `nilai ${n}` },
];
export interface AksiSave { /** Tingkat yang sudah lewat per mode, 0-5. */ lv?: Partial<Record<Mode, number>>; rekor?: Partial<Record<Mode, number>>; ajak?: boolean; balap: Record<string, { best: number; place: number }>; loncat: Record<string, number>; combo: number; lolos: number; copet: number }
export const freshAksi = (): AksiSave => ({ balap: {}, loncat: {}, combo: 0, lolos: 0, copet: 0 });

export interface Course { id: string; name: string; stops: [number, number][]; prize: number; rivals: number; nerve: number; pace: number }
/** Lintasan lewat jalan asli; garis start dan nama lawannya rekaan. */
export const COURSES: Course[] = [
  { id: 'pengkolan', name: 'Sprint Pengkolan', stops: [[180, -42], [560, -37], [1180, -28]], prize: 20000, rivals: 3, nerve: 0.8, pace: 17 },
  { id: 'cimanuk', name: 'Cimanuk Lurus', stops: [[-190, -440], [-700, -1050], [-1390, -1760]], prize: 30000, rivals: 4, nerve: 0.86, pace: 19 },
  { id: 'kota', name: 'Muter Kota', stops: [[585, 330], [560, -37], [130, -500], [-190, -440], [-160, -46], [180, -42]], prize: 45000, rivals: 4, nerve: 0.92, pace: 20 },
  { id: 'terminal', name: 'Terminal ke Suci', stops: [[540, -1640], [220, -1000], [885, -32], [2180, -20]], prize: 60000, rivals: 4, nerve: 0.97, pace: 21.5 },
  { id: 'tarogong', name: 'Raja Jalanan Tarogong', stops: [[-1430, -1770], [-1250, -2145], [-1190, -2890], [-300, -5050]], prize: 90000, rivals: 5, nerve: 1.02, pace: 23.5 },
];
const NAMES = ['Rian Knalpot', 'Teh Mela', 'Ucok Ceper', 'Dadan Ninin', 'Aa Bubut', 'Neng Gaspol', 'Boim Tilu Tak', 'Cepi Karbu'], FACES = ['rizki', 'wulan', 'jek', 'dadang', 'ojol', 'neng', 'pns', 'jajang'], TINT = [0xe0a21e, 0x2f8f3e, 0x7a2fb5, 0xd9d6cf, 0xd2502a, 0x1f7f9c];
const CP = 70;

interface Race { c: Course; track: Track; foes: Racer[]; at: number; cp: number; clock: number; count: number; place: number; end: number; out: number; jepit?: number; done: Racer[] }
type Extra = { solids: Solids; scene: Scene; sees: (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => boolean; height: (x: number, z: number) => number };

/** Sisi aksi: turbo dan combo saat mengebut, balapan, patroli yang mengejar, dan copet yang kabur. */
export class Aksi {
  get racing(): boolean { return !!this.race; }
  /** Sedang main mode yang harus di atas motor. */
  get mounted(): boolean { return !!this.arcade && this.arcade.id !== 'domba' && !this.shown; }
  /** Pelanggaran kecil dari luar, mis. menyenggol orang. */
  bump(n: number): void { this.crime(n, 'Nyenggol orang'); }
  /** Isi turbo 0-1. */
  turbo = 0.6;
  /** Pemain ditahan, mis. saat hitung mundur. */
  locked = false;
  readonly starts: { c: Course; x: number; z: number }[] = [];
  readonly ramps: { id: string; x: number; z: number }[] = [];
  private combo = 0;
  private score = 0;
  private fade = 0;
  private fast = 0;
  private taught = false;
  private readonly passed = new WeakMap<Vehicle, number>();
  private heat = 0;
  private stars = 0;
  private hidden = 0;
  private grab = 0;
  private spawnIn = 0;
  private readonly cops: { r: Racer; plan: number; lamp: Mesh; lost: number }[] = [];
  private race: Race | null = null;
  private thief: { r: Racer; meter: number; lost: number; time: number; over: number; kick: number; body: Person | null } | null = null;
  private calm = 0;
  private nextEvent = 75;
  private lent: Vehicle | null = null;
  /** Mode seru yang sedang dimainkan. */
  private arcade: { id: Mode; clock: number; score: number; course: Course; lv: number } | null = null;
  /** Papan hasil sedang terbuka. */
  private shown = false;
  /** Hasil balapan yang ditampilkan setelah pembalap lain ikut melambat. */
  private after: [string, string] | null = null;
  private readonly gate: Mesh;
  private clock = 0;
  private hudAt = 0;
  private readonly d: Deps;
  private readonly g: Game;
  private readonly e: Extra;
  private readonly lampA = new MeshStandardNodeMaterial({ color: 0xff2a1c, emissive: new Color(0xff2a1c), emissiveIntensity: 4 });
  private readonly lampB = new MeshStandardNodeMaterial({ color: 0x2a5cff, emissive: new Color(0x2a5cff), emissiveIntensity: 5 });

  constructor(d: Deps, g: Game, e: Extra) {
    this.d = d; this.g = g; this.e = e;
    this.gate = gateMesh(); this.gate.visible = false; e.scene.add(this.gate);
    this.buildRamps();
    for (const c of COURSES) { const s = d.roadside(...c.stops[0]); this.starts.push({ c, x: s.x, z: s.z }); }
  }

  private get s(): AksiSave { return (this.g.save.aksi ??= freshAksi()); }
  get busy(): boolean { return !!this.arcade || this.shown || !!this.race || !!this.thief || this.stars > 0; }
  get music(): boolean { return !!this.race && this.race.count <= 0 || !!this.thief || this.stars > 0; }
  /** Kendaraan buatan sini, supaya lalu lintas ikut menghindar. */
  get cars(): Vehicle[] { return [...this.cops.map((c) => c.r.v), ...(this.race?.foes.map((f) => f.v) ?? []), ...(this.thief ? [this.thief.r.v] : [])]; }
  get sirens(): { x: number; y: number; z: number } | null { const p = this.d.player.position, c = this.cops.map((q) => q.r.v).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]; return c ? { x: c.x, y: c.y + 1, z: c.z } : null; }
  /** Balapan yang belum dimenangkan, berurutan. */
  get upcoming(): { c: Course; x: number; z: number } { return this.starts.find((q) => this.s.balap[q.c.id]?.place !== 1) ?? this.starts[this.starts.length - 1]; }
  record(id: string): { best: number; place: number } | undefined { return this.s.balap[id]; }

  start(): void { this.mark(); }
  private mark(): void { const n = this.upcoming; if (this.race) this.d.hud.markers.delete('balapan'); else this.d.hud.markers.set('balapan', { x: n.x, z: n.z, color: '#ff5a3c', label: `Balapan: ${n.c.name}` }); }

  /** Ajakan di garis start; null kalau tidak ada. */
  offer(x: number, z: number): { text: string; run: () => void } | null {
    if (this.busy || this.g.job) return null;
    const q = this.starts.find((s) => Math.hypot(s.x - x, s.z - z) < 9);
    return q ? { text: `Ikut balapan ${q.c.name}, juara dapat ${rupiah(q.c.prize)}`, run: () => this.begin(q.c) } : null;
  }

  // --- Tiap bingkai
  update(dt: number, input: Input, inside: boolean): void {
    const { player, hud } = this.d, v = player.vehicle, on = v && v.kind !== 'delman' && !player.cine && !hud.talking ? v : null;
    this.clock += dt;
    hud.only = this.arcade || this.race || this.shown ? /^(garis|copet|patroli)/ : this.g.cerita.over ? null : /^(?!balapan|dodol$|kos$)/; // selama cerita, layar cukup menunjuk satu tujuan
    this.locked = this.shown || (!!this.race && this.race.count > 0);
    if (inside) { if (v) v.turbo = 0; this.hide(dt, false); this.board(dt, null); return; }
    this.gaspol(dt, on, input);
    if (!hud.talking && !player.cine) { this.patrol(dt); this.lap(dt); this.chase(dt); this.play2(dt); this.bebaskan(dt); this.events(dt, on); }
    this.gone();
    this.board(dt, on);
  }

  // --- Turbo dan combo
  private gaspol(dt: number, v: Vehicle | null, input: Input): void {
    const { traffic, sound, player } = this.d;
    if (!v) { this.bank(); return; }
    if (!this.taught && Math.abs(v.speed) > 6) { this.taught = true; if (!this.s.combo) this.d.hud.toast(input.touch ? 'Tahan TURBO buat gaspol. Nyalip mepet dan loncat ngisi turbonya!' : 'Tahan Shift buat GASPOL. Nyalip mepet dan loncat ngisi turbonya!', 7); }
    const use = input.run && input.ahead > 0.2 && this.turbo > 0.02 && !player.frozen;
    if (use && v.turbo < 0.1) sound.boost();
    v.turbo = damp(v.turbo, use ? 1 : 0, use ? 9 : 5, dt);
    this.turbo = clamp(this.turbo + (use ? -0.26 : 0.032 * (this.g.jawara.bisa('kadungora') ? 2 : 1)) * dt, 0, 1);
    player.rig.rush = damp(player.rig.rush, v.turbo, 6, dt);
    // Nyalip mepet: badan kendaraan lain lewat di samping dalam jarak kurang dari 1 m.
    const s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    if (v.speed > 8) for (const o of [...traffic.drivers.map((q) => q.v), ...this.cars]) {
      const dx = o.x - v.x, dz = o.z - v.z;
      if (Math.abs(dx) > 6 || Math.abs(dz) > 6 || o === v) continue;
      const f = dx * s + dz * c, u = Math.abs(dx * c - dz * s), same = Math.cos(o.yaw - v.yaw), gap = u - v.spec.half[0] - o.spec.half[0], fast = v.speed - o.speed * same;
      if (Math.abs(f) < 1.6 && gap > -0.1 && gap < 0.95 && fast > 4 && (this.passed.get(o) ?? -9) < this.clock - 3 && v.air < 0.3) {
        this.passed.set(o, this.clock);
        this.turbo = Math.min(this.turbo + 0.17, 1);
        this.add(same < -0.3 ? 'Adu banteng!' : gap < 0.35 ? 'Mepet pisan!' : 'Nyalip mepet!', same < -0.3 ? 220 : gap < 0.35 ? 170 : 110);
      } else if (v.air > 0.9 && Math.abs(f) < 2 && u < 1.2 && (this.passed.get(o) ?? -9) < this.clock - 3) { this.passed.set(o, this.clock); this.add('Lompatin kendaraan!', 600); }
    }
    if (v.landed) {
      const { far, time } = v.landed; v.landed = null;
      if (time > 0.42) {
        this.turbo = Math.min(this.turbo + 0.25, 1); sound.thump(); player.rig.shake = 0.12;
        const r = this.ramps.map((q) => ({ q, d: Math.hypot(q.x - v.x, q.z - v.z) })).sort((a, b) => a.d - b.d)[0], old = r && r.d < far + 14 ? this.s.loncat[r.q.id] ?? 0 : -1;
        this.add(`Loncat ${Math.round(far)} m!`, Math.round(far * 14));
        if (old >= 0 && far > old) { this.s.loncat[r.q.id] = Math.round(far * 10) / 10; if (!old) { const n = Object.keys(this.s.loncat).length; this.d.hud.toast(`Papan loncat ${n}/${this.ramps.length} ketemu!`, 3); this.g.earn(3000, 'papan loncat baru', false); } }
      }
    }
    this.fast = v.speed > 17.5 ? this.fast + dt : 0;
    if (this.fast > 2.5) { this.fast = 0; this.score += 60 * Math.max(this.combo, 1); this.fade = Math.max(this.fade, 3); if (!this.combo) this.combo = 1; }
    if (v.bump > 3.2) {
      if (this.combo > 1) this.pop('Combo ambyar!', 'rugi');
      this.combo = this.score = this.fade = 0;
      const o = traffic.drivers.find((q) => Math.hypot(q.v.x - v.x, q.v.z - v.z) < 3.6);
      if (o && v.bump > 3.6) this.crime(18 + v.bump * 2, 'Nabrak kendaraan orang');
    }
    if (this.fade > 0) { this.fade -= dt; if (this.fade <= 0) this.bank(); }
  }
  private add(label: string, points: number): void {
    this.combo = Math.min(this.combo + 1, 12); this.score += points * this.combo; this.fade = 5;
    this.pop(this.combo > 1 ? `${label} x${this.combo}` : label);
    this.d.sound.combo(this.combo);
    if (this.combo === 5) this.g.harian.mark('gaspol');
  }
  private bank(): void {
    if (!this.score) return;
    const big = this.combo, n = upahGaya(big);
    if (this.arcade?.id === 'gaspol') this.arcade.score += this.score;
    if (n && !this.arcade) this.g.jalanan(n, `gaya bebas x${big}`);
    if (big > this.s.combo) { this.s.combo = big; if (big > 3) this.pop(`Rekor combo x${big}!`); }
    this.combo = this.score = this.fade = 0;
  }
  private pop(text: string, cls = ''): void { const el = byId('pop'); el.textContent = text; el.className = ''; void el.offsetWidth; el.className = `muncul ${cls}`; }

  // --- Patroli
  /** Catat pelanggaran; cukup banyak, patroli datang. */
  crime(n: number, why: string): void {
    if (this.g.cerita.playing || this.shown || (this.race?.count ?? 0) > 0 || (this.arcade && this.arcade.id !== 'kabur')) return;
    this.heat = Math.min(this.heat + n, 150);
    const s = this.heat >= 120 ? 3 : this.heat >= 80 ? 2 : this.heat >= 42 ? 1 : 0;
    if (s > this.stars) { this.stars = s; this.hidden = 0; this.spawnIn = 0.6; this.pop(s > 1 ? 'Patroli tambah banyak!' : 'Patroli ngejar kamu!', 'rugi'); this.d.hud.toast(`${why}. Kabur dari patroli!`, 4); this.d.sound.ping(); }
  }
  private patrol(dt: number): void {
    const { player, graph, traffic } = this.d, p = player.position, v = player.vehicle, pv = v ? v.speed : player.velocity;
    if (!this.stars) { this.heat = Math.max(this.heat - dt * 1.4, 0); return; }
    this.spawnIn -= dt;
    if (this.cops.length < this.stars && this.spawnIn < 0) {
      this.spawnIn = 2.2;
      const eye = this.d.crowd.eyeAt, list = [...graph.within(p.x, p.z, 170)].filter((i) => { const n = graph.nodes[i], dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); return d > 48 && d < 130 && (d > 105 || (dx * eye.fx + dz * eye.fz) / d < 0) && n.edges.some((e) => traffic.usable(e)); });
      const from = list[Math.floor(Math.random() * list.length)], to = graph.nearest(p.x, p.z);
      if (from !== undefined) { const path = graph.route(from, to, 'bebas'); if (path.length > 1) {
        const r = new Racer(traffic, this.e.solids, 'Patroli', 0xf2f4f5, 'patroli', by('polisi')), lamp = new Mesh(new BoxGeometry(0.34, 0.09, 0.1), this.lampA);
        lamp.position.set(0, 1.02, -0.86); r.v.body.add(lamp);
        r.put(trackOf(graph, path), 1, 0.5); r.v.speed = 9; this.cops.push({ r, plan: 1.5, lamp, lost: 0 });
      } }
    }
    let seen = false, close = 1e9;
    const top = 17.2 + this.stars * 2.4 + (this.arcade?.lv ?? 1) * 0.35, wet = env.wet.value;
    for (const q of [...this.cops]) {
      const c = q.r, dx = p.x - c.v.x, dz = p.z - c.v.z, d = Math.hypot(dx, dz), clear = d < 60 && this.e.sees({ x: c.v.x, y: c.v.y + 1.3, z: c.v.z }, { x: p.x, y: p.y + 1.2, z: p.z });
      q.lamp.material = Math.floor(this.clock * 6 + this.cops.indexOf(q)) % 2 ? this.lampA : this.lampB;
      if (clear) seen = true;
      close = Math.min(close, d);
      c.v.power = 0.95 + this.stars * 0.2; c.limit = top; c.nerve = 0.9 + this.stars * 0.05;
      if (clear && d < 34) {
        const lead = v ? clamp(d / 20, 0, 0.8) : 0, tx = p.x + Math.sin(v?.yaw ?? 0) * pv * lead, tz = p.z + Math.cos(v?.yaw ?? 0) * pv * lead;
        c.toward(tx, tz, d < 3 ? Math.min(pv, 2) : Math.min(top, pv + (d - 3) * 0.7), dt, wet, player.push, p);
      } else {
        q.plan -= dt;
        if (q.plan < 0 || c.done) { q.plan = 1.6; const path = graph.route(graph.nearest(c.v.x, c.v.z), graph.nearest(p.x + Math.sin(v?.yaw ?? 0) * pv * 1.2, p.z + Math.cos(v?.yaw ?? 0) * pv * 1.2), 'bebas'); if (path.length > 1) { const t = trackOf(graph, path); if (t.pts.length > 4) { c.track = t; c.at = Racer.locate(t, c.v.x, c.v.z, 0, 60); } } }
        c.follow(dt, wet, player.push, this.hazards(c), p);
      }
      q.lost = d > 210 ? q.lost + dt : 0;
      if (q.lost > 3) this.drop(q);
    }
    this.hide(dt, seen || close < 45);
    for (let i = 0; i < 3; i++) { const q = this.cops[i]; if (q) this.d.hud.markers.set(`patroli${i}`, { x: q.r.v.x, z: q.r.v.z, color: '#5a9bff', label: 'Patroli' }); else this.d.hud.markers.delete(`patroli${i}`); }
    // Tertangkap: patroli menempel dan pemain nyaris berhenti.
    this.grab = close < 3.8 && Math.abs(pv) < 2.4 && !player.jumping ? this.grab + dt : Math.max(this.grab - dt * 2, 0);
    if (this.grab > 1.5) this.busted();
  }
  private drop(q: { r: Racer }): void { q.r.dispose(); this.cops.splice(this.cops.findIndex((o) => o.r === q.r), 1); }
  private hide(dt: number, seen: boolean): void {
    if (!this.stars) return;
    this.hidden = seen ? 0 : this.hidden + (this.cops.length || this.d.player.position.x > 6000 ? dt : dt * 0.3);
    if (this.hidden < 9 + this.stars * 3) return;
    if (this.arcade?.id === 'kabur') { this.hidden = 0; this.arcade.score += 15; this.turbo = 1; this.pop('Hilang jejak! +15'); for (const q of [...this.cops]) this.drop(q); return; }
    this.calmDown(); this.s.lolos++;
    this.pop('Lolos!'); this.turbo = 1; this.g.jalanan(4000, 'lolos dari patroli'); this.g.harian.mark('lolos');
  }
  private calmDown(): void { this.stars = 0; this.heat = 0; this.hidden = 0; this.grab = 0; for (const q of [...this.cops]) this.drop(q); for (let i = 0; i < 3; i++) this.d.hud.markers.delete(`patroli${i}`); }
  private busted(): void {
    const { hud, player, sound } = this.d, stars = this.stars, fine = Math.max(Math.min(Math.round((this.g.save.uang * 0.2) / 1000) * 1000, stars * 25000), 0);
    if (this.race) this.finish(0);
    this.calmDown();
    sound.done();
    const v = player.vehicle; if (v) { v.speed = 0; v.turbo = 0; }
    if (this.arcade) { this.over('Kena tangkap!'); return; }
    const pay = (n: number) => { this.g.save.uang = Math.max(this.g.save.uang - n, 0); hud.toast(n ? `Ditilang ${rupiah(n)}. Lain kali hati-hati, atau lebih gesit.` : 'Kali ini cuma ditegur. Untung!', 5); this.g.persist(); };
    const luck = clamp(0.35 + this.g.save.rep / 900 - stars * 0.08, 0.15, 0.8);
    hud.say('Patroli', 'Eureun heula! Badé ka mana ngebut-ngebut?', 'Berhenti dulu! Mau ke mana ngebut-ngebut?', [
      { text: fine ? `Bayar tilang ${rupiah(fine)}` : 'Maaf, Pak', run: () => pay(fine) },
      { text: `Minta maaf baik-baik (peluang ${Math.round(luck * 100)}%)`, run: () => { if (Math.random() < luck) { pay(0); return; } pay(Math.round(fine * 1.5)); this.g.life.rep(-5); } },
    ]);
  }

  // --- Tingkatan
  /** Banyak tingkat yang sudah lewat di mode ini. */
  level(id: Mode): number { return id === 'balap' ? COURSES.filter((c) => this.s.balap[c.id]?.place === 1).length : Math.min(this.s.lv?.[id] ?? 0, 5); }
  /** Sasaran berikutnya, untuk kartu di halaman depan. */
  aim2(id: Mode): string { const n = this.level(id); return n >= 5 ? 'Semua tingkat lewat, kejar rekor' : `Tingkat ${n + 1}: ${id === 'balap' ? this.upcoming.c.name : TINGKAT[id][n].text}`; }
  private pass(): void {
    const a = this.arcade!; (this.s.lv ??= {})[a.id] = Math.max(this.level(a.id), a.lv + 1);
    const cash = 4000 * (a.lv + 1); this.g.earn(cash, `tingkat ${a.lv + 1} lewat`, false); this.g.life.rep(3);
    this.over(a.lv >= 4 ? 'Tamat! Legenda Garut' : `Tingkat ${a.lv + 1} lewat!`, '', true);
  }

  // --- Mode seru
  /** Mulai satu mode dari halaman depan atau dari HP. */
  /** Tempat dan jam sebelum main cepat; dikembalikan saat pemain lanjut berkeliling. */
  asal: { x: number; z: number; jam: number } | null = null;
  /** Sedang main cepat, atau papan hasilnya masih terbuka. */
  get main(): boolean { return !!this.arcade || this.shown; }
  play(id: Mode, course = this.upcoming.c): void {
    const { player, hud } = this.d;
    if (!this.main) this.asal = { ...this.g.at, jam: this.d.atmosphere.hour };
    this.hideResult(); this.calmDown(); this.dropRace(); this.dropThief();
    if (player.vehicle) player.leave();
    const lv = id === 'balap' ? Math.max(COURSES.indexOf(course), 0) : this.level(id);
    this.arcade = { id, clock: id === 'copet' ? 80 + lv * 12 : 120, score: 0, course, lv };
    this.combo = this.score = this.fade = 0; this.turbo = 1; this.clock = Math.max(this.clock, 1);
    const at = id === 'balap' ? this.d.roadside(...course.stops[0]) : this.d.roadside(180, -42);
    player.place(at.x, at.z, 0); this.g.settle();
    if (id === 'balap') { this.begin(course); return; }
    if (id === 'domba') { this.ram(lv); return; }
    this.mount();
    const v = player.vehicle!, t = trackOf(this.d.graph, through(this.d.graph, COURSES[0].stops)).pts;
    // Mulai di awal ruas yang lurus: yang langsung tancap gas tidak menabrak gerobak di tikungan.
    const arah = (i: number, j: number) => Math.atan2(t[j].x - t[i].x, t[j].z - t[i].z), lurus = (i: number) => [20, 35, 50, 65].every((k) => Math.abs(Math.atan2(Math.sin(arah(i, i + k) - arah(i, i + 4)), Math.cos(arah(i, i + k) - arah(i, i + 4)))) < 0.05);
    let mulai = 4; while (mulai < t.length - 80 && !lurus(mulai)) mulai++; if (mulai >= t.length - 80) mulai = 4;
    const a = t[mulai], b = t[mulai + 4];
    v.place(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z)); player.position.set(v.x, v.y, v.z); player.camYaw = v.yaw;
    const m = MODES.find((q) => q.id === id)!;
    const goal = TINGKAT[id][lv]; if (id === 'copet') this.g.tebas.refill();
    hud.mission(lv < 5 ? `${m.name}, tingkat ${lv + 1}` : `${m.name}, tanpa batas`, goal ? `${goal.text}. ${m.note}.` : m.note); this.pop(goal ? `Tingkat ${lv + 1}: ${goal.text}` : 'Tanpa batas: kejar rekor!', 'besar'); this.d.sound.beep(true);
    if (id === 'kabur') this.crime(50 + lv * 14, 'Kamu ketahuan ngebut');
  }
  /** Adu ketangkasan domba di pamidangan. */
  private ram(lv: number): void {
    const k = this.g.kriya, { player, hud } = this.d, q = k.ringside; this.g.satwa?.load();
    player.place(q.x, q.z, q.yaw + Math.PI); this.g.settle();
    this.pop(lv < 5 ? `Tingkat ${lv + 1}: ${TINGKAT.domba[lv].text}` : 'Tanpa batas', 'besar'); hud.mission('Adu Domba', 'Kendalikan Si Jalu sampai lawannya roboh.');
    const go = (n: number): void => {
      if (this.arcade?.id !== 'domba') return;
      if (!k.ready && n < 80) { if (!n) hud.toast('Dombanya sedang digiring ke arena...', 4); setTimeout(() => go(n + 1), 250); return; }
      k.tanding((won, score) => { const a = this.arcade; if (a?.id !== 'domba') return; a.score = score; if (won && a.lv < 5) this.pass(); else this.over(won ? 'Menang lagi!' : 'Si Jalu roboh'); }, Math.min(lv, 4));
    };
    go(0);
  }
  /** Naikkan pemain ke motor pinjaman; false kalau ia sudah di atas motor. */
  private mount(): boolean {
    const { player, traffic, fleet } = this.d;
    if (player.vehicle?.kind === 'motor') return false;
    if (player.vehicle) player.leave();
    const v = this.lent ?? traffic.create('motor', new Color(0xb3261e), null, 'sport');
    if (!this.lent) { this.lent = v; fleet.push(v); this.e.solids.movers.add(v.box); }
    v.place(player.position.x, player.position.z, 0); player.enter(v);
    return true;
  }
  private jepit = 0;
  /** Main cepat: motor yang terjepit gerobak atau mobil parkir dikembalikan ke jalan terdekat yang kosong. */
  private bebaskan(dt: number): void {
    const { player, graph, traffic } = this.d, v = player.vehicle;
    this.jepit = this.arcade && !this.race && !this.shown && v?.kind === 'motor' && v.throttle > 0.3 && Math.abs(v.speed) < 1.2 ? this.jepit + dt : 0;
    if (!v || this.jepit < 2.5) return;
    this.jepit = 0; let best = Infinity, x = 0, z = 0, yaw = 0;
    for (const i of graph.within(v.x, v.z, 90)) for (const e of graph.nodes[i].edges) {
      if (e.road.foot || e.road.width < 5) continue;
      const a = graph.nodes[i], b = graph.nodes[e.to], dx = (b.x - a.x) / e.length, dz = (b.z - a.z) / e.length; if (dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw) < -0.2) continue;
      for (let t = 0; t <= e.length; t += 3) { const px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(px - v.x, pz - v.z); if (d < best && d > 3 && !traffic.drivers.some((o) => Math.hypot(o.v.x - px, o.v.z - pz) < o.v.spec.half[2] + 2.6)) { best = d; x = px; z = pz; yaw = Math.atan2(dx, dz); } }
    }
    if (best > 60) return;
    v.place(x, z, yaw); player.position.set(v.x, v.y, v.z); player.camYaw = v.yaw; this.pop('Balik ke jalan');
  }
  private play2(dt: number): void {
    const a = this.arcade; if (!a || this.shown || a.id === 'balap' || a.id === 'domba') return;
    if (a.lv < 5 && a.score + (a.id === 'gaspol' ? this.score : 0) >= TINGKAT[a.id][a.lv].goal && !this.thief?.over) { this.bank(); this.pass(); return; }
    if (a.id === 'kabur') {
      a.clock += dt; a.score += dt;
      const want = Math.min(50 + a.lv * 14 + (a.clock - 120) * (1.1 + a.lv * 0.18), 140); // makin lama makin banyak patroli
      if (this.heat < want) this.crime(want - this.heat, 'Bala bantuan datang');
      return;
    }
    a.clock -= dt;
    if (a.id === 'copet' && !this.thief) { this.steal(); }
    if (a.clock <= 0) { this.bank(); this.over('Waktu habis!'); }
  }
  /** Mode selesai: papan hasil dengan rekor dan pilihan berikutnya. */
  private over(title: string, note = '', passed = false): void {
    const a = this.arcade; if (!a) return;
    const m = MODES.find((q) => q.id === a.id)!, r = (this.s.rekor ??= {}), n = Math.round(a.score), old = r[a.id] ?? 0, best = n > old;
    if (a.id !== 'balap' && best) r[a.id] = n;
    const pay = a.id === 'kabur' ? Math.min(Math.round((n * 60) / 500) * 500, 6000) : 0; if (pay) this.g.jalanan(pay, 'kabur dari patroli');
    this.arcade = null; this.calmDown(); this.dropThief(); this.shown = true; this.locked = true;
    const v = this.d.player.vehicle; if (v) v.turbo = 0;
    byId('papan-judul').textContent = title;
    byId('papan-skor').textContent = a.id === 'balap' ? note.split('|')[0] : m.unit(n);
    byId('papan-rekor').textContent = a.id === 'balap' ? note.split('|')[1] ?? '' : best ? 'Rekor baru!' : `Rekormu ${m.unit(old)}`;
    const won = a.id === 'balap' && title === 'Juara!', done = this.level(a.id), up = (passed || won) && done < 5;
    byId('papan-tingkat').innerHTML = [0, 1, 2, 3, 4].map((i) => `<i class="${i < done ? 'lewat' : i === done ? 'kini' : ''}"></i>`).join('') + `<span>${done >= 5 ? `${PANGKAT[4]}, semua tingkat lewat` : `${PANGKAT[done]}. ${this.aim2(a.id)}`}</span>`;
    byId('papan-lagi').textContent = up ? `Lanjut tingkat ${done + 1}` : done >= 5 ? 'Main lagi, kejar rekor' : a.id === 'balap' ? 'Balapan lagi' : `Coba lagi tingkat ${done + 1}`;
    byId('papan-lagi').onclick = () => this.play(a.id, a.id === 'balap' ? this.upcoming.c : a.course);
    byId('papan').hidden = false; byId('papan-lagi').focus({ preventScroll: true });
    if ((best && n) || passed) this.d.sound.music.sting('sukses');
    this.g.persist();
  }
  hideResult(): void { this.shown = false; byId('papan').hidden = true; }
  /** Berhenti dari mode seru dan kembali berkeliling. */
  roam(): void { this.arcade = null; this.hideResult(); this.calmDown(); this.dropRace(); this.dropThief(); this.mark(); this.g.idle(); this.g.reroute(); }
  private dropRace(): void { this.after = null; const r = this.race; if (!r) return; for (const f of r.foes) f.dispose(); this.race = null; this.gate.visible = false; this.d.hud.markers.delete('garis'); }
  private dropThief(): void { if (!this.thief) return; this.thief.r.dispose(); if (this.thief.body) this.d.crowd.drop(this.thief.body); this.thief = null; this.d.hud.markers.delete('copet'); }

  // --- Balapan
  /** Peringkat balapan terakhir; 0 = tidak selesai. */
  place = 0;
  begin(c: Course, rival = ''): void {
    const { hud, graph, traffic, player, sound } = this.d;
    if (this.race || this.g.job) { hud.toast('Selesaikan pekerjaan sekarang dulu.'); return; }
    const nodes = through(graph, c.stops), track = nodes.length ? trackOf(graph, nodes) : null;
    if (!track || track.pts.length < 120) { hud.toast('Lintasannya sedang ditutup.'); return; }
    this.g.ojol.rest();
    if (this.mount()) hud.toast('Panitia meminjamkan motor balap.', 3);
    const foes = Array.from({ length: c.rivals }, (_, i) => new Racer(traffic, this.e.solids, rival || NAMES[(i + Math.max(COURSES.indexOf(c), 0) * 2) % NAMES.length], TINT[i % TINT.length], 'sport', by(FACES[(i + Math.max(COURSES.indexOf(c), 0) * 2) % FACES.length])));
    foes.forEach((f, i) => { f.nerve = c.nerve + (i / foes.length - 0.5) * 0.2; f.limit = c.pace + i * 0.8; f.put(track, 5 + Math.floor((i + 1) / 2) * 2, i % 2 ? 1.5 : -1.5); });
    const v = player.vehicle!, a = track.pts[3], b = track.pts[6];
    v.place(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z)); player.position.set(v.x, v.y, v.z); player.camYaw = v.yaw;
    this.race = { c, track, foes, at: 3, cp: Math.min(CP, track.pts.length - 3), clock: 0, count: 3.6, place: foes.length + 1, end: 0, out: 0, done: [] };
    this.turbo = 1; this.locked = true;
    hud.markers.delete('balapan'); hud.markers.delete('tanda');
    this.aim(); this.g.settle(); sound.ping();
    hud.mission(c.name, `${(track.length / 1000).toFixed(1).replace('.', ',')} km, lawan ${foes.map((f) => f.name).join(', ')}.`);
  }
  private aim(): void {
    const r = this.race!, i = r.cp, p = r.track.pts[i], q = r.track.pts[Math.max(i - 3, 0)], last = i >= r.track.pts.length - 4;
    this.d.hud.markers.set('garis', { x: p.x, z: p.z, color: last ? '#ffd24a' : '#ff5a3c', label: last ? 'FINIS' : 'Pos' });
    this.gate.visible = true; this.gate.position.set(p.x, this.e.height(p.x, p.z), p.z); this.gate.rotation.y = Math.atan2(p.x - q.x, p.z - q.z);
    this.g.reroute();
  }
  private lap(dt: number): void {
    const r = this.race; if (!r) return;
    const { player, sound, hud, traffic } = this.d, p = player.position, wet = env.wet.value, v = player.vehicle;
    if (r.count > -1) {
      const was = Math.ceil(r.count); r.count -= dt; const now = Math.ceil(r.count);
      if (now !== was && now >= 0 && now < 4) { this.pop(now ? String(now) : 'GASPOL!', 'besar'); sound.beep(now === 0); }
    }
    const go = r.count <= 0;
    if (go) r.clock += dt;
    if (go) r.at = Math.min(Racer.locate(r.track, p.x, p.z, r.at, 40), r.cp + 10);
    for (const f of r.foes) {
      const lead = f.at - r.at; // karet: yang jauh di depan mengendur, yang tertinggal menyusul
      f.v.power = clamp(1.05 + r.c.nerve * 0.18 - lead * 0.0045, 0.8, 1.6); const own = r.c.pace + r.foes.indexOf(f) * 0.8; f.limit = clamp(own - lead * 0.05, own * 0.72, own * 1.22);
      if (f.done) { if (!r.done.includes(f)) r.done.push(f); f.toward(f.v.x + Math.sin(f.v.yaw) * 9, f.v.z + Math.cos(f.v.yaw) * 9, 0, dt, wet, player.push, p); } else f.follow(dt, wet, player.push, this.hazards(f, v), p, !go);
    }
    if (!go || r.end) { if (r.end && (r.end -= dt) <= 0) { for (const f of r.foes) f.dispose(); this.race = null; this.mark(); if (this.after) { this.over(...this.after); this.after = null; } } return; }
    const goal = r.track.pts[r.cp];
    if (r.at >= r.cp - 4 && Math.hypot(goal.x - p.x, goal.z - p.z) < 16) {
      if (r.cp >= r.track.pts.length - 4) { this.finish(r.done.length + 1); return; }
      r.cp = Math.min(r.cp + CP, r.track.pts.length - 3); if (r.track.pts.length - 3 - r.cp < 24) r.cp = r.track.pts.length - 3;
      this.turbo = Math.min(this.turbo + 0.08, 1); sound.click(); this.aim();
    }
    // Terjepit motor parkir atau gerobak: setelah 2,5 detik gasnya tidak menghasilkan apa-apa, kembalikan ke lintasan.
    r.jepit = v && v.throttle > 0.3 && Math.abs(v.speed) < 1.2 ? (r.jepit ?? 0) + dt : 0;
    if (v && r.jepit > 2.5) {
      // Titik lintasan terdekat yang benar-benar kosong, supaya tidak ditaruh lagi di belakang mobil yang sama.
      const P = r.track.pts, kosong = (q: { x: number; z: number }) => !traffic.drivers.some((o) => Math.hypot(o.v.x - q.x, o.v.z - q.z) < o.v.spec.half[2] + 2.6) && !r.foes.some((o) => Math.hypot(o.v.x - q.x, o.v.z - q.z) < 2.5);
      let i = r.at; while (i < Math.min(r.at + 24, r.cp) && !kosong(P[i])) i++;
      const a = P[i], b = P[Math.min(i + 3, P.length - 1)]; r.jepit = 0;
      v.place(a.x, a.z, Math.atan2(b.x - a.x, b.z - a.z)); player.position.set(v.x, v.y, v.z); player.camYaw = v.yaw; this.pop('Balik ke lintasan');
    }
    r.place = 1 + r.done.length + r.foes.filter((f) => !r.done.includes(f) && f.at > r.at).length;
    r.out = !v || v.kind !== 'motor' || Math.hypot(r.track.pts[r.at].x - p.x, r.track.pts[r.at].z - p.z) > 60 ? r.out + dt : 0;
    if (r.out > 10 || (r.done.length === r.foes.length && r.done.length && r.track.pts.length - r.at > 260)) { hud.toast('Kamu keluar dari balapan.', 4); this.finish(0); }
  }
  /** `place` 0 = tidak selesai. */
  private finish(place: number): void {
    const r = this.race; if (!r || r.end) return;
    this.place = place; if (place) this.g.jadwal.catat('bebas', 2);
    const { hud, sound } = this.d, n = r.foes.length + 1, old = this.s.balap[r.c.id];
    r.end = place ? 5 : 0.01; this.gate.visible = false; hud.markers.delete('garis'); this.g.reroute();
    const won = place === 1, pay = place === 1 ? r.c.prize : place === 2 ? r.c.prize * 0.45 : place === 3 ? r.c.prize * 0.2 : 0, again = old?.place === 1;
    if (place) {
      this.pop(won ? 'JUARA!' : `Finis ke-${place}`, 'besar');
      const cash = Math.round((pay * (again ? 0.25 : 1)) / 500) * 500;
      if (cash) this.g.earn(cash, `balapan ${r.c.name}`);
      const record = !old?.best || r.clock < old.best;
      this.s.balap[r.c.id] = { best: record ? r.clock : old!.best, place: Math.min(old?.place ?? 99, place) };
      const next = this.upcoming.c;
      if (this.arcade) { const t = `${won ? 'Juara 1' : `Peringkat ${place} dari ${n}`}|${r.c.name}, waktu ${time(r.clock)}${record ? ', rekor baru' : ''}${won && next !== r.c ? `. Berikutnya: ${next.name}` : ''}`; r.end = 2.6; this.after = [won ? 'Juara!' : 'Finis!', t]; }
      else hud.reward(won ? `Juara ${r.c.name}` : `Finis ke-${place} dari ${n}`, [cash ? `+${rupiah(cash)}` : 'Belum dapat hadiah', `Waktu ${time(r.clock)}${record ? ', rekor baru' : `, rekor ${time(old!.best)}`}`, won && next !== r.c ? `Berikutnya: ${next.name}, hadiah ${rupiah(next.prize)}` : won ? 'Semua lintasan sudah kamu kuasai' : 'Coba lagi, turbonya dihemat buat jalan lurus']);
      if (won) { this.g.life.rep(12); sound.music.sting('sukses'); this.g.harian.mark('balap'); } else sound.done();
      this.g.persist();
      if (won) (this.s.rekor ??= {}).balap = Object.values(this.s.balap).filter((q) => q.place === 1).length;
      const h = this.d.atmosphere.hour;
      if (!this.arcade && Math.random() < (h > 18 || h < 5 ? 0.6 : 0.25)) setTimeout(() => { if (!this.stars) this.crime(60, 'Razia balap liar'); }, 6500);
    }
    if (!place && this.arcade?.id === 'balap') this.over('Balapan batal', 'Tidak finis|Keluar dari lintasan');
    this.g.idle();
  }

  // --- Copet
  private events(dt: number, v: Vehicle | null): void {
    if (!this.arcade && !this.s.ajak && this.g.save.cerita.m >= 4 && !this.g.cerita.playing && this.clock > 30) { this.s.ajak = true; this.g.cerita.onMessage?.('maman', 'Sép, di Jalan Ahmad Yani aya balapan motor! Titik start-nya tanda merah di peta. Motornya dipinjami panitia, juaranya dapat Rp60.000. Berani teu?'); }
    if (!v || v.kind !== 'motor' || this.arcade || this.busy || this.g.job || this.g.cerita.playing || this.g.ojol.on) return;
    this.calm += dt;
    if (this.calm < this.nextEvent) return;
    this.calm = 0; this.nextEvent = 170 + Math.random() * 140;
    this.steal();
  }
  /** Mulai kejadian copet di depan pemain. */
  steal(): void {
    const { graph, player, hud, traffic, sound, crowd } = this.d, p = player.position, f = player.vehicle ?? { yaw: player.camYaw };
    const pick = [...graph.within(p.x, p.z, 110)].filter((i) => { const n = graph.nodes[i], dx = n.x - p.x, dz = n.z - p.z, d = Math.hypot(dx, dz); return d > 14 && (dx * Math.sin(f.yaw) + dz * Math.cos(f.yaw)) / d > 0.35 && n.edges.some((e) => traffic.usable(e)); });
    // Yang terdekat di depan, supaya pengejaran langsung mulai
    pick.sort((a, b) => Math.hypot(graph.nodes[a].x - p.x, graph.nodes[a].z - p.z) - Math.hypot(graph.nodes[b].x - p.x, graph.nodes[b].z - p.z));
    let t: Track | null = null;
    for (const from of pick.slice(0, 6)) if ((t = this.escape(from))) break;
    if (!t) { this.nextEvent = 25; return; }
    const r = new Racer(traffic, this.e.solids, 'Copet', 0x9c1420, 'bebek', by('yayan'));
    r.nerve = 0.9 + this.hard * 0.02; r.limit = 14.5; r.v.power = 1.1; r.put(t, 2, 0.8);
    this.thief = { r, meter: 0, lost: 0, time: 0, over: 0, kick: 5, body: null }; this.g.tebas.refill();
    const w = crowd.people.filter((q) => !q.info.child && !q.puppet).sort((a, b) => Math.hypot(a.x - r.v.x, a.z - r.v.z) - Math.hypot(b.x - r.v.x, b.z - r.v.z))[0];
    if (w) { void sound.speech.say(w.info.model, 'pukul.1', w.actor.root, (s) => { w.actor.talking = s; }); hud.subtitle(w.info.name, 'Copét! Copét! Tulungan!', 3); }
    this.caught = false; this.pop('COPET!', 'besar rugi'); if (!this.arcade) hud.toast('Kejar motor merah itu! Dekati dari samping, lalu tinju, sapu, atau lempar dodol.', 6); sound.ping();
  }
  private escape(from: number): Track | null {
    const { graph } = this.d, a = graph.nodes[from], far = [...graph.within(a.x, a.z, 1300)].filter((i) => Math.hypot(graph.nodes[i].x - a.x, graph.nodes[i].z - a.z) > 600 && graph.nodes[i].edges.some((e) => e.road.width >= 6));
    for (let k = 0; k < 4 && far.length; k++) { const path = graph.route(from, far[Math.floor(Math.random() * far.length)], true); if (path.length > 5) return trackOf(graph, path); }
    return null;
  }
  /** Tingkat kesulitan copet, 0-5. */
  private get hard(): number { return this.arcade?.id === 'copet' ? this.arcade.lv : 1; }
  get chasing(): boolean { return !!this.thief; }
  /** Copet terakhir tertangkap? */
  caught = false;
  /** Motor copet yang masih bisa dipukul. */
  get quarry(): Vehicle | null { return this.thief && !this.thief.over ? this.thief.r.v : null; }
  shout(text: string, sour = false): void { this.pop(text, sour ? 'rugi' : ''); }
  /** Copet kena pukul dari samping; pas ia mau menendang, pukulannya dua kali lebih telak. */
  hurt(n: number, side: number, text: string): boolean {
    const t = this.thief; if (!t || t.over) return false;
    const counter = t.kick < 0.8, k = n * (counter ? 2 : 1) / (1 + this.hard * 0.13);
    t.meter = clamp(t.meter + k, 0, 1); t.r.daze = 0.7; t.r.v.speed *= counter ? 0.5 : 0.72; t.r.v.yaw -= side * 0.1; if (counter) t.kick = 4;
    this.pop(counter ? `KONTRA! ${text}` : text); this.turbo = Math.min(this.turbo + 0.12, 1);
    if (Math.random() < 0.45) this.d.hud.subtitle('Copet', ['Aduh! Euy, sakit!', 'Ampun! Tapi moal eureun!', 'Woy, éta sapu saha?!', 'Curang! Maké dodol!'][Math.floor(Math.random() * 4)], 2, ['Aduh! Sakit, tahu!', 'Ampun! Tapi tidak bakal berhenti!', 'Woy, itu sapu siapa?!', 'Curang! Pakai dodol!'][0]);
    return true;
  }
  private chase(dt: number): void {
    const t = this.thief; if (!t) return;
    const { player, hud, sound, graph } = this.d, { r } = t, p = player.position, d = Math.hypot(r.v.x - p.x, r.v.z - p.z), v = player.vehicle;
    if (t.over) { t.over -= dt; r.toward(r.v.x + Math.sin(r.v.yaw), r.v.z + Math.cos(r.v.yaw), 0, dt, 0, player.push, p); if (t.over <= 0) { r.dispose(); if (t.body) this.d.crowd.drop(t.body); this.thief = null; } return; }
    t.time += dt;
    if (r.done || !r.track) { const n = this.escape(graph.nearest(r.v.x, r.v.z)); if (n) { r.track = n; r.at = 0; } }
    r.limit = t.time < 5 ? 8 : d < 14 ? 14.6 + this.hard * 0.5 : d > 60 ? 10 : 12.5; // sempat dikejar dulu, lalu ia tancap gas
    r.follow(dt, env.wet.value, player.push, this.hazards(r), p);
    hud.markers.set('copet', { x: r.v.x, z: r.v.z, color: '#ff3b2f', label: 'Copet' });
    const hit = v && d < 3 && v.bump > 1.2;
    t.meter = clamp(t.meter + (hit ? 0.2 : d < 5 ? dt * 0.07 : d < 11 ? dt * 0.02 : -dt * 0.02), 0, 1);
    if (hit) { sound.hit(0.8); this.pop('Senggol!'); }
    // Ditempel dari samping, copet menendang balik: ada aba-aba dulu, dan bisa dihindari dengan menjauh.
    if (v && t.time > 5) {
      const near = d < 2.5, was = t.kick; t.kick = near ? t.kick - dt : Math.max(t.kick, 1.6);
      if (was > 0.8 && t.kick <= 0.8 && near) { this.pop('Awas, dia mau nendang!', 'rugi'); sound.ping(); }
      if (t.kick <= 0) { t.kick = Math.max(4.6 - this.hard * 0.4, 2.6); const side = Math.sign((p.x - r.v.x) * Math.cos(r.v.yaw) - (p.z - r.v.z) * Math.sin(r.v.yaw)) || 1; Tebas.shove(this.d, side); Tebas.tire(this.g); sound.hit(0.9); this.pop('Kena tendang!', 'rugi'); t.meter = Math.max(t.meter - 0.06, 0); }
    }
    t.lost = d > 150 ? t.lost + dt : 0;
    if (t.meter >= 1) {
      this.caught = true; t.over = 5; hud.markers.delete('copet');
      // Copetnya terjungkal dari motor.
      { const at = { x: r.v.x + Math.cos(r.v.yaw) * 1.1, z: r.v.z - Math.sin(r.v.yaw) * 1.1 }, sp = Math.max(r.v.speed, 3); r.unseat(); sound.drop(); sound.crash(5);
        const b = t.body = this.d.crowd.cast('yayan', at.x, at.z, r.v.yaw, 'tokoh'); let c = 0; b.actor.play('fall', true, 0.06); hud.subtitle('Copet', 'Ampun, A! Nyerah! Ieu dompétna!', 3, 'Ampun, Bang! Nyerah! Ini dompetnya!');
        const yaw = r.v.yaw; b.puppet = (q) => { c += q; const k = Math.max(1 - c * 1.5, 0) * sp * 0.6; b.want.x = Math.sin(yaw) * k; b.want.z = Math.cos(yaw) * k; return null; }; }
      this.g.tabrak.fx.puff(new Vector3(r.v.x, r.v.y + 0.3, r.v.z), 6, [0.62, 0.55, 0.46]); this.g.reroute(); this.s.copet++;
      this.pop('Copetnya ketangkep!', 'besar'); this.turbo = 1; this.g.life.rep(this.arcade ? 2 : 15); this.g.harian.mark('copet'); if (this.arcade) { t.over = 2.8; this.arcade.score++; this.arcade.clock += 25; }
      this.g.jalanan((this.arcade ? 2000 : 8000) + Math.round(Math.max(60 - t.time, 0) / 10) * 500, 'hadiah nangkep copet'); sound.music.sting('sukses'); this.g.persist();
    } else if (t.lost > 4 || t.time > 150) { hud.markers.delete('copet'); this.g.reroute(); hud.toast('Copetnya kabur. Nanti juga ada lagi.', 4); r.dispose(); this.thief = null; }
  }

  /** Penghalang untuk pengemudi buatan sini. */
  private hazards(me: Racer, player: Vehicle | null = null): Hazard[] {
    const out: Hazard[] = [], add = (v: Vehicle) => { if (v !== me.v && Math.abs(v.x - me.v.x) < 30 && Math.abs(v.z - me.v.z) < 30) for (const k of v.spec.half[2] > 1.2 ? [-0.6, 0.6] : [0]) out.push({ x: v.x + Math.sin(v.yaw) * v.spec.half[2] * k, z: v.z + Math.cos(v.yaw) * v.spec.half[2] * k, r: v.spec.half[0] }); };
    for (const q of this.d.traffic.drivers) add(q.v);
    for (const q of this.cars) add(q);
    if (player) add(player);
    return out;
  }
  /** Motor pinjaman panitia hilang setelah ditinggal jauh. */
  private gone(): void {
    const v = this.lent, { player, fleet } = this.d;
    if (!v || this.race || player.vehicle === v || Math.hypot(v.x - player.position.x, v.z - player.position.z) < 70) return;
    this.e.solids.movers.delete(v.box); fleet.splice(fleet.indexOf(v), 1); v.remove(); this.lent = null;
  }

  // --- Papan
  private board(dt: number, v: Vehicle | null): void {
    this.hudAt -= dt;
    if (this.hudAt > 0) return;
    this.hudAt = 0.08;
    const r = this.race;
    byId('aksi').hidden = !v;
    if (v) { byId('turbo-isi').style.width = `${Math.round(this.turbo * 100)}%`; byId('aksi').classList.toggle('nyala', v.turbo > 0.3); byId('combo').textContent = this.combo > 0 && this.score ? `x${this.combo}  ${this.score.toLocaleString('id-ID')}` : ''; byId('combo-sisa').style.width = `${Math.round(clamp(this.fade / 5, 0, 1) * 100)}%`; }
    byId('bintang').hidden = !this.stars;
    if (this.stars) { byId('bintang').textContent = '★★★'.slice(0, this.stars) + '☆☆☆'.slice(this.stars); byId('bintang').classList.toggle('sembunyi', this.hidden > 1.5); }
    const box = byId('lomba'), t = this.thief && !this.thief.over ? this.thief : null;
    box.hidden = !(r && !r.end) && !t && this.grab < 0.2;
    if (this.grab >= 0.2) { byId('lomba-besar').textContent = 'Jalan!'; byId('lomba-kecil').textContent = 'Patroli hampir menangkapmu'; byId('lomba-isi').style.width = `${Math.round((this.grab / 1.5) * 100)}%`; }
    else if (r && !r.end) { byId('lomba-besar').textContent = `${r.place}/${r.foes.length + 1}`; byId('lomba-kecil').textContent = time(r.clock); byId('lomba-isi').style.width = `${Math.round((r.at / r.track.pts.length) * 100)}%`; }
    else if (this.arcade && this.arcade.id !== 'balap') { const a = this.arcade, k = a.id === 'kabur'; box.hidden = false; byId('lomba-besar').textContent = a.id === 'gaspol' ? Math.round(a.score).toLocaleString('id-ID') : String(Math.floor(a.score)); byId('lomba-kecil').textContent = k ? 'detik bertahan' : `Sisa ${Math.max(Math.ceil(a.clock), 0)} detik`; byId('lomba-isi').style.width = `${Math.round((t ? t.meter : k ? Math.min(this.heat / 140, 1) : a.clock / 120) * 100)}%`; }
    else if (t) { byId('lomba-besar').textContent = 'Copet'; byId('lomba-kecil').textContent = 'Tinju atau pakai barang'; byId('lomba-isi').style.width = `${Math.round(t.meter * 100)}%`; }
  }

  // --- Papan loncat
  private buildRamps(): void {
    const { graph, map } = this.d, { solids, scene, height } = this.e, hx = 1.2, hz = 3.3, h = 1.3, pos: number[] = [], nor: number[] = [], tone: number[] = [], idx: number[] = [];
    const quad = (p: number[][], c: number[]) => { const [a, b, , e] = p, u = b.map((v, i) => v - a[i]), w = e.map((v, i) => v - a[i]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...n) || 1, s = pos.length / 3; for (const q of p) { pos.push(...q); nor.push(n[0] / l, n[1] / l, n[2] / l); tone.push(...c); } idx.push(s, s + 1, s + 2, s, s + 2, s + 3); };
    const used: { x: number; z: number }[] = [], box = map.luar?.box ?? [-500, 500, -500, 500];
    graph.nodes.forEach((n, i) => n.edges.forEach((e) => {
      const m = graph.nodes[e.to]; if (e.to < i || e.road.foot || e.road.bridge || e.road.width < 9 || e.length < 62) return;
      const x = (n.x + m.x) / 2, z = (n.z + m.z) / 2;
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || used.some((q) => Math.hypot(q.x - x, q.z - z) < 380) || used.length >= 16) return;
      used.push({ x, z });
      const rot = Math.atan2(m.x - n.x, m.z - n.z) + (e.road.oneway && !e.forward ? Math.PI : 0), c = Math.cos(rot), s = Math.sin(rot);
      solids.slopes.push({ x, z, c, s, hx, hz, h });
      this.ramps.push({ id: `${Math.round(x)},${Math.round(z)}`, x, z });
      const P = (u: number, v: number, up: number) => { const X = x + u * c + v * s, Z = z - u * s + v * c; return [X, height(X, Z) + up, Z]; }, y = (v: number) => (h * (v + hz)) / (2 * hz) + 0.02;
      for (let k = 0; k < 6; k++) { const a = -hz + (k * 2 * hz) / 6, b = a + (2 * hz) / 6; quad([P(-hx, b, y(b)), P(hx, b, y(b)), P(hx, a, y(a)), P(-hx, a, y(a))], k % 2 ? [0.86, 0.62, 0.05] : [0.1, 0.1, 0.11]); }
      for (const q of [-1, 1]) quad([P(q * hx, -hz, 0), P(q * hx, hz, 0), P(q * hx, hz, y(hz)), P(q * hx, -hz, 0.02)], [0.34, 0.2, 0.1]);
      quad([P(-hx, hz, 0), P(hx, hz, 0), P(hx, hz, y(hz)), P(-hx, hz, y(hz))], [0.55, 0.06, 0.04]);
    }));
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setAttribute('warna', new BufferAttribute(new Float32Array(tone), 3)); g.setIndex(idx);
    const m = new MeshStandardNodeMaterial({ roughness: 0.7, side: DoubleSide }); m.colorNode = attribute<'vec3'>('warna', 'vec3');
    const mesh = new Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = true; if (idx.length) scene.add(mesh);
  }
  /** Tempat pemain muncul ulang tidak dipakai; disediakan untuk uji. */
  get state(): { stars: number; race: Race | null; thief: boolean; combo: number; cops: number; meter: number } { return { stars: this.stars, race: this.race, thief: !!this.thief, combo: this.combo, cops: this.cops.length, meter: this.thief?.meter ?? 0 }; }
}
export const time = (s: number): string => `${Math.floor(s / 60)}.${String(Math.floor(s % 60)).padStart(2, '0')},${Math.floor((s % 1) * 10)}`;

/** Gapura pos: dua tiang dan spanduk menyala. */
function gateMesh(): Mesh {
  const parts: [number, number, number, number, number, number][] = [[-5.4, 2.4, 0, 0.22, 4.8, 0.22], [5.4, 2.4, 0, 0.22, 4.8, 0.22], [0, 4.6, 0, 11, 0.7, 0.16]], pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (const [x, y, z, w, h, d] of parts) { const b = new BoxGeometry(w, h, d).translate(x, y, z), s = pos.length / 3; pos.push(...(b.getAttribute('position').array as Float32Array)); nor.push(...(b.getAttribute('normal').array as Float32Array)); for (const i of b.index!.array) idx.push(i + s); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx);
  const m = new Mesh(g, new MeshStandardNodeMaterial({ color: 0xff5a2a, emissive: new Color(0xff4a1a), emissiveIntensity: 1.3, roughness: 0.5 }));
  m.frustumCulled = false; return m;
}
