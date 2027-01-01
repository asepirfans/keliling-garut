import type { Save } from './state.ts';

/** Isi lemari Asep. Harga 0 = sudah punya sejak awal. */
export interface Outfit { id: string; name: string; price: number; note: string }
export const OUTFITS: Outfit[] = [
  { id: 'asep', name: 'Jaket hijau', price: 0, note: 'Jaket, kaus, jin, dan tas selempang' }, { id: 'kaos', name: 'Kemeja abu', price: 0, note: 'Kemeja digulung, buat harian' },
  { id: 'kemeja', name: 'Kemeja batik', price: 75000, note: 'Rapi, cocok buat kondangan' }, { id: 'denim', name: 'Jaket ojol', price: 90000, note: 'Lengkap dengan helm, buat narik' },
  { id: 'putih', name: 'Koko dan sarung', price: 110000, note: 'Dengan peci, buat Jumatan' }, { id: 'blazer', name: 'Surjan lurik', price: 180000, note: 'Dengan kain batik dan blangkon' }, { id: 'proyek', name: 'Baju kuli', price: 60000, note: 'Topi, handuk, dan celana belel' },
];
/** Status berubah setelah kegiatan di rumah; semua nilai 0-1. */
export function change(s: Save, by: Partial<Pick<Save, 'lapar' | 'haus' | 'energi' | 'segar'>>): void {
  for (const [k, v] of Object.entries(by) as ['lapar' | 'haus' | 'energi' | 'segar', number][]) s[k] = Math.min(Math.max(s[k] + v, 0), 1);
}
/** Tidur sampai jam tertentu: energi pulih menurut lamanya, perut ikut kosong pelan. Mengembalikan lama tidur. */
export function slumber(s: Save, from: number, to: number): number {
  const hours = (to - from + 24) % 24 || 24;
  if (to <= from) s.hari++;
  change(s, { energi: hours / 7, lapar: -hours * 0.028, haus: -hours * 0.032 });
  s.lapar = Math.max(s.lapar, 0.12); s.haus = Math.max(s.haus, 0.12);
  return hours;
}
