import { Vector3 } from 'three/webgpu';
import { by, PEOPLE, type Person } from '../city/crowd.ts';
import { Jukut, Ngaduk, Nyukur, Ulur, type AlatCukur, type SisiKepala } from '../actor/laku.ts';
import { PapanAlat } from '../ui/alat.ts';
import { spokenOf, textOf } from '../core/voice.ts';
import { PUNTUNG, type Animal, type Satwa } from '../world/satwa.ts';
import { RING, type Sentra } from '../world/singgah.ts';
import type { Game } from './game.ts';
import type { Script } from './kegiatan.ts';
import type { LifeDeps } from './life.ts';
import { rupiah } from './state.ts';
import { change } from './outfit.ts';
import { Gelanggang } from './gelanggang.ts';

type Sides<T> = Record<SisiKepala, T>;
export interface Client { model: string; order: string; goal: Sides<[number, number]>; ok: string; no: string; /** Yang tiba-tiba terjadi saat dicukur: ucapan dan artinya. */ jolt: [string, string][] }
/** Pelanggan cukur: permintaan, panjang yang pas tiap sisi (0 = panjang, 1 = habis), dan ulahnya di kursi. */
const CLIENTS: Client[] = [
  { model: 'cecep', order: 'Samping dan belakang tipis, atas panjang', goal: { atas: [0.1, 0.36], kiri: [0.58, 0.86], kanan: [0.58, 0.86], belakang: [0.58, 0.86] }, ok: 'm6.ok', no: 'm6.salah', jolt: [['A, itu aya layangan pegat!', 'A, itu ada layangan putus!'], ['Atééél! Aya reuneuhna... sireum!', 'Gataaal! Ada semut!']] },
  { model: 'pns', order: 'Rapi semua, jangan terlalu pendek', goal: { atas: [0.24, 0.5], kiri: [0.3, 0.56], kanan: [0.3, 0.56], belakang: [0.3, 0.56] }, ok: 'm6.ok', no: 'm6.salah', jolt: [['Ha... ha... HACIIIH!', 'Ha... ha... HACIIIH!'], ['Punten, pupuhu nelepon... SIAP, PA!', 'Maaf, atasan menelepon... SIAP, PAK!']] },
  { model: 'iwan', order: 'Ganteng ala anak muda: samping sedang, atas agak panjang', goal: { atas: [0.16, 0.42], kiri: [0.42, 0.68], kanan: [0.42, 0.68], belakang: [0.42, 0.68] }, ok: 'm6.ok', no: 'm6.pitak', jolt: [['HAHAHA! Dapur si Udin bakal jadi kolam renang!', 'HAHAHA! Dapur si Udin bakal jadi kolam renang!'], ['Halo? Heueuh, sita waé! SITA!', 'Halo? Iya, sita saja! SITA!']] },
];
const SIDES: SisiKepala[] = ['atas', 'kiri', 'kanan', 'belakang'];
const chatter = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];
/** Nilai juri dari banyaknya aba-aba yang pas, 0-5. Bobotnya mengikuti lima aspek lomba ketangkasan. */
export const judge = (good: number): { name: string; got: number; max: number }[] => [
  { name: 'Kesehatan', got: 9, max: 10 }, { name: 'Adeg-adeg', got: 17 + Math.round(good * 1.4), max: 25 }, { name: 'Teknik bertanding', got: 12 + Math.round(good * 3.4), max: 30 }, { name: 'Teknik pukulan', got: 11 + Math.round(good * 2.6), max: 25 }, { name: 'Keberanian', got: 5 + good, max: 10 },
];
export const total = (good: number): number => judge(good).reduce((a, q) => a + q.got, 0);
/** Nilai Si Sultan. */
export const RIVAL = 76;
/** Lima lawan di pamidangan, dari yang masih belajar sampai juara bertahan. Namanya rekaan. */
export const LAWAN = [
  { name: 'Si Kukut', score: 68, power: 0.8, wait: 1.25, tone: 0.82, size: 0.96 }, { name: 'Si Sultan', score: RIVAL, power: 1, wait: 1, tone: 0.5, size: 1.06 }, { name: 'Si Baron', score: 80, power: 1.08, wait: 0.85, tone: 0.3, size: 1.1 },
  { name: 'Si Gagah', score: 84, power: 1.15, wait: 0.72, tone: 0.95, size: 1.14 }, { name: 'Si Raja', score: 88, power: 1.22, wait: 0.6, tone: 0.18, size: 1.2 },
];

type Herd = 'kandang' | 'lepas' | 'makan' | 'ikut' | 'mogok' | 'pulang' | 'lomba';
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

/** Permainan khas Garut: mengaduk dodol, mencukur ala Asgar, menggiring domba, dan ketangkasan di pamidangan. */
export class Kriya {
  readonly at: Sentra;
  private readonly d: LifeDeps;
  private readonly g: Game;
  private readonly satwa: Satwa;
  readonly alat = new PapanAlat();
  readonly jalu: Animal;
  readonly sultan: Animal;
  /** Si Sultan sedang dipakai adegan malam. */
  nightly = false;
  /** Keadaan Si Jalu. */
  herd: Herd = 'kandang';
  private shyFor = 0;
  private strikes = 0;
  private balked = false;
  private trail = 0;
  private time = 0;
  /** Jejak langkah pemain: Si Jalu mengikuti jalan yang sama, jadi tidak tersangkut pagar atau tembok. */
  private crumbs: { x: number; z: number }[] = [];
  private feed = 0;
  private move: ((dt: number) => void) | null = null;

  constructor(d: LifeDeps, g: Game, at: Sentra, satwa: Satwa) {
    this.d = d; this.g = g; this.at = at; this.satwa = satwa;
    this.jalu = satwa.make('domba', 0, 0); this.sultan = satwa.make('domba', 0, 0);
    this.sultan.tone = 0.5; this.sultan.size *= 1.06;
    satwa.guests.push(this.jalu, this.sultan);
    this.home();
    this.alat.busy = () => d.hud.talking; this.gelanggang = new Gelanggang(d, g, this);
  }

  /** Dombanya sudah termuat dan bisa bertanding. */
  get ready(): boolean { return this.satwa.loaded; }

  // --- Dipinjam film pembuka
  borrow(): { jalu: Animal; sultan: Animal; old: { a: Animal; x: number; y: number; z: number; yaw: number; tilt: number }[] } { this.filming = true; return { jalu: this.jalu, sultan: this.sultan, old: [this.jalu, this.sultan].map((a) => ({ a, x: a.x, y: a.y, z: a.z, yaw: a.yaw, tilt: a.tilt ?? 0 })) }; }
  restore(q: ReturnType<Kriya['borrow']>): void { this.filming = false; for (const { a, ...o } of q.old) Object.assign(a, o, { pose: 'diam', goal: null }); }
  idle(a: Animal, dt: number, pose: Animal['pose']): void { this.satwa.rest(a, dt, pose === 'makan' ? 'makan' : 'diam'); }
  private filming = false;

  // --- Letak bantu
  off(o: { x: number; z: number; yaw: number }, side: number, front: number): { x: number; z: number; yaw: number } { return { x: o.x + Math.cos(o.yaw) * side + Math.sin(o.yaw) * front, z: o.z - Math.sin(o.yaw) * side + Math.cos(o.yaw) * front, yaw: o.yaw }; }
  /** Mang Odang berdiri di depan kandangnya. */
  get keeper() { return this.off(this.at.kandang, -1.2, 1.5); }
  get gate() { return this.off(this.at.kandang, 1, 1.9); }
  get ringside() { return this.off(this.at.pamidangan, 0, RING + 0.9); }
  get barber() { return this.off(this.at.cukur, -0.75, 0.75); }
  private get chair() { const q = this.off(this.at.cukur, -0.26, 0.4); return { ...q, yaw: this.at.cukur.yaw + 0.98 }; }
  private put(a: Animal, q: { x: number; z: number; yaw: number }): void { a.x = q.x; a.z = q.z; a.yaw = q.yaw; a.y = this.d.terrain.height(q.x, q.z); a.tilt = 0; a.pose = 'diam'; a.goal = null; }
  /** Kedua domba di kandang. */
  home(): void {
    this.herd = 'kandang'; this.move = null; if (this.nightly) return;
    this.put(this.jalu, this.off(this.at.kandang, 1, 1.35)); this.put(this.sultan, this.off(this.at.pamidangan, -RING - 3.4, 2.4));
  }

  ease(): number { return 1 + Math.min(this.g.save.cerita.f.sulit ?? 0, 3) * 0.3; }
  private fail(): void { const f = this.g.save.cerita.f; f.sulit = (f.sulit ?? 0) + 1; }
  private won(): void { this.g.save.cerita.f.sulit = 0; this.g.jadwal.catat('belajar'); }

  // --- Mengaduk dodol
  /** Putar dayung terus, jaga api, dan masukkan bahan saat diminta. Bintang 0-3. */
  dodol(done: (stars: number) => void): void {
    const c = this.at.kawah, { player, hud, sound } = this.d, A = this.alat, stand = this.off(c, 0, -0.96), me = this;
    player.place(stand.x, stand.z, c.yaw); player.pinned = stand; player.camYaw = c.yaw;
    const l = new Ngaduk(new Vector3(c.x, this.d.terrain.height(c.x, c.z), c.z)), ease = this.ease();
    let want = 0, pace = 0, fire = 0.55, burn = 0, ripe = 0, wrong = 0, wait = 0, gust = 9, quarter = -1, over = false, note = 0;
    const steps: { at: number; id: string; ask: [string, string] }[] = [
      { at: 0, id: 'santan', ask: ['Santanna heula, A!', 'Santannya dulu, A!'] }, { at: 0.12, id: 'gula', ask: ['Ayeuna gula kawungna!', 'Sekarang gula arennya!'] }, { at: 0.45, id: 'ketan', ask: ['Tipung ketanna! Bari terus diaduk!', 'Tepung ketannya! Sambil terus diaduk!'] },
    ];
    let next = 0;
    // Piringan putar untuk jari atau mouse; di papan ketik W, D, S, A berurutan.
    const pad = document.createElement('div'), knob = document.createElement('i'); pad.id = 'putar'; pad.append(knob);
    let grab = -1, last = 0, aktif = 0;
    const angle = (e: PointerEvent) => { const b = pad.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2); };
    pad.addEventListener('pointerdown', (e) => { pad.setPointerCapture(e.pointerId); grab = e.pointerId; last = angle(e); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId !== grab) return; const a = angle(e), d = Math.atan2(Math.sin(a - last), Math.cos(a - last)); last = a; aktif = 0.5; want += Math.min(Math.abs(d), 0.9) * 0.6 * (1 - ripe * 0.2); });
    for (const t of ['pointerup', 'pointercancel'] as const) pad.addEventListener(t, () => { grab = -1; });
    document.body.classList.add('ngaduk'); A.open('Ngaduk dodol', [
      { id: 'santan', label: 'Santan', key: 'Digit1', icon: 'santan', side: 'kiri' }, { id: 'gula', label: 'Gula aren', key: 'Digit2', icon: 'gula', side: 'kiri' }, { id: 'ketan', label: 'Tepung ketan', key: 'Digit3', icon: 'ketan', side: 'kiri' }, { id: 'cabai', label: 'Cabai rawit', key: 'Digit4', icon: 'cabai', side: 'kiri' },
      { id: 'api', label: 'Tambah kayu', key: 'KeyQ', icon: 'api', side: 'kanan' }, { id: 'air', label: 'Kecilkan api', key: 'KeyE', icon: 'air', side: 'kanan' },
      ...(['KeyW', 'KeyD', 'KeyS', 'KeyA'] as const).map((key, i) => ({ id: `putar${i}`, label: 'Putar', key, icon: 'atas' as const, side: 'kanan' as const, hide: true })),
    ], pad);
    const euis = (q: [string, string]) => { A.say(`Teh Euis: "${q[0]}" ${q[1]}`); note = 4; };
    const finish = () => { over = true; document.body.classList.remove('ngaduk'); this.move = null; A.close(); };
    this.g.laku.run((function* (): Script {
      const k = me.g.laku;
      l.ripe(0); k.hands(l); k.shot([1.25, 0.75, 1.15], [0, 0.0, 0.5], 48); k.tap = () => undefined;
      euis([me.d.input.touch ? 'Tahan ramo dina piringanana, bari diputer leuwih gancang!' : 'Pencét W, D, S, A muter, tong eureun!', me.d.input.touch ? 'Tahan jarimu di piringan. Diputar lebih cepat matang!' : 'Tekan W, D, S, A berurutan memutar, atau putar piringannya!']);
      yield 1.8;
      euis(steps[0].ask);
      me.move = (dt) => {
        if (hud.talking || over) return;
        for (let i = 0; i < 4; i++) if (A.take(`putar${i}`)) { const d = (i - quarter + 4) % 4; if (quarter < 0 || d === 1 || d === 3) want += 1.57 * (1 - ripe * 0.25); quarter = i; }
        // Cukup tahan jarinya di piringan: dayung tetap berputar. Diputar sungguhan, matangnya lebih cepat.
        aktif -= dt; if (grab >= 0 || [0, 1, 2, 3].some((i) => A.held(`putar${i}`))) want = Math.max(want, 0.78);
        want = Math.min(want, 3.2);
        const v = Math.min(want * 3.4, 6.5); want = Math.max(want - v * dt, 0); pace += (v - pace) * Math.min(dt * 3, 1); l.speed = v; const arah = grab >= 0 && aktif > 0 ? last : l.turn - Math.PI / 2, jari = pad.clientWidth * 0.34; knob.style.transform = `translate(${Math.cos(arah) * jari}px, ${Math.sin(arah) * jari}px)`;
        if (A.take('api')) { fire = Math.min(fire + 0.13, 1); sound.sizzle(0.4); } if (A.take('air')) { fire = Math.max(fire - 0.15, 0); sound.sizzle(0.8); }
        fire = Math.max(fire - dt * 0.02, 0); gust -= dt; note -= dt;
        if (gust < 0) { gust = 9 + Math.random() * 5; if (Math.random() < 0.6) { fire = Math.min(fire + 0.28, 1); euis(['Anginna gedé! Apina, A! APINA!', 'Anginnya kencang! Apinya, A! APINYA!']); sound.whoosh(); } }
        l.fire = fire;
        // Bahan
        const q = steps[next], due = q && ripe >= q.at;
        for (const id of ['santan', 'gula', 'ketan', 'cabai']) if (A.take(id)) {
          if (due && q.id === id) { next++; wait = 0; sound.done(); me.d.sound.slurp(); euis(chatter([['Tah, kitu!', 'Nah, begitu!'], ['Seungit, A!', 'Harum, A!']])); }
          else { wrong++; burn += 0.08; sound.thump(); euis(id === 'cabai' ? ['CABÉ?! Ieu dodol, sanés seblak!', 'CABAI?! Ini dodol, bukan seblak!'] : ['Sanés ayeuna, A! Kabur kasabaran abdi!', 'Bukan sekarang, A! Hilang kesabaran saya!']); }
        }
        A.only(due ? [q.id] : [], 'sorot');
        if (due) { wait += dt; if (wait > 5) { wait = 1; burn += 0.06; euis(q.ask); } else if (note < 0) euis(q.ask); }
        const good = pace > 1.5 && pace < 5.6;
        if (!due) ripe = Math.min(ripe + (dt * (good ? 0.85 + Math.min(Math.max(pace - 2.7, 0) / 2, 1) * 0.55 : 0.2) * (fire < 0.34 ? 0.35 : 1)) / 30, 1);
        const bad = (pace < 1.1 ? 0.06 : 0) + (fire > 0.78 ? (fire - 0.74) * 0.6 : 0);
        burn = Math.max(burn + (bad ? bad / ease : good ? -0.012 : 0) * dt, 0); if (bad) l.smoky = 0.6;
        if (note < 0 && !due) A.say(pace < 1.1 ? 'Jangan berhenti mengaduk, nanti gosong!' : fire > 0.78 ? 'Api kebesaran! Kecilkan.' : fire < 0.34 ? 'Api hampir padam. Tambah kayu.' : pace > 5.6 ? 'Kecepatan, dodolnya muncrat!' : ['Santannya mulai mendidih.', 'Gulanya larut, warnanya cokelat.', 'Makin kental, makin berat!'][Math.min(Math.floor(ripe * 3), 2)]);
        l.ripe(ripe);
        A.gauge('Matang', ripe); A.gauge('Adukan', pace / 7, [0.21, 0.8], good ? 'bagus' : 'bahaya'); A.gauge('Api', fire, [0.34, 0.78], fire > 0.34 && fire < 0.78 ? 'bagus' : 'bahaya'); A.gauge('Gosong', burn, undefined, burn > 0.6 ? 'bahaya' : '');
        if (ripe >= 1 || burn >= 1) finish();
      };
      yield () => over;
      k.shot([0.7, 0.75, 1.2], [0, 0.35, 0.2], 36, false); l.speed = 1.4;
      yield 1.1;
      yield* k.finish();
    })(), () => {
      this.move = null; A.close(); document.body.classList.remove('ngaduk');
      const stars = burn >= 1 ? 0 : burn < 0.28 && !wrong ? 3 : burn < 0.6 ? 2 : 1;
      hud.toast(['Dodolnya gosong total. Kucing pun menolak.', 'Jadi, tapi agak liat. Cocok buat ganjal pintu.', 'Dodolnya matang merata.', 'Sempurna, mengilap! Teh Euis sampai diam.'][stars], 5);
      if (stars) this.won(); else this.fail();
      change(this.g.save, { energi: -0.05 });
      done(stars);
    });
  }

  // --- Mencukur
  /** Layani pelanggan satu per satu; `done` menerima banyaknya yang puas dan apakah Juragan Iwan dipitak. */
  cukur(list: Client[], done: (happy: number, pitak: boolean) => void): void {
    const c = this.chair, { player, crowd, hud, sound } = this.d, A = this.alat, me = this, ground = this.d.terrain.height(c.x, c.z);
    let happy = 0, pitak = false, now: Person | null = null;
    for (const q of [...crowd.people]) if (q.role === 'duduk' && Math.hypot(q.x - c.x, q.z - c.z) < 1.2) crowd.drop(q);
    const master = crowd.people.find((q) => q.role === 'cukur' && Math.hypot(q.x - c.x, q.z - c.z) < 4), seat = master?.home ? { ...master.home } : null, aside = this.off(this.at.cukur, 1.0, 1.35);
    if (master?.home) { Object.assign(master.home, { x: aside.x, z: aside.z, yaw: Math.atan2(c.x - aside.x, c.z - aside.z), pose: 'listen' }); master.x = aside.x; master.z = aside.z; }
    const post = (side: SisiKepala) => { const p = this.off(c, side === 'kiri' ? 0.46 : side === 'kanan' ? -0.46 : -0.04, side === 'kiri' || side === 'kanan' ? -0.36 : -0.6); return { x: p.x, z: p.z, yaw: Math.atan2(c.x - p.x, c.z - p.z) }; };
    const back = post('belakang'); player.place(back.x, back.z, back.yaw); player.pinned = back; player.camYaw = back.yaw;
    const eye = (side: SisiKepala, y: number): [Vector3, Vector3] => { const [u, v, h] = { atas: [0.75, 1.15, 0.55], kiri: [1.35, 0.5, 0.12], kanan: [-1.35, 0.5, 0.12], belakang: [-1.0, -1.0, 0.3] }[side], p = this.off(c, u, v); return [new Vector3(p.x, y + h, p.z), new Vector3(c.x, y - 0.1, c.z)]; };
    this.g.laku.run((function* (): Script {
      const k = me.g.laku; k.tap = () => undefined;
      for (const [i, q] of list.entries()) {
        now = crowd.cast(q.model, c.x, c.z, c.yaw, 'tokoh', 'sit'); now.home!.lift = 0.002; // duduk di kursi: jangan ikut berputar saat diajak bicara
        const who = now, name = PEOPLE[by(q.model)].name, T = who.actor.trim, head = () => who.actor.bones.Head.getWorldPosition(new Vector3()).add(new Vector3(0, 0.1, 0));
        k.shot([0.95, 0.25, 1.75], [0, 0.12, 0.4], 42);
        yield 0.9;
        me.g.talk(who, `${name} (pelanggan ${i + 1}/${list.length})`, [spokenOf(q.model, 'm6'), textOf(q.model, 'm6'), 'm6'], [{ text: 'Siap, duduk manis', run: () => undefined }]);
        yield () => !hud.talking;
        const l = new Nyukur(head, c.yaw), y = head().y || ground + 1.2, ease = (me.ease() - 1) * 0.12;
        k.hands(l);
        const cut: Sides<number> = { atas: 0, kiri: 0, kanan: 0, belakang: 0 }, fits = (s: SisiKepala) => cut[s] >= q.goal[s][0] - ease && cut[s] <= q.goal[s][1] + ease;
        let tool: AlatCukur = 'semprot', side: SisiKepala = 'belakang', wet = 0, sprays = 0, neck = 0, long = 0, calm = 1, jolt = 5 + Math.random() * 4, warn = 0, over = false, grip = 1, slip = 0, note = 0;
        const map = me.dial((s) => { side = s; turn(); });
        const turn = () => { l.side = side; k.fix(...eye(side, y), 40, true); A.only([tool, side], 'pilih'); map.now(side); };
        A.open(`${name}: ${q.order}`, [
          { id: 'semprot', label: 'Semprot air', key: 'Digit1', icon: 'semprot', side: 'kiri' }, { id: 'mesin', label: 'Mesin cukur', key: 'Digit2', icon: 'mesin', side: 'kiri' }, { id: 'gunting', label: 'Gunting', key: 'Digit3', icon: 'gunting', side: 'kiri' }, { id: 'silet', label: 'Silet, tengkuk', key: 'Digit4', icon: 'silet', side: 'kiri' },
          { id: 'potong', label: 'Tahan: semprot', key: 'KeyE', icon: 'potong', side: 'kanan', big: true }, { id: 'cermin', label: 'Selesai', key: 'KeyF', icon: 'cermin', side: 'kanan' },
          { id: 'atas', label: 'Atas', key: 'KeyW', icon: 'atas', side: 'kanan', hide: true }, { id: 'kiri', label: 'Kiri', key: 'KeyA', icon: 'kiri', side: 'kanan', hide: true }, { id: 'belakang', label: 'Belakang', key: 'KeyS', icon: 'bawah', side: 'kanan', hide: true }, { id: 'kanan', label: 'Kanan', key: 'KeyD', icon: 'kanan', side: 'kanan', hide: true },
        ], map.el);
        turn();
        const tell = (t: string, s = 2.6) => { A.say(t); note = s; };
        tell(me.d.input.touch ? 'Basahi dulu. Pilih alat, ketuk sisi kepala, lalu tahan.' : 'Basahi dulu. 1-4 pilih alat, W A S D pilih sisi, tahan E.', 5);
        me.move = (dt) => {
          if (hud.talking || over) return;
          for (const t of ['semprot', 'mesin', 'gunting', 'silet'] as const) if (A.take(t)) { tool = t; if (t === 'silet') side = 'belakang'; turn(); sound.click(); A.label('potong', { semprot: 'Tahan: semprot', mesin: 'Tahan: cukur', gunting: 'Tahan: gunting', silet: 'Tahan: kerik' }[t]); }
          for (const s of SIDES) if (A.take(s)) { side = s; turn(); }
          const at = post(side), p = player.pinned!, m = Math.min(dt * 7, 1); player.pinned = { x: mix(p.x, at.x, m), z: mix(p.z, at.z, m), yaw: Math.atan2(c.x - mix(p.x, at.x, m), c.z - mix(p.z, at.z, m)) };
          const hold = A.held('potong'); l.tool = tool; l.busy = hold; note -= dt;
          calm = Math.max(calm - dt / (62 * me.ease()), 0);
          // Pelanggan bergerak tiba-tiba: lepaskan alatnya sebelum ia menyentak.
          jolt -= dt;
          if (jolt < 0 && !warn) { warn = 1.05; const [su, id] = chatter(q.jolt); tell(`${name}: "${su}"${su === id ? '' : ` ${id}`}`, 2.2); sound.click(); }
          if (warn) { A.mark('potong', 'sorot', true); A.label('potong', 'LEPAS!'); warn -= dt; if (warn <= 0) { warn = 0; jolt = 8 + Math.random() * 6; A.mark('potong', 'sorot', false); A.label('potong', { semprot: 'Tahan: semprot', mesin: 'Tahan: cukur', gunting: 'Tahan: gunting', silet: 'Tahan: kerik' }[tool]); who.actor.hit(Math.sin(c.yaw + 1), Math.cos(c.yaw + 1), 0.25); if (hold && tool !== 'semprot') { cut[side] = Math.min(cut[side] + 0.24, 1); calm -= 0.08; tell('Srettt! Kena sentakan, jadi kependekan!'); sound.thump(); } else { sound.combo(2); tell('Aman. Tangan juara!', 1.4); } } }
          if (hold && tool === 'semprot') { const was = wet; wet = Math.min(wet + dt * 0.55, 1); if (Math.floor(was * 8) !== Math.floor(wet * 8)) sound.brush(); if (wet >= 1) { sprays += dt; if (sprays > 1.2) { sprays = -2; calm -= 0.07; tell(`${name}: "Ieu dicukur atawa dimandian?" Ini dicukur atau dimandikan?`); } } }
          if (hold && (tool === 'mesin' || tool === 'gunting')) {
            slip -= dt; if (slip < 0) { slip = 0.25; grip = wet > 0.6 ? 1 : 0.5 + Math.random() * 1.7; sound.brush(); }
            const was = cut[side]; cut[side] = Math.min(was + dt * grip * (tool === 'mesin' ? 0.36 : 0.15), 1);
            if (was < q.goal[side][0] - ease && fits(side)) { sound.combo(3); tell('Pas! Lepas sekarang.', 1.4); }
            if (was <= q.goal[side][1] + ease && cut[side] > q.goal[side][1] + ease) { sound.thump(); calm -= 0.1; tell(q.model === 'iwan' && side === 'belakang' ? 'Kang Jajang menutup mulut menahan tawa.' : `${name}: "Éh, tiis geuning?" Eh, kok dingin?`); }
          }
          if (hold && tool === 'silet') { long += dt; neck = Math.min(neck + dt * 0.34, 1); if (long > 1.5) { long = -1; calm -= 0.12; sound.thump(); tell(`${name}: "ADUH! Éta kulit, lain kebon!" ADUH! Itu kulit, bukan kebun!`); } } else long = 0;
          T.set(cut.atas, cut.kiri, cut.kanan, cut.belakang);
          for (const s of SIDES) map.set(s, fits(s) ? 'pas' : cut[s] > q.goal[s][1] + ease ? 'pitak' : 'panjang');
          const fine = SIDES.filter(fits).length;
          if (note < 0) A.say(wet < 0.6 ? 'Rambut kering, alatnya gampang meleset. Semprot dulu.' : fine === 4 ? neck < 1 ? 'Rambut beres! Rapikan tengkuk dengan silet, sebentar-sebentar.' : 'Sempurna. Tekan Selesai!' : 'Kuning masih panjang, hijau pas, merah kependekan.');
          A.mark('cermin', 'sorot', fine === 4 && neck >= 1);
          A.gauge('Sabar', calm, undefined, calm < 0.3 ? 'bahaya' : 'bagus'); A.gauge('Basah', wet, [0.6, 1]); A.gauge('Tengkuk', neck, [0.98, 1], neck >= 1 ? 'bagus' : '');
          if (A.take('cermin') || calm <= 0) over = true;
        };
        yield () => over;
        me.move = null; A.close(); l.busy = false;
        const score = SIDES.filter(fits).length + (neck >= 1 ? 1 : 0), fine = calm > 0 && score >= 4, bald = SIDES.some((s) => cut[s] > 0.9);
        if (q.model === 'iwan' && cut.belakang > 0.82) pitak = true;
        if (fine) happy++;
        k.hands(null); k.shot([0.45, 0.2, 1.5], [0, 0.18, 0.45], 34);
        yield 0.5;
        who.actor.express(fine ? 'happy' : 'sad', 4);
        const key = q.model === 'iwan' && !fine && cut.belakang <= 0.82 ? 'm6.salah' : fine && !(q.model === 'iwan' && pitak) ? q.ok : q.no;
        hud.toast(calm <= 0 ? `${name} keburu habis sabar.` : `${score} dari 5 beres${bald ? ', dan ada yang pitak' : ''}.`, 3);
        me.g.talk(who, name, [spokenOf(q.model, key), textOf(q.model, key), key], [{ text: fine ? 'Sami-sami' : pitak ? 'Euh... model baru, Gan' : 'Punten, nanti juga tumbuh', run: () => undefined }]);
        yield () => !hud.talking;
        who.home = null; who.role = null; who.mode = 'walk'; who.actor.play(null); now = null;
        const away = me.off(me.at.cukur, 0.4, 2.2); who.x = away.x; who.z = away.z;
        player.pinned = back;
        yield 0.6;
      }
    })(), () => {
      this.move = null; A.close();
      if (now) crowd.drop(now);
      if (master?.home && seat) { Object.assign(master.home, seat); master.x = seat.x; master.z = seat.z; }
      const out = this.off(this.at.cukur, -0.2, 2.1); player.place(out.x, out.z, this.at.cukur.yaw + Math.PI);
      if (happy >= Math.min(2, list.length)) this.won(); else this.fail();
      done(happy, pitak);
    });
  }
  /** Gambar kepala dari atas: ketuk sisi yang mau dicukur, warnanya menunjukkan panjang rambutnya. */
  private dial(pick: (s: SisiKepala) => void): { el: SVGSVGElement; set: (s: SisiKepala, c: string) => void; now: (s: SisiKepala) => void } {
    const box = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); box.id = 'kepala'; box.setAttribute('viewBox', '0 0 100 100'); box.setAttribute('role', 'img'); box.setAttribute('aria-label', 'Kepala dari atas: wajah di atas');
    // Wajah menghadap ke atas gambar, jadi kiri orangnya ada di kiri.
    box.innerHTML = '<circle cx="50" cy="13" r="7"/><path data-s="kiri" d="M30 22 L38 38 L38 62 L24 74 A42 42 0 0 1 30 22Z"/><path data-s="kanan" d="M70 22 L62 38 L62 62 L76 74 A42 42 0 0 0 70 22Z"/><path data-s="belakang" d="M38 62 L62 62 L76 74 A42 42 0 0 1 24 74Z"/><path data-s="atas" d="M30 22 Q50 10 70 22 L62 38 L62 62 L38 62 L38 38Z"/>';
    const part = new Map(SIDES.map((s) => [s, box.querySelector<SVGPathElement>(`[data-s=${s}]`)!]));
    let now: SisiKepala = 'atas'; const tone = new Map<SisiKepala, string>(), paint = (s: SisiKepala) => part.get(s)!.setAttribute('class', `${tone.get(s) ?? 'panjang'}${s === now ? ' kini' : ''}`);
    for (const [s, e] of part) e.addEventListener('pointerdown', () => pick(s));
    return { el: box, set: (s, c) => { if (tone.get(s) !== c) { tone.set(s, c); paint(s); } }, now: (s) => { now = s; for (const q of SIDES) paint(q); } };
  }
  get clients(): Client[] { return CLIENTS; }

  // --- Si Jalu lepas
  /** Domba kabur ke tempat lapang yang agak jauh dari kandang. */
  escape(): void {
    const k = this.at.kandang;
    let best: { x: number; z: number } | null = null, tries = 0;
    // Harus ada jalan kaki pulang ke kandang, dan tidak terlalu memutar.
    for (let i = 0; i < 300 && !best && tries < 45; i++) {
      const a = i * 2.4, r = 78 - (i % 11) * 3.4, x = k.x + Math.sin(a) * r, z = k.z + Math.cos(a) * r;
      if (!this.open(x, z, 1.3)) continue;
      tries++;
      const way = this.d.nav.lead(x, z, this.gate.x, this.gate.z), end = way[way.length - 1];
      let far = 0; for (let n = 1; n < way.length; n++) far += Math.hypot(way[n].x - way[n - 1].x, way[n].z - way[n - 1].z);
      if (end && Math.hypot(end.x - this.gate.x, end.z - this.gate.z) < 3 && far < r * 1.8) best = { x, z };
    }
    best ??= this.off(k, 3, 9);
    this.put(this.jalu, { ...best, yaw: 1 });
    this.herd = 'lepas'; this.strikes = 0; this.balked = false; this.shyFor = 0; this.crumbs = [];
  }
  private open(x: number, z: number, r: number): boolean { return Math.hypot(x - this.at.pamidangan.x, z - this.at.pamidangan.z) > RING + 2 && !this.d.nav.isRoad(x, z) && this.satwa.free(x, z, r); }
  /** Jalur pulangnya tidak terhalang rumah. */
  private clearLine(ax: number, az: number, bx: number, bz: number): boolean { const l = Math.hypot(bx - ax, bz - az), n = Math.ceil(l / 0.5), f = this.at.pamidangan; for (let i = 1; i < n; i++) { if (Math.hypot(mix(ax, bx, i / n) - f.x, mix(az, bz, i / n) - f.z) < RING + 1.2) return false; if (!this.satwa.free(mix(ax, bx, i / n), mix(az, bz, i / n), 0.45)) return false; } return true; }
  get ram(): { x: number; z: number } { return { x: this.jalu.x, z: this.jalu.z }; }
  /** Jarak Si Jalu ke pintu kandang. */
  get back(): number { return Math.hypot(this.jalu.x - this.gate.x, this.jalu.z - this.gate.z); }

  target(x: number, z: number): { text: string; run: () => void } | null {
    const d = Math.hypot(this.jalu.x - x, this.jalu.z - z), { player, hud, sound } = this.d;
    if (this.herd === 'lepas' && this.shyFor <= 0 && d < 2.3) return { text: 'Beri rumput', run: () => {
      this.herd = 'makan'; this.feed = 2.6;
      player.actor.turnTo(Math.atan2(this.jalu.x - x, this.jalu.z - z)); player.actor.do(new Jukut());
      sound.crunch();
    } };
    if (this.herd === 'mogok' && d < 2.4) return { text: 'Elus Si Jalu', run: () => { this.herd = 'ikut'; hud.toast('Si Jalu luluh. Lanjut ke kandang.'); sound.done(); player.actor.express('happy', 3); } };
    const q = this.replay(x, z);
    return q;
  }

  /** Setelah misinya selesai, permainan ini bisa diulang kapan saja untuk upah. */
  private replay(x: number, z: number): { text: string; run: () => void } | null {
    const m = this.g.save.cerita, near = (p: { x: number; z: number }, r: number) => Math.hypot(p.x - x, p.z - z) < r, pay = (n: number, why: string, rep: number) => { if (n) { this.g.earn(n, why); this.g.life.rep(rep); this.g.persist(); } };
    if (this.g.job || this.g.cerita.playing) return null;
    if (m.f.k1 && near(this.off(this.at.kawah, 0, -0.95), 1.3)) return { text: `Bantu ngaduk dodol, upah sampai ${rupiah(15000)}`, run: () => this.dodol((s) => pay(s * 5000, 'upah ngaduk dodol', s * 2)) };
    if (m.f.k4 && near(this.barber, 2)) return { text: `Bantu Kang Jajang nyukur, upah sampai ${rupiah(14000)}`, run: () => this.cukur(this.clients.filter((q) => q.model !== 'iwan'), (h) => pay(h * 7000, 'upah nyukur', h * 3)) };
    if (m.f.k3 && near(this.ringside, 2.2)) return { text: `Tarung domba, hadiah sampai ${rupiah(10000 + (LAWAN.length - 1) * 7000)}`, run: () => this.pilih(pay) };
    if (this.g.save.jalu && this.herd === 'kandang' && near(this.jalu, 2.6)) return { text: this.g.save.obat?.salep ? 'Obati Si Jalu pakai salep' : `Obati Si Jalu ${rupiah(12000)}`, run: () => this.obati() };
    return null;
  }

  // --- Pamidangan
  private pilih(pay: (n: number, why: string, rep: number) => void): void {
    const f = this.g.save.cerita.f, buka = Math.min((f['laga.lv'] ?? 1) + 1, LAWAN.length), luka = this.g.save.jalu;
    this.d.hud.say('Mang Odang', 'Rék ngalawan saha Si Jalu?', `Mau lawan siapa?${luka && (luka.luka > 0.3 || luka.tanduk.some((t) => t <= 0)) ? ' Si Jalu masih luka. Lebih baik diobati dulu di kandang.' : ''}`, [...LAWAN.slice(0, buka).map((q, i) => ({ text: `${q.name}, ${rupiah(10000 + i * 7000)}`, run: () => this.tanding((won) => { if (won) f['laga.lv'] = Math.max(f['laga.lv'] ?? 1, i + 1); pay(won ? 10000 + i * 7000 : 0, 'juara pamidangan', 4 + i); }, i, true) })), { text: 'Nanti saja', run: () => undefined }]);
  }
  readonly gelanggang: Gelanggang;
  /** Yang dijalankan tiap bingkai selama adegan. */
  gerak(f: ((dt: number) => void) | null): void { this.move = f; }
  /** Tarung satu babak melawan salah satu dari `LAWAN`. `bebas` = lukanya dibawa pulang dan perlu diobati. */
  tanding(done: (won: boolean, score: number) => void, lv = 1, bebas = false): void {
    this.gelanggang.mulai(lv, bebas, (h) => { if (h.menang) this.won(); else this.fail(); done(h.menang, h.nilai); });
  }
  /** Luka dan tanduk Si Jalu di kandang mengikuti simpanan; sembuh sendiri pelan-pelan tiap hari. */
  private rawat(): void {
    const q = this.g.save.jalu, a = this.jalu;
    if (q && this.g.save.hari > q.hari) { const n = this.g.save.hari - q.hari; q.hari = this.g.save.hari; q.luka = Math.max(q.luka - n * 0.45, 0); q.tanduk = [Math.min(q.tanduk[0] + n * 0.34, 1), Math.min(q.tanduk[1] + n * 0.34, 1)]; if (q.luka <= 0 && q.tanduk[0] >= 1 && q.tanduk[1] >= 1) this.g.save.jalu = undefined; }
    a.darah = q && this.g.berdarah ? q.luka * 0.8 : 0; a.tanduk = q ? [q.tanduk[0] <= 0 ? PUNTUNG : 1, q.tanduk[1] <= 0 ? PUNTUNG : 1] : [1, 1];
  }
  private obati(): void {
    const s = this.g.save, { hud, sound, player } = this.d, salep = s.obat?.salep ?? 0;
    if (salep) s.obat!.salep = salep - 1; else if (!this.g.pay(12000)) return;
    player.actor.do(new Jukut()); setTimeout(() => player.actor.do(null), 1600); sound.brush(); s.jalu = undefined; this.rawat(); sound.done(); player.actor.express('happy', 3);
    hud.toast(salep ? 'Salepnya dioles. Tanduknya disambung Mang Odang. Si Jalu siap lagi!' : 'Mang Odang mengobati Si Jalu dan menyambung tanduknya. Siap tarung lagi!', 4.5); this.g.persist();
  }

  /** Si Jalu berlari menyeruduk orang ini dari depan, lalu `done`. */
  seruduk(p: Person, done: () => void): void {
    const J = this.jalu, yaw = p.actor.yaw, from = { x: p.x + Math.sin(yaw) * 9, z: p.z + Math.cos(yaw) * 9 };
    this.put(J, { ...from, yaw: yaw + Math.PI }); this.herd = 'lomba';
    let hit = 0;
    this.d.hud.toast('Mang Odang: "JALU! TONG! ...ah, keun wé." Jalu, jangan! ...ah, biarin.', 4);
    this.move = (dt) => {
      if (!hit) {
        const d = this.satwa.steer(J, dt, p.x, p.z, 5.6, true); J.tilt = mix(J.tilt ?? 0, 0.3, 0.12);
        if (d < 1.05) { hit = 0.01; this.d.sound.hit(1); this.d.sound.drop(); p.actor.yaw = Math.atan2(J.x - p.x, J.z - p.z); p.actor.play('fall', true, 0.08); }
        return;
      }
      const was = hit; hit += dt; J.tilt = mix(J.tilt ?? 0, 0, 0.08); this.satwa.rest(J, dt);
      if (was < 1.9 && hit >= 1.9) p.actor.play('getup', true, 0.2);
      if (hit > 3.8) { this.move = null; p.actor.play(null); this.herd = 'makan'; this.feed = 6; done(); }
    };
  }

  // --- Memilih kulit
  /** Tiga lembar kulit di meja Pa Pardi: raba, cium, tekuk, lalu pilih yang asli. */
  kulit(done: () => void): void {
    const e = this.at.jaket, { player, hud, sound } = this.d, A = this.alat, me = this, stand = this.off(e, 0, 1.15), order = [0, 1, 2].sort(() => Math.random() - 0.5);
    const SAY = [ // 0 asli, 1 plastik, 2 imitasi mengilap
      { raba: 'Lemas dan hangat. Porinya tidak rata, seperti kulit sungguhan.', cium: 'Bau khas kulit. Sedikit bau domba juga, mirip Si Jalu.', tekuk: 'Lentur, kerutnya halus, langsung kembali.' },
      { raba: 'Licin dan dingin. Porinya sama semua, seperti dicetak.', cium: 'Bau plastik ember baru.', tekuk: 'Kaku. Bunyinya krek, seperti tutup botol.' },
      { raba: 'Mengilap sekali. Tangan sampai bisa bercermin.', cium: 'Bau lem. Asep agak pusing.', tekuk: 'Langsung pecah-pecah di lipatannya.' },
    ];
    let at = 1, tries = 0, over = false;
    player.place(stand.x, stand.z, e.yaw + Math.PI); player.pinned = { x: stand.x, z: stand.z, yaw: e.yaw + Math.PI }; player.camYaw = e.yaw + Math.PI;
    const y = this.d.terrain.height(e.x, e.z), look = () => { const s = [-0.75, -0.1, 0.6][at], a = this.off(e, s + 0.45, 1.25), b = this.off(e, s, 0.35); this.g.laku.fix(new Vector3(a.x, y + 1.5, a.z), new Vector3(b.x, y + 0.78, b.z), 38, false); A.only([`k${at}`], 'pilih'); };
    this.g.laku.run((function* (): Script {
      const k = me.g.laku; k.tap = () => undefined;
      A.open('Mana kulit domba asli?', [
        { id: 'k0', label: 'Lembar 1', key: 'Digit1', icon: 'raba', side: 'kiri' }, { id: 'k1', label: 'Lembar 2', key: 'Digit2', icon: 'raba', side: 'kiri' }, { id: 'k2', label: 'Lembar 3', key: 'Digit3', icon: 'raba', side: 'kiri' },
        { id: 'raba', label: 'Raba', key: 'KeyQ', icon: 'raba', side: 'kanan' }, { id: 'cium', label: 'Cium', key: 'KeyE', icon: 'cium', side: 'kanan' }, { id: 'tekuk', label: 'Tekuk', key: 'KeyR', icon: 'tekuk', side: 'kanan' }, { id: 'pilih', label: 'Pilih ini', key: 'KeyF', icon: 'pilih', side: 'kanan' },
      ]);
      look(); A.say('Periksa dulu, baru pilih.');
      me.move = () => {
        if (hud.talking || over) return;
        for (const i of [0, 1, 2]) if (A.take(`k${i}`)) { at = i; look(); sound.click(); A.say(`Lembar ${i + 1}.`); }
        for (const id of ['raba', 'cium', 'tekuk'] as const) if (A.take(id)) { const s = [-0.75, -0.1, 0.6][at], b = me.off(e, s, 0.35); player.actor.do(new Ulur(null, new Vector3(b.x, y + 0.82, b.z))); sound.brush(); A.say(SAY[order[at]][id]); }
        if (A.take('pilih')) { if (order[at] === 0) { over = true; sound.done(); } else { tries++; sound.thump(); A.say(tries > 1 ? 'Pa Pardi menghela napas: "Raba deui, Jang." Yang asli lemas, porinya tidak rata.' : 'Pa Pardi menggeleng: "Éta mah imitasi, Jang."'); } }
      };
      yield () => over;
    })(), () => { this.move = null; A.close(); player.actor.do(null); done(); });
  }

  // --- Tiap bingkai
  update(dt: number): void {
    const { player, hud } = this.d, p = player.position, a = this.jalu, d = Math.hypot(a.x - p.x, a.z - p.z);
    if (this.filming) return;
    this.time += dt;
    if (this.move) { this.move(dt); return; }
    if (!this.nightly) this.satwa.rest(this.sultan, dt, Math.sin(this.trail * 0.3) > 0 ? 'makan' : 'diam');
    this.trail += dt; this.shyFor -= dt;
    const go = player.velocity;
    if (this.nightly) this.satwa.rest(this.sultan, dt);
    if (this.herd === 'kandang') { if (Math.floor(this.time) !== Math.floor(this.time - dt)) this.rawat(); this.satwa.rest(a, dt, Math.sin(this.trail * 0.23 + 2) > -0.2 ? 'makan' : 'diam'); return; }
    if (this.herd === 'lepas') {
      if (a.goal) { if (this.satwa.steer(a, dt, a.goal.x, a.goal.z, 4.4) < 0.5) a.goal = null; return; }
      this.satwa.rest(a, dt, 'makan');
      // Kaget kalau didekati sambil lari atau naik kendaraan; makin sering kaget makin capek, jadi pasti tertangkap.
      if (this.shyFor <= 0 && d < 7.5 && go > 2.4 && this.strikes < 3) {
        const w = Math.atan2(a.x - p.x, a.z - p.z);
        for (const s of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4]) { const x = a.x + Math.sin(w + s) * 13, z = a.z + Math.cos(w + s) * 13; if (this.open(x, z, 0.8) && this.clearLine(a.x, a.z, x, z) && Math.hypot(x - this.gate.x, z - this.gate.z) < 110) { a.goal = { x, z }; break; } }
        this.strikes++; this.shyFor = 3; hud.toast(this.strikes < 3 ? 'Si Jalu kaget! Jalan pelan-pelan, jangan lari.' : 'Si Jalu capek. Sekarang dekati dan beri rumput.', 3.5); this.d.sound.whoosh();
      }
      return;
    }
    if (this.herd === 'makan') {
      this.feed -= dt; this.satwa.rest(a, dt, 'makan'); a.yaw = Math.atan2(p.x - a.x, p.z - a.z);
      if (this.feed < 0) { player.actor.do(null); this.herd = 'ikut'; this.d.sound.done(); }
      return;
    }
    if (this.herd === 'mogok') { this.satwa.rest(a, dt, 'makan'); return; }
    if (this.herd === 'ikut') {
      if (!this.balked && this.back < 34 && this.back > 12) { this.balked = true; this.herd = 'mogok'; hud.toast('Si Jalu mogok, minta dielus dulu.', 4); return; }
      const c = this.crumbs, tail = c[c.length - 1];
      if (!tail || Math.hypot(tail.x - p.x, tail.z - p.z) > 0.7) c.push({ x: p.x, z: p.z });
      while (c.length > 1 && Math.hypot(c[0].x - a.x, c[0].z - a.z) < 0.6) c.shift();
      if (d > 24) { // tersangkut atau tertinggal jauh: menyusul dari belakang
        const w = player.actor.yaw + Math.PI; for (const r of [7, 5, 3]) if (this.satwa.free(p.x + Math.sin(w) * r, p.z + Math.cos(w) * r, 0.3)) { a.x = p.x + Math.sin(w) * r; a.z = p.z + Math.cos(w) * r; c.length = 0; break; }
      }
      if (d > 1.9) { const to = c[0] ?? p; this.satwa.steer(a, dt, to.x, to.z, d > 6 ? 4.2 : Math.min(Math.max(go * 1.05, 1.2), 4), true); } else { this.satwa.rest(a, dt); c.length = 0; }
      if (this.back < 4.2 && Math.hypot(p.x - this.gate.x, p.z - this.gate.z) < 6) { this.herd = 'pulang'; }
      return;
    }
    if (this.herd === 'pulang') { const q = this.off(this.at.kandang, 1, 1.35); if (this.satwa.steer(a, dt, q.x, q.z, 1.2, true) < 0.2) this.home(); }
  }
  /** Lepaskan benda di tangan kalau misinya diulang di tengah jalan. */
  reset(): void { if (this.herd === 'makan') this.d.player.actor.do(null); this.home(); }
}
