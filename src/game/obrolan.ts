import type { Person } from '../city/crowd.ts';
import { spokenOf, textOf } from '../core/voice.ts';
import type { Deps, Game } from './game.ts';
import { pick, type Line } from './lines.ts';
import { rupiah } from './state.ts';

/** Tebak-tebakan: kunci pertanyaan, pilihan, dan nomor jawaban yang benar. */
const RIDDLES: [string, string[], number][] = [['tarka.1', ['Karung beras', 'Istri', 'Motor mogok'], 1], ['tarka.2', ['Kutu', 'Burung', 'Kucing'], 0], ['tarka.3', ['Payung', 'Buku', 'Tutup botol'], 2], ['tarka.4', ['Air hujan', 'Air mata', 'Air got'], 1], ['tarka.5', ['Lubang', 'Nasi', 'Kue'], 0]];
const PAIRS = [['ob.1a', 'ob.1b'], ['ob.2a', 'ob.2b'], ['ob.3a', 'ob.3b'], ['ob.4a', 'ob.4b'], ['ob.5a', 'ob.5b'], ['ob.6a', 'ob.6b']] as const;
const has = (p: Person, key: string): boolean => textOf(p.info.model, key) !== '';
const line = (p: Person, key: string): Line => [spokenOf(p.info.model, key), textOf(p.info.model, key), key];

/** Isi obrolan warga: menurut tempat, jam, cuaca, penampilan Asep, dan jalannya cerita, tanpa mengulang yang baru dipakai. */
export class Obrolan {
  private readonly d: Deps;
  private readonly g: Game;
  private recent: string[] = [];
  private pairAt = 6;
  private readonly riddled = new Set<string>();

  constructor(d: Deps, g: Game) { this.d = d; this.g = g; }

  private remember(key: string): void { this.recent.push(key); if (this.recent.length > 22) this.recent.shift(); }
  private kenal(p: Person): number { return this.g.save.kenal[p.info.name] ?? 0; }

  /** Kalimat yang cocok dengan keadaan sekarang, yang belum terdengar akhir-akhir ini. */
  topic(p: Person): Line {
    const { atmosphere: a, map, player } = this.d, s = this.g.save, m = s.cerita.m, at = this.g.at, near = (id: string, r = 130) => { const q = map.places.find((o) => o.id === id); return !!q && Math.hypot(q.x - at.x, q.z - at.z) < r; };
    const list: [string, number][] = [];
    const add = (key: string, weight: number, ok = true) => { if (ok && has(p, key) && !this.recent.includes(key)) list.push([key, weight]); };
    add('cuaca.basah', 9, player.actor.wet > 0.45); add('aa.bau', 6, s.segar < 0.18); add('aa.gaya', 5, s.baju === 'blazer' || s.baju === 'putih'); add('aa.proyek', 6, s.baju === 'proyek'); add('aa.motor', 3, !!this.d.motor && Math.hypot(this.d.motor.x - at.x, this.d.motor.z - at.z) < 9);
    add('aa.sohor', 3, s.rep > 220); add('aa.goreng', 6, s.rep < 4 && m > 0);
    add('crita.preman', 6, m === 5); add('crita.iwan', 4, m > 0 && m < 11); add('crita.jalu', 6, m > 4 && m < 9); add('crita.tamat', 5, m > 11);
    add('di.masjid', 5, near('masjid')); add('di.stasiun', 6, near('stasiun')); add('di.alun', 4, near('alun', 70)); add('di.alun2', 4, near('alun', 70)); add('di.mal', 6, near('ciplaz')); add('di.tarogong', 7, near('tarogong', 500)); add('di.tiis', 9, near('leuweungtiis', 700)); add('di.leles', 7, near('leles', 700)); add('di.kadungora', 7, near('kadungora', 800)); add('di.pasar', 6, near('pasarleles', 160) || near('kadungora', 160));
    add('jam.pagi', 3, a.hour > 4.5 && a.hour < 9.5); add('jam.malam', 5, a.hour > 19 || a.hour < 4); add('cuaca.panas', 4, a.hour > 10.5 && a.hour < 15 && a.rain < 0.1); add('cuaca.reda', 6, a.rain < 0.15 && a.rain > 0.01); add('hujan.0', 6, a.rain > 0.3); add('hujan.1', 6, a.rain > 0.3);
    for (const k of ['persib', 'domba', 'tani', 'sakola', 'bal', 'online', 'bandung', 'hajat', 'mancing', 'sinyal', 'ngopi', 'incu', 'jaket', 'mogok', 'guntur', 'capit']) add(`hidup.${k}`, 2);
    for (let i = 0; i < 10; i++) add(`chat.${i}`, 0.6);
    let sum = list.reduce((t, q) => t + q[1], 0) * Math.random();
    const key = list.find((q) => (sum -= q[1]) <= 0)?.[0] ?? `chat.${Math.floor(Math.random() * 10)}`;
    this.remember(key);
    return line(p, key);
  }

  /** Dialog saat menyapa. `first` = kalimat pembuka. */
  open(p: Person, turns = 0, first?: Line): void {
    const { g } = this, back = () => this.open(p, turns + 1), close = this.kenal(p), job = g.asking(p);
    const more: { text: string; run: () => void }[] = [];
    if (turns < 3) more.push({ text: turns ? 'Terus gimana?' : 'Ngobrol', run: () => { if (!turns) { this.warm(p, 1); g.harian.mark('ngobrol'); } back(); } });
    const extra: { text: string; run: () => void }[] = [];
    if (has(p, 'tarka.1') && !this.riddled.has(p.info.name)) extra.push({ text: 'Tebak-tebakan', run: () => this.riddle(p) });
    if (has(p, 'poto') && p.actor.root.visible) extra.push({ text: 'Foto bareng', run: () => this.selfie(p) });
    if ((has(p, 'kabar.domba') || has(p, 'kabar.domba2')) && g.domba.left > 0) extra.push({ text: 'Ada kabar apa?', run: () => this.rumour(p) });
    if (has(p, 'traktir') && close < 8) extra.push({ text: `Traktir jajan ${rupiah(8000)}`, run: () => { if (!g.pay(8000)) return; this.warm(p, 3); g.life.rep(4); p.actor.play('laugh', false, 0.2); g.talk(p, p.info.name, line(p, 'traktir'), [{ text: 'Sami-sami', run: () => undefined }]); } });
    if (has(p, 'puji') && !turns) extra.push({ text: 'Puji penampilannya', run: () => { this.warm(p, 1); g.talk(p, p.info.name, line(p, 'puji'), [{ text: 'Hehe', run: back }]); } });
    const shuffled = extra.sort(() => Math.random() - 0.5).slice(0, 2);
    g.talk(p, `${p.info.name}${close >= 5 ? ', sudah akrab' : close > 0 ? ', kenalan' : ''}`, first ?? this.topic(p), [...job, ...more, ...shuffled, { text: 'Tanya sendiri…', run: () => g.ask(p, []) }, { text: 'Pamit', run: () => { if (turns && has(p, 'pamit')) this.d.hud.bubble(p.actor.bones.Head, spokenOf(p.info.model, 'pamit'), 2.6), g.voice(p, 'pamit'); } }]);
  }
  private warm(p: Person, n: number): void {
    const k = this.g.save.kenal, was = k[p.info.name] ?? 0;
    k[p.info.name] = was + n;
    if (was < 5 && was + n >= 5) { this.g.life.rep(6); this.d.hud.toast(`${p.info.name} sekarang akrab denganmu.`, 3); }
    const keys = Object.keys(k);
    if (keys.length > 60) delete k[keys[0]];
  }

  private riddle(p: Person): void {
    const { g } = this, [key, options, right] = pick(RIDDLES);
    this.riddled.add(p.info.name);
    g.talk(p, p.info.name, line(p, key), options.map((text, i) => ({ text, run: () => {
      const ok = i === right;
      if (ok) { g.harian.mark('tebak'); g.life.rep(3); g.earn(3000, 'menang tebak-tebakan'); } else this.d.sound.click();
      this.warm(p, 1);
      p.actor.play('laugh', false, 0.2);
      g.talk(p, p.info.name, line(p, ok ? 'tarka.ya' : 'tarka.salah'), [{ text: ok ? 'Heuheu, gampang' : `Jadi jawabannya "${options[right]}"?`, run: () => this.open(p, 2) }]);
    } })));
  }

  private rumour(p: Person): void {
    const key = has(p, 'kabar.domba') ? 'kabar.domba' : 'kabar.domba2', where = this.g.domba.hint(this.g.at);
    this.g.talk(p, p.info.name, [spokenOf(p.info.model, key), `${textOf(p.info.model, key)} ${where}`, key], [{ text: 'Wah, kucari!', run: () => undefined }]);
  }

  /** Swafoto: kamera menghadap Asep dan temannya. */
  private selfie(p: Person): void {
    const { player } = this.d, g = this.g, { camera } = g.life.d, a = player.actor, yaw = Math.atan2(player.position.x - p.x, player.position.z - p.z);
    p.busy = 9; this.warm(p, 2);
    g.voice(p, 'poto');
    const cx = (player.position.x + p.x) / 2, cz = (player.position.z + p.z) / 2, face = yaw + Math.PI / 2, y = player.position.y;
    a.yaw = p.actor.yaw = face; a.smile = 1; p.actor.smile = 1; a.play('wave', false, 0.2);
    a.lookAt = null;
    player.frozen = true;
    let t = 0;
    player.cine = (dt) => { t += dt; const d = 2.3 - Math.min(t, 2) * 0.22; camera.position.set(cx + Math.sin(face) * d, y + 1.62, cz + Math.cos(face) * d); camera.rotation.order = 'YXZ'; camera.lookAt(cx, y + 1.46, cz); camera.fov = 42; camera.updateProjectionMatrix(); };
    setTimeout(() => { this.d.hud.flash(); g.onSelfie?.(`Bareng ${p.info.name}`); g.harian.mark('swafoto'); }, 2300);
    setTimeout(() => { player.cine = null; player.frozen = false; a.smile = 0; a.play(null); p.busy = 0.5; this.d.hud.toast('Fotonya masuk Galeri.', 2.5); }, 3300);
  }

  /** Celetukan saat berpapasan, dalam balon di atas kepala. */
  pass(p: Person): void {
    const l = this.topic(p);
    this.d.hud.bubble(p.actor.bones.Head, l[0], 1.4 + l[0].length * 0.055, l[1]);
    p.actor.talking = 1.2 + l[0].length * 0.04;
    if (!this.d.sound.speech.speaking) this.g.voice(p, l[2]);
  }

  /** Orang-orang di dekat pemain mengobrol satu sama lain. */
  update(dt: number): void {
    this.pairAt -= dt;
    if (this.pairAt > 0) return;
    this.pairAt = 5 + Math.random() * 7;
    const { player, crowd, hud, sound } = this.d, p = player.position;
    if (player.vehicle || hud.talking || sound.speech.speaking || this.g.fight.active) return;
    const near = crowd.people.filter((q) => q.actor.root.visible && !q.puppet && q.busy <= 0 && Math.hypot(q.x - p.x, q.z - p.z) < 9.5);
    for (const a of near.sort(() => Math.random() - 0.5)) {
      const b = near.find((q) => q !== a && Math.hypot(q.x - a.x, q.z - a.z) < 1.9);
      const talk = b && PAIRS.filter(([i, j]) => has(a, i) && has(b, j) && !this.recent.includes(i)).sort(() => Math.random() - 0.5)[0];
      if (!b || !talk) continue;
      this.remember(talk[0]);
      const speak = (q: Person, key: string) => { const t = spokenOf(q.info.model, key); hud.bubble(q.actor.bones.Head, t, 1.5 + t.length * 0.06, textOf(q.info.model, key)); q.actor.talking = 1 + t.length * 0.05; this.g.voice(q, key); };
      speak(a, talk[0]);
      setTimeout(() => { if (crowd.people.includes(b)) speak(b, talk[1]); }, 1700 + spokenOf(a.info.model, talk[0]).length * 62);
      return;
    }
  }
}
