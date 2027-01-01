import type { Quality } from '../ui/settings.ts';

/** Anak tangga beban, dari yang paling bagus ke yang paling enteng: tingkat gambar dan pengali resolusinya. */
export const TANGGA: { q: Quality; skala: number }[] = [
  { q: 'medium', skala: 1 }, { q: 'medium', skala: 0.8 }, { q: 'low', skala: 1 }, { q: 'low', skala: 0.82 }, { q: 'ringan', skala: 1 }, { q: 'ringan', skala: 0.84 }, { q: 'ringan', skala: 0.7 },
];
/** HP mulai dari tengah tangga, komputer dari atas. */
export const AWAL = { sentuh: 2, komputer: 0 };

/**
 * Penjaga kelancaran: mengukur jeda antargambar dan naik-turun tangga sendiri. Turun cepat kalau tersendat, naik pelan kalau lama
 * lancar, dan tidak mencoba lagi anak tangga yang baru saja terbukti berat.
 */
export class Penjaga {
  at: number;
  private jumlah = 0;
  private lama = 0;
  private buruk = 0;
  private lancar = 0;
  private diam = 4;
  private naikPada = -1;
  private larang = 0;
  /** Anak tangga teratas yang boleh dicoba; naik setelah HP-nya pernah menutup paksa. */
  private readonly atas: number;
  constructor(at: number, atas = 0) { this.atas = Math.min(Math.max(Math.round(atas), 0), TANGGA.length - 1); this.at = Math.min(Math.max(Math.round(at), this.atas), TANGGA.length - 1); }
  /** Setelah pindah tempat atau memuat sesuatu: jangan dinilai dulu. */
  abaikan(detik: number): void { this.diam = Math.max(this.diam, detik); this.jumlah = this.lama = 0; }
  /** Dipanggil tiap gambar dengan jeda sebenarnya (detik). Mengembalikan true kalau anak tangganya berubah. */
  catat(dt: number, target: number): boolean {
    this.larang -= dt;
    if (dt > 0.6) { this.abaikan(1.5); return false; } // tab disembunyikan atau sedang memuat
    if (this.diam > 0) { this.diam -= dt; return false; }
    this.jumlah++; this.lama += dt; if (this.lama < 1) return false;
    const fps = this.jumlah / this.lama; this.jumlah = this.lama = 0;
    if (fps < target * 0.84) { this.buruk++; this.lancar = 0; } else { this.buruk = 0; this.lancar = fps > target * 0.95 ? this.lancar + 1 : 0; }
    if (this.buruk >= 2 && this.at < TANGGA.length - 1) {
      if (this.naikPada >= 0) { this.larang = 240; this.naikPada = -1; }
      // Jauh dari target: langsung loncat dua anak tangga.
      return this.ganti(this.at + (fps < target * 0.55 ? 2 : 1));
    }
    if (this.naikPada >= 0 && this.lancar > 15) this.naikPada = -1;
    if (this.lancar >= 25 && this.at > this.atas && this.larang <= 0) { this.naikPada = this.at; return this.ganti(this.at - 1); }
    return false;
  }
  private ganti(i: number): boolean { const n = Math.min(Math.max(i, 0), TANGGA.length - 1), beda = n !== this.at; this.at = n; this.buruk = this.lancar = 0; this.diam = 2.5; return beda; }
}
