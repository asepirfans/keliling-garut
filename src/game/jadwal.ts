import { byId } from '../ui/hud.ts';
import type { Game } from './game.ts';
import type { LifeDeps } from './life.ts';

export type Kegiatan = 'belajar' | 'uang' | 'nongkrong' | 'bebas';
export interface Blok { id: Kegiatan | 'malam'; from: number; to: number; name: string; tugas: string; need: number; mulai: [string, string] }
/** Hari dibagi lima. 1 jam permainan = 1 menit nyata, jadi satu blok 3-6 menit. */
export const BLOK: Blok[] = [
  { id: 'belajar', from: 5, to: 10, name: 'Belajar', tugas: 'Latihan penca sama Emak, atau bantu sahabat Bapa', need: 1, mulai: ['Isuk-isuk kudu diajar heula!', 'Pagi waktunya belajar.'] },
  { id: 'uang', from: 10, to: 16, name: 'Cari uang', tugas: 'Dapat Rp20.000 dari kerja apa saja', need: 20000, mulai: ['Beurang mah néangan duit.', 'Siang waktunya cari uang.'] },
  { id: 'nongkrong', from: 16, to: 19, name: 'Nongkrong', tugas: 'Ngobrol atau jajan tiga kali', need: 3, mulai: ['Soré, waktuna ngawangkong.', 'Sore waktunya nongkrong.'] },
  { id: 'bebas', from: 19, to: 22, name: 'Bebas', tugas: 'Usil dua kali, atau satu balapan, atau satu kejadian di jalan', need: 2, mulai: ['Peuting, bébas. Tong katéwak hansip.', 'Malam bebas. Jangan ketahuan hansip.'] },
  { id: 'malam', from: 22, to: 5, name: 'Jam malam', tugas: 'Pulang dan tidur. Hansip ronda sampai subuh', need: 0, mulai: ['Jam sapuluh. Hansip geus ngurilingan.', 'Jam sepuluh. Hansip sudah keliling.'] },
];
export const blokAt = (h: number): Blok => BLOK.find((b) => (b.from < b.to ? h >= b.from && h < b.to : h >= b.from || h < b.to))!;

/** Jadwal harian: tiap blok punya satu kegiatan. Tidak wajib, tapi yang rajin dapat hadiah. */
export class Jadwal {
  private readonly d: LifeDeps;
  private readonly g: Game;
  private now: Blok | null = null;
  private wait = 0;
  constructor(d: LifeDeps, g: Game) { this.d = d; this.g = g; }
  private n(id: string): number { const c = this.g.cerita; if (c.count('jd.hari') !== this.g.save.hari) { c.set('jd.hari', this.g.save.hari); for (const b of BLOK) c.set(`jd.${b.id}`, 0); } return c.count(`jd.${id}`); }
  get blok(): Blok { return blokAt(this.d.atmosphere.hour); }
  /** Banyak blok yang selesai hari ini, 0-4. */
  get done(): number { return BLOK.filter((b) => b.need && this.n(b.id) >= b.need).length; }
  selesai(b: Blok): boolean { return !b.need || this.n(b.id) >= b.need; }

  /** Catat kegiatan; hanya dihitung kalau memang waktunya. */
  catat(id: Kegiatan, n = 1): void {
    const b = this.blok; if (b.id !== id || !this.g.buku?.owned || this.selesai(b)) return;
    this.g.cerita.set(`jd.${id}`, this.n(id) + n);
    if (!this.selesai(b)) return;
    const all = this.done === 4;
    setTimeout(() => {
      this.d.hud.toast(`Jadwal ${b.name.toLowerCase()} beres (${this.done}/4)`, 3.5); this.g.life.rep(4); this.d.sound.done();
      if (all) { this.g.earn(25000, 'jadwal hari ini lengkap'); this.d.hud.reward('Hari yang sempurna', ['Semua jadwal beres', '+Rp25.000', 'Emak bangga']); this.d.sound.music.sting('sukses'); }
      this.g.persist();
    }, 1400);
  }

  update(dt: number): void {
    const b = this.blok, { hud, sound } = this.d, el = byId('jadwal');
    if (!this.g.buku.owned) { el.hidden = true; return; }
    if (b !== this.now) {
      const first = !this.now; this.now = b; this.wait = first ? 0 : 0.01;
    }
    // Kentongan tanda ganti jadwal, ditahan sampai tidak mengganggu dialog atau adegan.
    if (this.wait && !hud.talking && !this.g.cerita.playing && !this.g.laku.on && !this.d.player.cine && !this.g.aksi.busy && (this.wait += dt) > 0.6) { this.wait = 0; for (const i of [0, 1, 2]) setTimeout(() => sound.tok(), i * 330); hud.toast(`${b.mulai[1]} ${b.need ? `${b.tugas}.` : ''}`, 5); }
    const n = this.n(b.id), t = b.need ? `${b.name} ${this.selesai(b) ? 'beres' : b.id === 'uang' ? `${Math.round(Math.min(n, b.need) / 1000)}/20 rb` : `${n}/${b.need}`}` : b.name;
    if (el.textContent !== t) el.textContent = t; el.hidden = false; el.className = !b.need ? 'malam' : this.selesai(b) ? 'beres' : '';
  }
}
