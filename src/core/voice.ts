import type { Object3D } from 'three/webgpu';
import naskah from '../game/suara.json';

type Script = Record<string, [lisan: string, arti: string]>;
const COMMON = naskah.umum as unknown as Script, OWN = naskah.khusus as unknown as Record<string, Script>, TRADE = naskah.dagang as unknown as Script & { oleh: string[] }, WHO = naskah.siapa as Record<string, string[]>;
export const CAST = Object.keys(naskah.pemeran);

const lineOf = (who: string, key: string): [string, string] | undefined => (key.startsWith('dagang.') ? (TRADE.oleh.includes(who) ? TRADE[key.slice(7)] : undefined) : OWN[who]?.[key] ?? (WHO[who]?.includes(key) ? COMMON[key] : undefined));
/** Ucapan berlogat Sunda untuk kunci ini; kosong kalau tidak ada. */
export const spokenOf = (who: string, key: string): string => lineOf(who, key)?.[0] ?? '';
/** Arti Indonesianya. */
export const textOf = (who: string, key: string): string => { const l = lineOf(who, key); return l ? l[1] || l[0] : ''; };
/** Kalimat umum: arti dan ucapannya, sama persis dengan yang terdengar. */
export const say = (key: string): string => COMMON[key]?.[1] ?? '';
export const sunda = (key: string): string => COMMON[key]?.[0] ?? '';

/**
 * Giliran bicara tanpa sulih suara: ucapan tampil sebagai teks. Kelas ini hanya mengatur berapa lama orang bicara,
 * supaya mulutnya bergerak sepanjang teksnya dan dua orang tidak berbicara bersamaan.
 */
export class Voice {
  private busyUntil = 0;
  private ticket = 0;
  text(who: string, key: string): string { return textOf(who, key); }
  spoken(who: string, key: string): string { return spokenOf(who, key); }
  has(who: string, key: string): boolean { return textOf(who, key) !== ''; }
  /** Mulai bicara. Hasil: lama membaca teksnya dalam detik, 0 kalau tidak ada kalimatnya. */
  async say(who: string, key: string, _from: Object3D | null = null, onStart?: (seconds: number) => void): Promise<number> {
    if (!this.has(who, key)) return 0;
    const mine = ++this.ticket, seconds = Math.min(1.1 + spokenOf(who, key).length / 15, 7);
    this.busyUntil = performance.now() + seconds * 1000;
    if (mine === this.ticket) onStart?.(seconds);
    return seconds;
  }
  get speaking(): boolean { return performance.now() < this.busyUntil; }
  stop(): void { this.ticket++; this.busyUntil = 0; }
}
