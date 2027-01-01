import { url } from '../core/assets.ts';
import { byId } from '../ui/hud.ts';
import { FRIENDS, type Cerita } from './cerita.ts';
import { DAERAH, ISI, daerahAt, isiBuku, kunci, PENUH, type Daerah, type DaerahId, type Isi } from './daerah.ts';
import type { Game } from './game.ts';
import { KUBU, sikap } from './jawara.ts';
import { PELAJARAN, tombol } from './silat.ts';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const FOTO = 'garut-3d-buku';

/**
 * Buku Bapa: buku perjalanan bergambar. Peta di kiri terisi seiring daerahnya dikunjungi; di kanan satu halaman per daerah
 * dengan cap, foto, dan kuitansinya. Ini tujuan utama permainan, jadi selalu bisa dibuka dari layar.
 */
export class Buku {
  private readonly g: Game;
  private readonly c: Cerita;
  private readonly route: number[];
  private at: DaerahId = 'alun';
  private then: (() => void) | null = null;
  private photos: Partial<Record<DaerahId, string>> = {};
  /** Dipanggil dari tombol berangkat. */
  onGo: ((d: Daerah) => void) | null = null;
  onToggle: ((on: boolean) => void) | null = null;
  constructor(g: Game, c: Cerita, route: number[]) {
    this.g = g; this.c = c; this.route = route;
    try { this.photos = JSON.parse(localStorage.getItem(FOTO) ?? '{}') as Buku['photos']; } catch { /* mulai kosong */ }
    byId('b-buku').addEventListener('click', () => this.toggle());
    byId('buku-tutup').addEventListener('click', () => this.toggle(false));
    byId('buku-jurus').addEventListener('click', () => { this.tab = this.tab === 'jurus' ? 'daerah' : 'jurus'; this.draw(); this.g.d2.sound.click(); });
    byId('buku').addEventListener('click', (e) => { if (e.target === byId('buku')) this.toggle(false); });
  }
  get shown(): boolean { return !byId('buku').hidden; }
  /** Buku baru diterima dari Pa Haji di misi kedua. */
  get owned(): boolean { return this.c.s.m >= 2 || this.c.over; }
  has(isi: Isi, id: DaerahId): boolean { return this.c.flag(kunci(isi, id)); }
  get filled(): number { return isiBuku(this.c.s.f); }

  toggle(on = !this.shown): void {
    if (on && !this.owned) { this.g.d2.hud.toast('Bukunya belum kamu punya. Ikuti dulu ceritanya sampai bertemu Pa Haji.', 4); return; }
    if (on === this.shown) return;
    byId('buku').hidden = !on; byId('b-buku').setAttribute('aria-expanded', String(on));
    if (on) { const p = this.g.at; this.at = daerahAt(p.x, p.z).id; this.draw(); byId('buku-tutup').focus({ preventScroll: true }); this.g.d2.sound.click(); }
    this.onToggle?.(on);
    if (!on) { const t = this.then; this.then = null; t?.(); }
  }

  /** Catat satu isi; hadiah kalau satu daerah atau seluruh buku penuh. */
  mark(isi: Isi, id: DaerahId): boolean {
    if (this.has(isi, id)) return false;
    this.c.set(kunci(isi, id), 1);
    const d = DAERAH.find((q) => q.id === id)!, { hud, sound } = this.g.d2, n = this.filled;
    if (isi === 'cap') this.g.jawara.ajar(id); else if (isi !== 'jagoan') this.g.jawara.naik(id, isi === 'jalan' ? 20 : 10);
    if (isi === 'foto' || isi === 'jalan') hud.toast(`Buku Bapa: ${ISI.find((q) => q.id === isi)!.name.toLowerCase()} ${d.name} terisi (${n}/${PENUH})`, 4);
    if (ISI.every((q) => this.has(q.id, id))) { this.g.earn(75000, `halaman ${d.name} penuh`); this.g.life.rep(15); }
    if (n === PENUH) { hud.reward('Buku Bapa penuh!', ['Seluruh Garut sudah kamu kelilingi', '+Rp500.000']); this.g.earn(500000, 'Buku Bapa penuh'); sound.music.sting('sukses'); }
    this.g.persist();
    return true;
  }
  /** Tempel foto di halaman daerah ini. */
  snap(canvas: HTMLCanvasElement, x: number, z: number): void {
    if (!this.owned || x > 6000) return;
    const d = daerahAt(x, z), c = document.createElement('canvas'), k = Math.max(300 / canvas.width, 200 / canvas.height);
    c.width = 300; c.height = 200; c.getContext('2d')!.drawImage(canvas, (300 - canvas.width * k) / 2, (200 - canvas.height * k) / 2, canvas.width * k, canvas.height * k);
    this.photos[d.id] = c.toDataURL('image/jpeg', 0.66);
    try { localStorage.setItem(FOTO, JSON.stringify(this.photos)); } catch { /* penuh: fotonya tetap ada sampai halaman ditutup */ }
    this.mark('foto', d.id);
  }
  /** Buka buku untuk menerima cap daerah ini, lalu `then`. */
  stamp(id: DaerahId, then: () => void): void {
    this.mark('cap', id);
    this.tab = 'daerah'; this.toggle(true); this.at = id; this.draw(id); this.then = then;
    setTimeout(() => { if (this.shown) { this.g.d2.sound.drop(); byId('buku-lembar').classList.add('getar'); setTimeout(() => byId('buku-lembar').classList.remove('getar'), 260); } }, 650);
  }

  private tab: 'daerah' | 'jurus' = 'daerah';
  /** Halaman jurus: semua gerakan dan cara memakainya, yang belum dikuasai masih samar. */
  private moves(): Node[] {
    const s = this.g.silat, j = this.g.jawara, touch = this.g.d2.input.touch;
    const row = (on: boolean, name: string, how: string, what: string) => el('li', { className: on ? 'ada' : '' }, el('strong', { textContent: name }), el('span', { textContent: on ? `${how ? `${how}. ` : ''}${what}` : 'Belum dikuasai' }));
    return [
      el('header', {}, el('h3', { textContent: 'Jurus' }), el('span', { textContent: `Penca ${s.level}/5` })),
      el('p', { textContent: s.next ? `Emak siap mengajarkan ${s.next.name} di alun-alun, pagi sampai sore.` : s.level < 5 ? 'Jurus berikutnya terbuka setelah satu cap daerah lagi.' : 'Semua jurus Emak sudah dikuasai.' }),
      el('ul', { className: 'jurus' }, ...PELAJARAN.map((p, i) => row(i < s.level, p.name, tombol(p.keys, touch), p.what))),
      el('h4', { textContent: 'Ilmu daerah' }),
      el('ul', { className: 'jurus' }, ...KUBU.map((k) => row(j.bisa(k.id), k.ilmu, '', touch ? k.guna.replace('Tekan G', 'Tekan Seruduk').replace('Spasi', 'Tombol Lompat') : k.guna))),
    ];
  }
  private draw(fresh: DaerahId | null = null): void {
    byId('buku-jurus').textContent = this.tab === 'jurus' ? 'Daerah' : 'Jurus';
    const d = DAERAH.find((q) => q.id === this.at)!, f = FRIENDS[d.friend], here = this.g.at;
    byId('buku-jumlah').textContent = `${this.filled}/${PENUH}`;
    byId('buku-peta').replaceChildren(this.map());
    if (this.tab === 'jurus') { byId('buku-halaman').replaceChildren(...this.moves()); return; }
    const k = this.g.jawara.kubu(d.id), n = this.g.jawara.hormat(d.id);
    const got = this.c.flag(`k${d.friend + 1}`), photo = this.photos[d.id];
    byId('buku-halaman').replaceChildren(
      el('header', {}, el('h3', { textContent: d.name }), el('span', { textContent: d.khas })),
      photo ? el('figure', {}, el('img', { src: photo, alt: `Fotomu di ${d.name}` })) : el('figure', { className: 'kosong' }, el('span', { textContent: 'Tempat foto' })),
      ...(this.has('cap', d.id) ? [Object.assign(el('div', { className: `cap${fresh === d.id ? ' baru' : ''}` }, el('b', { textContent: d.name }), el('i', { textContent: d.khas })), { style: `--c:${d.tone}` })] : []),
      el('p', { textContent: d.note }),
      el('div', { className: 'hormat' }, el('span', { textContent: `${k.kubu}: ${sikap(n)}` }), el('i', {}, Object.assign(el('b'), { style: `width:${n}%;background:${d.tone}` }))),
      el('ul', {}, ...ISI.map((q) => el('li', { className: this.has(q.id, d.id) ? 'ada' : '' }, el('strong', { textContent: q.name }), el('span', { textContent: this.has(q.id, d.id) ? 'Sudah' : q.how })))),
      el('blockquote', {}, el('img', { src: url(`foto/${f.model}.webp`), alt: '' }), el('div', {}, el('strong', { textContent: `${f.name}, ${f.craft}` }), el('span', { textContent: got ? `“${f.back}” ${f.clue}` : this.has('cap', d.id) ? 'Kuitansinya direbut Juragan Iwan!' : 'Kuitansinya belum didapat.' }))),
      ...(daerahAt(here.x, here.z).id === d.id ? [el('small', { textContent: 'Kamu sedang di sini.' })] : [Object.assign(el('button', { type: 'button', className: 'berangkat', textContent: `Berangkat ke ${d.name}` }), { onclick: () => { this.toggle(false); this.onGo?.(d); } })]),
    );
  }

  /** Peta Garut dari rute aslinya; daerah yang belum didatangi masih pucat. */
  private map(): SVGSVGElement {
    const NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg'), add = (tag: string, a: Record<string, string | number>, text = '') => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(a)) e.setAttribute(k, String(v)); if (text) e.textContent = text; svg.append(e); return e; };
    // Utara di atas. Jaraknya dimampatkan di ruas panjang Tarogong-Leles supaya semua nama terbaca.
    const Z = [-15000, -14455, -11926, -2899, 13, 1200], Y = [6, 44, 122, 268, 356, 392], sy = (z: number) => { let i = 1; while (i < Z.length - 1 && z > Z[i]) i++; return Y[i - 1] + ((z - Z[i - 1]) / (Z[i] - Z[i - 1])) * (Y[i] - Y[i - 1]); }, sx = (x: number) => 128 + x * 0.05;
    svg.setAttribute('viewBox', '0 0 260 400'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'Peta perjalanan di Garut');
    for (const [x, y, s] of [[52, 176, 1], [206, 214, 1.25], [214, 84, 0.85], [46, 92, 0.8]] as const) add('path', { d: `M${x - 22 * s} ${y + 12 * s}l${22 * s} ${-26 * s}l${9 * s} ${11 * s}l${5 * s} ${-5 * s}l${14 * s} ${20 * s}`, fill: 'none', stroke: '#8a7a5c', 'stroke-width': 1.6, 'stroke-linejoin': 'round', opacity: 0.55 });
    let line = ''; for (let i = 0; i < this.route.length; i += 6) line += `${line ? 'L' : 'M'}${sx(this.route[i]).toFixed(1)} ${sy(this.route[i + 1]).toFixed(1)}`;
    const s = DAERAH.find((q) => q.id === 'sukaregang')!, a = DAERAH[0];
    for (const p of [line, `M${sx(a.x)} ${sy(a.z)}L${sx(s.x)} ${sy(s.z)}`]) { add('path', { d: p, fill: 'none', stroke: '#6b5636', 'stroke-width': 5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }); add('path', { d: p, fill: 'none', stroke: '#f4e9cf', 'stroke-width': 1.3, 'stroke-dasharray': '5 5' }); }
    for (const d of DAERAH) {
      const x = sx(d.x), y = sy(d.z), n = ISI.filter((q) => this.has(q.id, d.id)).length, on = n > 0, below = d.id === 'sukaregang', left = d.id === 'alun' ? -1 : 1;
      const pin = add('g', { class: `titik${this.at === d.id ? ' kini' : ''}`, tabindex: 0, role: 'button', 'aria-label': `${d.name}, ${n} dari ${ISI.length}` }), put = (tag: string, at: Record<string, string | number>, text = '') => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v)); if (text) e.textContent = text; pin.append(e); };
      put('circle', { cx: x, cy: y, r: 24, fill: 'transparent' }); put('circle', { cx: x, cy: y, r: 12, fill: on ? d.tone : '#efe3c6', stroke: '#4b3a20', 'stroke-width': 1.8 });
      put('text', { x, y: y + 4.4, 'text-anchor': 'middle', 'font-size': 12.5, 'font-weight': 700, fill: on ? '#fff' : '#7a6844' }, `${n}`);
      put('text', { x: below ? x : x + left * 18, y: below ? y + 28 : y + 5, 'text-anchor': below ? 'middle' : left > 0 ? 'start' : 'end', 'font-size': 15, 'font-weight': 700, fill: on ? '#2b2012' : '#8d7c5b', class: 'nama' }, d.name);
      const go = () => { this.at = d.id; this.tab = 'daerah'; this.draw(); this.g.d2.sound.click(); }; pin.addEventListener('click', go); pin.addEventListener('keydown', (e) => { if ((e as KeyboardEvent).key === 'Enter') { e.stopPropagation(); go(); } });
    }
    const p = this.g.at; add('path', { d: `M${sx(p.x)} ${sy(p.z) - 15}l-5 -10h10z`, fill: '#1f6fd6', stroke: '#fff', 'stroke-width': 1.2 });
    return svg;
  }
}
