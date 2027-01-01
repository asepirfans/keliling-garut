/**
 * Permainan selalu mendatar. HP yang ditegakkan diminta diputar; kalau layarnya terkunci tegak (atau aplikasinya tidak mau berputar),
 * seluruh permainan dijalankan di dalam bingkai yang diputar 90 derajat.
 */
const KUNCI = 'garut-3d-putar', NAMA = 'garut-bungkus';
const tegakQ = matchMedia('(pointer: coarse) and (orientation: portrait)');
export const tegak = (): boolean => tegakQ.matches;
const dalam = window.name === NAMA;

/** Layar penuh lalu kunci mendatar; hanya sebagian browser mengizinkan, dan hanya dari ketukan. */
export async function penuh(): Promise<boolean> {
  if (dalam) { parent.postMessage('garut-penuh', '*'); return true; } // bingkai luarnya yang memenuhi layar, supaya putarannya tetap
  try { if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' }); } catch { /* iPhone tidak mendukung */ }
  try { await (screen.orientation as ScreenOrientation & { lock(o: string): Promise<void> }).lock('landscape'); return true; } catch { return false; }
}
/** Jalankan di dalam bingkai berputar kalau pemain memintanya; true = halaman ini cukup jadi bingkai. */
export function bungkus(): boolean {
  let mau = false; try { mau = localStorage.getItem(KUNCI) === '1'; } catch { /* penyimpanan diblokir */ }
  if (dalam || !mau || !matchMedia('(pointer: coarse)').matches) return false;
  const f = document.createElement('iframe'); f.name = NAMA; f.id = 'bungkus'; f.title = 'Keliling Garut'; f.allow = 'fullscreen; autoplay; screen-wake-lock'; f.src = new URL(`index.html${location.search}`, document.baseURI).href;
  let hidup = false; addEventListener('message', (e) => { if (e.source === f.contentWindow && e.data === 'garut-hidup') hidup = true; if (e.source === f.contentWindow && e.data === 'garut-penuh') void penuh(); });
  document.body.replaceChildren(f); document.documentElement.classList.add('bingkai');
  // Bingkainya ditolak browser: kembali ke cara biasa.
  setTimeout(() => { if (!hidup) { try { localStorage.removeItem(KUNCI); } catch { /* sama */ } location.reload(); } }, 15000);
  return true;
}
export function pasangMiring(saatTegak: (on: boolean) => void): void {
  if (dalam) return; // tanda hidupnya dikirim skrip kecil di index.html, sebelum skrip utama selesai diunduh
  const el = document.getElementById('miring')!;
  el.querySelector('#miring-penuh')!.addEventListener('click', () => { void penuh().then((ok) => { if (!ok && tegak()) el.classList.add('gagal'); }); });
  el.querySelector('#miring-paksa')!.addEventListener('click', () => { try { localStorage.setItem(KUNCI, '1'); } catch { el.classList.add('gagal'); return; } location.reload(); });
  tegakQ.addEventListener('change', () => saatTegak(tegakQ.matches)); if (tegakQ.matches) saatTegak(true);
}
