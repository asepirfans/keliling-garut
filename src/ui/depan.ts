import { byId } from './hud.ts';

const INGAT = 'garut-3d-pilihan';
/**
 * Halaman depan yang sudah bisa dipakai selagi kotanya masih dimuat: tombol mulai langsung ada, menunya terbuka di atas gambar.
 * Begitu pemain memilih, layar muat kembali tampil penuh dengan garis kemajuan sampai permainannya benar-benar tergambar.
 */
export class Depan {
  dibuka = false;
  private siap = false;
  private usai = false;
  private pilihan: HTMLButtonElement | null = null;
  private readonly loading = byId('loading');

  constructor(saatBuka: () => void) {
    const go = byId('loading-mulai'), menu = byId('judul');
    document.body.classList.add('memuat');
    menu.addEventListener('click', (e) => {
      if (this.siap) return;
      const b = (e.target as HTMLElement).closest('button'); e.stopImmediatePropagation(); if (!b) return;
      // Simpanan lama tidak boleh hilang karena salah ketuk; sama dengan pertanyaan saat permainannya sudah siap.
      if (b.id === 'j-baru' && !byId('j-lanjut').hidden && !b.dataset.yakin) { b.dataset.yakin = '1'; b.textContent = 'Yakin? Simpanan lama dihapus'; return; }
      this.pilih(b);
    }, true);
    go.addEventListener('click', () => { saatBuka(); this.buka(); }, { once: true });
    go.hidden = false; go.focus();
    // Halaman baru saja dimuat ulang karena kartu grafisnya tidak cocok: teruskan dari tempat pemain tadi.
    let lama: string | null = null; try { lama = sessionStorage.getItem(INGAT); sessionStorage.removeItem(INGAT); } catch { /* penyimpanan diblokir */ }
    if (lama !== null) { this.buka(); const b = lama ? menu.querySelector<HTMLButtonElement>(lama) : null; if (b) { if (b.id === 'j-baru') b.dataset.yakin = '1'; this.pilih(b); } }
  }
  private buka(): void { this.dibuka = true; byId('judul').hidden = false; this.loading.classList.add('pilih'); if (this.siap) this.tutup(); }
  /** Memulai permainan, bukan sekadar membuka setelan. */
  private get main(): boolean { const b = this.pilihan; return !!b && (!!b.dataset.mode || b.id === 'j-baru' || b.id === 'j-lanjut'); }
  private pilih(b: HTMLButtonElement): void {
    this.pilihan?.classList.remove('tunggu'); this.pilihan = b; b.classList.add('tunggu');
    if (this.main) { this.loading.classList.remove('pilih'); this.loading.classList.add('jalan'); document.body.classList.add('berangkat'); }
  }
  /** Sebelum halaman dimuat ulang: ingat sampai di mana pemain tadi. */
  ingat(): void { const b = this.pilihan; if (this.dibuka && !this.usai) try { sessionStorage.setItem(INGAT, !b ? '' : b.dataset.mode ? `[data-mode=${b.dataset.mode}]` : `#${b.id}`); } catch { /* sama */ } }
  /** Singkap layar muatnya. */
  tutup(): void { if (this.usai) return; this.usai = true; this.loading.classList.add('pergi'); setTimeout(() => { this.loading.remove(); document.body.classList.remove('memuat', 'berangkat'); }, 800); }
  get menunggu(): boolean { return !!this.pilihan; }
  /** Yang dipilih adalah mulai bermain. */
  get berangkat(): boolean { return this.main; }
  /** Kotanya sudah tergambar: jalankan pilihan tadi. Layarnya baru disingkap `tutup` kalau pemain sedang berangkat. */
  sedia(): void {
    this.siap = true;
    if (!this.main) byId('loading-isi').parentElement!.hidden = true;
    if (!this.dibuka) return;
    if (!this.main) this.tutup();
    const b = this.pilihan; if (!b) return;
    b.classList.remove('tunggu'); b.click();
  }
}
