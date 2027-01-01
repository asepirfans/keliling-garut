import { hemat } from '../core/berkas.ts';
import { Perhatian, type Hal } from '../actor/perhatian.ts';
import { Color, Vector3, type Scene } from 'three/webgpu';
import type { Building } from '../../shared/map-types.ts';
import type { Terrain } from '../../shared/heightfield.ts';
import { Actor, loadModel, type ClipName, type Sex } from '../actor/actor.ts';
import { pushOut } from '../player/collide.ts';
import type { Shelter } from '../world/shelter.ts';
import type { Solids } from '../world/solids.ts';
import { Glide, wrap } from '../core/spring.ts';
import { Distant } from './distant.ts';
import type { NavHub as Nav, Point } from './nav.ts';
import { Bengkel, Gigit, Kipas, Makan, Minum, Sapu, Sendok, type Laku } from '../actor/laku.ts';

export type Kerja = 'sate' | 'kuah' | 'mangkuk' | 'liwet' | 'sapu' | 'montir' | 'teh' | 'kopi' | 'camilan';
const endless = <T extends Makan>(l: T): T => { l.endless = true; l.t = Math.random() * 2; return l; };
const KERJA: Record<Kerja, () => Laku> = { sate: () => new Kipas(), kuah: () => new Sendok(), mangkuk: () => endless(new Makan('kuah', 9)), liwet: () => endless(new Makan('nasi', 9)), sapu: () => new Sapu(), montir: () => new Bengkel(), teh: () => new Minum('teh', 40), kopi: () => new Minum('cangkir', 40), camilan: () => new Gigit('kerupuk') };

export interface PersonInfo { model: string; name: string; female: boolean; sex: Sex; old: boolean; child: boolean; scale: number }
const who = (model: string, name: string, sex: Sex, scale: number, extra: { old?: boolean; child?: boolean } = {}): PersonInfo => ({ model, name, sex, female: sex === 'f', scale, old: false, child: false, ...extra });
/** Skala menyesuaikan tinggi rata-rata: modelnya 1,74-1,83 m (pria) dan 1,55-1,66 m (wanita). */
export const PEOPLE: PersonInfo[] = [
  who('dadang', 'Kang Dadang', 'm', 0.93), who('ujang', 'Mang Ujang', 'm', 0.915), who('haji', 'Pa Haji', 'm', 0.93, { old: true }), who('cecep', 'Cecep', 'm', 1, { child: true }),
  who('neng', 'Neng Rani', 'f', 0.95), who('euis', 'Teh Euis', 'f', 0.98), who('emak', 'Emak', 'f', 0.97, { old: true }), who('rina', 'Rina', 'f', 0.96),
  who('siti', 'Siti', 'f', 1, { child: true }), who('jajang', 'Kang Jajang', 'm', 0.94), who('maman', 'Mang Maman', 'm', 0.92), who('lilis', 'Lilis', 'f', 1, { child: true }),
  who('yayan', 'Yayan', 'm', 0.94), who('rizki', 'Rizki', 'm', 0.95), who('iwan', 'Juragan Iwan', 'm', 0.94), who('pardi', 'Pa Pardi', 'm', 0.93, { old: true }), who('dedi', 'Dedi', 'm', 0.96), who('satpam', 'Pak Satpam', 'm', 0.95),
  who('imas', 'Bu Imas', 'f', 0.96), who('wulan', 'Wulan', 'f', 0.94), who('lia', 'Lia', 'f', 0.96), who('santi', 'Santi', 'f', 0.95), who('agus', 'Agus', 'm', 1, { child: true }),
  who('parkir', 'Kang Parkir', 'm', 0.94), who('ojol', 'Aa Ojol', 'm', 0.94), who('jek', 'Bang Jek', 'm', 0.93), who('jamu', 'Mbak Jamu', 'f', 0.97), who('kopi', 'Teh Kopi', 'f', 0.95), who('pns', 'Pa Dinas', 'm', 0.94), who('kuli', 'Mang Odang', 'm', 0.93), who('polisi', 'Petugas patroli', 'm', 0.96),
  who('udin', 'Udin', 'm', 0.935), // tambahan selalu di ujung: nomor orang dipakai di penempatan
];
/** Nomor orang menurut nama modelnya. */
export const by = (model: string): number => PEOPLE.findIndex((p) => p.model === model);
/** Tokoh cerita tidak berkeliaran sebagai pejalan kaki biasa. */
const STARS = new Set(['iwan', 'dedi', 'satpam', 'yayan', 'polisi', 'ojol', 'jek']);
/** Tokoh cerita yang wajahnya gampang dikenali tidak boleh punya kembaran yang jalan-jalan di kota. */
const TOKOH = new Set(['udin', 'euis', 'emak', 'haji', 'maman', 'jajang', 'pardi', 'kuli']);
const FOLK = PEOPLE.flatMap((p, i) => (STARS.has(p.model) || TOKOH.has(p.model) ? [] : [i]));
/** Cukup untuk halaman depan; disusul LALU begitu tombol mulai tampil. */
export const FIRST = ['dadang', 'neng', 'ujang'];
export const LALU = ['euis', 'maman', 'rina', 'rizki', 'cecep', 'imas', 'pns'];
export const ADULTS = PEOPLE.flatMap((p, i) => (p.child || ['polisi', 'ojol', 'jek'].includes(p.model) ? [] : [i]));
export const RIDERS = [...['ojol', 'jek', 'jajang', 'rizki', 'ojol', 'rina', 'wulan', 'jek', 'pns', 'neng'].map(by)];

const NAMES = { m: ['Kang Deni', 'Kang Yusup', 'Aa Irfan', 'Kang Hendra', 'Aa Gilang', 'Kang Tatang', 'Aa Fajar', 'Kang Wawan', 'Aa Rian', 'Kang Asep Sunandar'], f: ['Teh Nia', 'Teh Yanti', 'Teh Dewi', 'Neng Tia', 'Teh Lina', 'Neng Ayu', 'Teh Rosi', 'Neng Fitri', 'Teh Mira', 'Teh Ani'], om: ['Pa Ojo', 'Aki Uju', 'Pa Dayat', 'Pa Sobari'], of: ['Bi Enok', 'Nini Icih', 'Bu Tati', 'Bi Yoyoh'], cm: ['Ujang Rafi', 'Dafa', 'Rizal', 'Bagas'], cf: ['Nisa', 'Salma', 'Zahra', 'Putri'] };
const stranger = (p: PersonInfo): PersonInfo => { const l = NAMES[`${p.child ? 'c' : p.old ? 'o' : ''}${p.sex}`]; return { ...p, name: l[Math.floor(Math.random() * l.length)] }; };
const USED = ['salam', 'stroll', 'walk', 'santai', 'lari', 'idle', 'idle2', 'idle3', 'breathe', 'look', 'wait', 'sit', 'sit2', 'eat', 'talk', 'talk2', 'talk3', 'listen', 'laugh', 'text', 'wave', 'drink'];
type Spot = Shelter['spots'][number];
export interface Person {
  info: PersonInfo; actor: Actor; x: number; z: number; mode: 'walk' | 'stay'; pace: number; pause: number;
  /** Tetap ada selama pemain di sekitar, mis. penjual. */
  role: string | null; home: { x: number; z: number; yaw: number; pose: ClipName | null; lift: number } | null; greeted: number; busy: number;
  /** Membawa payung saat hujan. */
  /** Tempat ia terakhir berangkat: jalan pulang kalau di depan mentok. */
  dari?: Point;
  /** Berapa kali berturut-turut jalurnya dihitung ulang tanpa maju. */
  macet?: number;
  brolly: boolean; refuge: Spot | null; away: boolean; stuck: number; lift: number;
  path: Point[]; leg: number; glide: Glide; want: Point; spin: number; dodge: number; sway: number; calm: number; look: number; scare: number;
  /** Digerakkan sistem lain (berkelahi, cerita): mengisi `want`, mengembalikan arah hadap. */
  puppet: ((dt: number) => number | null) | null;
  /** Sisa detik lari menjauh. */
  flee: number;
  /** Yang sedang menarik matanya. */
  eyes?: Perhatian; spot?: Vector3;
  /** Teman jalan: berjalan di sampingnya. */
  mate: Person | null; side: number;
  /** Panjang langkah yang sudah ditempuh, untuk pose jauh. */
  walked: number; seed: number;
  /** Kegiatan tangan yang selalu ia kerjakan. */
  task?: Kerja;
  /** Sedang melayani pemain: benda di tangannya diatur dari luar. */
  serving?: boolean;
}
export interface Post { task?: Kerja; leisure?: boolean; x: number; z: number; yaw: number; pose: ClipName | null; role: string; lift?: number; model?: number; id: number }
const BODY = 0.27;

/** Warga: pejalan kaki di tepi jalan dan orang yang punya tempat (penjual, pelanggan, teman ngobrol). */
export class Crowd {
  readonly people: Person[] = [];
  walkers = 12;
  /** Paling banyak sekian orang memakai model penuh sekaligus. */
  detail = 2;
  /** Paling banyak sekian orang digambar sebagai aktor penuh; sisanya versi jauh. */
  actors = 14;
  /** Keramaian menurut jam dan cuaca, 0-1. */
  mood = 1;
  private readonly distant: Distant;
  /** Kamera: letak dan arah pandang datar. Orang di belakangnya tidak digambar. */
  /** Tinggi yang dipandang orang saat melihat pemain; rendah kalau pemain terbaring. */
  gaze = 1.55;
  readonly eyeAt = { x: 0, z: 0, fx: 0, fz: 1 };
  /** Panggung film: selama terisi, orang lain di sekitar sini tidak terlihat. */
  clearing: { x: number; z: number; r: number; keep: Set<Person> } | null = null;
  inView(x: number, z: number): boolean { return this.seen(x, z, 6); }
  private seen(x: number, z: number, slack: number): boolean { const e = this.eyeAt, dx = x - e.x, dz = z - e.z, d = Math.hypot(dx, dz); return d < slack || (dx * e.fx + dz * e.fz) / d > 0.32; }
  raining = 0;
  private readonly nav: Nav;
  private readonly terrain: Terrain;
  private readonly scene: Scene;
  private readonly near: (x: number, z: number) => Building[];
  private readonly posts: Post[];
  private readonly solids: Solids;
  private readonly shelter: Shelter;
  private readonly filled = new Map<number, Person>();
  private readonly models: Awaited<ReturnType<typeof loadModel>>[] = [];
  private timer = 0;

  constructor(nav: Nav, terrain: Terrain, scene: Scene, near: (x: number, z: number) => Building[], posts: Post[], solids: Solids, shelter: Shelter) {
    this.nav = nav; this.terrain = terrain; this.scene = scene; this.near = near; this.posts = posts; this.solids = solids; this.shelter = shelter;
    this.distant = new Distant();
  }

  /** Tiga orang pertama cukup untuk mulai; sisanya menyusul lewat `susul` dan `rest`, supaya unduhan awal kecil. */
  async load(): Promise<void> { await Promise.all(FIRST.map((m) => this.fetch(by(m)))); }
  private async fetch(i: number): Promise<void> { const p = PEOPLE[i]; this.models[i] = await loadModel(p.model, p.sex, p.scale); }
  private bebas = false;
  /** Tombol mulai sudah tampil: wajah lain boleh diunduh sambil pemain melihat-lihat. */
  async susul(): Promise<void> { if (this.bebas) return; this.bebas = true; for (const m of LALU) if (!this.models[by(m)]) await this.fetch(by(m)).catch((e: unknown) => console.warn('Warga tidak termuat', e)); }
  async rest(): Promise<void> {
    this.distant.load(this.scene);
    if (hemat) return; // yang lain menyusul satu per satu saat ada yang membutuhkannya
    for (let i = 0; i < PEOPLE.length; i++) if (!this.models[i]) await this.fetch(i).catch((e: unknown) => console.warn('Warga tidak termuat', e));
  }
  private readonly minta = new Set<number>();
  /** Mode hemat: unduh tokoh ini sekarang juga, sekali saja. */
  private perlu(i: number): void { if (!hemat || !this.bebas || i < 0 || this.models[i] || this.minta.has(i)) return; this.minta.add(i); void this.fetch(i).catch(() => { setTimeout(() => this.minta.delete(i), 8000); }); }
  private known(i: number): boolean { return !!this.models[i]; }
  /** Warga umum untuk pos ini; mode hemat memakai wajah yang sudah ada. */
  private umum(id: number): number { const all = hemat ? FOLK.filter((i) => this.known(i)) : FOLK; return all[(id * 7 + 3) % all.length]; }
  /** Model tokoh ini sudah termuat? Sebelum itu ia tampil dengan badan orang lain. */
  ready(...models: string[]): boolean { for (const m of models) this.perlu(by(m)); return models.every((m) => this.known(by(m))); }

  /** Cuplik klip yang belum dipakai satu per satu, supaya tidak tersendat saat pertama kali muncul. */
  warm(): boolean { return this.models.some((m) => m?.motions.warm(USED)); }

  actor(i: number, tone = new Color(0xffffff)): Actor { return new Actor(this.models[i] ?? this.models.find((m) => m?.sex === PEOPLE[i].sex)!, tone); }

  private add(i: number, x: number, z: number, extra: Partial<Person>): Person {
    // Warga biasa punya nama sendiri dan nuansa baju sedikit berbeda, walau wajahnya bisa sama dengan orang lain.
    const common = extra.mode !== 'stay' || extra.role === 'ramai' || extra.role === 'duduk', info = common ? stranger(PEOPLE[i]) : PEOPLE[i];
    const actor = this.actor(i, common ? new Color().setHSL(Math.random(), 0.16, 0.72 + Math.random() * 0.22) : undefined);
    actor.root.scale.multiplyScalar(0.98 + Math.random() * 0.04);
    actor.walk = 'walk';
    const p: Person = { info, actor, x, z, mode: 'walk', pace: 1, pause: 0, role: null, home: null, greeted: 0, busy: 0, brolly: Math.random() < 0.38, refuge: null, away: false, stuck: 0, lift: 0, path: [], leg: 0, glide: new Glide(), want: { x: 0, z: 0 }, spin: 0, dodge: 0, sway: 0, calm: 0, look: Math.random() * 2, scare: 0, puppet: null, flee: 0, mate: null, side: 0, walked: Math.random(), seed: Math.random(), ...extra };
    p.lift = p.home?.lift ?? 0;
    actor.root.position.set(x, this.terrain.height(x, z) + p.lift, z);
    if (this.raining > 0.3) actor.wet = this.shelter.exposed(x, actor.root.position.y + 1.6, z) && !p.brolly ? 0.8 : 0;
    this.scene.add(actor.root);
    this.people.push(p);
    return p;
  }

  /** Cari orang tetap menurut perannya. */
  find(role: string): Person | undefined { return this.people.find((p) => p.role === role); }
  /** Munculkan tokoh di satu tempat; ia tetap di sana sampai dilepas. */
  cast(model: string, x: number, z: number, yaw: number, role: string, pose: ClipName | null = null): Person {
    this.perlu(by(model));
    const p = this.add(by(model), x, z, { mode: 'stay', role, home: { x, z, yaw, pose, lift: 0 }, brolly: true });
    p.actor.yaw = yaw;
    if (pose) p.actor.play(pose, false, 0.01);
    // Badannya belum selesai diunduh: pakai badan warga lain dulu, lalu ganti begitu datang.
    const i = by(model); if (!this.known(i)) { const t = setInterval(() => { if (!this.people.includes(p)) { clearInterval(t); return; } const m = this.models[i]; if (!m) return; clearInterval(t); p.actor.dress(m); p.actor.root.scale.setScalar(m.scale); }, 150); }
    return p;
  }
  drop(p: Person): void { if (this.people.includes(p)) this.remove(p); }

  private remove(p: Person): void {
    for (const q of this.people) if (q.mate === p) q.mate = null;
    if (p.refuge) p.refuge.taken = false;
    p.actor.dispose();
    this.people.splice(this.people.indexOf(p), 1);
  }

  private spawnWalker(player: Vector3, close: boolean): void {
    for (let tries = 0; tries < 6; tries++) {
      const a = Math.random() * Math.PI * 2, r = (close ? 9 : 40) + Math.random() * 38, at = this.nav.open(player.x + Math.sin(a) * r, player.z + Math.cos(a) * r, true, 12);
      if (!at || this.nav.isRoad(at.x, at.z) || (tries < 4 && this.buntu(at.x, at.z)) || this.people.some((q) => Math.hypot(q.x - at.x, q.z - at.z) < 1.5)) continue;
      const seen = new Set(this.people.map((q) => q.info.model)), ready = FOLK.filter((i) => this.known(i)), fresh = ready.filter((i) => !seen.has(PEOPLE[i].model)), from = fresh.length ? fresh : ready;
      const p = this.add(from[Math.floor(Math.random() * from.length)], at.x, at.z, { pace: 0.9 + Math.random() * 0.2 });
      this.wander(p, true);
      if (p.path.length > 1) p.actor.yaw = Math.atan2(p.path[1].x - p.x, p.path[1].z - p.z);
      // Banyak orang jalan berdua: teman, pasangan, atau orang tua dan anak.
      if (Math.random() < 0.42 && this.people.length < this.walkers + 80) {
        const rest = fresh.filter((i) => PEOPLE[i].model !== p.info.model), k = rest.length ? rest : ready, side = Math.random() < 0.5 ? 1 : -1, c = Math.cos(p.actor.yaw), s = Math.sin(p.actor.yaw);
        const q = this.add(k[Math.floor(Math.random() * k.length)], at.x + c * side * 0.62, at.z - s * side * 0.62, { pace: p.pace, mate: p, side, brolly: p.brolly });
        q.actor.yaw = p.actor.yaw;
      }
      return;
    }
  }

  /** Tujuan baru di trotoar, kira-kira searah jalannya sekarang. */
  /** Gang atau jalan buntu: bukan tujuan jalan-jalan. */
  buntu: (x: number, z: number) => boolean = () => false;
  /** Cari tujuan berikutnya. Kalau di depan mentok, lihat ke segala arah, dan paling akhir kembali lewat jalan datangnya; tidak pernah berdiri menghadap tembok. */
  private wander(p: Person, any = false): void {
    const mentok = this.buntu(p.x, p.z), { dari } = p;
    for (let i = 0; i < 7; i++) {
      const putar = any || mentok || i > 2, a = putar ? Math.random() * Math.PI * 2 : p.actor.yaw + (Math.random() - 0.5) * (1 + i), r = 24 + Math.random() * 26, across = Math.random() < 0.45, g = this.nav.open(p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, !across, 10);
      if (!g || (across && this.nav.isRoad(g.x, g.z)) || (this.buntu(g.x, g.z) && !(mentok && i > 4)) || Math.hypot(g.x - p.x, g.z - p.z) <= 10) continue;
      const asal = { x: p.x, z: p.z }; if (this.route(p, g.x, g.z)) { p.dari = asal; return; }
    }
    if (dari && Math.hypot(dari.x - p.x, dari.z - p.z) > 4) { const asal = { x: p.x, z: p.z }; if (this.route(p, dari.x, dari.z)) { p.dari = asal; return; } }
    p.path = []; p.pause = 0.4 + Math.random() * 0.6;
  }

  private route(p: Person, x: number, z: number): boolean {
    p.path = this.nav.path(p.x, p.z, x, z);
    p.leg = 1;
    p.stuck = 0;
    return p.path.length > 1;
  }

  /** Titik terdekat yang tidak berada di dalam perabot, kendaraan, atau dinding. */
  private settle(x: number, z: number): [number, number] {
    [x, z] = this.solids.push(x, z, BODY);
    return pushOut(x, z, BODY + 0.03, this.near(x, z));
  }

  /** Dorongan agar lingkaran pemain tidak tumpang tindih dengan warga. */
  separate(x: number, z: number, r: number): { x: number; z: number } {
    const out = { x: 0, z: 0 };
    for (const p of this.people) {
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), over = r + BODY - d;
      if (over > 0 && d > 1e-3) { out.x += (dx / d) * over; out.z += (dz / d) * over; }
    }
    return out;
  }

  /**
   * Ikuti jalur. Orang lain dihindari dengan menaksir titik papasan, dan sisi menghindarnya dipertahankan
   * supaya tidak bimbang kiri-kanan. Mengembalikan false kalau jalurnya habis.
   */
  private follow(p: Person, pace: number, player: Vector3, dt: number): boolean {
    let next = p.path[p.leg];
    while (next && Math.hypot(next.x - p.x, next.z - p.z) < (p.leg === p.path.length - 1 ? 0.18 : 0.55)) next = p.path[++p.leg];
    if (!next) return false;
    let gx = next.x - p.x, gz = next.z - p.z;
    const d = Math.hypot(gx, gz), after = p.path[p.leg + 1];
    gx /= d || 1; gz /= d || 1;
    if (after && d < 1.4) { // potong sudut belokan dengan halus
      const l = Math.hypot(after.x - next.x, after.z - next.z) || 1, k = (1 - d / 1.4) * 0.5;
      gx = gx * (1 - k) + ((after.x - next.x) / l) * k; gz = gz * (1 - k) + ((after.z - next.z) / l) * k;
    }
    const goal = after ? pace : pace * Math.min(Math.max(d / 0.9, 0.3), 1);
    let ax = 0, slow = 1, threat = false;
    const meet = (x: number, z: number, vx: number, vz: number) => {
      const rx = x - p.x, rz = z - p.z, k = Math.hypot(rx, rz);
      if (k > 3.2 || k < 1e-3 || rx * gx + rz * gz < -0.1) return;
      const wx = gx * goal - vx, wz = gz * goal - vz, t = Math.min(Math.max((rx * wx + rz * wz) / (wx * wx + wz * wz + 1e-3), 0), 2.2), mx = rx - wx * t, mz = rz - wz * t, miss = Math.hypot(mx, mz);
      if (miss > 0.72) return;
      threat = true;
      const cross = mx * gz - mz * gx; // > 0: ia lewat di kiri arah jalan
      if (p.dodge === 0) p.dodge = Math.abs(cross) < 0.05 ? 1 : -Math.sign(cross);
      ax += p.dodge * (1 - miss / 0.72) * (1 - t / 2.6) * 1.1;
      if (k < 0.75) slow = Math.min(slow, 0.45);
    };
    for (const o of this.people) if (o !== p && o.mate !== p && Math.abs(o.x - p.x) < 3.2 && Math.abs(o.z - p.z) < 3.2) meet(o.x, o.z, o.glide.x, o.glide.z);
    meet(player.x, player.z, this.playerV.x, this.playerV.z);
    if (!threat) { p.calm += dt; if (p.calm > 0.6) p.dodge = 0; } else p.calm = 0;
    p.sway += (Math.min(Math.max(ax, -1.1), 1.1) - p.sway) * (1 - Math.exp(-5 * dt));
    let dx = gx + gz * p.sway, dz = gz - gx * p.sway;
    // Jangan menghindar ke dalam dinding atau perabot.
    if (Math.abs(p.sway) > 0.05 && this.nav.blocked(p.x + dx * 0.7, p.z + dz * 0.7)) { dx = gx; dz = gz; slow = Math.min(slow, 0.5); }
    const l = Math.hypot(dx, dz) || 1;
    p.want.x = (dx / l) * goal * slow; p.want.z = (dz / l) * goal * slow;
    return true;
  }
  private readonly playerV = { x: 0, z: 0 };
  private readonly playerWas = new Vector3();

  update(dt: number, player: Vector3, playerSpeed: number, danger: { x: number; z: number; vx: number; vz: number } | null): void {
    this.timer -= dt;
    if (this.timer < 0) {
      this.timer = 0.25;
      const walking = this.people.filter((p) => p.mode === 'walk').length, goal = this.walkers * this.mood;
      for (let i = 0; i < (walking < goal * 0.4 ? 3 : 1); i++) if (walking + i < goal) this.spawnWalker(player, walking < goal * 0.6);
      // Yang terdekat diisi lebih dulu.
      let next: Post | null = null, gap = 62;
      for (const post of this.posts) {
        const d = Math.hypot(post.x - player.x, post.z - player.z);
        if (post.model !== undefined && d < 90) this.perlu(post.model);
        if (d < gap && !this.filled.has(post.id) && (this.mood > 0.6 || !post.leisure) && this.known(post.model ?? this.umum(post.id))) { gap = d; next = post; }
      }
      for (const post of this.posts) {
        const d = Math.hypot(post.x - player.x, post.z - player.z), here = this.filled.get(post.id);
        if (post === next && this.people.length < this.walkers + 74) {
          const i = post.model ?? this.umum(post.id);
          const p = this.add(i, post.x, post.z, { mode: 'stay', role: post.role, task: post.task, home: { x: post.x, z: post.z, yaw: post.yaw, pose: post.pose, lift: post.lift ?? 0 } });
          p.actor.yaw = post.yaw;
          if (post.pose) p.actor.play(post.pose, false, 0.01);
          if (post.pose === 'text' || post.pose === 'telepon') p.actor.hold('phone');
          this.filled.set(post.id, p);
        }
        if (here && d > 75 && !here.puppet) { this.remove(here); this.filled.delete(post.id); }
      }
    }
    this.playerV.x += ((player.x - this.playerWas.x) / Math.max(dt, 1e-3) - this.playerV.x) * Math.min(dt * 8, 1);
    this.playerV.z += ((player.z - this.playerWas.z) / Math.max(dt, 1e-3) - this.playerV.z) * Math.min(dt * 8, 1);
    this.playerWas.copy(player);
    // Dihitung dari kamera juga, bukan dari pemain saja: yang terlihat besar di layar harus memakai badan halusnya.
    const e = this.eyeAt, away = (p: Person): number => Math.min(Math.hypot(p.x - player.x, p.z - player.z) + 0.8, Math.hypot(p.x - e.x, p.z - e.z));
    const close = this.people.map((p) => ({ p, d: away(p) })).filter((q) => q.d < 9 && this.seen(q.p.x, q.p.z, 1)).sort((a, b) => a.d - b.d).slice(0, this.detail).map((q) => q.p);
    // Aktor penuh hanya untuk yang terdekat; sisanya digambar sekaligus oleh Distant.
    const full = new Set(this.people.map((p) => ({ p, d: away(p) - (p.actor.root.visible ? 2 : 0) })).filter((q) => (q.d < 34 && this.seen(q.p.x, q.p.z, 7)) || !this.distant.has(q.p.info.model)).sort((a, b) => a.d - b.d).slice(0, this.actors).map((q) => q.p));
    const workers = new Set(this.people.filter((p) => p.task && full.has(p)).map((p) => ({ p, d: Math.hypot(p.x - player.x, p.z - player.z) })).filter((q) => q.d < 17).sort((a, b) => a.d - b.d).slice(0, this.detail + 1).map((q) => q.p));
    this.distant.begin(dt);
    const storm = this.raining > 0.3, damp = this.raining > 0.12;
    let budget = 1; // pencarian jalur per bingkai
    for (let i = this.people.length - 1; i >= 0; i--) {
      const p = this.people[i], a = p.actor, d = Math.hypot(p.x - player.x, p.z - player.z);
      if (p.mode === 'walk' && d > 105 && !p.puppet) { this.remove(p); continue; }
      p.greeted -= dt;
      p.busy -= dt;
      if (p.flee > 0) { p.flee -= dt; p.scare = 0.3; } else p.want.x = p.want.z = 0;
      const stroll = a.hip * 1.52 * p.pace * (p.info.old ? 0.74 : 1), dash = a.hip * 2.75;
      const open = this.shelter.exposed(p.x, a.root.position.y + 1.7, p.z);
      // --- Hujan: buka payung, atau lari ke kanopi terdekat dan menunggu di sana.
      if (damp && p.brolly && !p.home?.lift && open) { if (a.holding !== 'umbrella') a.hold('umbrella'); } else if (a.holding === 'umbrella' && (!damp || (!open && p.refuge))) a.hold(null);
      p.look -= dt;
      if (!p.puppet && storm && !p.brolly && !p.refuge && open && p.busy <= 0 && p.look < 0 && budget > 0) {
        p.look = 3;
        budget--;
        const s = this.shelter.nearest(p.x, p.z, 34);
        if (s && this.route(p, s.x, s.z)) { s.taken = true; p.refuge = s; if (p.home) { p.away = true; if (a.posing) a.play(null, false, 0.14); a.hold(null); } }
      }
      let turn: number | null = null;
      if (p.puppet) turn = p.puppet(dt);
      else if (p.mate && !p.refuge && p.busy <= 0 && p.flee <= 0) turn = this.alongside(p);
      else if (p.busy <= 0 && p.flee <= 0) {
        if (p.refuge) {
          if (!this.follow(p, dash, player, dt)) turn = p.refuge.yaw;
          if (this.raining < 0.1) { p.refuge.taken = false; p.refuge = null; p.path = []; }
        } else if (p.away && p.home) {
          if (!p.path.length && budget > 0) { budget--; if (!this.route(p, p.home.x, p.home.z)) p.path = [{ x: p.x, z: p.z }, { x: p.home.x, z: p.home.z }]; }
          if (p.path.length && !this.follow(p, stroll, player, dt)) {
            // Langkah terakhir ke tempatnya: geser halus sambil menghadap arah kerja.
            const hx = p.home.x - p.x, hz = p.home.z - p.z, l = Math.hypot(hx, hz);
            turn = p.home.yaw;
            if (l > 0.05) { const v = Math.min(l * 2, 0.5); p.want.x = (hx / l) * v; p.want.z = (hz / l) * v; } else if (Math.abs(wrap(p.home.yaw - a.yaw)) < 0.2) { p.away = false; p.path = []; if (p.home.pose) { a.play(p.home.pose, false, 0.2); if (p.home.pose === 'text') a.hold('phone'); } }
          }
        } else if (p.mode === 'walk') {
          p.pause -= dt;
          if (p.pause <= 0 && !this.follow(p, storm && open && !p.brolly ? dash : stroll, player, dt) && budget > 0) {
            budget--;
            if (!storm && p.path.length && Math.random() < 0.3 && !this.buntu(p.x, p.z) && !this.nav.isRoad(p.x, p.z)) { p.pause = 3 + Math.random() * 6; p.path = []; } else this.wander(p);
          }
        } else if (p.home && !a.posing) turn = p.home.yaw;
        // Menghindar dari kendaraan yang mendekat
        if (danger) {
          const dx = p.x - danger.x, dz = p.z - danger.z, v = Math.hypot(danger.vx, danger.vz), along = (dx * danger.vx + dz * danger.vz) / (v || 1), across = (dx * danger.vz - dz * danger.vx) / (v || 1);
          // Sepertiga orang dewasa sedang melamun dan baru sadar saat sudah terlambat.
          const late = !p.info.child && !p.info.old && p.role !== 'tokoh' && (p.seed * 7.31) % 1 < 0.34;
          if (v > 3 && along > 0 && along < v * (late ? 0.16 : 1.2) && Math.abs(across) < 1.6) {
            const s = Math.sign(across) || 1;
            if (a.posing) a.play(null, false, 0.07);
            if (p.home) { p.away = true; p.path = []; }
            p.want.x = (danger.vz / v) * s * 3.4; p.want.z = (-danger.vx / v) * s * 3.4;
            p.scare = 0.4;
          }
        }
      }
      p.scare -= dt;
      // Berbelok dulu baru melaju: arah laju tidak boleh jauh dari arah hadap, jadi tidak ada yang jalan menyamping.
      const pace = Math.hypot(p.want.x, p.want.z); let head: number | null = null;
      if (pace > 0.35 && !(p.puppet && pace < 1.4) && !a.posing) { head = Math.atan2(p.want.x, p.want.z); const off = wrap(head - a.yaw), side = Math.max(Math.abs(off) - 0.45, 0); if (side > 0) { const w = a.yaw + Math.sign(off) * 0.45, k = pace * Math.max(Math.cos(Math.min(side * 1.15, 1.57)), 0.1); p.want.x = Math.sin(w) * k; p.want.z = Math.cos(w) * k; } }
      p.glide.toward(p.want.x, p.want.z, p.scare > 0 ? 0.07 : 0.16, dt);
      const pushed = p.home && !p.away && !p.puppet;
      let speed = p.glide.speed;
      if (!pushed && (speed > 0.02 || p.scare > 0)) {
        const nx = p.x + p.glide.x * dt, nz = p.z + p.glide.z * dt;
        let [x, z] = this.settle(nx, nz);
        for (const o of this.people) if (o !== p && o.mate !== p) { // jarak badan minimal; teman jalannya yang menyesuaikan
          const ox = x - o.x, oz = z - o.z, k = Math.hypot(ox, oz), r = BODY * 1.75;
          if (k < r && k > 1e-3) { const m = (r - k) * Math.min(dt * 10, 1); x += (ox / k) * m; z += (oz / k) * m; }
        }
        const real = Math.hypot(x - p.x, z - p.z) / Math.max(dt, 1e-3);
        speed = Math.min(speed, real + 0.15);
        p.x = x; p.z = z;
        // Tidak maju-maju: cari jalur lain.
        if (real > 0.3) p.macet = 0; p.stuck = real < 0.2 && pace > 0.3 ? p.stuck + dt : Math.max(p.stuck - dt, 0);
        if (p.stuck > 1.2 && budget > 0) { budget--; const g = p.path.at(-1); p.dodge = -p.dodge; p.macet = (p.macet ?? 0) + 1; if (p.macet > 2 && p.mode === 'walk' && !p.puppet && !p.refuge) { p.macet = 0; this.wander(p, true); } else if (g) this.route(p, g.x, g.z); p.stuck = 0; }
      } else if (!pushed && this.solids.movers.size) [p.x, p.z] = this.settle(p.x, p.z);
      a.speed += (Math.min(speed, 6) - a.speed) * Math.min(dt * 20, 1);
      if (a.speed < 0.02) a.speed = 0;
      if (speed > 0.35 && !(p.puppet && speed < 1.4)) turn = head ?? Math.atan2(p.glide.x, p.glide.z); else if (head !== null) turn = head; // tujuan di belakang: berputar di tempat dulu, jangan menunggu laju
      if (turn !== null && !a.posing) {
        const w = wrap(turn - a.yaw);
        p.spin += (Math.min(Math.max(w * 7, -4.4), 4.4) - p.spin) * (1 - Math.exp(-12 * dt));
      } else p.spin *= Math.exp(-14 * dt);
      if (!a.rotating) a.yaw += p.spin * dt;
      p.lift += ((p.home && !p.away ? p.home.lift : 0) - p.lift) * Math.min(dt * 6, 1);
      a.wet = Math.min(Math.max(a.wet + (damp && open && a.holding !== 'umbrella' ? dt * this.raining / 11 : -dt / 55), 0), 1);
      // Menoleh dan tersenyum kalau pemain dekat
      const aware = d < 4.5 && playerSpeed < 5 && !p.refuge;
      this.eye.set(player.x, player.y + this.gaze, player.z);
      if (p.busy > 0) { if (aware) a.lookAt = (a.lookAt ?? new Vector3()).copy(this.eye); } else if (d < 24 && !p.puppet && !a.doing) {
        // Melirik yang menarik di sekitar: pemain, teman, orang lewat, kendaraan, atau keributan.
        const around = (): Hal[] => { const near: Hal[] = []; if (d < 6.5 && !p.refuge) near.push({ x: player.x, y: this.eye.y, z: player.z, who: player, power: d < 2.2 ? 3.2 : playerSpeed > 3 ? 2 : 1.4, reach: 6.5 });
        for (const o of this.people) { if (o === p || Math.abs(o.x - p.x) > 4 || Math.abs(o.z - p.z) > 4) continue; near.push({ who: o, x: o.x, y: o.actor.root.position.y + o.actor.hip * 1.68, z: o.z, power: o === p.mate || o.mate === p ? 2.4 : o.actor.talking > 0 ? 1.8 : 0.9, reach: 4.2 }); if (near.length > 5) break; } return near; };
        a.lookAt = (p.eyes ??= new Perhatian()).update(dt, p.x, p.z, a.yaw, around, p.spot ??= new Vector3());
      } else a.lookAt = aware ? (a.lookAt ?? new Vector3()).copy(this.eye) : null;
      a.smile = aware ? 0.6 : 0;
      const y = (p.puppet || a.root.visible ? this.solids.floor(p.x, p.z) : this.terrain.height(p.x, p.z)) + p.lift;
      p.walked += (a.speed * dt) / (a.hip * 1.56);
      a.root.position.set(p.x, a.root.position.y + (y - a.root.position.y) * Math.min(dt * 14, 1), p.z);
      const c = this.clearing;
      if (c && !c.keep.has(p) && ((p.x - c.x) ** 2 + (p.z - c.z) ** 2 < c.r * c.r || [...c.keep].some((q) => q.info.model === p.info.model))) { a.root.visible = false; a.doing?.show(false); continue; }
      if (!full.has(p) && !c?.keep.has(p) && this.distant.has(p.info.model)) {
        a.root.visible = false;
        if (p.task && a.doing && !p.serving) a.do(null);
        if (this.seen(p.x, p.z, 3)) this.distant.put(p.info.model, p.x, a.root.position.y, p.z, a.yaw, a.root.scale.x, a.speed, p.walked, a.posing, p.seed);
        continue;
      }
      // Kegiatan tangan hanya untuk beberapa orang terdekat yang sedang tidak diajak bicara.
      const chore = p.task && workers.has(p) && p.busy <= 0 && !p.away && !p.puppet;
      if (chore && !a.doing) a.do(KERJA[p.task!]()); else if (!chore && a.doing && p.task && p.busy <= 0) a.do(null);
      if (p.busy > 0 && a.doing && p.task && !p.serving) a.do(null);
      a.root.visible = this.seen(p.x, p.z, 7);
      if (!a.root.visible) a.doing?.show(false);
      a.setLod(close.includes(p) ? 0 : 1);
      a.shadow(d < (this.detail > 2 ? 11 : 7.5));
      a.ground = Math.min(d, away(p)) < 16 && p.lift < 0.01 ? this.height : null;
      a.update(dt, d > 26);
    }
    this.distant.end();
  }

  /** Berjalan di samping teman; saat ia berhenti, saling menghadap. */
  private alongside(p: Person): number | null {
    const m = p.mate!, sp = m.glide.speed, yaw = sp > 0.3 ? Math.atan2(m.glide.x, m.glide.z) : m.actor.yaw, tx = m.x + Math.cos(yaw) * p.side * 0.62, tz = m.z - Math.sin(yaw) * p.side * 0.62, dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
    if (d > 9) { p.mate = null; return null; }
    if (sp < 0.25) { if (d > 0.5) { p.want.x = (dx / d) * 0.9; p.want.z = (dz / d) * 0.9; return null; } return Math.atan2(m.x - p.x, m.z - p.z); }
    const vx = m.glide.x + dx * 1.6, vz = m.glide.z + dz * 1.6, v = Math.hypot(vx, vz), top = sp + 0.9;
    p.want.x = vx * Math.min(top / v, 1); p.want.z = vz * Math.min(top / v, 1);
    return null;
  }

  private readonly eye = new Vector3();
  private readonly height = (x: number, z: number): number => this.solids.floor(x, z);

  /** Siapa yang perlu tekstur tajam: pemain dan orang-orang terdekat. */
  sharpest(p: { x: number; z: number }, me: string | null): string[] {
    const near = this.people.map((q) => ({ n: q.info.model, d: Math.min(Math.hypot(q.x - p.x, q.z - p.z) + 0.8, Math.hypot(q.x - this.eyeAt.x, q.z - this.eyeAt.z)) })).filter((q) => q.d < 6.5).sort((a, b) => a.d - b.d).map((q) => q.n);
    return [...new Set([...(me ? [me] : []), ...near])].slice(0, this.detail > 5 ? 4 : 1 + Math.min(this.detail, 2));
  }

  closest(x: number, z: number, max: number): Person | null {
    let best = max, out: Person | null = null;
    for (const p of this.people) { const d = Math.hypot(p.x - x, p.z - z); if (d < best) { best = d; out = p; } }
    return out;
  }
}
