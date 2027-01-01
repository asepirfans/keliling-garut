/**
 * Denyut: selama bermain, waktu terakhir ditulis tiap beberapa detik. Halaman yang ditutup baik-baik menghapusnya, jadi denyut yang
 * tertinggal berarti halamannya dimatikan paksa di tengah permainan.
 */
const KUNCI = 'garut-3d-denyut';
interface Catatan { t: number; kali: number }
const baca = (): Catatan | null => { try { const c = JSON.parse(localStorage.getItem(KUNCI) ?? 'null') as Catatan | null; return c && Number.isFinite(c.t) ? c : null; } catch { return null; } };
const tulis = (c: Catatan | null): void => { try { if (c) localStorage.setItem(KUNCI, JSON.stringify(c)); else localStorage.removeItem(KUNCI); } catch { /* penyimpanan diblokir */ } };
/** Menilai catatan yang tertinggal: 0 = aman, 1 = sekali jatuh, 2 = berkali-kali. Lebih dari 15 menit lalu dianggap ditutup biasa. */
export function nilai(c: Catatan | null, kini: number): number { return !c?.t || kini - c.t > 15 * 60e3 ? 0 : c.kali > 0 ? 2 : 1; }
let kali = 0, lalu = -1e9;
export function bekasJatuh(): number { const c = baca(), n = nilai(c, Date.now()); kali = n ? (c?.kali ?? 0) + 1 : 0; tulis(null); return n; }
export function denyut(now: number): void { if (now - lalu < 4000 || document.visibilityState !== 'visible') return; lalu = now; if (kali && now > 8 * 60e3) kali = 0; tulis({ t: Date.now(), kali }); }
// Ditutup, dimuat ulang, atau dipindah ke latar: bukan jatuh. HP boleh membuang halaman di latar kapan saja.
if (typeof addEventListener === 'function' && typeof document !== 'undefined') { addEventListener('pagehide', () => tulis(null)); document.addEventListener('visibilitychange', () => { if (document.hidden) tulis(null); else lalu = -1e9; }); }
