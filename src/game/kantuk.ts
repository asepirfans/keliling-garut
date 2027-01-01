import { Vector3 } from 'three/webgpu';
import type { ClipName } from '../actor/actor.ts';
import type { Person } from '../city/crowd.ts';
import { byId } from '../ui/hud.ts';
import type { Animal } from '../world/satwa.ts';
import type { Game } from './game.ts';
import type { Script } from './kegiatan.ts';
import type { LifeDeps } from './life.ts';
import { change } from './outfit.ts';
import type { Save } from './state.ts';

/** Jam terjaga: mulai menguap, ngantuk berat, lalu ambruk di tempat. */
export const YAWN = 15.5, HEAVY = 18.5, DROP = 22;
/** Seberapa sakit (0-1) sampai badannya benar-benar lemas. */
export const ILL = 0.45;

/** Begadang dan sakit setelah sekian jam bangun; dipisah supaya bisa diuji. */
export function awake(s: Pick<Save, 'melek' | 'sakit'> & Partial<Pick<Save, 'hari' | 'vitamin'>>, hours: number, wet: number, strong = false): void {
  s.melek = (s.melek ?? 2) + hours;
  const late = Math.max(s.melek - 17, 0);
  const up = (late * 0.014 + (wet > 0.5 ? 0.03 : 0)) * (strong ? 0.3 : 1);
  s.sakit = Math.min(Math.max((s.sakit ?? 0) + hours * (up - (late || wet > 0.5 ? 0 : 0.014)), 0), 1);
  // Dua hari pertama di Garut badan masih segar: tidak jatuh sakit dan tidak sampai ambruk.
  if ((s.hari ?? 99) < 3) { s.sakit = 0; s.melek = Math.min(s.melek, HEAVY - 0.1); }
}
/** Tidur membayar utang kantuk dan memulihkan sakit; di kasur jauh lebih manjur. */
export function rested(s: Pick<Save, 'melek' | 'sakit'>, hours: number, bed: boolean): void {
  s.melek = Math.max((s.melek ?? 0) - hours * (bed ? 3.3 : 2.6), 0);
  s.sakit = Math.min(Math.max((s.sakit ?? 0) + (bed ? -hours * 0.075 : 0.5), 0), 1);
}

type Ucap = [nama: string, model: string, sunda: string, arti: string];
/** Komentar orang yang mengerubungi, tiga babak yang bergantian. */
const REMARKS: Ucap[][] = [
  [['Cecep', 'cecep', 'ÉMAAA! AYA NU PAÉH!', 'EMAAA! ADA YANG MATI!'], ['Bu Imas', 'imas', 'Lain paéh, saré. Tuh, ngorok.', 'Bukan mati, tidur. Tuh, ngorok.'], ['Rizki', 'rizki', 'Tong dihudangkeun heula, can réngsé ngarékam.', 'Jangan dibangunkan dulu, rekamannya belum selesai.'], ['Asep', 'asep', '...Naon ieu raramé? Aya hajatan?', '...Ini ramai-ramai ada apa? Ada hajatan?']],
  [['Siti', 'siti', 'Naha éta sirahna dirubung laleur?', 'Kok kepalanya dikerubungi lalat?'], ['Mang Maman', 'maman', 'Tenang, urang moal bébéja ka sasaha.', 'Tenang, aku tidak akan cerita ke siapa-siapa.'], ['Bu Imas', 'imas', 'Tah, geus moal aya nu percaya.', 'Nah, sudah tidak ada yang percaya.'], ['Asep', 'asep', 'Lima menit deui, Mak...', 'Lima menit lagi, Mak...']],
  [['Pa Dinas', 'pns', 'Ieu aset daérah lain?', 'Ini aset daerah bukan?'], ['Rizki', 'rizki', 'Ieu mah langganan. Minggu kamari gé di dieu.', 'Ini langganan. Minggu lalu juga di sini.'], ['Cecep', 'cecep', 'Kuring geus nempélkeun stiker dina tarangna!', 'Aku sudah tempel stiker di jidatnya!'], ['Asep', 'asep', 'Saha nu mareuman kasur?', 'Siapa yang mematikan kasurnya?']],
];

/** Begadang bikin lemas dan sakit; kalau kebablasan, Asep ambruk di pinggir jalan dan bangun dikerubungi warga. */
export class Kantuk {
  private readonly d: LifeDeps;
  private readonly g: Game;
  private blink = 6;
  private lid = 0;
  private said = 0;
  private cough = 20;
  private last = -1;
  private readonly drift = { t: 0, v: 0 };
  constructor(d: LifeDeps, g: Game) { this.d = d; this.g = g; }
  private get s() { return this.g.save; }
  /** 0 segar, 1 menguap, 2 ngantuk berat. */
  get level(): number { const m = this.s.melek ?? 0; return m >= HEAVY ? 2 : m >= YAWN ? 1 : 0; }
  get ill(): boolean { return (this.s.sakit ?? 0) >= ILL; }
  /** Setelah tidur di kasur atau tidur siang. */
  slept(hours: number): void { rested(this.s, hours, true); this.said = 0; this.lid = 0; this.last = this.d.atmosphere.hour; }
  private sick = false;
  /** Obat batuk: batuknya berhenti cukup lama. */
  tenang(): void { this.cough = 900; }
  coffee(): void { this.s.melek = Math.max((this.s.melek ?? 0) - 1.6, 0); }
  medicine(): void { this.s.sakit = Math.max((this.s.sakit ?? 0) - 0.4, 0); }

  /** Sedang di tengah sesuatu yang tidak boleh diputus. */
  private get held(): boolean {
    const g = this.g, { player, hud } = this.d, t = g.cerita.mission?.title ?? '';
    return !!g.indoor.room || g.indoor.busy || hud.talking || g.cerita.playing || g.laku.on || g.fight.active || g.fight.knocked || !!player.passenger || !!player.resting || g.aksi.busy || g.cerita.malam.on || (g.save.cerita.s > 0 && ['Jakét Sukaregang', 'Udag Yayan!', 'Sidang Babancong'].includes(t)) || g.kriya.herd === 'ikut';
  }

  update(dt: number): void {
    const { atmosphere, player, hud, sound } = this.d, s = this.s, a = player.actor, h = atmosphere.hour;
    if (this.g.aksi.busy) { this.last = h; this.shade(0); player.slug = 0; player.nod = 0; return; }
    const step = this.last < 0 ? 0 : (h - this.last + 24) % 24; this.last = h;
    // Film dan adegan melompatkan jam; itu bukan begadang. Yang dihitung hanya waktu yang benar-benar dijalani.
    if (this.g.cerita.film.on || player.cine) return;
    if (step > 0 && step < 2.6) awake(s, step, a.wet, (s.vitamin ?? 0) > s.hari * 24 + h);
    const level = this.level, sick = this.ill, badge = byId('kondisi'), text = [level > 1 ? 'Ngantuk berat' : level ? 'Ngantuk' : '', sick ? 'Sakit' : '', this.g.save.lapar < 0.25 ? 'Lapar' : '', this.g.save.haus < 0.25 ? 'Haus' : '', this.g.save.segar < 0.2 ? 'Gerah' : ''].filter(Boolean).join(', ');
    if (badge.textContent !== text) { badge.textContent = text; badge.hidden = !text; badge.classList.toggle('gawat', level > 1 || sick); }
    player.slug = Math.min((level > 1 ? 0.5 : level ? 0.15 : 0) + (sick ? 0.4 : 0), 0.75);
    if (level || sick) s.energi = Math.max(s.energi - (dt / 60) * ((level > 1 ? 0.05 : 0) + (sick ? 0.05 : 0)), 0);
    // Peringatan bertahap, bukan sekali di akhir.
    if (level > this.said && !hud.talking) {
      this.said = level;
      hud.toast(level > 1 ? 'Matamu hampir terpejam. Pulang dan tidur, atau kamu ambruk di jalan!' : 'Asep mulai menguap. Sebentar lagi waktunya tidur.', 5);
      a.express('sleepy', 6);
    } else if (!level) this.said = 0;
    // Kelopak menutup sendiri, makin lama makin sering.
    if (level && !this.g.laku.on && !hud.talking) {
      this.blink -= dt;
      const deep = Math.min((s.melek! - YAWN) / (DROP - YAWN), 1);
      if (this.blink < 0) { this.blink = level > 1 ? 7 - deep * 4 : 14; this.lid = 0.001; a.express('sleepy', 3); if (!player.vehicle && !a.posing && player.velocity < 0.3) a.talking = 0.7; }
      if (this.lid) { this.lid += dt / (0.7 + deep * 0.9); const k = Math.sin(Math.min(this.lid, 1) * Math.PI); this.shade(k * (level > 1 ? 0.75 + deep * 0.25 : 0.4)); if (this.lid >= 1) { this.lid = 0; this.shade(0); } }
      // Di atas motor: setang meleng selama mata terpejam.
      if (this.lid && level > 1) { if (!this.drift.t) this.drift.v = Math.random() < 0.5 ? -1 : 1; this.drift.t = 1; } else this.drift.t = 0;
      player.nod = this.drift.t && player.vehicle ? this.drift.v * 0.45 : 0;
    } else { this.lid = 0; this.shade(0); player.nod = 0; }
    if (sick && !this.sick) { hud.toast('Badanmu tidak enak. Beli obat di apotek, sudah ditandai di peta.', 6); this.g.apotek.tandai(); } this.sick = sick;
    if (sick) {
      this.cough -= dt;
      if (this.cough < 0 && !this.held && !player.vehicle && !a.posing) { this.cough = 16 + Math.random() * 16; a.express('disgusted', 2); a.hit(Math.sin(a.yaw), Math.cos(a.yaw), 0.18); sound.cough(); if (Math.random() < 0.35) hud.toast(['Badanmu panas dingin. Beli obat di apotek atau tidur di rumah.', 'Hidung meler. Emak pasti tahu, entah dari mana.'][Math.floor(Math.random() * 2)], 3.5); }
    }
    if ((s.melek ?? 0) >= DROP && !this.held) this.collapse();
  }
  private shade(k: number): void { const e = byId('kelopak'); e.hidden = k < 0.01; if (!e.hidden) e.style.setProperty('--tutup', `${k * 50}%`); }

  /** Ambruk, gelap, lalu pagi: wajah-wajah penasaran di atas kepala. */
  collapse(): void {
    const { player, hud, crowd, atmosphere, terrain, sound } = this.d, g = this.g, s = this.s, me = this, a = player.actor;
    if (g.job) g.cancel('Pekerjaan dibatalkan. Kamu ketiduran.');
    if (player.vehicle) { player.vehicle.speed = 0; player.leave(); }
    player.slug = 0; player.nod = 0; this.lid = 0; this.shade(0);
    const night = atmosphere.hour > 17 || atmosphere.hour < 5.5, times = (s.tepar ?? 0), lines = REMARKS[times % REMARKS.length];
    s.tepar = times + 1;
    const ring: Person[] = [], pets: Animal[] = [], veil = byId('gelap');
    g.laku.run((function* (): Script {
      const k = g.laku; k.tap = () => undefined;
      k.shot([1.9, 0.9, 2.2], [0, -0.1, 0.2], 42);
      hud.toast('Asep: "Euh... panon geus teu kuat..." Mataku sudah tidak kuat...', 3);
      a.express('sleepy', 9); me.shade(0.55);
      yield 1.1;
      a.play('fall', true, 0.15); sound.drop();
      yield 1.25;
      a.asleep = true; me.shade(1); veil.classList.add('tampak');
      yield 0.8;
      // Pagi: warga sudah menggesernya ke pinggir jalan.
      const p = player.position, q = me.d.roadside(p.x, p.z), hours = night ? (7.1 - atmosphere.hour + 24) % 24 : 5;
      if (night && atmosphere.hour > 12) s.hari++;
      atmosphere.hour = g.lastHour = me.last = night ? 7.1 : (atmosphere.hour + 5) % 24; atmosphere.raining = false;
      rested(s, Math.max(hours, 6), false); change(s, { lapar: -0.25, haus: -0.3, segar: -0.35 }); s.energi = 0.5; g.life.rep(-6);
      const dir = { x: Math.sin(q.yaw), z: Math.cos(q.yaw) }, at = { x: q.x - dir.x * 0.5, z: q.z - dir.z * 0.5 }, y = terrain.height(at.x, at.z);
      player.place(at.x, at.z, q.yaw); g.settle();
      a.play(null, false, 0.01);
      player.rest({ x: at.x, y: y + 0.1, z: at.z, yaw: q.yaw, clip: 'breathe', flat: true });
      me.shade(0.999);
      yield 0.3;
      const head = a.bones.Head.getWorldPosition(new Vector3()), hip = a.bones.Hips.getWorldPosition(new Vector3()), along = Math.atan2(head.x - hip.x, head.z - hip.z);
      for (const o of [...crowd.people]) if (!o.puppet && Math.hypot(o.x - head.x, o.z - head.z) < 2.6) crowd.drop(o);
      // Lingkaran penonton, rapat di sekitar kepala; yang disebut namanya selalu ada.
      const names = [...new Set([...lines.map((l) => l[1]).filter((m) => m !== 'asep'), 'neng', 'lilis', 'jamu', 'agus', 'rina', 'dadang', 'kopi', 'parkir'])].slice(0, 9);
      names.forEach((m, i) => {
        const t = along + ((i - (names.length - 1) / 2) / names.length) * 5.3, r = 1.12 + (i % 2) * 0.24, x = head.x + Math.sin(t) * r, z = head.z + Math.cos(t) * r;
        const pose = (['listen', 'text', 'laugh', 'talk3', 'text', 'look', 'tepuk', 'text', 'telepon'] as ClipName[])[i], w = crowd.cast(m, x, z, Math.atan2(head.x - x, head.z - z), 'penonton', pose);
        if (pose === 'text' || pose === 'telepon') w.actor.hold('phone');
        ring.push(w);
      });
      crowd.gaze = 0.12;
      if (g.satwa) { const o = g.satwa.make('kucing', head.x + Math.sin(along + 0.9) * 0.42, head.z + Math.cos(along + 0.9) * 0.42, along + 0.9 + Math.PI); o.pose = 'duduk'; const j = g.satwa.make('jago', hip.x + Math.cos(along) * 0.9, hip.z - Math.sin(along) * 0.9, along + 1); j.pose = 'diam'; pets.push(o, j); g.satwa.guests.push(o, j); }
      // Dari mata Asep: langit dan wajah-wajah yang menunduk.
      const eye = head.clone().setY(head.y + 0.16), up = new Vector3(eye.x + Math.sin(along) * 0.28, eye.y + 1, eye.z + Math.cos(along) * 0.28);
      player.unseen = true; k.fix(eye, up, 88);
      yield 0.5;
      veil.classList.remove('tampak'); me.shade(0.96);
      const say = (l: Ucap): number => { const t = 1.5 + Math.max(l[2].length, l[3].length) / 17, w = ring.find((o) => o.info.model === l[1]); if (w) w.actor.talking = t; else a.talking = t; hud.subtitle(l[0], l[2], t, l[3]); return t; };
      yield 0.6;
      const first = say(lines[0]);
      for (let t = 0; t < 1.6; t += 0.03) { me.shade(0.96 * (1 - t / 1.6) + Math.max(Math.sin(t * 5), 0) * 0.25); yield 0.03; }
      a.asleep = false; me.shade(0);
      yield Math.max(first - 1.4, 0.3);
      yield say(lines[1]) + 0.2;
      player.unseen = false;
      // Dari atas: baru kelihatan betapa ramainya.
      const mid = head.clone().lerp(hip, 0.5), s1 = Math.sin(along + 2.5), c1 = Math.cos(along + 2.5);
      k.fix(new Vector3(mid.x + s1 * 3.1, y + 3.1, mid.z + c1 * 3.1), new Vector3(mid.x, y + 0.5, mid.z), 48);
      yield say(lines[2]) + 0.3;
      player.rise(true); player.pinned = { x: at.x, z: at.z, yaw: q.yaw }; a.play('getup', true, 0.05);
      k.fix(new Vector3(mid.x + s1 * 2.6, y + 1.5, mid.z + c1 * 2.6), new Vector3(mid.x, y + 0.85, mid.z), 46, false);
      yield 1.9;
      a.play(null, false, 0.25); a.express('surprised', 4);
      yield say(lines[3]) + 0.4;
      crowd.gaze = 1.55;
      for (const w of ring) if (Math.random() < 0.7) w.actor.play('laugh', false, 0.2);
      yield 1.6;
    })(), () => {
      crowd.gaze = 1.55; player.unseen = false; veil.classList.remove('tampak'); this.shade(0); a.asleep = false; player.rise(true);
      for (const w of ring) { if (!crowd.people.includes(w)) continue; w.home = null; w.role = null; w.mode = 'walk'; w.pause = Math.random() * 2.5; w.actor.hold(null); w.actor.play(null); }
      if (g.satwa) for (const o of pets) { const i = g.satwa.guests.indexOf(o); if (i >= 0) g.satwa.guests.splice(i, 1); }
      const tip = 2000 + Math.floor(Math.random() * 7) * 1000;
      g.earn(tip, 'receh dari warga yang iba');
      setTimeout(() => hud.toast(`${night ? 'Pagi' : 'Sudah sore'}. Badanmu pegal${this.ill ? ' dan demam' : ''}. Tidur di kasur jauh lebih enak.`, 5), 2600);
      setTimeout(() => g.cerita.onMessage?.(times % 2 ? 'emak' : 'rizki', times % 2 ? 'SÉP! Cenah saré di jalan?! Kasur di imah téh keur naon?!' : 'Bro, vidéo manéh saré di jalan geus sarébu nu nongton. Judulna: “Kasur Alam”.'), 9000);
      this.last = atmosphere.hour; g.persist();
    });
  }
}
