import { RUTE, type Rute } from '../city/arah.ts';
import { AWAL, TANGGA } from '../core/ringan.ts';
import type { Style } from '../world/look.ts';
export type Quality = 'ringan' | 'low' | 'medium' | 'high';
export interface Preset { pixelRatio: number; chunkRadius: number; shadowSize: number; shadowRange: number; walkers: number; actors: number; cars: number; decor: number; lamps: number; detail: number; look: -1 | 0 | 1 | 2 }

/**
 * Titik gambar per titik layar untuk HP. Layarnya kecil tapi rapat: pengali komputer membuat gambarnya cuma 300-an baris.
 * 1,75 di layar setinggi 380 = sekitar 665 baris.
 */
const RAPAT: Record<Quality, number> = { ringan: 1.6, low: 1.75, medium: 2, high: 2.25 };
export const rasio = (q: Quality, sentuh: boolean): number => (sentuh ? RAPAT[q] : PRESETS[q].pixelRatio);

export const PRESETS: Record<Quality, Preset> = {
  ringan: { pixelRatio: 1, chunkRadius: 170, shadowSize: 0, shadowRange: 0, walkers: 18, actors: 6, cars: 8, decor: 0.45, lamps: 0, detail: 1, look: -1 },
  low: { pixelRatio: 1, chunkRadius: 230, shadowSize: 1024, shadowRange: 30, walkers: 28, actors: 9, cars: 11, decor: 0.6, lamps: 0, detail: 2, look: 0 },
  medium: { pixelRatio: 1.25, chunkRadius: 420, shadowSize: 1024, shadowRange: 42, walkers: 46, actors: 10, cars: 15, decor: 0.64, lamps: 2, detail: 4, look: 1 },
  high: { pixelRatio: 1.5, chunkRadius: 1100, shadowSize: 2048, shadowRange: 48, walkers: 70, actors: 18, cars: 22, decor: 1, lamps: 4, detail: 6, look: 2 },
};
const KEY = 'garut-3d';
/** Hemat: hanya mengunduh yang dibutuhkan, lagu versi kecil, tanpa tekstur wajah halus. */
export type Kuota = 'hemat' | 'penuh';
export interface Settings { versi: number; quality: Quality; kuota: Kuota; /** Kualitas diatur sendiri menurut kelancaran; `tangga` = anak tangga terakhir yang cocok. */ auto: boolean; tangga2: number; /** Batas atas tangga setelah pernah ditutup paksa. */ atas: number; fps: 30 | 60; volume: number; style: Style; strength: number; brightness: number; music: boolean; musicVolume: number; blur: boolean; pantul: boolean; rute: Rute; sinema: boolean; darah: boolean }

/** Batas titik gambar tiap tingkat (juta). Layar laptop rapat atau lebar tidak lagi membuat GPU menggambar dua kali lipat. */
const LUAS: Record<Quality, number> = { ringan: 0.9, low: 1.3, medium: 1.8, high: 3.7 };
export const batas = (q: Quality, lebar: number, tinggi: number): number => Math.sqrt((LUAS[q] * 1e6) / Math.max(lebar * tinggi, 1));

/** Naik saat bawaan grafis berubah: setelan grafis HP dari versi lama dikembalikan ke bawaan baru, sekali. */
const VERSI = 2;
export function loadSettings(): Settings {
  const base: Settings = { atas: matchMedia('(pointer: coarse)').matches ? AWAL.sentuh : 0, kuota: matchMedia('(pointer: coarse)').matches || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData ? 'hemat' : 'penuh', auto: true, tangga2: matchMedia('(pointer: coarse)').matches ? AWAL.sentuh : AWAL.komputer, quality: matchMedia('(pointer: coarse)').matches ? 'low' : 'medium', fps: matchMedia('(pointer: coarse)').matches ? 30 : 60, versi: VERSI, volume: 0.8, style: 'natural', strength: 1, brightness: 1, music: true, musicVolume: 0.7, blur: true, pantul: true, rute: 'otomatis', sinema: true, darah: true };
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    if (s.quality && s.quality in PRESETS) base.quality = s.quality;
    if (s.kuota === 'hemat' || s.kuota === 'penuh') base.kuota = s.kuota;
    const lama = s.versi !== VERSI && matchMedia('(pointer: coarse)').matches;
    if (s.auto === false) base.auto = false;
    if (!lama && typeof s.tangga2 === 'number' && TANGGA[s.tangga2]) base.tangga2 = s.tangga2;
    if (!lama && typeof s.atas === 'number' && TANGGA[s.atas]) base.atas = s.atas;
    if (!lama && (s.fps === 30 || s.fps === 60)) base.fps = s.fps;
    if (s.style && ['natural', 'hangat', 'dingin'].includes(s.style)) base.style = s.style;
    for (const k of ['strength', 'brightness'] as const) if (typeof s[k] === 'number') base[k] = Math.min(Math.max(s[k], 0.6), 1.4);
    if (typeof s.musicVolume === 'number') base.musicVolume = Math.min(Math.max(s.musicVolume, 0), 1);
    if (s.music === false) base.music = false;
    if (s.blur === false) base.blur = false;
    if (s.rute && RUTE.includes(s.rute)) base.rute = s.rute;
    if (s.sinema === false) base.sinema = false;
    if (s.darah === false) base.darah = false;
    if (s.pantul === false) base.pantul = false;
    if (typeof s.volume === 'number') base.volume = Math.min(Math.max(s.volume, 0), 1);
  } catch { /* penyimpanan diblokir: pakai bawaan */ }
  return base;
}
export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* sama */ }
}
/** Penyaring tekstur tanah dan bangunan yang miring; dibaca sekali saat memuat. Yang mulai dari tingkat rendah cukup sedikit. */
export const tajam = (): number => { const s = loadSettings(), q = s.auto ? TANGGA[s.tangga2].q : s.quality; return q === 'high' ? 8 : q === 'medium' ? 4 : 2; };
