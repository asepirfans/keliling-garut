import { Vector3 } from 'three/webgpu';
import type { ClipName } from '../actor/actor.ts';
import type { Person } from '../city/crowd.ts';
import type { Animal } from '../world/satwa.ts';
import { byId } from '../ui/hud.ts';
import type { Cerita } from './cerita.ts';

type P3 = [number, number, number];
type Place = { x: number; z: number; yaw: number };
/** Satu orang di adegan: [model, kiri, depan, arah hadap (0 = ke depan tempat itu), pose]. */
type Tokoh = [string, number, number, number, ClipName | null];
interface Shot {
  t: number;
  /** Tempat adegan; tanpa ini tetap di tempat sebelumnya. */
  at?: (c: Cerita) => Place;
  /** Kamera dan titik yang dilihat, bergerak dari yang pertama ke yang kedua: [kiri, tinggi, depan]. */
  cam: [P3, P3]; aim: [P3, P3]; lens?: [number, number];
  asep?: [number, number, number, ClipName | null] | null;
  cast?: Tokoh[];
  /** Orang yang berjalan: model lalu laju (m/dtk). */
  walk?: Record<string, number>;
  /** Domba di adegan: [kiri, depan, arah, pose, laju]. */
  jalu?: [number, number, number, Animal['pose'], number]; sultan?: [number, number, number, Animal['pose'], number];
  /** Tulisan besar di layar, muncul per kata. */
  teks?: string; kecil?: string;
  /** Kamera sedikit bergoyang seperti dipegang tangan. */
  hand?: number;
  /** Jam adegan; tanpa ini jamnya tetap seperti di permainan. KINI = kembali ke jam permainan sesudah kilas balik. */
  hour?: number;
  /** Jam di adegan terakhir diteruskan ke permainan. */
  tetap?: boolean;
  sound?: (c: Cerita) => void;
}
const PI = Math.PI, KINI = -1;
const road = (id: string) => (c: Cerita): Place => c.place(id), face = (q: { x: number; z: number; yaw?: number }): Place => ({ x: q.x, z: q.z, yaw: q.yaw ?? 0 });
const kandang = (c: Cerita) => face(c.k.at.kandang), ring = (c: Cerita) => face(c.k.at.pamidangan), kawah = (c: Cerita) => face(c.k.at.kawah), cukur = (c: Cerita) => face(c.k.at.cukur), jaket = (c: Cerita) => face(c.k.at.jaket);
const plaza = (): Place => ({ x: 62, z: 14, yaw: 0 }), stage = (): Place => ({ x: 54.6, z: 77.4, yaw: 0 });
const lapak = (c: Cerita): Place => c.d.roadside(c.d.spots.dodol.x, c.d.spots.dodol.z), bengkel = (c: Cerita): Place => face(c.d.workshop), rumah = (c: Cerita): Place => { const q = c.d.spots.kos, y = q.yaw ?? 0; return { x: q.x + Math.cos(y) * -13 + Math.sin(y) * 6.4, z: q.z - Math.sin(y) * -13 + Math.cos(y) * 6.4, yaw: y }; };

/**
 * Film pembuka tiap misi, dua sampai tiga adegan pendek; yang terakhir membawa judul misinya.
 * Aturannya: diputar saat pemain sudah sampai di tempat itu, memperlihatkan keadaan di sana sebelum Asep berbuat apa-apa,
 * dan berhenti tepat sebelum dialognya dimulai. Yang akan dimainkan sendiri oleh pemain tidak boleh ditayangkan duluan.
 */
export const FILM: Shot[][] = [
  [ // Balik ka Lembur: di stasiun, pemain memang mulai di sini
    { t: 3.4, at: road('stasiun'), hour: 6.4, asep: [0, 0, 0, null], walk: { asep: 1.1 }, cam: [[2.4, 0.5, 6.5], [1.6, 0.7, 5.2]], aim: [[0, 0.5, 0], [0, 1.2, 2]], lens: [34, 32], teks: 'Lima tahun merantau.', kecil: 'Dua ratus pesan Emak yang belum dibalas.' },
    { t: 3.4, asep: [0, 2, 0.35, 'look'], cast: [['maman', 2.6, 6.5, PI, 'wave']], cam: [[-0.9, 1.7, 0.4], [-0.7, 1.68, 0.7]], aim: [[1.6, 1.4, 6], [1.8, 1.4, 6]], lens: [38, 34], teks: '“Sép, balik. Imah urang rék digusur.”', kecil: 'Pesan dari Udin. Di bawahnya: “Bawa martabak.”' },
    { t: 4.6, asep: [0, 2, 0, 'look'], cam: [[1.1, 1.45, 4.2], [0.4, 1.6, 3.5]], aim: [[0, 1.52, 2], [0, 1.6, 2]], lens: [30, 26] },
  ],
  [ // Imah Udin: di depan rumahnya; dua adegan pertama kilas balik kemarin sore
    { t: 3.4, at: rumah, hour: 17.2, asep: null, cast: [['iwan', 0, 1, 0, null]], walk: { iwan: 0.9 }, cam: [[0.5, 0.22, 5.6], [0.4, 0.25, 5]], aim: [[0, 0.5, 1], [0, 0.9, 2.5]], lens: [36, 34], teks: 'Kemarin sore, di depan rumah Udin.', kecil: 'Seseorang mengetuk pintu. Lalu mengukur dapurnya.' },
    { t: 3.4, cast: [['iwan', 0, 1.6, 0, 'laugh'], ['yayan', 1.2, 0.8, 0.2, 'wait'], ['dedi', -1.2, 0.8, -0.2, 'text']], cam: [[-1.5, 1.3, 4.6], [-0.5, 1.5, 3.7]], aim: [[0, 1.45, 1.6], [0, 1.55, 1.6]], lens: [36, 30], teks: 'Di sini vila. Di dapurnya, kolam renang.', hand: 0.4 },
    { t: 4.4, hour: KINI, asep: [-0.6, 1.5, 1.2, 'look'], cast: [['emak', 0.8, 1.4, -1.3, 'listen'], ['udin', 0.2, 0.3, 0, 'wait']], cam: [[-1.8, 1.5, 3.9], [-0.6, 1.6, 3.4]], aim: [[0.1, 1.4, 1.4], [0.1, 1.45, 1.4]], lens: [36, 32] },
  ],
  [ // Ngaduk Dodol: Teh Euis masih sendirian di kawah
    { t: 3.2, at: kawah, asep: null, cast: [['euis', 0, -1.1, 0, 'work']], cam: [[2.2, 2.6, 2.2], [1.2, 1.9, 1.9]], aim: [[0, 0.7, 0], [0, 0.9, -0.4]], lens: [40, 34], teks: 'Empat jam di atas api.', kecil: 'Berhenti mengaduk sebentar saja, gosong.' },
    { t: 4.2, asep: [1.5, 0.2, -2.2, 'look'], cast: [['euis', 0, -1.1, 0.4, 'work']], cam: [[-1.8, 1.5, 1.9], [-1.3, 1.55, 1.7]], aim: [[0.6, 1.25, -0.6], [0.7, 1.3, -0.5]], lens: [40, 34] },
  ],
  [ // Motor Bapa: motornya dulu, baru orangnya
    { t: 3.2, at: bengkel, asep: null, cast: [['ujang', 0, 0.9, 0.5, 'work']], cam: [[1.9, 0.45, 3.3], [1.1, 0.6, 2.7]], aim: [[0, 0.6, 0.9], [0, 0.7, 0.9]], lens: [40, 34], teks: 'Kadungora, 15 km dari alun-alun.', kecil: 'Di sini motor tua Bapa menunggu.' },
    { t: 4.2, asep: [-1.1, 1.8, 1.7, 'look'], cast: [['ujang', 0.6, 1.2, -1.2, 'wave']], cam: [[-0.6, 1.5, 4.8], [-0.5, 1.5, 4.2]], aim: [[-0.4, 1.35, 1.4], [-0.4, 1.4, 1.4]], lens: [38, 34] },
  ],
  [ // Si Jalu Leupas: dombanya kabur tepat saat Asep datang
    { t: 3, at: kandang, asep: null, jalu: [0.6, 4, 0, 'lari', 5], cast: [['kuli', -0.6, 1.4, 0, 'marah']], cam: [[1.3, 0.35, 9.5], [1.5, 0.35, 9.2]], aim: [[0.4, 0.6, 4], [0.7, 0.6, 7]], lens: [40, 46], hand: 1, teks: 'Leles. Kandang yang mendadak kosong.', sound: (c) => c.d.sound.whoosh() },
    { t: 4.2, asep: null, jalu: [0.9, 2.6, -PI / 2, 'makan', 0], cam: [[0.2, 0.6, 5.4], [0.5, 0.55, 4.6]], aim: [[0.8, 0.7, 2.5], [1.2, 0.6, 2.6]], lens: [44, 40], sound: (c) => c.d.sound.kendang(true) },
  ],
  [ // Preman Pasar: di lapak, sesudah belajar dari Emak
    { t: 3.1, at: lapak, asep: null, cast: [['dedi', 0.7, 0, 0, null], ['yayan', -0.7, 0, 0, null]], walk: { dedi: 1.25, yayan: 1.25 }, cam: [[-1.9, 0.3, 5.3], [-1.5, 0.35, 5.6]], aim: [[0, 0.8, 0.4], [0, 1.1, 3]], lens: [42, 40], teks: 'Dua preman. Satu otak, dipakai gantian.' },
    { t: 3.1, cast: [['dedi', 1, 2.2, -1.2, 'marah'], ['yayan', -1.1, 2.3, 1.1, 'arah'], ['euis', 0, 1.3, 0, 'wait']], cam: [[-2.1, 1.5, 4.9], [-1.4, 1.55, 4.4]], aim: [[0, 1.3, 1.8], [0, 1.35, 1.8]], lens: [40, 34], hand: 0.8, teks: 'Mereka minta kuitansi.', kecil: 'Teh Euis cuma punya kuitansi gas.' },
    { t: 4.2, asep: [0, 3.6, PI, 'wait'], cast: [['dedi', 1, 0.6, 0, 'marah'], ['yayan', -1, 0.6, 0, 'arah']], cam: [[1.5, 0.9, 6.3], [0.9, 1.2, 5.6]], aim: [[0, 1.2, 1.4], [0, 1.3, 1.4]], lens: [40, 36], hand: 0.5, sound: (c) => c.d.sound.kendang(true) },
  ],
  [ // Cukur Asgar: antreannya dulu
    { t: 3.2, at: cukur, asep: null, cast: [['jajang', 0.8, 0.5, -0.9, 'wait'], ['pns', -1.5, 1.5, 0.4, 'text'], ['cecep', -2.3, 1.6, 0.4, 'wait']], cam: [[2.6, 1.7, 3.8], [1.6, 1.6, 3.3]], aim: [[0, 1.2, 0.6], [-0.2, 1.25, 0.6]], lens: [42, 38], teks: 'Tarogong. Tukang cukur asli Garut.', kecil: 'Antrean panjang, kursinya kosong.' },
    { t: 4.2, asep: [-0.7, 1.9, 1.9, 'look'], cast: [['jajang', 0.6, 1.2, -1.2, 'wave'], ['pns', -1.7, 0.9, 0.4, 'text']], cam: [[-0.1, 1.5, 4.8], [0, 1.52, 4.2]], aim: [[0, 1.4, 1.2], [0, 1.45, 1.2]], lens: [38, 32] },
  ],
  [ // Jaket Sukaregang
    { t: 3.2, at: jaket, asep: null, cast: [['pardi', 0, 0.9, 0, 'work']], cam: [[-2.4, 1.1, 3.4], [-1, 1.3, 3]], aim: [[0, 1.1, 0.6], [0, 1.2, 0.7]], lens: [42, 36], teks: 'Sukaregang. Kulit domba, jarum, dan sabar.' },
    { t: 4.2, asep: [-0.9, 1.9, 1.8, 'look'], cast: [['pardi', 0.4, 1.4, -1.2, 'wave']], cam: [[0.8, 1.5, 4.6], [0.4, 1.5, 4]], aim: [[-0.2, 1.35, 1.5], [-0.2, 1.4, 1.5]], lens: [38, 34] },
  ],
  [ // Udag Yayan!: berhenti sebelum kuitansinya direbut
    { t: 3.2, at: road('masjid'), asep: [0.5, 1.5, -1.4, 'talk'], cast: [['haji', -0.6, 1.5, 1.4, 'listen']], cam: [[1.6, 1.6, 4.6], [0.9, 1.55, 4]], aim: [[0, 1.35, 1.5], [0, 1.4, 1.5]], lens: [38, 34], teks: 'Lima kuitansi. Akhirnya lengkap.' },
    { t: 3, asep: [2.4, 0.2, -1.4, 'talk'], cast: [['haji', 1.3, 0.2, 1.4, 'listen'], ['yayan', -1.4, 3.6, 0.6, 'text']], cam: [[-2.1, 1.55, 4.9], [-1.9, 1.6, 4.5]], aim: [[-1, 1.5, 2.8], [-1.2, 1.55, 3.2]], lens: [36, 28], teks: 'Terlalu mudah.', kecil: 'Ada yang mendengarkan dari tadi.', hand: 0.5 },
    { t: 4.2, asep: null, cast: [['yayan', 0, 3, 0.2, 'look']], cam: [[0.9, 1.5, 5.6], [0.5, 1.55, 5]], aim: [[0, 1.45, 3], [0, 1.52, 3]], lens: [34, 28], hand: 0.6, sound: (c) => c.d.sound.kendang(true) },
  ],
  [ // Peuting di Pamidangan: malam turun, dan malamnya diteruskan ke permainan
    { t: 3.6, at: ring, hour: 20.3, asep: null, cast: [['satpam', 2.2, 1, 0.5, 'look']], sultan: [-1.6, 0.4, 0.4, 'diam', 0], cam: [[-3.4, 2.4, 7.6], [-1.6, 1.5, 6.4]], aim: [[0, 0.8, 0], [0, 0.9, 0.5]], lens: [44, 38], teks: 'Satu mobil. Dua satpam. Satu domba galak.' },
    { t: 4.4, at: kandang, asep: [0.6, 3, 0.2, 'sit_low'], cast: [['kuli', -0.5, 3, 0.1, 'sit_low']], cam: [[0.4, 1.0, 6.2], [0.2, 1.05, 5.6]], aim: [[0, 0.8, 3], [0, 0.85, 3]], lens: [38, 32], tetap: true },
  ],
  [ // Sidang Babancong: Juragan Iwan sendirian, Dedi dan Yayan sudah tidak di pihaknya
    { t: 3.5, at: stage, hour: 7.4, asep: null, cast: [['iwan', 0, 0.4, 0, 'wait'], ['satpam', 1.4, -0.3, 0.1, 'wait']], cam: [[-1.5, 0.35, 4.3], [-0.8, 0.6, 3.7]], aim: [[0, 1.3, 0], [0, 1.45, 0]], lens: [48, 42], teks: 'HARI GUSUR.', sound: (c) => c.d.sound.kendang(true) },
    { t: 3.3, asep: [0, 7.4, PI, null], walk: { asep: 1.2 }, cast: [['iwan', 0, 0.4, 0, 'invite']], cam: [[0.8, 1.4, 9.3], [0.7, 1.45, 8]], aim: [[0, 1.3, 1], [0, 1.4, 1]], lens: [40, 36], teks: 'Seluruh kota menonton.', kecil: 'Sebagian membawa camilan.' },
    { t: 4.6, asep: [1.5, 2.6, -PI / 2, 'wait'], cast: [['iwan', -1.5, 2.6, PI / 2, 'arah'], ['haji', -0.6, 0.6, 0, 'listen'], ['euis', 0.5, 0.6, 0, 'wait']], cam: [[-3.2, 1.3, 6.6], [-2, 1.45, 5.7]], aim: [[0, 1.3, 2.4], [0, 1.4, 2.4]], lens: [36, 30], sound: (c) => c.d.sound.kendang(false), tetap: true },
  ],
  [ // Hajat Imah Udin: malam syukuran, sesudah semua diundang
    { t: 3.4, at: plaza, hour: 19, asep: [0, 0, 0, 'look'], cam: [[2.6, 1.2, 4.6], [1.2, 1.6, 3.6]], aim: [[0, 1.4, 0], [0, 1.5, 0]], lens: [38, 32], teks: 'Seminggu yang lalu, rumah itu hampir rata.', kecil: 'Syukurannya di alun-alun. Terasnya tidak muat.' },
    { t: 4.6, asep: [-0.4, 1.5, 0, 'sorak'], cast: [['udin', 0.5, 1.4, 0, 'sorak'], ['euis', 1.4, 0.8, -0.1, 'tepuk'], ['ujang', -1.4, 0.8, 0.1, 'tepuk'], ['kuli', 2.5, 0.2, -0.2, 'sorak'], ['jajang', -2.5, 0.2, 0.2, 'laugh'], ['pardi', 0.6, -0.3, 0, 'tepuk']], cam: [[0, 0.8, 6.8], [0, 1.6, 6]], aim: [[0, 1.2, 0.8], [0, 1.5, 0.8]], lens: [44, 38], tetap: true },
  ],
];

const smooth = (t: number) => { const k = Math.min(Math.max(t, 0), 1); return k * k * (3 - 2 * k); }, mix = (a: number, b: number, k: number) => a + (b - a) * k;
const v = new Vector3();

/** Misi yang filmnya menegangkan: preman, Yayan, malam di pamidangan, dan sidang. */
const TEGANG = new Set([5, 8, 9, 10]);
/** Pemutar film pembuka: kamera bergerak di tempat sungguhan, tokohnya beraksi, tulisan muncul per kata, lalu judul misinya. */
export class Film {
  private readonly c: Cerita;
  skip = false;
  /** Lagu khusus filmnya; null = lagu yang sedang mengalun diteruskan. */
  song: 'tegang' | 'tema' | 'motor' | null = null;
  /** Sedang diputar. */
  on = false;
  constructor(c: Cerita) { this.c = c; byId('film').addEventListener('pointerdown', () => { this.skip = true; }); addEventListener('keydown', (e) => { if (this.on && ['Enter', 'Space', 'KeyE', 'Escape'].includes(e.code) && !e.repeat) { this.skip = true; e.preventDefault(); } }); }

  /** Boleh diputar sekarang? Tidak saat di dalam ruangan, bekerja, atau berkelahi. */
  get free(): boolean { const { g, d } = this.c; return !this.on && !g.buku.shown && !g.indoor.room && !g.indoor.busy && !g.job && !d.player.passenger && !g.fight.active && !g.laku.on && !d.hud.talking && !g.aksi.busy && !g.tabrak.lying && !d.player.cine; }

  /** Mulai mengunduh tokoh film ke-i sebelum pemain sampai di tempatnya. */
  siapkan(i: number): void { this.c.d.crowd.ready(...new Set((FILM[i] ?? []).flatMap((q) => (q.cast ?? []).map(([m]) => m)))); }

  write(big: string, small: string, cls: string): void {
    const el = byId('film-teks'), word = (t: string, tag: string, from: number) => { const p = document.createElement(tag); t.split(' ').forEach((w, i) => { const s = document.createElement('span'); s.textContent = w; s.style.animationDelay = `${from + i * 0.07}s`; p.append(s, ' '); }); return p; };
    el.className = cls; el.replaceChildren(...(big ? [word(big, 'p', 0.25)] : []), ...(small ? [word(small, 'small', 1.1)] : []));
  }
  private title(act: string, no: string, name: string, tip: string): void {
    const el = byId('film-teks'), head = document.createElement('h2'), top = document.createElement('i'), foot = document.createElement('small');
    [...name].forEach((w, i) => { const s = document.createElement('span'); s.textContent = w === ' ' ? '\u00a0' : w; s.style.animationDelay = `${0.35 + i * 0.045}s`; head.append(s); });
    top.textContent = `${act} · ${no}`; foot.textContent = tip; el.className = 'judul'; el.replaceChildren(top, head, document.createElement('hr'), foot);
  }

  async play(i: number, act: string, no: string, name: string, tip: string): Promise<void> {
    const shots = FILM[i]; if (!shots || this.on) return;
    const { d, g } = this.c, { player, camera, crowd, atmosphere, sound } = d, k = g.kriya, veil = byId('gelap');
    const wait = async (q: number) => { while (t < q && !this.skip) await new Promise((r) => setTimeout(r, 30)); }, dim = async (on: boolean) => { veil.classList.toggle('tampak', on); await new Promise((r) => setTimeout(r, 420)); };
    this.on = true; this.skip = false;
    const ride = player.vehicle, back = { x: player.position.x, z: player.position.z, yaw: ride?.yaw ?? player.actor.yaw }, hour = atmosphere.hour, rain = atmosphere.raining, look = player.camYaw;
    player.frozen = true;
    await dim(true);
    // Di HP tokoh baru diunduh saat dibutuhkan: tunggu dulu, supaya tidak diperankan warga lain.
    { const siapa = [...new Set(shots.flatMap((q) => (q.cast ?? []).map(([m]) => m)))], mulai = performance.now(); while (!siapa.map((m) => crowd.ready(m)).every(Boolean) && performance.now() - mulai < 9000) await new Promise((r) => setTimeout(r, 120)); }
    if (ride) player.leave();
    if (player.resting) player.rise();
    player.cabin = false;
    document.body.classList.add('sinema', 'film'); byId('film').hidden = false; byId('film-teks').replaceChildren();
    const cast = new Map<string, Person>(), rams = k.borrow();
    let tidy: () => void = () => undefined;
    let o: Place = { ...back }, y = 0, s = shots[0], t = 0, was: Place | null = null, me: Place | null = null;
    const world = (a: number, b: number): { x: number; z: number } => ({ x: o.x + Math.cos(o.yaw) * a + Math.sin(o.yaw) * b, z: o.z - Math.sin(o.yaw) * a + Math.cos(o.yaw) * b });
    const set = (next: Shot): void => {
      s = next; t = 0;
      if (s.at) { const n = s.at(this.c); if (!was || Math.hypot(n.x - o.x, n.z - o.z) > 1) { o = n; was = n; const q = world(s.asep?.[0] ?? 0, s.asep?.[1] ?? 0); player.place(q.x, q.z, o.yaw); tidy(); tidy = g.borrow.sweep(o.x + Math.sin(o.yaw) * 4, o.z + Math.cos(o.yaw) * 4, 9); g.settle(); } y = d.terrain.height(o.x, o.z); }
      if (s.hour === KINI) { atmosphere.hour = hour; atmosphere.raining = rain; } else if (s.hour !== undefined) { atmosphere.hour = s.hour; atmosphere.raining = false; }
      const A = player.actor;
      if (s.asep) { const q = world(s.asep[0], s.asep[1]); me = { x: q.x, z: q.z, yaw: o.yaw + s.asep[2] }; if (s.asep[3]) A.play(s.asep[3], false, 0.01); else A.play(null, false, 0.01); } else { me = null; A.play(null, false, 0.01); }
      const names = new Set((s.cast ?? []).map((q) => q[0])); for (const [n, p] of cast) if (!names.has(n)) { crowd.drop(p); cast.delete(n); }
      // Orang yang sama sudah bertugas di dekat sini: sembunyikan selama adegan, supaya tidak ada kembarannya.
      for (const [n, a, b, turn, pose] of s.cast ?? []) {
        const q = world(a, b), old = cast.get(n), p = old ?? crowd.cast(n, q.x, q.z, o.yaw + turn, 'film', pose); cast.set(n, p);
        p.x = q.x; p.z = q.z; p.actor.yaw = o.yaw + turn; p.home = { x: q.x, z: q.z, yaw: o.yaw + turn, pose, lift: 0 }; if (old) p.actor.play(pose, false, 0.01);
        const go = s.walk?.[n] ?? 0; p.puppet = () => { p.want.x = Math.sin(o.yaw + turn) * go; p.want.z = Math.cos(o.yaw + turn) * go; return o.yaw + turn; };
      }
      crowd.clearing = { x: o.x, z: o.z, r: 11, keep: new Set(cast.values()) };
      for (const [name, a] of [['jalu', rams.jalu], ['sultan', rams.sultan]] as const) { const e = s[name]; if (e) { const q = world(e[0], e[1]); a.x = q.x; a.z = q.z; a.y = d.terrain.height(q.x, q.z); a.yaw = o.yaw + e[2]; a.pose = e[3]; a.goal = null; a.tilt = 0; } }
      s.sound?.(this.c);
    };
    player.cine = (dt) => {
      t += dt; const e = smooth(t / s.t) * 0.85 + Math.min(t / s.t, 1.3) * 0.15, h = (s.hand ?? 0.25) * 0.012, a = s.cam, b = s.aim, sway = (q: number) => (Math.sin(t * q) + Math.sin(t * q * 1.7 + 2)) * h;
      const go = s.walk?.asep ?? 0, A = player.actor; player.stride = me ? go : 0; A.root.visible = !!me;
      if (me) { me.x += Math.sin(me.yaw) * go * dt; me.z += Math.cos(me.yaw) * go * dt; A.yaw = me.yaw; A.root.position.set(me.x, player.floor(me.x, me.z), me.z); }
      for (const [name, r] of [['jalu', rams.jalu], ['sultan', rams.sultan]] as const) { const q = s[name]; if (!q) continue; if (q[4]) { r.x += Math.sin(r.yaw) * q[4] * dt; r.z += Math.cos(r.yaw) * q[4] * dt; r.y = d.terrain.height(r.x, r.z); r.clock += dt * 0.9; } else k.idle(r, dt, q[3]); }
      const p = world(mix(a[0][0], a[1][0], e), mix(a[0][2], a[1][2], e)), q = world(mix(b[0][0], b[1][0], e), mix(b[0][2], b[1][2], e));
      camera.position.set(p.x + sway(2.1), Math.max(y + mix(a[0][1], a[1][1], e) + sway(2.9), d.terrain.height(p.x, p.z) + 0.16), p.z + sway(1.8));
      camera.rotation.order = 'YXZ'; camera.lookAt(v.set(q.x, y + mix(b[0][1], b[1][1], e), q.z)); camera.fov = mix(s.lens?.[0] ?? 40, s.lens?.[1] ?? 36, e); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    };
    try {
    this.song = TEGANG.has(i) ? 'tegang' : i === 0 || i === FILM.length - 1 ? 'tema' : null;
    for (const [n, q] of shots.entries()) {
      if (this.skip) break;
      const far = n > 0 && (!!q.at || q.hour === KINI); if (far) await dim(true);
      set(q);
      if (n === shots.length - 1) { if (q.teks) this.write(q.teks, '', ''); this.title(act, no, name, tip); sound.music.sting('logo'); } else this.write(q.teks ?? '', q.kecil ?? '', '');
      if (!n || far) await dim(false);
      await wait(q.t);
    }
    if (this.skip && !byId('film-teks').querySelector('h2')) { set({ ...shots[shots.length - 1], at: shots[shots.length - 1].at ?? shots.slice().reverse().find((q) => q.at)?.at, hour: shots[shots.length - 1].hour ?? shots.slice().reverse().find((q) => q.hour !== undefined)?.hour }); this.title(act, no, name, tip); veil.classList.remove('tampak'); this.skip = false; await wait(1.8); }
    } catch (e) { console.warn('Adegan film gagal', e); }
    await dim(true);
    for (const p of cast.values()) crowd.drop(p);
    crowd.clearing = null; tidy(); k.restore(rams);
    player.cine = null; player.stride = 0; player.actor.root.visible = true; player.actor.play(null, false, 0.01);
    document.body.classList.remove('sinema', 'film'); byId('film').hidden = true;
    if (!shots[shots.length - 1].tetap) { atmosphere.hour = hour; atmosphere.raining = rain; }
    player.place(back.x, back.z, back.yaw); g.settle(); player.camYaw = look;
    if (ride) { player.enter(ride); player.position.set(ride.x, ride.y, ride.z); player.camYaw = ride.yaw; }
    player.frozen = false; this.on = false; this.song = null;
    await dim(false);
  }
}
