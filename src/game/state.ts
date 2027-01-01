import type { KampungSave } from './kampung.ts';
import type { AksiSave } from './aksi.ts';
import type { Tanda } from './harian.ts';
import type { Modif } from './bengkel.ts';

/** Keadaan hidup pemain yang disimpan antar sesi. */
export interface Save { v: 1; uang: number; lapar: number; haus: number; energi: number; jam: number; hari: number; nama: number; tempat: string[]; misi: { dodol: number; ojek: number; angkot: number }; x: number; z: number;
  /** Nama baik, bab cerita, koleksi, usaha, dan motor. */
  rep: number; bab: number; jajan: string[]; foto: string[]; bantu: number; kurir: { n: number; best: number }; usaha: { lv: number; kas: number }; motor: { warna: number; mesin: number };
  /** Kehidupan di rumah: kebersihan 0-1, baju yang dipakai dan dimiliki, bahan masak, dan masakan jadi. */
  segar: number; baju: string; lemari: string[]; bahan: number; masakan: number; mulai: boolean;
  /** Boneka dari mesin capit. */
  boneka: number;
  /** Seberapa akrab dengan tiap warga, domba emas yang sudah ditemukan, dan catatan kerja ojol. */
  harian?: { hari: number; tugas: Tanda[]; isi: Partial<Record<Tanda, number>> };
  /** Uang iseng di jalan yang sudah didapat hari ini. */
  jalanan?: { hari: number; n: number };
  aksi?: AksiSave; kampung?: KampungSave;
  /** Jam terjaga sejak tidur terakhir, sakit 0-1, dan berapa kali ketiduran di jalan. */
  melek?: number; sakit?: number; tepar?: number;
  /** Obat yang disimpan, jam minum terakhir, dan vitamin; luka Si Jalu; modifikasi tiap kendaraan. */
  obat?: Partial<Record<string, number>>; minumObat?: { hari: number; jam: number }; vitamin?: number;
  jalu?: { tanduk: [number, number]; luka: number; hari: number };
  modif?: Partial<Record<string, Modif>>;
  raos?: number; menu?: 'mi' | 'nasi';
  kenal: Record<string, number>; domba: string[]; ojol: { n: number; nilai: number[]; hari: number; tanggal: number };
  /** Cerita: misi ke-, langkah ke-, dan catatan kejadian. */
  cerita: { m: number; s: number; f: Record<string, number> };
  /** Isi HP: obrolan, pesan belum dibaca, unggahan, dan rekor permainan kecil. */
  hp: { chat: Record<string, { me: boolean; text: string }[]>; belum: Record<string, number>; post: { src: string; title: string; hari: number; like: number }[]; rekor: number } }
const KEY = 'garut-3d-simpan';
export const fresh = (): Save => ({ v: 1, uang: 35000, lapar: 0.85, haus: 0.85, energi: 0.95, jam: 7.4, hari: 1, nama: 0, tempat: [], misi: { dodol: 0, ojek: 0, angkot: 0 }, x: 70, z: 20, rep: 0, bab: 0, jajan: [], foto: [], bantu: 0, kurir: { n: 0, best: 0 }, usaha: { lv: 0, kas: 0 }, motor: { warna: 0, mesin: 0 }, segar: 0.8, baju: 'asep', lemari: ['asep', 'kaos'], bahan: 2, masakan: 0, boneka: 0, kenal: {}, domba: [], ojol: { n: 0, nilai: [], hari: 0, tanggal: 0 }, cerita: { m: 0, s: 0, f: { v: 4 } }, hp: { chat: { emak: [{ me: false, text: 'Sép, geus nepi ka Garut? Kabari Emak nya. Ulah poho dahar.' }], euis: [{ me: false, text: 'A, cenah uih dinten ieu? Mampir ka lapak nya!' }] }, belum: { emak: 1, euis: 1 }, post: [], rekor: 0 }, mulai: false });

/**
 * Simpanan dari cerita versi lama. v1 (13 misi) yang belum tamat mulai lagi dari surat Juragan Iwan. v2 (11 misi) lanjut di
 * tempatnya; misi malam di pamidangan disisipkan sebelum sidang. Uang dan barang tidak berubah.
 */
export function renew(c: Save['cerita']): Save['cerita'] {
  let r = lama(c);
  // Naskah v4: taruhannya rumah Udin, bukan warung lagi. Yang belum tamat mulai dari stasiun supaya kenal Udin dulu; uang, barang, dan rekor tetap.
  if ((r.f.v ?? 0) < 4) r = r.m >= 12 ? { ...r, f: { ...r.f, v: 4 } } : { m: 0, s: 0, f: { v: 4 } };
  const f = { ...r.f };
  // Buku Bapa: cap daerah diisi dari kuitansi yang sudah pernah didapat.
  if (!f.buku) { f.buku = 1; for (const [id, m] of [['alun', 2], ['kadungora', 3], ['leles', 4], ['tarogong', 6], ['sukaregang', 7]] as const) if (r.m > m) f[`cap.${id}`] = 1; }
  return { ...r, f };
}
function lama(c: Save['cerita']): Save['cerita'] {
  const v = c.f.v ?? 1, all = { k1: 1, k2: 1, k3: 1, k4: 1, k5: 1 };
  if (v >= 3) return c;
  if (v === 2) return { m: c.m > 9 ? c.m + 1 : c.m, s: c.m > 8 ? 0 : c.s, f: { ...c.f, v: 3, ...(c.m === 9 ? { k5: 0 } : c.m > 9 ? all : {}) } };
  if (c.m === 0 && c.s === 0) return { ...c, f: { ...c.f, v: 3 } };
  if (c.m >= 13) return { m: 12, s: 0, f: { v: 3, motor: 1, ...all, akhir: c.f.akhir ?? 2 } };
  return { m: c.m ? 1 : 0, s: 0, f: { v: 3, ...(c.m >= 3 ? { motor: 1 } : {}) } };
}

export function load(): Save {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Save | null;
    if (s?.v === 1 && Number.isFinite(s.uang) && Number.isFinite(s.x)) return { ...fresh(), ...s, misi: { ...fresh().misi, ...s.misi }, cerita: s.cerita?.f ? renew(s.cerita) : fresh().cerita };
  } catch { /* simpanan rusak atau penyimpanan diblokir: mulai baru */ }
  return fresh();
}
export function store(s: Save): void { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* abaikan */ } }
export const rupiah = (n: number): string => `Rp${Math.round(n).toLocaleString('id-ID')}`;
/** Target jangka panjang: modal buka warung sendiri. */
export const TARGET = 1_000_000;
