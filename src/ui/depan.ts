import { byId } from './hud.ts';

/**
 * Halaman depan yang sudah bisa dipakai selagi kotanya masih dimuat: tombol mulai langsung ada, menunya terbuka di atas gambar,
 * dan pilihan pemain diingat lalu dijalankan begitu permainannya siap.
 */
export class Depan {
  dibuka = false;
  private siap = false;
  private pilihan: HTMLButtonElement | null = null;
  private readonly loading = byId('loading');

  constructor(saatBuka: () => void) {
    const go = byId('loading-mulai'), menu = byId('judul');
    document.body.classList.add('memuat');
    menu.addEventListener('click', (e) => {
      if (this.siap) return;
      e.stopImmediatePropagation();
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      this.pilihan?.classList.remove('tunggu'); this.pilihan?.removeAttribute('aria-busy');
      this.pilihan = b; b.classList.add('tunggu'); b.setAttribute('aria-busy', 'true');
    }, true);
    go.addEventListener('click', () => {
      this.dibuka = true; saatBuka();
      menu.hidden = false; this.loading.classList.add('pilih');
      if (this.siap) this.tutup();
    }, { once: true });
    go.hidden = false; go.focus();
  }
  /** Pemain sudah memilih dan sedang menunggu. */
  get menunggu(): boolean { return !!this.pilihan; }
  private tutup(): void { this.loading.classList.add('pergi'); setTimeout(() => { this.loading.remove(); document.body.classList.remove('memuat'); }, 800); }
  /** Kotanya sudah tergambar: singkap layarnya dan jalankan pilihan yang tadi ditekan. */
  sedia(): void {
    this.siap = true; byId('loading-isi').parentElement!.hidden = true;
    if (!this.dibuka) return;
    this.tutup();
    const b = this.pilihan; if (!b) return;
    b.classList.remove('tunggu'); b.removeAttribute('aria-busy'); b.click();
  }
}
