import { Minum } from '../actor/laku.ts';
import type { Game } from './game.ts';
import type { LifeDeps } from './life.ts';
import { change } from './outfit.ts';
import { rupiah, type Save } from './state.ts';

export interface Obat { id: string; name: string; harga: number; sakit: number; note: string }
/** Isi rak apotek. Nama generik, bukan merek. */
export const OBAT: Obat[] = [
  { id: 'demam', name: 'Obat demam', harga: 6000, sakit: 0.36, note: 'Panas dingin dan pegal' },
  { id: 'flu', name: 'Obat batuk pilek', harga: 9000, sakit: 0.28, note: 'Batuk berhenti seharian' },
  { id: 'angin', name: 'Jamu masuk angin', harga: 4000, sakit: 0.14, note: 'Hangat, sekaligus menambah tenaga' },
  { id: 'vitamin', name: 'Vitamin C', harga: 12000, sakit: 0.05, note: 'Sehari penuh tidak gampang sakit' },
  { id: 'salep', name: 'Salep domba', harga: 15000, sakit: 0, note: 'Untuk luka Si Jalu sehabis tarung' },
];
/** Jarak minum obat demam dan batuk (jam permainan). */
export const JEDA = 4;
const now = (s: Pick<Save, 'hari' | 'jam'>, hour: number) => s.hari * 24 + hour;
/** Sisa jam sebelum boleh minum lagi; nol = boleh. */
export function tunggu(s: Pick<Save, 'hari' | 'jam' | 'minumObat'>, id: string, hour: number): number { const t = s.minumObat; return !t || (id !== 'demam' && id !== 'flu') ? 0 : Math.max(Math.ceil(JEDA - (now(s, hour) - t.hari * 24 - t.jam)), 0); }
/** Sebutan keadaan badan. */
export const keadaan = (sakit: number): string => (sakit >= 0.75 ? 'Demam tinggi' : sakit >= 0.45 ? 'Sakit' : sakit >= 0.2 ? 'Kurang enak badan' : 'Sehat');

/** Apotek, kotak obat, dan minum obat. */
export class Apotek {
  private readonly d: LifeDeps;
  private readonly g: Game;
  readonly at: { x: number; z: number; yaw: number }[];
  constructor(d: LifeDeps, g: Game, at: { x: number; z: number; yaw: number }[]) { this.d = d; this.g = g; this.at = at; }
  nearest(x: number, z: number): { x: number; z: number; yaw: number } { return [...this.at].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]; }
  /** Tandai apotek terdekat di peta. */
  tandai(): void { const p = this.g.at, q = this.nearest(p.x, p.z); this.d.hud.markers.set('apotek', { x: q.x, z: q.z, color: '#4fd08a', label: 'Apotek' }); this.g.reroute(); }

  target(x: number, z: number): { text: string; run: () => void } | null {
    const q = this.at.find((o) => Math.hypot(o.x + Math.sin(o.yaw) * 0.9 - x, o.z + Math.cos(o.yaw) * 0.9 - z) < 2.3);
    return q ? { text: 'Apotek Cageur', run: () => this.buka() } : null;
  }
  private buka(): void {
    const { hud, crowd } = this.d, s = this.g.save, p = this.d.player.position, w = crowd.people.filter((q) => q.role === 'apoteker').sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0], sakit = s.sakit ?? 0;
    hud.markers.delete('apotek');
    if (w) { w.actor.talking = 2.5; w.actor.turnTo(Math.atan2(p.x - w.x, p.z - w.z)); }
    hud.say('Teh Rina, apoteker', sakit >= 0.45 ? 'Aduh, naha pias kitu, A? Nyeri naon?' : 'Wilujeng sumping. Badé milarian naon, A?', sakit >= 0.45 ? `Aduh, kok pucat begitu, A? Sakit apa? ${keadaan(sakit)}. Obat demam dulu, minum yang banyak, lalu tidur.` : 'Selamat datang. Mau cari apa, A?', [
      ...OBAT.map((o) => ({ text: `${o.name} ${rupiah(o.harga)}${s.obat?.[o.id] ? ` (punya ${s.obat[o.id]})` : ''}`, run: () => { if (this.g.pay(o.harga)) this.beli(o); } })),
      { text: 'Sudah cukup', run: () => undefined },
    ]);
  }
  private beli(o: Obat): void {
    const s = this.g.save, { hud, sound } = this.d; (s.obat ??= {})[o.id] = (s.obat[o.id] ?? 0) + 1; sound.cash(); this.g.persist();
    if (o.id === 'salep') { hud.toast('Salep disimpan. Oleskan ke Si Jalu di kandang Leles.', 4); return; }
    hud.say('Teh Rina, apoteker', o.id === 'angin' ? 'Disobék, langsung diuyup nya.' : 'Diinumna saatos tuang nya, A.', `${o.note}. Mau diminum sekarang?`, [
      { text: 'Minum sekarang', run: () => this.minum(o.id) }, { text: 'Beli yang lain', run: () => this.buka() }, { text: 'Simpan saja', run: () => hud.toast('Tersimpan di kotak obat. Buka HP, lalu Sehat.', 4) },
    ]);
  }
  /** Minum satu dari kotak obat. Mengembalikan pesan kalau belum boleh. */
  minum(id: string): string | null {
    const s = this.g.save, o = OBAT.find((q) => q.id === id)!, { hud, sound, atmosphere, player } = this.d, w = tunggu(s, id, atmosphere.hour);
    if (!s.obat?.[id]) return 'Obatnya habis.';
    if (w) { const t = `Baru saja minum obat. Tunggu ${w} jam lagi.`; hud.toast(t, 3.5); return t; }
    s.obat[id]!--; if (id === 'demam' || id === 'flu') s.minumObat = { hari: s.hari, jam: atmosphere.hour };
    if (id === 'vitamin') s.vitamin = now(s, atmosphere.hour) + 24;
    const was = s.sakit ?? 0; s.sakit = Math.max(was - o.sakit, 0); if (id === 'flu') this.g.kantuk.tenang(); if (id === 'angin') change(s, { energi: 0.08 });
    change(s, { haus: 0.06 }); hud.markers.delete('apotek');
    const done = () => { hud.toast(id === 'vitamin' ? 'Vitaminnya asem-asem segar. Sehari ini badanmu lebih kuat.' : s.sakit! < 0.45 && was >= 0.45 ? 'Keringat keluar, badan enteng lagi!' : s.sakit! >= 0.45 ? 'Agak mendingan. Sekarang istirahat, tidur di kasur paling manjur.' : 'Badanmu terasa lebih segar.', 4.5); player.actor.express('happy', 3); this.g.persist(); };
    if (player.vehicle || this.g.laku.on || this.g.indoor.room || player.resting) { sound.gulp(); done(); return null; }
    const k = this.g.laku; k.run((function* () { k.shot([0.62, 0.42, 1.25], [0, 0.42, 0.1], 38); yield* k.bites(new Minum('botol', 2), 2, 'gulp'); yield* k.finish(); })(), done);
    return null;
  }
}
