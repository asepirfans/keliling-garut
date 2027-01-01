import { byId } from './hud.ts';

export interface Alat { id: string; label: string; key: string; icon: keyof typeof IKON; side: 'kiri' | 'kanan'; big?: boolean; /** Hanya papan ketik, tanpa tombol di layar. */ hide?: boolean }
/** Gambar tombol, garis 24x24. */
const IKON = {
  semprot: 'M9 9h6v11H9zM10 9V6h5l3-2M15 6h-4M20 3v0M20 6v0M21 9v0',
  mesin: 'M8 9h8v11a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2zM7 5h10v4H7zM9 5V3M12 5V3M15 5V3M12 13v3',
  gunting: 'M6 5l12 12M18 5L6 17M5 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M19 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5',
  silet: 'M3 15l9-9 5 5-9 9zM15 9l6-6M7 15l3-3', cermin: 'M12 3a6 7 0 1 0 0 14 6 7 0 0 0 0-14M12 17v5M9 8l3-2', potong: 'M12 3v18M5 10l7-7 7 7',
  kiri: 'M15 5l-7 7 7 7', kanan: 'M9 5l7 7-7 7', atas: 'M5 15l7-7 7 7', bawah: 'M5 9l7 7 7-7',
  mundur: 'M20 12H5M11 6l-6 6 6 6', seruduk: 'M3 12h12M10 6l6 6-6 6M20 4v16', tahan: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z', elus: 'M12 20s-7-4.6-7-10a4 4 0 0 1 7-2.4A4 4 0 0 1 19 10c0 5.4-7 10-7 10',
  sundul: 'M4 12h9M9 8l4 4-4 4M17 5v14M20 8v8', sabet: 'M4 18C6 8 12 4 20 5M14 3l6 2-3 6', kelit: 'M4 8h7c6 0 6 9 0 9H7M10 14l-3 3 3 3M15 4l4 4', ngamuk: 'M13 2L5 13h6l-2 9 10-13h-7z',
  santan: 'M7 3h10l-1 4v12a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2V7zM8 12h8', gula: 'M5 9l7-4 7 4v7l-7 4-7-4zM5 9l7 4 7-4M12 13v7', ketan: 'M7 8c-2 3-3 6-2 10 1 3 13 3 14 0 1-4 0-7-2-10zM8 8c0-3 1-4 4-4s4 1 4 4', cabai: 'M7 7c0 8 4 13 11 14-3-3-3-6-4-10-1-3-5-5-7-4M8 7L6 3',
  api: 'M12 3c1 4 5 6 5 11a5 5 0 0 1-10 0c0-3 2-4 2-7 2 1 3 2 3 4 1-2 1-5 0-8', air: 'M12 3c4 5 6 8 6 11a6 6 0 0 1-12 0c0-3 2-6 6-11',
  raba: 'M8 12V5a1.500 1.500 0 0 1 3 0v5V4a1.500 1.500 0 0 1 3 0v7V6a1.500 1.500 0 0 1 3 0v9a6 6 0 0 1-6 6c-4 0-5-3-7-7 1-2 3-1 4 1', cium: 'M12 4c-1 5-4 8-4 11a4 3 0 0 0 8 0M4 20c2-2 2-2 0-4M20 20c-2-2-2-2 0-4', tekuk: 'M4 18c0-8 4-12 8-12s8 4 8 12M8 18c0-4 2-7 4-7s4 3 4 7', pilih: 'M4 12l5 6L20 5',
  meong: 'M5 20V6l4 3h6l4-3v14zM9 13v0M15 13v0M12 16v0', dodol: 'M7 9h10v6H7zM7 9L3 6v12l4-3M17 9l4-3v12l-4-3',
} as const;

/**
 * Papan tombol khusus tiap permainan: alat di kiri, gerakan di kanan, dan ukuran di atas. Berlaku untuk papan ketik, mouse, dan sentuh.
 * Selama terbuka, tombol yang dipakainya tidak sampai ke kendali biasa.
 */
export class PapanAlat {
  private list: Alat[] = [];
  private readonly down = new Set<string>();
  private readonly hits = new Set<string>();
  private readonly gauges = new Map<string, { box: HTMLElement; bar: HTMLElement }>();
  /** Dialog sedang terbuka: tombol angka milik dialog. */
  busy: () => boolean = () => false;
  constructor() {
    const find = (e: KeyboardEvent) => (this.list.length && !this.busy() && !e.ctrlKey && !e.metaKey && !e.altKey ? this.list.find((b) => b.key === e.code) : undefined);
    addEventListener('keydown', (e) => { const b = find(e); if (!b) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) this.press(b.id); }, true);
    addEventListener('keyup', (e) => { const b = this.list.find((q) => q.key === e.code); if (b) this.lift(b.id); }, true);
    addEventListener('blur', () => { for (const id of [...this.down]) this.lift(id); });
  }
  get on(): boolean { return this.list.length > 0; }
  open(title: string, list: Alat[], extra: Node | null = null): void {
    this.close(); this.list = list;
    if (document.pointerLockElement) document.exitPointerLock();
    byId('alat').hidden = false; document.body.classList.add('beralat');
    byId('alat-judul').textContent = title; byId('alat-pesan').textContent = '';
    const touch = matchMedia('(pointer: coarse)').matches;
    for (const side of ['kiri', 'kanan'] as const) byId(`alat-${side}`).replaceChildren(...list.filter((b) => b.side === side && !b.hide).map((b) => {
      const e = document.createElement('button'); e.type = 'button'; e.dataset.alat = b.id; if (b.big) e.className = 'besar';
      e.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${IKON[b.icon]}"/></svg><span></span>${touch ? '' : `<kbd>${b.key.replace(/^(Key|Digit)/, '').replace('Space', 'Spasi')}</kbd>`}`;
      e.querySelector('span')!.textContent = b.label;
      e.addEventListener('pointerdown', (q) => { q.preventDefault(); e.setPointerCapture(q.pointerId); this.press(b.id); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) e.addEventListener(t, () => this.lift(b.id));
      // Pembaca layar dan papan ketik yang memfokus tombolnya.
      e.addEventListener('click', (q) => { if (q.detail === 0) this.hits.add(b.id); });
      return e;
    }));
    byId('alat-lain').replaceChildren(...(extra ? [extra] : []));
  }
  close(): void { this.list = []; this.down.clear(); this.hits.clear(); this.gauges.clear(); byId('alat').hidden = true; byId('alat-ukur').replaceChildren(); document.body.classList.remove('beralat'); }
  private button(id: string): HTMLElement | null { return byId('alat').querySelector(`[data-alat="${id}"]`); }
  private press(id: string): void { if (this.button(id)?.classList.contains('mati')) return; this.down.add(id); this.hits.add(id); this.button(id)?.classList.add('ditekan'); }
  private lift(id: string): void { this.down.delete(id); this.button(id)?.classList.remove('ditekan'); }
  held(id: string): boolean { return this.down.has(id); }
  take(id: string): boolean { return this.hits.delete(id); }
  /** Tandai tombol: sedang dipilih, disorot supaya ditekan, atau mati. */
  mark(id: string, kind: 'pilih' | 'sorot' | 'mati', on: boolean): void { this.button(id)?.classList.toggle(kind, on); }
  only(ids: string[], kind: 'pilih' | 'sorot'): void { for (const b of this.list) this.mark(b.id, kind, ids.includes(b.id)); }
  label(id: string, text: string): void { const e = this.button(id)?.querySelector('span'); if (e && e.textContent !== text) e.textContent = text; }
  say(text: string): void { const e = byId('alat-pesan'); if (e.textContent !== text) e.textContent = text; }
  /** Bilah ukuran 0-1; `good` = rentang yang bagus. */
  gauge(name: string, value: number, good?: [number, number], tone = ''): void {
    let g = this.gauges.get(name);
    if (!g) {
      const box = document.createElement('div'), s = document.createElement('span'), i = document.createElement('i'), bar = document.createElement('b');
      s.textContent = name; if (good) { const u = document.createElement('u'); u.style.left = `${good[0] * 100}%`; u.style.width = `${(good[1] - good[0]) * 100}%`; i.append(u); }
      i.append(bar); box.append(s, i); byId('alat-ukur').append(box); this.gauges.set(name, g = { box, bar });
    }
    g.bar.style.width = `${Math.min(Math.max(value, 0), 1) * 100}%`; g.box.className = tone;
  }
}
