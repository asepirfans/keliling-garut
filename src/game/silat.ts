import { Vector3 } from 'three/webgpu';
import type { ClipName } from '../actor/actor.ts';
import type { Person } from '../city/crowd.ts';
import { DAERAH } from './daerah.ts';
import type { Game } from './game.ts';
import type { Script } from './kegiatan.ts';
import type { LifeDeps } from './life.ts';

/** Gerak dalam irama latihan. T = tonjok, S = sepak, K = kelid, - = diam seketukan. */
export type Ketuk = 'T' | 'S' | 'K' | '-';
export interface Pelajaran { id: string; name: string; keys: string; what: string; pola: string[]; /** Yang harus dilakukan saat latih tanding. */ tugas: string; kali: number; emak: [string, string] }
/** Lima pelajaran Emak. Nama geraknya dari istilah penca Sunda; tombol dan kegunaannya karangan permainan. */
export const PELAJARAN: Pelajaran[] = [
  { id: 'tonjok', name: 'Tonjok Sabeulah', keys: 'J J J', what: 'Tiga tonjokan bersambung. Yang ketiga mendorong lawan mundur.', pola: ['T-T-', 'TTT-', 'T-TT', 'TTT-'], tugas: 'Sambungkan J J J', kali: 2, emak: ['Tonjokan téh ti cangkéng, lain tina ambek.', 'Tonjokan itu dari pinggang, bukan dari marah.'] },
  { id: 'kelid', name: 'Kelid', keys: 'L pas dipukul', what: 'Tangkis tepat saat pukulannya datang. Lawan jadi goyah.', pola: ['K-K-', 'KTK-', 'KKT-', 'KTKT'], tugas: 'Tangkis tepat waktu', kali: 2, emak: ['Kelid mah lain nahan. Nyéngsérkeun. Siga Emak ka nu nagih hutang.', 'Kelid itu bukan menahan. Menyingkirkan. Seperti Emak ke penagih utang.'] },
  { id: 'sapuan', name: 'Sapuan', keys: 'J J K', what: 'Dua tonjokan lalu sapu kakinya. Lawan jatuh.', pola: ['TTS-', 'T-S-', 'TTS-', 'STTS'], tugas: 'Sambungkan J J K', kali: 2, emak: ['Sukuna disapu, siga buruan unggal isuk.', 'Kakinya disapu, seperti halaman tiap pagi.'] },
  { id: 'bareng', name: 'Tonjok Bareng', keys: 'K K J', what: 'Dua tangan sekaligus. Semua yang di depan terdorong.', pola: ['SST-', 'S-ST', 'SSTT', 'SST-'], tugas: 'Sambungkan K K J', kali: 2, emak: ['Dua leungeun, hiji ambekan. Tong poho senyum.', 'Dua tangan, satu napas. Jangan lupa senyum.'] },
  { id: 'timpah', name: 'Timpah', keys: 'L lalu K', what: 'Habis Kelid, langsung banting.', pola: ['KS--', 'KSKS', 'TKS-', 'KSKS'], tugas: 'Kelid lalu langsung K', kali: 1, emak: ['Ieu nu dipaké Emak ngéléhkeun Bapa manéh. Terus dikawin.', 'Ini yang dipakai Emak mengalahkan Bapakmu. Lalu dinikahi.'] },
];
const CLIP: Record<Ketuk, ClipName | null> = { T: 'punch', S: 'kick', K: 'guard', '-': null }, LABEL: Record<Ketuk, string> = { T: 'Tonjok', S: 'Sepak', K: 'Kelid', '-': '' };
/** Nama tombol di layar sentuh menggantikan huruf papan ketik. */
export const tombol = (t: string, touch: boolean): string => (touch ? t.replace(/\bJ\b/g, 'Pukul').replace(/\bK\b/g, 'Tendang').replace(/\bL\b/g, 'Tangkis') : t);
/** Panjang satu ketukan kendang (detik). */
export const KETUK = 0.52;
/** Nilai satu ketukan dari melesetnya (detik): 1 pas, 0,6 lumayan, 0 lewat. */
export const nilai = (off: number): number => (Math.abs(off) < 0.12 ? 1 : Math.abs(off) < 0.22 ? 0.6 : 0);
/** Pelajaran berikutnya terbuka sebanyak cap daerah yang sudah didapat, ditambah satu. */
export const terbuka = (caps: number): number => Math.min(caps + 1, PELAJARAN.length);

/** Latihan penca dengan Emak di alun-alun: ikuti kendangnya, lalu coba jurusnya ke Rizki. */
export class Silat {
  private readonly d: LifeDeps;
  private readonly g: Game;
  /** Tempat latihan di alun-alun. */
  readonly at: { x: number; z: number; yaw: number };
  private crew: { emak: Person; kids: Person[] } | null = null;
  private busy = false;
  private move: ((dt: number) => void) | null = null;
  private left = 0;
  constructor(d: LifeDeps, g: Game, at: { x: number; z: number; yaw: number }) { this.d = d; this.g = g; this.at = at; }
  /** Banyak pelajaran yang sudah dikuasai. */
  get level(): number { return this.g.cerita.count('silat'); }
  knows(id: string): boolean { return PELAJARAN.findIndex((p) => p.id === id) < this.level; }
  get caps(): number { return DAERAH.filter((q) => this.g.buku.has('cap', q.id)).length; }
  get next(): Pelajaran | null { return this.level < terbuka(this.caps) ? PELAJARAN[this.level] ?? null : null; }
  get on(): boolean { return this.busy; }
  private spot(side: number, front: number) { const { x, z, yaw } = this.at; return { x: x + Math.cos(yaw) * side + Math.sin(yaw) * front, z: z - Math.sin(yaw) * side + Math.cos(yaw) * front }; }

  /** Emak dan murid ciliknya ada di sana tiap pagi sampai sore. */
  update(dt: number): void {
    const { player, crowd, atmosphere, hud } = this.d, p = player.position, gap = Math.hypot(p.x - this.at.x, p.z - this.at.z), h = atmosphere.hour, open = this.g.buku.owned && h > 5.4 && h < 18.4 && !this.g.cerita.film.on;
    if (this.move) this.move(dt);
    if (this.crew && !crowd.people.includes(this.crew.emak)) this.crew = null;
    if (!this.crew && open && crowd.ready('emak', 'siti', 'lilis') && gap < 55 && !this.g.indoor.room) {
      const put = (m: string, s: number, f: number, y: number) => { const q = this.spot(s, f); return crowd.cast(m, q.x, q.z, y, 'silat', null); };
      this.crew = { emak: put('emak', 0, 0, this.at.yaw), kids: [put('siti', -1.5, 3.4, this.at.yaw + Math.PI), put('lilis', 1.5, 3.6, this.at.yaw + Math.PI)] };
    } else if (this.crew && !this.busy && (gap > 75 || !open)) { for (const q of [this.crew.emak, ...this.crew.kids]) crowd.drop(q); this.crew = null; }
    // Pemanasan pelan sambil menunggu murid.
    if (this.crew && !this.busy && gap < 30 && (this.left -= dt) < 0) { this.left = 1.7 + Math.random(); const c = (['guard', 'punch', 'kick', 'guard'] as const)[Math.floor(Math.random() * 4)]; for (const q of [this.crew.emak, ...this.crew.kids]) if (!q.puppet && q.busy <= 0) q.actor.play(c, c !== 'guard', 0.15); }
    if (this.next && open && !this.busy) hud.markers.set('silat', { x: this.at.x, z: this.at.z, color: '#e8b23a', label: `Belajar ${this.next.name}` }); else hud.markers.delete('silat');
  }
  target(x: number, z: number): { text: string; run: () => void } | null {
    if (!this.crew || this.busy || this.g.cerita.playing || Math.hypot(this.at.x - x, this.at.z - z) > 3) return null;
    const n = this.next;
    return n ? { text: `Belajar ${n.name} dari Emak`, run: () => this.start(this.level) } : { text: 'Latihan lagi dengan Emak', run: () => this.menu() };
  }
  private menu(): void {
    const done = PELAJARAN.slice(0, this.level);
    if (!done.length) return;
    this.d.hud.say('Emak', this.level < 5 ? 'Jurus salajengna mah kudu ngurilingan heula. Cap-na can cukup.' : 'Tos béak élmuna Emak. Kari élmu masak.', this.level < 5 ? 'Jurus berikutnya harus keliling dulu. Capnya belum cukup.' : 'Ilmu Emak sudah habis. Tinggal ilmu masak.', [...done.map((p) => ({ text: `Ulang ${p.name}`, run: () => this.start(PELAJARAN.indexOf(p)) })), { text: 'Nanti saja', run: () => undefined }]);
  }

  /** Satu pelajaran: contoh dan ikuti, empat putaran, lalu latih tanding. */
  start(i: number, done?: (passed: boolean) => void): void {
    const p = PELAJARAN[i], { hud } = this.d; if (!p || this.busy) return;
    hud.say('Emak', p.emak[0], p.emak[1], [{ text: 'Siap, Mak!', run: () => this.rhythm(i, done) }, { text: 'Sebentar, Mak', run: () => done?.(false) }]);
  }
  private rhythm(i: number, done?: (passed: boolean) => void): void {
    const p = PELAJARAN[i], { player, crowd, hud, sound, input } = this.d, A = this.g.kriya.alat, me = this, y = this.d.terrain.height(this.at.x, this.at.z), stand = this.spot(0, 2.3), f = this.at.yaw + Math.PI;
    if (!this.crew) { this.crew = { emak: crowd.cast('emak', this.at.x, this.at.z, this.at.yaw, 'silat', null), kids: [] }; }
    const { emak, kids } = this.crew; this.busy = true; crowd.clearing = { x: this.at.x, z: this.at.z, r: 8, keep: new Set([emak, ...kids]) };
    for (const q of [emak, ...kids]) q.puppet = () => (q === emak ? this.at.yaw : f);
    player.place(stand.x, stand.z, f); player.pinned = { ...stand, yaw: f }; player.camYaw = f;
    // Tiap pola: 4 ketuk contoh Emak, 4 ketuk giliran Asep. Dua ketuk aba-aba di awal.
    const beats: { t: number; k: Ketuk; mine: boolean; got?: number; el?: HTMLElement }[] = [];
    p.pola.forEach((w, n) => { for (const mine of [false, true]) [...w].forEach((k, b) => { if (k !== '-') beats.push({ t: (4 + n * 8 + (mine ? 4 : 0) + b) * KETUK, k: k as Ketuk, mine }); }); });
    const lane = document.createElement('div'); lane.id = 'irama'; lane.innerHTML = '<u></u>';
    for (const b of beats) { const e = document.createElement('i'); e.className = `${b.k}${b.mine ? ' kamu' : ''}`; e.textContent = input.touch ? b.k : b.k === 'T' ? 'J' : b.k === 'S' ? 'K' : 'L'; b.el = e; lane.append(e); }
    A.open(p.name, [{ id: 'T', label: 'Tonjok', key: 'KeyJ', icon: 'seruduk', side: 'kanan', big: true }, { id: 'S', label: 'Sepak', key: 'KeyK', icon: 'mundur', side: 'kanan' }, { id: 'K', label: 'Kelid', key: 'KeyL', icon: 'tahan', side: 'kiri', big: true }], lane);
    let clock = -0.8, beat = -9, over = false, score = 0; const mineAll = beats.filter((b) => b.mine), end = (4 + p.pola.length * 8 + 1) * KETUK;
    const act = (k: Ketuk, who: Person | null) => { const a = who?.actor ?? player.actor, c = CLIP[k]; if (c) a.play(c, c !== 'guard', 0.06, c === 'guard' ? 0 : 0.05); };
    this.g.laku.run((function* (): Script {
      const k = me.g.laku; k.tap = () => undefined;
      const eye = me.spot(3.3, 2.6); k.fix(new Vector3(eye.x, y + 1.55, eye.z), new Vector3(me.spot(0, 1.15).x, y + 0.95, me.spot(0, 1.15).z), 46);
      player.actor.play('guard', false, 0.2); emak.actor.play('guard', false, 0.2);
      A.say(input.touch ? 'Lihat Emak dulu, lalu ikuti saat nadanya kuning.' : 'Lihat Emak dulu, lalu ikuti J, K, L saat nadanya kuning.');
      me.move = (dt) => {
        if (hud.talking || over) return;
        clock += dt;
        const n = Math.floor(clock / KETUK); if (n !== beat && n >= 0) { beat = n; sound.kendang(n % 2 === 0); if (n >= 4 && (n - 4) % 8 === 4) A.say('Giliranmu!'); else if (n >= 4 && (n - 4) % 8 === 0) A.say('Emak dulu...'); }
        for (const b of beats) {
          const l = b.t - clock; b.el!.style.transform = `translateX(${(l * 132).toFixed(1)}px)`; b.el!.style.opacity = l < 2.6 && l > -0.35 ? '1' : '0';
          if (!b.mine && b.got === undefined && l <= 0) { b.got = 1; act(b.k, emak); sound.whoosh(); b.el!.classList.add('kena'); }
          if (b.mine && b.got === undefined && l < -0.22) { b.got = 0; b.el!.classList.add('luput'); A.say(['Telat, Sép!', 'Kendangnya didengar, bukan dipelototi!', 'Emak sudah ke ketukan berikutnya.'][n % 3]); }
        }
        for (const id of ['T', 'S', 'K'] as const) if (A.take(id)) {
          const b = beats.filter((q) => q.mine && q.got === undefined && Math.abs(q.t - clock) < 0.24).sort((u, v) => Math.abs(u.t - clock) - Math.abs(v.t - clock))[0];
          act(id, null); sound.whoosh();
          if (!b) continue;
          b.got = b.k === id ? nilai(b.t - clock) : 0; score += b.got; b.el!.classList.add(b.got ? 'kena' : 'luput');
          A.say(b.got === 1 ? ['PAS!', 'Tah, kitu!', 'Mantap, Sép!'][n % 3] : b.got ? 'Lumayan.' : `Harusnya ${LABEL[b.k].toLowerCase()}!`);
          if (b.got) { sound.hit(0.25); for (const q of kids) q.actor.play(CLIP[b.k]!, b.k !== 'K', 0.08); }
        }
        A.gauge('Wirahma', score / mineAll.length, [0.55, 1], score / mineAll.length >= 0.55 ? 'bagus' : ''); A.gauge('Lagu', clock / end);
        if (clock > end) over = true;
      };
      yield () => over;
      me.move = null; A.close(); player.actor.play(null, false, 0.2);
      yield 0.4;
    })(), () => {
      me.move = null; A.close(); player.pinned = null; crowd.clearing = null;
      const rate = score / mineAll.length, ok = rate >= 0.55;
      for (const q of [emak, ...kids]) { q.puppet = null; q.actor.play(ok ? 'tepuk' : null, false, 0.2); }
      if (!ok) { me.busy = false; hud.say('Emak', 'Teu nanaon. Bapa manéh gé baheula siga kursi rubuh.', 'Tidak apa-apa. Bapakmu dulu juga seperti kursi roboh.', [{ text: 'Ulang, Mak', run: () => me.rhythm(i, done) }, { text: 'Istirahat dulu', run: () => done?.(false) }]); return; }
      me.spar(i, rate, done);
    });
  }
  /** Coba jurusnya ke Rizki, yang tidak sempat menolak. */
  private spar(i: number, rate: number, done?: (passed: boolean) => void): void {
    const p = PELAJARAN[i], { crowd, hud, sound, player } = this.d, fight = this.g.fight, q = this.spot(-1.4, 5.2), r = crowd.cast('rizki', q.x, q.z, this.at.yaw + Math.PI, 'silat', null), old = this.level;
    // Jurusnya sudah boleh dipakai selama latih tanding.
    this.g.cerita.set('silat', Math.max(old, i + 1));
    let n = 0; const text = () => hud.mission(`Latih tanding: ${p.name}`, tombol(`${p.tugas} (${n}/${p.kali}). ${p.what}`, this.d.input.touch));
    let ended = false;
    const finish = (ok: boolean) => {
      if (ended) return; ended = true;
      fight.onJurus = null; fight.onLose = null; fight.safe = false; for (const f of [...fight.foes]) if (f.p === r) fight.release(f);
      this.busy = false; r.puppet = null; r.actor.play(ok ? 'tepuk' : 'laugh', false, 0.2); setTimeout(() => crowd.drop(r), 9000); this.g.idle();
      if (!ok) { this.g.cerita.set('silat', old); hud.toast('Rizki: "Punten, refleks." Coba lagi kapan-kapan.', 4); done?.(false); return; }
      const fresh = i + 1 > old; hud.reward(fresh ? `Jurus baru: ${p.name}` : `${p.name} makin luwes`, [tombol(p.keys, this.d.input.touch), p.what, `Wirahma ${Math.round(rate * 100)}%`]); sound.music.sting('sukses');
      this.g.jadwal.catat('belajar'); if (fresh) this.g.life.rep(6); this.g.persist(); player.actor.express('happy', 4); done?.(true);
    };
    hud.say('Rizki', 'Naha kudu urang waé, Mak?!', 'Kenapa harus aku terus, Mak?!', [{ text: 'Hayu, Riz!', run: () => {
      text(); fight.hp = 100; fight.safe = true;
      // Rizki tidak tumbang sebelum jurusnya berhasil: tenaganya diisi lagi.
      const f = fight.challenge(r, 400, p.id === 'kelid' || p.id === 'timpah' ? 3.4 : 1.6, () => undefined); f.eager = p.id === 'kelid' || p.id === 'timpah';
      fight.onJurus = (id) => { if (id !== p.id) return; n++; f.hp = f.max; text(); sound.combo(5 + n); if (n >= p.kali) setTimeout(() => finish(true), 900); };
      fight.onLose = () => finish(false);
    } }]);
  }
}
