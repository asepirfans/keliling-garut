import { loadSettings } from '../ui/settings.ts';

/**
 * Semua unduhan permainan lewat sini: dibuka dari padatannya, disimpan di HP (IndexedDB), dan dihitung kuotanya.
 * Berkas yang sidiknya belum berubah tidak pernah diunduh dua kali.
 */
const TANDA = 0x31534d4b, TANDA2 = 0x32534d4b;
type Daftar = Record<string, [sidik: string, ukuran: number]>;
const daftar: Daftar = (() => { try { return JSON.parse(document.getElementById('berkas')?.textContent || '{}') as Daftar; } catch { return {}; } })();
export const hemat = (() => { try { return loadSettings().kuota === 'hemat'; } catch { return false; } })();
/** Bita yang diunduh dan yang diambil dari simpanan sejak halaman dibuka. */
export const pakai = { unduh: 0, simpan: 0 };

const isi = new Map<string, { h: string; n: number }>(); // yang sudah tersimpan
const db: Promise<IDBDatabase | null> = new Promise((ok) => {
  const t = setTimeout(() => ok(null), 2500), sudah = (d: IDBDatabase | null) => { clearTimeout(t); ok(d); };
  try {
    const q = indexedDB.open('garut-3d', 1);
    q.onupgradeneeded = () => { q.result.createObjectStore('isi'); q.result.createObjectStore('tanda'); };
    q.onerror = q.onblocked = () => sudah(null);
    q.onsuccess = () => {
      const d = q.result, t2 = d.transaction('tanda'), keys = t2.objectStore('tanda').getAllKeys(), vals = t2.objectStore('tanda').getAll();
      t2.oncomplete = () => { keys.result.forEach((k, i) => isi.set(String(k), vals.result[i] as { h: string; n: number })); sudah(d); buang(d); }; t2.onerror = () => sudah(d);
    };
  } catch { sudah(null); }
});
/** Berkas dari versi lama dihapus supaya tidak memenuhi HP. */
function buang(d: IDBDatabase): void {
  const old = [...isi].filter(([k, v]) => daftar[k]?.[0] !== v.h).map(([k]) => k); if (!old.length || !Object.keys(daftar).length) return;
  const t = d.transaction(['isi', 'tanda'], 'readwrite'); for (const k of old) { t.objectStore('isi').delete(k); t.objectStore('tanda').delete(k); isi.delete(k); }
}
const baca = (d: IDBDatabase, k: string): Promise<ArrayBuffer | null> => new Promise((ok) => { try { const q = d.transaction('isi').objectStore('isi').get(k); q.onsuccess = () => ok((q.result as ArrayBuffer | undefined) ?? null); q.onerror = () => ok(null); } catch { ok(null); } });
function tulis(d: IDBDatabase, k: string, b: ArrayBuffer): void {
  const v = { h: daftar[k][0], n: b.byteLength };
  try { const t = d.transaction(['isi', 'tanda'], 'readwrite'); t.objectStore('isi').put(b, k); t.objectStore('tanda').put(v, k); t.oncomplete = () => { isi.set(k, v); }; t.onabort = t.onerror = (e) => { e.preventDefault(); }; } catch { /* penyimpanan penuh: tetap jalan tanpa simpanan */ }
}

/** Sinyal HP sering putus sebentar: dicoba lagi sampai empat kali sebelum menyerah. */
async function unduh(k: string): Promise<ArrayBuffer> {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(`${import.meta.env.BASE_URL}${k}`, { cache: i ? 'reload' : 'no-cache' });
      // Sebagian server menjawab berkas yang hilang dengan halaman depan.
      if (!r.ok || r.headers.get('content-type')?.startsWith('text/html')) throw new Error(`Gagal memuat ${k} (HTTP ${r.status})`);
      return await r.arrayBuffer();
    } catch (e) { if (i >= 3) throw e; await new Promise((ok) => { setTimeout(ok, 600 * 2 ** i); }); }
  }
}
/** Isi mentah berkas: dari simpanan HP kalau ada, kalau tidak diunduh lalu disimpan. */
async function mentah(k: string): Promise<ArrayBuffer> {
  const d = await db, h = daftar[k]?.[0];
  if (d && h && isi.get(k)?.h === h) { const b = await baca(d, k); if (b) { pakai.simpan += b.byteLength; return b; } }
  // Ditanyakan dulu ke server kalau browser punya salinannya: versi lama tidak boleh tersimpan dengan sidik baru.
  const b = await unduh(k); pakai.unduh += b.byteLength; if (d && h) tulis(d, k, b);
  return b;
}
/** Kebalikan `selisih` di tools/kemas.ts. */
export function pulihkan(z: Uint8Array, langkah: number): Uint8Array {
  if (langkah < 0) return pulihBidang(z, -langkah);
  const n = z.length >> 1, out = new Uint8Array(z.length), v = new Uint16Array(n);
  for (let i = 0; i < n; i++) { const q = z[i] | (z[n + i] << 8); v[i] = ((q >> 1) ^ -(q & 1)) + (i >= langkah ? v[i - langkah] : 0); out[i * 2] = v[i] & 255; out[i * 2 + 1] = v[i] >> 8; }
  if (z.length & 1) out[z.length - 1] = z[z.length - 1];
  return out;
}
/** Kebalikan `bidang` di tools/kemas.ts. */
function pulihBidang(z: Uint8Array, w: number): Uint8Array {
  const n = z.length >> 1, v = new Int16Array(n);
  for (let i = 0; i < n; i++) { const q = z[i] | (z[n + i] << 8), x = i % w, y = i >= w; v[i] = ((q >> 1) ^ -(q & 1)) + (x ? v[i - 1] : 0) + (y ? v[i - w] : 0) - (x && y ? v[i - w - 1] : 0); }
  return new Uint8Array(v.buffer);
}
/** Kebalikan `padatkanJalur` di tools/kemas.ts. */
async function deret(b: ArrayBuffer): Promise<ArrayBuffer> {
  const n = new DataView(b).getUint32(4, true), list = new Uint32Array(b, 8, n * 4), isi = new Uint8Array(await gunzip(new Uint8Array(b, 8 + n * 16))), out = new Uint8Array(isi.length);
  for (let k = 0; k < n; k++) {
    const mulai = list[k * 4], l = list[k * 4 + 1], bita = list[k * 4 + 2], kolom = list[k * 4 + 3]; if (!bita) { out.set(isi.subarray(mulai, mulai + l), mulai); continue; }
    const baris = l / bita / kolom, v = bita === 4 ? new Int32Array(l / 4) : new Int16Array(l / 2);
    for (let c = 0, p = mulai; c < kolom; c++, p += baris * bita) for (let r = 0, q = 0; r < baris; r++) {
      let z = isi[p + r] | (isi[p + baris + r] << 8); if (bita === 4) z |= (isi[p + baris * 2 + r] << 16) | (isi[p + baris * 3 + r] << 24);
      q += (z >>> 1) ^ -(z & 1); v[r * kolom + c] = q; q = v[r * kolom + c];
    }
    out.set(new Uint8Array(v.buffer), mulai);
  }
  return out.buffer;
}
async function gunzip(b: Uint8Array): Promise<ArrayBuffer> {
  if (typeof DecompressionStream === 'undefined') { const { gunzipSync } = await import('three/addons/libs/fflate.module.js') as { gunzipSync: (b: Uint8Array) => Uint8Array }, u = gunzipSync(b); return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer; }
  return new Response(new Blob([b as BlobPart]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}
export async function buka(b: ArrayBuffer): Promise<ArrayBuffer> {
  if (b.byteLength < 12) return b;
  const v = new DataView(b), gz = v.getUint16(0, true) === 0x8b1f;
  if (gz) return gunzip(new Uint8Array(b));
  if (v.getUint32(0, true) === TANDA2) return deret(b);
  if (v.getUint32(0, true) !== TANDA) return b;
  return pulihkan(new Uint8Array(await gunzip(new Uint8Array(b, 8))), v.getInt32(4, true)).buffer as ArrayBuffer;
}
const jalan = new Map<string, Promise<ArrayBuffer>>();
/** Paling banyak enam berkas diunduh dan dibuka bersamaan: semuanya sekaligus membuat memori HP melonjak saat memuat. */
let sibuk = 0; const antri: (() => void)[] = [];
async function giliran<T>(f: () => Promise<T>): Promise<T> {
  if (sibuk >= 6) await new Promise<void>((ok) => { antri.push(ok); }); else sibuk++;
  try { return await f(); } finally { const n = antri.shift(); if (n) n(); else sibuk--; }
}
/** Unduhan yang sudah dimulai sebelum ada yang memintanya; isinya masih padat dan dilepas begitu dipakai. */
const hangat = new Map<string, Promise<ArrayBuffer>>(), diminta = new Set<string>();
/** Mulai mengunduh berkas yang pasti dipakai sebentar lagi, supaya internetnya tidak menganggur selagi kota dibangun. */
export function panaskan(list: string[]): void {
  const antre = list.filter((k) => !diminta.has(k));
  for (let i = 0; i < 4; i++) void (async () => { for (let k = antre.shift(); k; k = antre.shift()) { if (diminta.has(k)) continue; diminta.add(k); const p = mentah(k); hangat.set(k, p); await p.catch(() => { hangat.delete(k); }); } })();
}
/** Ukuran unduhan semua berkas ini menurut daftar, untuk garis kemajuan. */
export const berat = (list: string[]): number => list.reduce((a, k) => a + (daftar[k]?.[1] ?? 0), 0);
const dariHangat = (k: string): Promise<ArrayBuffer> => { const h = hangat.get(k); diminta.add(k); if (!h) return mentah(k); hangat.delete(k); return h.catch(() => mentah(k)); };
export function ambil(k: string): Promise<ArrayBuffer> {
  let p = jalan.get(k);
  if (!p) { p = giliran(() => dariHangat(k).then(buka)).finally(() => jalan.delete(k)); jalan.set(k, p); }
  return p;
}

// --- Untuk papan "Kuota" di Setelan
/** Yang tidak dipakai mode yang sedang berlaku. */
const perlu = (k: string): boolean => (loadSettings().kuota === 'hemat' ? !/^audio\/[^/]+\.mp3$|^models\/warga\/(?!asep).*\.ktx2$|mobil_(suv|besar|kotak|boks)|pikap_terpal/.test(k) : !k.startsWith('audio/hemat/'));
export function simpanan(): { ada: number; kurang: number } { let ada = 0, kurang = 0; for (const v of isi.values()) ada += v.n; for (const [k, [h, n]] of Object.entries(daftar)) if (perlu(k) && isi.get(k)?.h !== h) kurang += n; return { ada, kurang }; }
/** Unduh semua sisanya sekarang, mis. mumpung ada WiFi. */
export async function unduhSemua(maju: (sisa: number) => void): Promise<boolean> {
  const d = await db; if (!d) return false;
  try { await navigator.storage?.persist?.(); } catch { /* boleh ditolak */ }
  const antre = Object.keys(daftar).filter((k) => perlu(k) && isi.get(k)?.h !== daftar[k][0]); let gagal = 0;
  await Promise.all([0, 1, 2, 3].map(async () => { for (let k = antre.shift(); k; k = antre.shift()) { await mentah(k).catch(() => { gagal++; }); maju(simpanan().kurang); } }));
  await new Promise((r) => setTimeout(r, 300)); maju(simpanan().kurang);
  return !gagal;
}
export async function hapusSimpanan(): Promise<void> { const d = await db; if (!d) return; await new Promise<void>((ok) => { const t = d.transaction(['isi', 'tanda'], 'readwrite'); t.objectStore('isi').clear(); t.objectStore('tanda').clear(); t.oncomplete = t.onerror = () => ok(); }); isi.clear(); }
