import type { Game } from './game.ts';
import { rupiah } from './state.ts';

export type Tanda = 'ojol' | 'angkot' | 'ngobrol' | 'jajan' | 'masak' | 'domba' | 'swafoto' | 'bola' | 'tebak' | 'numpang' | 'gitar' | 'dodol' | 'jauh' | 'gaspol' | 'balap' | 'copet' | 'lolos';
const TASKS: { id: Tanda; need: number; text: string; pay: number; after?: number }[] = [
  { id: 'ojol', need: 2, text: 'Selesaikan 2 pesanan ojol', pay: 20000, after: 4 }, { id: 'angkot', need: 1, text: 'Narik angkot satu rit', pay: 25000, after: 4 }, { id: 'ngobrol', need: 5, text: 'Ngobrol dengan 5 warga', pay: 12000 },
  { id: 'gaspol', need: 1, text: 'Bikin combo x5 di motor', pay: 15000 }, { id: 'balap', need: 1, text: 'Menang satu balapan', pay: 25000 }, { id: 'copet', need: 1, text: 'Tangkap copet yang kabur', pay: 20000 }, { id: 'lolos', need: 1, text: 'Lolos dari kejaran patroli', pay: 15000 },
  { id: 'jajan', need: 2, text: 'Jajan 2 kali di gerobak', pay: 12000 }, { id: 'masak', need: 1, text: 'Masak di rumah sampai matang', pay: 12000 }, { id: 'domba', need: 1, text: 'Temukan 1 domba emas', pay: 20000 }, { id: 'swafoto', need: 2, text: 'Foto bareng 2 warga', pay: 12000 },
  { id: 'bola', need: 3, text: 'Ikut main bola, tendang 3 kali', pay: 12000 }, { id: 'tebak', need: 2, text: 'Menang 2 tebak-tebakan', pay: 15000 }, { id: 'numpang', need: 1, text: 'Naik angkot sebagai penumpang', pay: 12000 }, { id: 'gitar', need: 1, text: 'Main gitar satu lagu', pay: 8000 },
  { id: 'dodol', need: 1, text: 'Antar dodol Teh Euis', pay: 15000, after: 3 }, { id: 'jauh', need: 1, text: 'Sampai di Kadungora', pay: 25000, after: 4 },
];

/** Tiga tantangan kecil yang berganti tiap hari di dalam permainan. */
export class Harian {
  private readonly g: Game;
  constructor(g: Game) { this.g = g; }
  private get s() {
    const { save } = this.g;
    if (save.harian?.hari !== save.hari) {
      let r = save.hari * 7919 + 13;
      const pool = TASKS.filter((t) => (t.after ?? 0) <= save.cerita.m && (t.id !== 'domba' || this.g.domba.left > 0)), pick: Tanda[] = [];
      while (pick.length < 3 && pool.length) { r = (r * 16807) % 2147483647; pick.push(pool.splice(r % pool.length, 1)[0].id); }
      save.harian = { hari: save.hari, tugas: pick, isi: {} };
    }
    return save.harian!;
  }
  get list(): { text: string; now: number; need: number; pay: number }[] { const s = this.s; return s.tugas.flatMap((id) => { const t = TASKS.find((q) => q.id === id); return t ? [{ text: t.text, now: Math.min(s.isi[id] ?? 0, t.need), need: t.need, pay: t.pay }] : []; }); }

  /** Catat satu kejadian. */
  mark(id: Tanda): void {
    const s = this.s, t = TASKS.find((q) => q.id === id);
    if (!t || !s.tugas.includes(id) || (s.isi[id] ?? 0) >= t.need) return;
    s.isi[id] = (s.isi[id] ?? 0) + 1;
    const { hud, sound } = this.g.d2;
    if (s.isi[id] < t.need) { setTimeout(() => hud.toast(`Tantangan: ${t.text}, ${s.isi[id]}/${t.need}`, 2.6), 1200); return; }
    const all = this.list.every((q) => q.now >= q.need);
    setTimeout(() => {
      this.g.earn(t.pay, `tantangan: ${t.text.toLowerCase()}`);
      this.g.life.rep(4);
      if (all) { this.g.earn(50000, 'semua tantangan hari ini'); hud.reward('Tantangan hari ini tuntas', [`+${rupiah(50000)}`, 'Besok ada tiga yang baru']); sound.music.sting('sukses'); }
      this.g.persist();
    }, 1800);
  }
}
