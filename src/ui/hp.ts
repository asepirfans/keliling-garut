import { keadaan, OBAT, tunggu } from '../game/obat.ts';
import { PEOPLE } from '../city/crowd.ts';
import type { Sound } from '../core/audio.ts';
import { url } from '../core/assets.ts';
import { JUDUL, type Song } from '../core/music.ts';
import { textOf, spokenOf } from '../core/voice.ts';
import { actOf, FRIENDS, MISSIONS, type Cerita } from '../game/cerita.ts';
import { DISHES } from '../game/food.ts';
import type { Game } from '../game/game.ts';
import { PRICE, type LifeDeps } from '../game/life.ts';
import { persona, reply, search, smart, wake, type Bubble } from '../game/otak.ts';
import { OUTFITS } from '../game/outfit.ts';
import { MODES } from '../game/aksi.ts';
import { rupiah } from '../game/state.ts';
import { byId } from './hud.ts';

type Node2 = Node | string | null | false;
function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { on?: () => void; data?: string } = {}, ...kids: Node2[]): HTMLElementTagNameMap[K] {
  const { on, data, ...rest } = props as { on?: () => void; data?: string }, e = document.createElement(tag);
  Object.assign(e, rest);
  if (tag === 'button') (e as HTMLButtonElement).type = 'button';
  if (on) e.addEventListener('click', on);
  if (data) e.dataset.k = data;
  e.append(...kids.filter((k): k is Node | string => !!k));
  return e;
}
/** Gambar ikon 24 x 24, digambar sendiri dari garis sederhana. */
const ICON: Record<string, string> = {
  pesan: 'M4 5h16v11H10l-5 4v-4H4z', telepon: 'M6 3l4 1 1 5-2.5 1.6a12 12 0 0 0 5 5L15 13l5 1 1 4c0 2-1 3-3 3C10 21 3 14 3 6c0-2 1-3 3-3z', browser: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', peta: 'M12 21s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12zM12 6.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  kamera: 'M4 8h4l1.5-3h5L16 8h4v11H4zM12 10a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8z', galeri: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4', sosial: 'M12 20S4 15 4 9.3A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.3C20 15 12 20 12 20z', dompet: 'M4 7h15v12H4zM4 7l11-3v3M15 12h5v3h-5z', kerja: 'M4 8h16v11H4zM9 8V5h6v3M4 13h16',
  sehat: 'M9 4h6v5h5v6h-5v5H9v-5H4V9h5z', misi: 'M6 3v18M6 4h12l-3 4 3 4H6', musik: 'M9 18V6l10-2v12M9 18a2.5 2.5 0 1 1-2.5-2.5H9M19 16a2.5 2.5 0 1 1-2.5-2.5H19', cuaca: 'M8 18h9a4 4 0 0 0 .5-8 6 6 0 0 0-11.300 1.500A3.300 3.300 0 0 0 8 18z', hitung: 'M6 3h12v18H6zM9 6h6v3H9zM9 13h.1M12 13h.1M15 13h.1M9 17h.1M12 17h.1M15 17h.1', catatan: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4', main: 'M5 9h14l2 9-4-3H7l-4 3zM8 11v3M6.500 12.500h3M16 12h.1M18 13.500h.1', setelan: 'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM12 3v3M12 18v3M3 12h3M18 12h3M5.600 5.600l2.100 2.100M16.300 16.300l2.100 2.100M5.600 18.400l2.100-2.100M16.300 7.700l2.100-2.100',
};
const svg = (d: string): SVGElement => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
type App = 'sehat' | 'pesan' | 'telepon' | 'browser' | 'peta' | 'kamera' | 'galeri' | 'sosial' | 'dompet' | 'kerja' | 'misi' | 'musik' | 'cuaca' | 'hitung' | 'catatan' | 'main' | 'setelan';
const APPS: [App, string, string][] = [['misi', 'Misi', '#b3541e'], ['kerja', 'Kerja', '#3d6b4f'], ['browser', 'Jelajah', '#2f6db5'], ['peta', 'Peta', '#3f8f5b'], ['kamera', 'Kamera', '#4a4f57'], ['galeri', 'Galeri', '#8a5aa8'], ['sosial', 'Garutgram', '#c23b63'], ['dompet', 'Dompet', '#1f7f8c'], ['sehat', 'Sehat', '#1f8a5b'], ['musik', 'Musik', '#a3281f'], ['cuaca', 'Cuaca', '#4c86c6'], ['catatan', 'Catatan', '#c08a1e'], ['main', 'Domba Lompat', '#5f8a2f'], ['hitung', 'Kalkulator', '#3b4048'], ['setelan', 'Setelan', '#6a7078']];
const DOCK: [App, string, string][] = [['telepon', 'Telepon', '#2e9a52'], ['pesan', 'Pesan', '#2b7de0']];
const SONGS: [Song, string, string][] = ([['jelajah', 'Kacapi dan suling, buat jalan-jalan'], ['motor', 'Tabuh kencang, buat di atas motor'], ['sore', 'Piano listrik, santai'], ['tema', 'Lagu tema'], ['malam', 'Pelan, buat malam'], ['rumah', 'Kalimba dan piano'], ['kilat', 'Paling cepat']] as [Song, string][]).map(([s, t]) => [s, JUDUL[s], t]);

export interface HpDeps { game: Game; cerita: Cerita; d: LifeDeps; sound: Sound; openMap: () => void; photo: () => void; settings: () => void; home: () => void; focus: () => void }

/** HP Asep: layar beranda dan tujuh belas aplikasi yang semuanya bekerja. */
export class Hp {
  readonly photos: { src: string; title: string }[] = [];
  /** Lagu pilihan di aplikasi Musik; null = mengikuti suasana. */
  song: Song | null = null;
  private readonly el = byId('hp');
  private readonly view = byId('hp-layar');
  private stack: { title: string; make: () => Node2[]; id: string }[] = [];
  private clockAt = 0;
  private readonly d: HpDeps;
  private runner = 0;
  private expression = '';

  constructor(d: HpDeps) {
    this.d = d;
    byId('hp-beranda').addEventListener('click', () => this.go());
    byId('hp-kembali').addEventListener('click', () => { if (this.stack.length > 1) { this.stack.pop(); this.draw(); } else if (this.stack.length) this.go(); else this.toggle(false); });
    byId('hp-tutup').addEventListener('click', () => this.toggle(false));
  }

  get shown(): boolean { return !this.el.hidden; }
  private get s() { return this.d.game.save; }
  toggle(on = !this.shown): void {
    this.el.hidden = !on;
    byId('b-hp').setAttribute('aria-expanded', String(on));
    cancelAnimationFrame(this.runner);
    if (!on) { this.d.focus(); return; }
    if (document.pointerLockElement) document.exitPointerLock();
    wake();
    this.badge();
    this.draw();
  }
  private go(): void { this.stack = []; cancelAnimationFrame(this.runner); this.draw(); }
  private push(id: string, title: string, make: () => Node2[]): void { this.stack.push({ id, title, make }); this.draw(); }

  private draw(): void {
    const top = this.stack[this.stack.length - 1];
    byId('hp-judul').textContent = top?.title ?? '';
    this.el.classList.toggle('beranda', !top);
    const keep = this.view.scrollTop, same = this.view.dataset.id === (top?.id ?? '');
    this.view.dataset.id = top?.id ?? '';
    this.view.replaceChildren(...(top ? top.make() : this.home()).filter((k): k is Node | string => !!k));
    this.view.scrollTop = same ? keep : 0;
    this.status();
  }
  /** Isi yang bergantung keadaan ditulis ulang dari luar, mis. setelah misi maju. */
  refresh(): void { const t = this.stack[this.stack.length - 1]; if (this.shown && t && ['misi', 'kerja', 'dompet', 'cuaca'].includes(t.id) && !this.el.querySelector(':active')) this.draw(); }

  private status(): void {
    const t = this.d.d.atmosphere.hour, hh = String(Math.floor(t)).padStart(2, '0'), mm = String(Math.floor((t % 1) * 60)).padStart(2, '0');
    byId('hp-jam').textContent = `${hh}.${mm}`;
    byId('hp-baterai').style.width = `${Math.round(100 - ((t + 18) % 24) * 3)}%`;
    const big = document.getElementById('hp-jam-besar');
    if (big) big.textContent = `${hh}.${mm}`;
  }
  update(dt: number): void { this.clockAt -= dt; if (this.clockAt < 0) { this.clockAt = 0.6; if (this.shown) this.status(); } }

  /** Jumlah pesan baru di tombol HP dan ikon Pesan. */
  badge(): void {
    const n = Object.values(this.s.hp.belum).reduce((a, b) => a + b, 0);
    byId('b-hp').dataset.baru = n ? String(n) : '';
  }
  /** Pesan masuk dari tokoh. */
  receive(model: string, text: string): void {
    (this.s.hp.chat[model] ??= []).push({ me: false, text });
    this.s.hp.chat[model] = this.s.hp.chat[model].slice(-40);
    const open = this.shown && this.stack[this.stack.length - 1]?.id === `pesan.${model}`;
    if (!open) { this.s.hp.belum[model] = (this.s.hp.belum[model] ?? 0) + 1; this.d.d.hud.toast(`Pesan dari ${this.name(model)}`, 3); this.d.sound.click(); }
    this.badge();
    if (this.shown) this.draw();
  }
  private name(model: string): string { return model === 'emak' ? 'Emak' : PEOPLE.find((p) => p.model === model)?.name ?? model; }
  private contacts(): string[] { const m = this.s.cerita.m; return ['emak', 'euis', 'maman', ...(m > 1 ? ['haji', ...(m > 10 && this.d.cerita.count('akhir') === 3 ? [] : ['iwan'])] : []), ...(m > 3 ? ['ujang'] : []), ...(m > 4 ? ['kuli'] : []), ...(m > 5 ? ['dedi'] : []), ...(m > 6 ? ['jajang', 'wulan'] : []), 'rizki', ...(m > 7 ? ['pardi'] : []), ...(m > 8 ? ['yayan'] : [])]; }
  private face(model: string): HTMLElement { const e = h('span', { className: 'muka' }); e.style.backgroundImage = `url(${url(`foto/${model}.webp`)})`; return e; }

  // --- Beranda
  private home(): Node2[] {
    const icon = ([id, name, tone]: [App, string, string]) => { const b = h('button', { className: 'app', on: () => this.open(id) }, h('i', {}, svg(ICON[id])), h('span', { textContent: name })); (b.firstElementChild as HTMLElement).style.background = tone; if (id === 'pesan') { const n = Object.values(this.s.hp.belum).reduce((a, c) => a + c, 0); if (n) b.append(h('b', { textContent: String(n) })); } return b; };
    const [t, text] = this.d.cerita.headline();
    return [h('div', { className: 'jam-besar' }, h('strong', { id: 'hp-jam-besar' }), h('span', { textContent: `Hari ke-${this.s.hari}, ${this.d.d.atmosphere.rain > 0.3 ? 'hujan' : 'cerah berawan'}` })), h('button', { className: 'kartu-misi', on: () => this.open('misi') }, h('strong', { textContent: t }), h('span', { textContent: text })), h('div', { className: 'petak' }, ...APPS.map(icon)), h('div', { className: 'dok' }, ...DOCK.map(icon))];
  }

  open(id: App): void {
    this.d.sound.click();
    if (id === 'peta') { this.toggle(false); this.d.openMap(); return; }
    if (id === 'kamera') { this.toggle(false); this.d.photo(); return; }
    if (id === 'setelan') { this.push(id, 'Setelan', () => [this.row('Suara, gambar, dan tombol', '', () => { this.toggle(false); this.d.settings(); }), this.row('Simpan dan ke halaman depan', 'Permainan disimpan otomatis tiap beberapa detik', () => this.d.home())]); return; }
    const pages: Record<string, [string, () => Node2[]]> = { pesan: ['Pesan', () => this.chats()], telepon: ['Telepon', () => this.dial()], browser: ['Jelajah', () => this.web('beranda')], galeri: ['Galeri', () => this.gallery()], sosial: ['Garutgram', () => this.feed()], dompet: ['Dompet', () => this.wallet()], kerja: ['Kerja', () => this.jobs()], misi: ['Misi', () => this.missions()], musik: ['Musik', () => this.music()], sehat: ['Sehat', () => this.health()], cuaca: ['Cuaca', () => this.weather()], catatan: ['Catatan', () => this.notes()], main: ['Domba Lompat', () => this.play()], hitung: ['Kalkulator', () => this.calculator()] };
    this.push(id, ...pages[id]);
  }
  private row(title: string, note = '', on?: () => void, lead?: Node, tail?: string): HTMLElement { return h(on ? 'button' : 'div', { className: 'baris', on } as object, lead ?? null, h('span', {}, h('strong', { textContent: title }), note ? h('small', { textContent: note }) : null), tail ? h('em', { textContent: tail }) : null); }
  private head(text: string): HTMLElement { return h('h3', { textContent: text }); }

  // --- Pesan
  private chats(): Node2[] {
    return this.contacts().map((m) => { const c = this.s.hp.chat[m], last = c?.[c.length - 1], n = this.s.hp.belum[m]; return this.row(this.name(m), last ? `${last.me ? 'Kamu: ' : ''}${last.text}` : 'Ketuk untuk mulai mengobrol', () => this.chat(m), this.face(m), n ? String(n) : ''); });
  }
  private chat(m: string): void {
    this.s.hp.belum[m] = 0; this.badge();
    let typing = false;
    this.push(`pesan.${m}`, this.name(m), () => {
      const log = this.s.hp.chat[m] ??= [], list = h('div', { className: 'obrolan' }, h('p', { className: 'info', textContent: persona(m).split('.')[0] }), ...log.map((b) => h('p', { className: b.me ? 'aku' : 'dia', textContent: b.text })), typing ? h('p', { className: 'dia ngetik', textContent: 'mengetik…' }) : null);
      const box = h('input', { placeholder: 'Tulis pesan', maxLength: 200, autocomplete: 'off' }), send = async (text: string) => {
        if (!text.trim() || typing) return;
        const past: Bubble[] = [...log];
        log.push({ me: true, text: text.trim() });
        if (log.length > 40) log.shift();
        typing = true; this.draw();
        const [r] = await Promise.all([reply(this.d.game, m, past, text.trim(), 'chat'), new Promise((q) => setTimeout(q, 900))]);
        typing = false;
        this.receive(m, r);
        (this.view.querySelector('.kirim input') as HTMLElement | null)?.focus();
      };
      const form = h('form', { className: 'kirim' }, box, h('button', { textContent: 'Kirim', on: () => void send(box.value) }));
      form.addEventListener('submit', (e) => { e.preventDefault(); void send(box.value); });
      const quick = h('div', { className: 'cepat' }, ...['Kumaha damang?', 'Aku harus ngapain sekarang?', 'Tahu soal Juragan Iwan?'].map((t) => h('button', { textContent: t, on: () => void send(t) })));
      setTimeout(() => { this.view.scrollTop = 1e6; });
      return [list, h('div', { className: 'bawah' }, quick, form)];
    });
  }

  // --- Telepon
  private dial(): Node2[] { return this.contacts().map((m) => this.row(this.name(m), persona(m).split(',').slice(1, 2).join('').trim() || 'Kontak', () => void this.call(m), this.face(m))); }
  private async call(m: string): Promise<void> {
    const { cerita, sound, game } = this.d, invite = cerita.mission?.title === 'Warung Asep' && cerita.guests.some(([g]) => g === m) && !cerita.flag(`undang.${m}`);
    const keys = invite ? ['m12'] : m === 'emak' ? ['telp'] : m === 'rizki' ? ['hai'] : m === 'iwan' ? [this.s.cerita.m > 10 ? 'telp.tamat' : 'telp'] : ['telepon', `chat.${Math.floor(Math.random() * 10)}`], key = keys.find((k) => sound.speech.has(m, k));
    let state = 'Memanggil…';
    const box = () => [h('div', { className: 'panggilan' }, this.face(m), h('strong', { textContent: this.name(m) }), h('span', { textContent: state }), h('button', { className: 'tutup-telp', textContent: 'Tutup telepon', on: () => { sound.speech.stop(); if (this.stack[this.stack.length - 1]?.id === 'telepon.aktif') { this.stack.pop(); this.draw(); } } }))];
    this.push('telepon.aktif', 'Panggilan', box);
    const alive = () => this.shown && this.stack[this.stack.length - 1]?.id === 'telepon.aktif';
    sound.ring();
    await new Promise((r) => setTimeout(r, 2100));
    if (!alive()) return;
    if (!key) { state = 'Tidak diangkat'; this.draw(); return; }
    state = `"${spokenOf(m, key)}"\n${textOf(m, key)}`; this.draw();
    const s = await sound.speech.say(m, key);
    if (invite) { cerita.set(`undang.${m}`, 1); sound.done(); game.d2.hud.toast(`${this.name(m)} akan datang.`); cerita.refresh(); }
    await new Promise((r) => setTimeout(r, Math.max(s, 2) * 1000 + 700));
    if (!alive()) return;
    if (m === 'emak' && this.s.cerita.m === 11) { const t = await sound.speech.say('asep', 'telp.bapa'); state = textOf('asep', 'telp.bapa'); this.draw(); await new Promise((r) => setTimeout(r, t * 1000 + 600)); }
    if (alive()) { state = 'Panggilan selesai'; this.draw(); }
  }

  // --- Jelajah
  private web(page: string): Node2[] {
    const bar = (value: string) => { const box = h('input', { value, placeholder: 'Cari atau ketik alamat', autocomplete: 'off' }), f = h('form', { className: 'alamat' }, box, h('button', { textContent: 'Cari', on: () => this.find(box.value) })); f.addEventListener('submit', (e) => { e.preventDefault(); this.find(box.value); }); return f; };
    const link = (t: string, n: string, to: string) => this.row(t, n, () => this.push(`browser.${to}`, t, () => this.web(to)));
    const out = (t: string, u: string) => h('a', { href: u, target: '_blank', rel: 'noopener noreferrer', textContent: t, className: 'keluar' });
    if (page === 'berita') return [bar('kabargarut'), ...this.news().map(([t, x]) => h('article', {}, h('h4', { textContent: t }), h('p', { textContent: x })))];
    if (page === 'ensiklopedia') return [bar('ensiklopedia garut'), ...this.d.d.landmarks.shots.map((q) => h('article', {}, h('h4', { textContent: q.name }), h('p', { textContent: q.note }))), h('article', {}, h('h4', { textContent: 'Kuliner' }), ...DISHES.map((q) => h('p', { textContent: `${q.name}: ${q.note}` }))), out('Garut di Wikipedia (situs asli)', 'https://id.wikipedia.org/wiki/Kabupaten_Garut'), out('Ciplaz Garut di Wikipedia (situs asli)', 'https://id.wikipedia.org/wiki/Ciplaz_Garut')];
    if (page === 'pasar') return [bar('pasar.garut'), h('p', { className: 'info', textContent: 'Barang langsung masuk rumah. Ongkir sudah termasuk.' }), this.row('Paket bahan masak 5 porsi', 'Beras, telur, sayur', () => this.buy(39000, () => { this.s.bahan += 5; }), undefined, rupiah(39000)), ...OUTFITS.filter((o) => !this.s.lemari.includes(o.id)).map((o) => this.row(o.name, `${o.note}. Masuk lemari`, () => this.buy(o.price + 8000, () => { this.s.lemari.push(o.id); }), undefined, rupiah(o.price + 8000)))];
    return [bar(''), h('div', { className: 'pintasan' }, link('Kabar Garut', 'Berita hari ini', 'berita'), link('Ensiklopedia Garut', 'Tempat dan kuliner', 'ensiklopedia'), link('Pasar Online', 'Belanja dari rumah', 'pasar')), this.head('Situs asli, terbuka di tab baru'), out('Wikipedia bahasa Indonesia', 'https://id.wikipedia.org'), out('Peta Garut di OpenStreetMap', 'https://www.openstreetmap.org/#map=16/-7.2161/107.9009'), out('Google', 'https://www.google.com')];
  }
  private buy(price: number, run: () => void): void { if (!this.d.game.pay(price)) return; run(); this.d.sound.done(); this.d.d.hud.toast('Pesanan dibayar. Barang sudah sampai di rumah.'); this.d.game.persist(); this.draw(); }
  private find(q: string): void {
    q = q.trim();
    if (!q) return;
    let text = 'Mencari…', sources: { url: string; title: string }[] = [];
    const id = `browser.cari.${q}`, words = q.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
    const local = [...this.d.d.landmarks.shots.map((s) => [s.name, s.note]), ...DISHES.map((s) => [s.name, s.note]), ...this.news()].filter(([a, b]) => words.some((w) => `${a} ${b}`.toLowerCase().includes(w))).slice(0, 4);
    const show = () => { if (this.shown && this.stack[this.stack.length - 1]?.id === id) this.draw(); };
    this.push(id, 'Hasil pencarian', () => {
      const box = h('input', { value: q }), f = h('form', { className: 'alamat' }, box, h('button', { textContent: 'Cari', on: () => this.find(box.value) }));
      f.addEventListener('submit', (e) => { e.preventDefault(); this.find(box.value); });
      return [f, h('p', { className: 'jawab', textContent: text }), ...sources.map((s) => h('a', { href: s.url, target: '_blank', rel: 'noopener noreferrer', textContent: s.title || s.url, className: 'keluar' })), local.length > 0 && this.head('Di kota ini'), ...local.map(([a, b]) => h('article', {}, h('h4', { textContent: a }), h('p', { textContent: b }))), h('a', { href: `https://www.google.com/search?q=${encodeURIComponent(q)}`, target: '_blank', rel: 'noopener noreferrer', textContent: 'Buka di Google (tab baru)', className: 'keluar' })];
    });
    void search(q, (t) => { text = t; show(); }).then((r) => { if (r) { text = r.text; sources = r.sources; } else text = local.length ? 'Pencarian web tidak tersedia di sini. Ini yang ada di dalam kota:' : 'Pencarian web tidak tersedia di sini. Pakai tautan Google di bawah.'; show(); }).catch(() => { text = 'Pencariannya gagal. Coba lagi, atau buka di Google.'; show(); });
  }
  private news(): [string, string][] {
    const m = this.s.cerita.m, end = this.d.cerita.count('akhir'), n: [string, string][] = [];
    if (m > 11) n.push(['Warung Asep resmi buka lagi', 'Ratusan warga memenuhi alun-alun di malam pembukaan. "Dodolnya gratis, hatinya kenyang," kata seorang pengunjung.']);
    if (m > 10) n.push(end === 3 ? ['Pengusaha ruko diperiksa soal surat utang palsu', 'Belasan pedagang melapor setelah kasus warung Pa Énjang terungkap di Babancong.'] : ['Sengketa utang warung selesai damai di Babancong', 'Lima sahabat memberi kesaksian. Kedua pihak bersalaman di depan puluhan warga.']);
    if (m > 9) n.push(['Kucing berjaket gegerkan pamidangan', 'Dua penjaga mengaku melihat kucing setinggi orang yang bilang "punten". Polisi masih menyelidiki, sambil tertawa.']);
    if (m > 8) n.push(['Kejar-kejaran motor di pusat kota', 'Pelaku menyerah setelah dikejar pemuda setempat. Seorang kusir delman diminta menjaga lisannya.']);
    if (m > 6) n.push(['Tukang cukur dadakan bikin heboh', 'Antrean lapak cukur Asgar mengular setelah foto seorang juragan beredar luas.']);
    if (m > 5) n.push(['Pungutan liar di lapak alun-alun berhenti', 'Pedagang mengaku lega. Salah satu pelakunya meminta maaf secara terbuka.']);
    if (m > 4) n.push(['Si Jalu juara ketangkasan domba', 'Domba milik Mang Odang mengalahkan unggulan Si Sultan. Juri memuji adeg-adeg dan keberaniannya.']);
    return [...n, ['Ciplaz ramai di akhir tahun', 'Toko-toko memasang potongan harga sampai lima puluh persen. Mal buka sampai pukul 22.00.'], ['Sore diperkirakan hujan', 'Warga diminta membawa payung. Pagi hari Gunung Guntur terlihat jelas dari alun-alun.'], ['Delman tetap jadi pilihan wisatawan', 'Para kusir mangkal di dekat alun-alun setiap hari.']];
  }

  // --- Galeri dan Garutgram
  addPhoto(canvas: HTMLCanvasElement, title: string): void {
    const c = document.createElement('canvas'), k = 300 / Math.min(canvas.width, canvas.height);
    c.width = c.height = 300;
    c.getContext('2d')!.drawImage(canvas, (300 - canvas.width * k) / 2, (300 - canvas.height * k) / 2, canvas.width * k, canvas.height * k);
    this.photos.unshift({ src: c.toDataURL('image/jpeg', 0.72), title });
    this.photos.length = Math.min(this.photos.length, 24);
  }
  private gallery(): Node2[] { return this.photos.length ? [h('div', { className: 'foto-petak' }, ...this.photos.map((p) => h('button', { title: p.title, on: () => this.push('galeri.satu', p.title || 'Foto', () => [h('img', { src: p.src, alt: p.title || 'Foto', className: 'besar' }), h('button', { className: 'utama', textContent: 'Unggah ke Garutgram', on: () => this.post(p) })]) }, h('img', { src: p.src, alt: p.title || 'Foto' }))))] : [h('p', { className: 'info', textContent: 'Belum ada foto. Buka Kamera, arahkan ke bangunan atau gunung, lalu jepret.' }), h('button', { className: 'utama', textContent: 'Buka Kamera', on: () => this.open('kamera') })]; }
  private post(p: { src: string; title: string }): void {
    const { d } = this.d;
    this.s.hp.post.unshift({ src: p.src, title: p.title || 'Garut hari ini', hari: this.s.hari, like: 12 + Math.floor(Math.random() * 40) });
    this.s.hp.post.length = Math.min(this.s.hp.post.length, 6);
    this.d.sound.done(); d.hud.toast('Foto diunggah ke Garutgram.');
    this.d.game.persist();
    this.stack = []; this.open('sosial');
  }
  private feed(): Node2[] {
    const mine = this.s.hp.post.map((p) => { const age = Math.max(this.s.hari - p.hari, 0), n = Math.round(p.like * (1 + age * 0.8) * (this.s.cerita.m > 6 ? 21 : 1)); return h('article', { className: 'kiriman' }, h('h4', {}, this.face('asep'), 'asep.pulang'), h('img', { src: p.src, alt: p.title }), h('p', { textContent: `${n.toLocaleString('id-ID')} suka` }), h('p', { textContent: p.title.split('.')[0] })); });
    const others: [string, string][] = [['wulan', 'Wilujeng énjing, Garut! Sudah lihat Gunung Guntur pagi ini?'], ['rizki', 'Kopi susu gula aren promo sampai jam lima. Ditunggu di Ciplaz.'], ['euis', 'Dodol haneut baru matang. Yang mau pesan, chat ya.'], ['maman', 'Kudana geus mandi. Hayu naék délman.']];
    return [this.photos.length ? h('button', { className: 'utama', textContent: 'Unggah foto dari Galeri', on: () => this.open('galeri') }) : h('button', { className: 'utama', textContent: 'Ambil foto dulu', on: () => this.open('kamera') }), ...mine, ...others.map(([m, t]) => h('article', { className: 'kiriman' }, h('h4', {}, this.face(m), this.name(m)), h('p', { textContent: t })))];
  }

  // --- Dompet, kerja, misi
  private wallet(): Node2[] {
    const { game } = this.d, u = this.s.usaha;
    return [h('div', { className: 'saldo' }, h('span', { textContent: 'Uangmu' }), h('strong', { textContent: rupiah(this.s.uang) })), this.head('Usaha sendiri'), this.row(u.lv > 1 ? 'Warung Asep' : u.lv ? 'Gerobak Asep' : 'Belum punya usaha', u.lv ? `Setoran terkumpul ${rupiah(Math.floor(u.kas / 500) * 500)}. Ambil langsung di tempatnya` : `Gerobak ${rupiah(PRICE.gerobak)}, dibeli di lahan dekat rumah`), u.lv === 1 && this.row('Naikkan jadi warung', 'Setoran tiga kali lipat', () => { game.life.buyStall(); this.draw(); }, undefined, rupiah(PRICE.warung)), this.head('Riwayat'), ...(game.log.length ? game.log.slice(0, 14).map((q) => this.row(q.why, '', undefined, undefined, `${q.n > 0 ? '+' : '−'}${rupiah(Math.abs(q.n))}`)) : [h('p', { className: 'info', textContent: 'Belum ada transaksi.' })])];
  }
  private jobs(): Node2[] {
    const { game } = this.d, j = game.job, act = (f: () => void) => () => { f(); if (game.job && !this.shown) return; this.draw(); };
    const o = game.ojol, n = this.s.ojol, today = n.tanggal === this.s.hari ? n.hari : 0;
    return [
      h('div', { className: 'saldo' }, h('span', { textContent: `Ojol ${o.level}, ${n.n} pesanan` }), h('strong', { textContent: n.nilai.length ? `Bintang ${o.stars}` : 'Belum dinilai' }), h('span', { textContent: today >= 5 ? 'Bonus hari ini sudah masuk' : `${today} dari 5 pesanan untuk bonus Rp35.000 hari ini` })),
      this.head('Tantangan hari ini'), ...game.harian.list.map((q) => this.row(q.text, q.now >= q.need ? 'Selesai' : `${q.now} dari ${q.need}`, undefined, undefined, rupiah(q.pay))), h('p', { className: 'info', textContent: 'Tuntas ketiganya, dapat bonus Rp50.000.' }), this.head('Pekerjaan'),
      this.row(o.on ? 'Berhenti narik ojol' : 'Mulai narik ojol', 'Antar penumpang, makanan, dan paket. Pesanan muncul di layar', act(() => game.toggleOjek())),
      this.row(j?.kind === 'angkot' ? 'Selesai narik, ambil setoran' : 'Narik angkot', `Trayek 10 Kadungora atau 03 keliling kota. Sudah ${this.s.misi.angkot} rit`, () => { game.startAngkot(); this.toggle(false); }),
      this.row(`Balapan: ${game.aksi.upcoming.c.name}`, `Hadiah juara ${rupiah(game.aksi.upcoming.c.prize)}. Motor dipinjami panitia`, () => { const n = game.aksi.upcoming; game.d2.hud.markers.set('tanda', { x: n.x, z: n.z, color: '#b98cff', label: `Start ${n.c.name}` }); game.reroute(); this.toggle(false); }),
      this.head('Mode seru'), ...MODES.map((m) => this.row(m.name, `${m.note}${game.save.aksi?.rekor?.[m.id] ? `. Rekor ${m.unit(game.save.aksi.rekor[m.id]!)}` : ''}`, () => { if (game.job) game.cancel('Pekerjaan dibatalkan.'); this.toggle(false); game.aksi.play(m.id); })), this.head('Pekerjaan lain'),
      this.row('Kurir kilat', `Empat paket, lawan waktu. Bintang terbaik ${this.s.kurir.best} dari 3`, () => { game.life.startCourier(); this.toggle(false); }),
      !game.cerita.dodol ? null : this.row('Antar dodol Teh Euis', `Temui Teh Euis di lapaknya. Sudah ${this.s.misi.dodol} kali`),
      j ? this.row('Batalkan pekerjaan sekarang', { dodol: 'Mengantar dodol', ojek: 'Pesanan ojol', angkot: 'Narik angkot', kurir: 'Kurir kilat' }[j.kind], act(() => game.cancel('Pekerjaan dibatalkan.'))) : null,
      h('p', { className: 'info', textContent: `Gelar: ${game.life.status()} nama baik. Makin dikenal, ongkos makin tinggi.` }),
    ];
  }
  private missions(): Node2[] {
    const c = this.d.cerita, now = c.s.m;
    const book = now < 2 ? [] : [this.head(`Buku Bapa: kuitansi ${c.receipts}/5`), ...FRIENDS.map((f, i) => h('article', { className: c.flag(`k${i + 1}`) ? 'bukti ada' : 'bukti' }, this.face(f.model), h('div', {}, h('h4', { textContent: `${i + 1}. ${f.name}, ${f.craft.toLowerCase()}` }), h('p', { textContent: c.flag(`k${i + 1}`) ? `${f.clue} Di baliknya tertulis: “${f.back}”` : i === 4 && now > 8 ? 'Direbut Juragan Iwan!' : 'Kuitansinya belum didapat.' })))), this.head('Daftar misi')];
    return [h('p', { className: 'info', textContent: c.over ? 'Cerita sudah tamat. Terima kasih sudah menemani Asep pulang.' : `${actOf(now)}. Misi ${now + 1} dari ${MISSIONS.length}. Kerjakan berurutan; di sela-selanya kamu bebas.` }), ...book, ...MISSIONS.map((m, i) => ({ m, i })).sort((a, b) => Number(b.i === now) - Number(a.i === now) || Number(b.i > now) - Number(a.i > now) || b.i - a.i).map(({ m, i }) => i > now + 1 ? null : h('article', { className: i < now ? 'misi beres' : i === now ? 'misi kini' : 'misi' }, h('h4', { textContent: `${i + 1}. ${i > now ? 'Misi berikutnya' : m.title}` }), i <= now ? h('p', { textContent: m.goal }) : null, i === now ? h('ol', {}, ...m.steps.map((q, k) => h('li', { className: k < c.s.s ? 'beres' : k === c.s.s ? 'kini' : '', textContent: k <= c.s.s ? q.text(c) : 'Menyusul' }))) : null, h('p', { className: 'hadiah', textContent: i < now ? 'Selesai' : c.rewardText(m) })))];
  }

  // --- Musik, cuaca, catatan
  private music(): Node2[] {
    const pick = (s: Song | null) => () => { this.song = s; this.draw(); };
    return [this.row('Ikuti suasana', 'Musik berganti menurut tempat dan waktu', pick(null), undefined, this.song ? '' : 'Diputar'), ...SONGS.map(([s, t, n]) => this.row(t, n, pick(s), undefined, this.song === s ? 'Diputar' : ''))];
  }
  private health(): Node2[] {
    const { game: g, d } = this.d, s = this.s, sakit = s.sakit ?? 0, melek = s.melek ?? 2, hour = d.atmosphere.hour, p = g.at, q = g.apotek.nearest(p.x, p.z), m = Math.round(Math.hypot(q.x - p.x, q.z - p.z) / 10) * 10, punya = OBAT.filter((o) => s.obat?.[o.id]);
    return [h('div', { className: 'saldo' }, h('span', { textContent: 'Keadaan badan' }), h('strong', { textContent: keadaan(sakit) }), h('span', { textContent: `${Math.floor(melek)} jam sejak bangun${(s.vitamin ?? 0) > s.hari * 24 + hour ? ', vitamin masih bekerja' : ''}` })),
      this.head('Kotak obat'), ...(punya.length ? punya.map((o) => { const w = tunggu(s, o.id, hour); return this.row(`${o.name} (${s.obat![o.id]})`, o.id === 'salep' ? 'Oleskan ke Si Jalu di kandang' : w ? `Tunggu ${w} jam lagi` : o.note, o.id === 'salep' ? undefined : () => { if (g.apotek.minum(o.id) === null && g.laku.on) this.toggle(false); else this.draw(); }, undefined, o.id === 'salep' ? '' : 'Minum'); }) : [h('p', { className: 'info', textContent: 'Kosong. Beli di Apotek Cageur.' })]),
      this.head('Apotek terdekat'), this.row('Apotek Cageur', m >= 1000 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${m} m`, () => { g.apotek.tandai(); d.hud.toast('Apotek ditandai di peta.', 3); this.toggle(false); }, undefined, 'Tandai')];
  }
  private weather(): Node2[] {
    const { atmosphere: a } = this.d.d, hour = a.hour, deg = (t: number) => Math.round(21.5 + 5.5 * Math.sin(((t - 8.5) / 24) * 6.283) - a.rain * 2);
    return [h('div', { className: 'saldo' }, h('span', { textContent: 'Garut Kota' }), h('strong', { textContent: `${deg(hour)}°` }), h('span', { textContent: a.rain > 0.3 ? 'Hujan' : hour < 5.5 || hour > 18.2 ? 'Malam cerah' : 'Cerah berawan' })), this.head('Beberapa jam ke depan'), ...[2, 4, 6, 8].map((k) => { const t = Math.floor(hour + k) % 24; return this.row(`${String(t).padStart(2, '0')}.00`, t > 14 && t < 17 && this.s.hari % 4 === 3 ? 'Berpeluang hujan' : t < 6 || t > 18 ? 'Dingin' : 'Cerah berawan', undefined, undefined, `${deg(t)}°`); }), h('p', { className: 'info', textContent: 'Ini cuaca di dalam permainan, bukan ramalan sungguhan.' })];
  }
  private notes(): Node2[] {
    const list = (t: string, items: [string, boolean, string][]) => [this.head(`${t} ${items.filter((q) => q[1]).length}/${items.length}`), ...items.map(([n, ok, note]) => { const r = this.row(ok ? n : t === 'Tempat' ? 'Belum ditemukan' : n, ok || t !== 'Tempat' ? note : ''); if (!ok) r.classList.add('belum'); return r; })];
    return [...list('Jajanan', DISHES.map((q) => [q.name, this.s.jajan.includes(q.id), q.note])), ...list('Kartu pos', this.d.d.landmarks.shots.map((q) => [q.name, this.s.foto.includes(q.id), q.note])), ...list('Tempat', this.d.d.map.places.map((q) => [q.name, this.s.tempat.includes(q.id), 'Sudah dikunjungi'])), this.head(`Domba emas ${this.s.domba.length}/${this.d.game.domba.spots.length}`), h('p', { className: 'info', textContent: 'Tersembunyi dari alun-alun sampai Kadungora. Tanya warga untuk petunjuknya.' }), this.head('Lainnya'), this.row('Warga yang akrab', '', undefined, undefined, String(Object.values(this.s.kenal).filter((q) => q >= 5).length)), this.row('Warga yang dibantu', '', undefined, undefined, String(this.s.bantu)), this.row('Boneka dari mesin capit', '', undefined, undefined, String(this.s.boneka))];
  }

  // --- Kalkulator
  private calculator(): Node2[] {
    const show = h('output', { textContent: this.expression || '0' }), keys = ['C', '(', ')', '÷', '7', '8', '9', '×', '4', '5', '6', '−', '1', '2', '3', '+', '0', ',', '⌫', '='];
    const press = (k: string) => {
      if (k === 'C') this.expression = ''; else if (k === '⌫') this.expression = this.expression.slice(0, -1); else if (k === '=') this.expression = compute(this.expression); else this.expression = /^(Tidak|\s*$)/.test(this.expression) && !/\d/.test(this.expression) ? k : this.expression + k;
      show.textContent = this.expression || '0';
    };
    return [h('div', { className: 'hitung' }, show, h('div', {}, ...keys.map((k) => h('button', { textContent: k, on: () => press(k), className: '÷×−+='.includes(k) ? 'op' : '' }))))];
  }

  // --- Permainan kecil: domba lompat pagar
  private play(): Node2[] {
    const c = h('canvas', { width: 600, height: 760, className: 'main' }), g = c.getContext('2d')!, best = () => this.s.hp.rekor;
    let y = 0, v = 0, run = false, score = 0, speed = 300, last = 0, over = false, leg = 0;
    let gates: number[] = [];
    const jump = () => { if (!run) { run = true; over = false; score = 0; speed = 300; gates = [760, 1160]; y = v = 0; } else if (y <= 0) { v = 900; this.d.sound.click(); } };
    c.addEventListener('pointerdown', jump);
    const loop = (t: number) => {
      const dt = Math.min((t - last) / 1000, 0.04); last = t;
      if (run) {
        v -= 2500 * dt; y = Math.max(y + v * dt, 0); if (y === 0) v = 0;
        speed += dt * 9; score += dt * 10; leg += dt * speed * 0.05;
        gates = gates.map((x) => x - speed * dt).filter((x) => x > -60);
        if (gates.length < 3) gates.push(Math.max(...gates, 500) + 300 + Math.random() * 280);
        if (gates.some((x) => x > 86 && x < 190 && y < 78)) { run = false; over = true; if (score > best()) this.s.hp.rekor = Math.floor(score); this.d.sound.crash(3); }
      }
      g.fillStyle = '#b9d8e6'; g.fillRect(0, 0, 600, 760);
      g.fillStyle = '#7fa1a0'; g.beginPath(); g.moveTo(0, 470); g.lineTo(150, 300); g.lineTo(260, 400); g.lineTo(420, 250); g.lineTo(600, 440); g.lineTo(600, 600); g.lineTo(0, 600); g.fill();
      g.fillStyle = '#5f8a2f'; g.fillRect(0, 560, 600, 200); g.fillStyle = '#4c7325'; for (let i = 0; i < 9; i++) g.fillRect(((i * 90 - score * 28) % 810 + 810) % 810 - 60, 600 + (i % 3) * 46, 34, 7);
      g.fillStyle = '#7a4a26'; for (const x of gates) { g.fillRect(x, 500, 12, 64); g.fillRect(x + 34, 500, 12, 64); g.fillRect(x - 8, 512, 62, 9); g.fillRect(x - 8, 536, 62, 9); }
      const by = 520 - y;
      g.fillStyle = '#2c2621'; for (const [x, p] of [[118, 0], [134, 2], [166, 1], [180, 3]]) g.fillRect(x + (y > 0 ? 0 : Math.sin(leg + p * 1.6) * 7), by + 16, 8, 30);
      g.fillStyle = '#f6f1e4'; g.beginPath(); for (const [x, yy, r] of [[125, 0, 24], [148, -8, 27], [172, 0, 24], [150, 8, 25]]) { g.moveTo(x + r, by + yy); g.arc(x, by + yy, r, 0, 7); } g.fill();
      g.fillStyle = '#2c2621'; g.beginPath(); g.ellipse(203, by - 14, 17, 13, 0.4, 0, 7); g.fill(); g.strokeStyle = '#a58a5c'; g.lineWidth = 7; g.beginPath(); g.arc(194, by - 20, 13, 1.2, 5.4); g.stroke();
      g.fillStyle = '#17241f'; g.font = '700 44px Isi, sans-serif'; g.textAlign = 'left'; g.fillText(String(Math.floor(score)), 28, 62); g.textAlign = 'right'; g.fillText(`Rekor ${best()}`, 572, 62);
      if (!run) { g.textAlign = 'center'; g.font = '600 38px Isi, sans-serif'; g.fillText(over ? 'Nabrak! Ketuk untuk ulang' : 'Ketuk untuk lompat', 300, 190); }
      this.runner = requestAnimationFrame(loop);
    };
    cancelAnimationFrame(this.runner);
    this.runner = requestAnimationFrame((t) => { last = t; loop(t); });
    return [c];
  }
  /** Apakah obrolan dijawab Claude di tempat ini. */
  static smart = smart;
}

/** Hitung + − × ÷ dan kurung tanpa eval. */
export function compute(text: string): string {
  const t = text.replace(/\s/g, '').replace(/,/g, '.');
  let i = 0;
  const value = (): number => { if (t[i] === '(') { i++; const v = sum(); if (t[i++] !== ')') throw 0; return v; } if (t[i] === '−') { i++; return -value(); } const m = /^\d*\.?\d+|^\d+\.?/.exec(t.slice(i)); if (!m) throw 0; i += m[0].length; return Number(m[0]); };
  const product = (): number => { let v = value(); while (t[i] === '×' || t[i] === '÷') { const o = t[i++], r = value(); v = o === '×' ? v * r : v / r; } return v; };
  const sum = (): number => { let v = product(); while (t[i] === '+' || t[i] === '−') { const o = t[i++], r = product(); v = o === '+' ? v + r : v - r; } return v; };
  try { const v = sum(); if (i < t.length || !Number.isFinite(v)) return 'Tidak bisa dihitung'; return String(Math.round(v * 1e8) / 1e8).replace('.', ',').replace('-', '−'); } catch { return 'Tidak bisa dihitung'; }
}
