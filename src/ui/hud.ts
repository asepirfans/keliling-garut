import { sekilas, sekitar } from '../../shared/petak.ts';
import { Vector3, type Object3D, type PerspectiveCamera, type WebGPURenderer } from 'three/webgpu';
import type { Building, MapData, Peak, TerrainMeta } from '../../shared/map-types.ts';
import { meters, type Advice, type Kind, type Turn } from '../city/arah.ts';
import { roadIndex, away, type RoadIndex } from '../city/index.ts';
import { ROUTE } from '../world/guide.ts';
import type { ChunkManager } from '../world/chunks.ts';
import { titleOf } from '../game/rank.ts';
import { rupiah, type Save } from '../game/state.ts';

export const byId = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;
export interface Marker { x: number; z: number; color: string; label: string; area?: number }
export interface Choice { text: string; run: () => void }

const el = (e: HTMLElement, on: boolean, x: number, y: number, a: number): void => { e.style.visibility = on ? 'visible' : 'hidden'; e.style.opacity = a.toFixed(2); e.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`; };

const ICONS: Record<Kind, string> = {
  lurus: 'M12 21V4M6 10l6-6 6 6', kiri: 'M17 21v-8a4 4 0 0 0-4-4H4M9 4 4 9l5 5', kanan: 'M7 21v-8a4 4 0 0 1 4-4h9M15 4l5 5-5 5', 'serong-kiri': 'M15 21v-7L6 5M6 12V5h7', 'serong-kanan': 'M9 21v-7l9-9M18 12V5h-7',
  balik: 'M18 21V9a5 5 0 0 0-10 0v8M3 12l5 5 5-5', bundaran: 'M12 22v-5M12 17a5 5 0 1 1 5-5M17 12h5M19 8.5l3.5 3.5-3.5 3.5', sampai: 'M6 21V4M6 4h12l-3 4 3 4H6',
};

export class Hud {
  readonly debug = byId('debug');
  readonly labels = byId('labels');
  readonly markers = new Map<string, Marker>();
  /** Saat balapan atau mode seru hanya penanda ini yang tampil; null = semua. */
  only: RegExp | null = null;
  route: { x: number; z: number }[] = [];
  /** Rute digambar di peta mini; peta besar selalu menampilkannya. */
  showRoute = true;
  street = '';
  private readonly peaks: { at: Vector3; el: HTMLElement }[];
  readonly index: RoadIndex;
  /** Bangunan di sekitar titik, untuk peta mini di luar kota. */
  houses: (x: number, z: number) => Building[] = () => [];
  private readonly map: MapData;
  private readonly city: HTMLCanvasElement;
  private readonly mini = byId<HTMLCanvasElement>('peta');
  private readonly world = byId('penanda');
  private readonly tags = new Map<string, HTMLElement>();
  private readonly v = new Vector3();
  private toastTimer = 0;
  private misiKini = '';
  private subTimer = 0;
  private cardTimer = 0;
  private dialogDone: (() => void) | null = null;

  constructor(meta: TerrainMeta, map: MapData, height: (x: number, z: number) => number) {
    this.map = map;
    this.index = roadIndex(map);
    this.peaks = meta.peaks.map((p: Peak) => {
      const el = document.createElement('span');
      el.textContent = `${p.name}, ${(p.distance / 1000).toFixed(1).replace('.', ',')} km`;
      this.labels.append(el);
      return { at: new Vector3(p.x, height(p.x, p.z), p.z), el };
    });
    const link = document.createElement('a');
    link.href = 'https://www.openstreetmap.org/copyright';
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = map.attribution;
    const rinci = document.createElement('span'); rinci.textContent = `. Terrain: ${meta.source}. Aset 3D: chalidade (github.com/chalidade/character-3d). Perabot: Mint (CC0).`; const pendek = document.createElement('em'); pendek.textContent = ' · 3D: chalidade';
    byId('credit').append(link, rinci, pendek);
    byId('misi').addEventListener('click', () => this.lipat(byId('misi').classList.contains('ringkas') ? 9 : 0));
    this.city = this.draw();
  }

  /** Peta kota digambar sekali; peta mini tinggal memutarnya. 1 piksel = 0,5 m. */
  private draw(): HTMLCanvasElement {
    const c = document.createElement('canvas'), g = c.getContext('2d')!, k = matchMedia('(pointer: coarse)').matches ? 1.25 : 2, h = 512;
    c.width = c.height = h * 2 * k;
    g.scale(k, k);
    g.translate(h, h);
    g.fillStyle = '#2f3a36';
    g.fillRect(-h, -h, h * 2, h * 2);
    g.fillStyle = '#59655e';
    for (const c of sekitar(this.map, 540)) for (const b of sekilas(c)) {
      if (Math.abs(b.ring[0]) > 540 || Math.abs(b.ring[1]) > 540) continue;
      g.beginPath();
      for (let i = 0; i < b.ring.length; i += 2) g.lineTo(b.ring[i], b.ring[i + 1]);
      g.fill();
    }
    g.lineCap = g.lineJoin = 'round';
    for (const r of this.map.roads.filter((q) => !q.out).sort((a, b) => a.width - b.width)) {
      g.beginPath();
      for (let i = 0; i < r.pts.length; i += 2) g.lineTo(r.pts[i], r.pts[i + 1]);
      g.strokeStyle = r.foot ? '#8b8f86' : r.width > 6 ? '#e4dcc2' : '#b9b8aa';
      g.lineWidth = Math.max(r.width, 2.5);
      g.stroke();
    }
    return c;
  }

  update(p: { x: number; z: number }, camYaw: number, facing: number, s: Save, hour: number, speed: number | null, rain: number): void {
    const hh = Math.floor(hour), mm = Math.floor((hour % 1) * 60);
    byId('jam').textContent = `Hari ${s.hari}, ${String(hh).padStart(2, '0')}.${String(mm).padStart(2, '0')}${rain > 0.3 ? ', hujan' : ''}`;
    byId('uang').textContent = rupiah(s.uang);
    byId('gelar').textContent = titleOf(s.rep);
    // Satu bar saja: yang paling kurang paling berpengaruh. Penyebabnya muncul sebagai tulisan kecil kalau sudah rendah.
    { const all = [s.lapar, s.haus, s.energi, s.segar], v = Math.min(...all) * 0.6 + (all.reduce((a, b) => a + b, 0) / 4) * 0.4, e = byId('b-tenaga-isi'); e.style.width = `${Math.round(v * 100)}%`; e.classList.toggle('kurang', v < 0.28); }
    byId('laju').hidden = speed === null;
    if (speed !== null) byId('laju').textContent = `${Math.round(Math.abs(speed) * 3.6)} km/jam`;
    const name = this.streetAt(p.x, p.z);
    this.street = name;
    byId('jalan').textContent = name;
    this.minimap(p, camYaw, facing, speed);
  }

  /** Nama jalan terdekat, kosong kalau tidak ada dalam 9 m. */
  streetAt(x: number, z: number): string {
    let best = 9, name = '';
    for (const { road, i } of this.index.at(x, z)) if (road.name) { const d = away(road, i, x, z) - road.width / 2; if (d < best) { best = d; name = road.name; } }
    return name;
  }

  /** Peta mini di luar kota digambar langsung dari data sekitar. */
  private countryside(g: CanvasRenderingContext2D, p: { x: number; z: number }, reach: number): void {
    const out = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) > 505;
    g.fillStyle = '#59655e';
    g.beginPath();
    for (const b of this.houses(p.x, p.z)) if (out(b.ring[0], b.ring[1])) { for (let i = 0; i < b.ring.length; i += 2) if (i) g.lineTo(b.ring[i] - p.x, b.ring[i + 1] - p.z); else g.moveTo(b.ring[0] - p.x, b.ring[1] - p.z); g.closePath(); }
    g.fill();
    g.lineCap = 'round';
    const seen = new Set<string>();
    for (const { road: r, i } of this.index.near(p.x, p.z, reach + 20)) { const k = `${r.id}${i}`; if (seen.has(k) || !out(r.pts[i], r.pts[i + 1])) continue; seen.add(k); g.beginPath(); g.moveTo(r.pts[i - 2] - p.x, r.pts[i - 1] - p.z); g.lineTo(r.pts[i] - p.x, r.pts[i + 1] - p.z); g.strokeStyle = r.width > 8 ? '#e4dcc2' : '#b9b8aa'; g.lineWidth = Math.max(r.width, 2.5); g.stroke(); }
  }

  private zoom = 1.15;
  private minimap(p: { x: number; z: number }, yaw: number, facing: number, speed: number | null): void {
    // Makin kencang makin luas yang terlihat, supaya belokan berikutnya kelihatan duluan.
    this.zoom += ((speed === null ? 1.15 : Math.max(0.82 - Math.abs(speed) * 0.02, 0.52)) - this.zoom) * 0.12;
    const c = this.mini, g = c.getContext('2d')!, w = c.width, z = this.zoom, reach = w / 2 / z;
    g.save();
    g.clearRect(0, 0, w, w);
    g.beginPath();
    g.arc(w / 2, w / 2, w / 2, 0, 7);
    g.clip();
    g.translate(w / 2, w / 2);
    g.rotate(yaw + Math.PI);
    g.scale(z, z);
    g.fillStyle = '#2f3a36';
    g.fillRect(-w, -w, w * 2, w * 2);
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) < 512 + reach) g.drawImage(this.city, -p.x - 512, -p.z - 512, 1024, 1024);
    if (Math.max(Math.abs(p.x), Math.abs(p.z)) > 505 - reach) this.countryside(g, p, reach);
    if (this.showRoute && this.route.length) {
      g.beginPath();
      this.route.forEach((r, i) => { if (i) g.lineTo(r.x - p.x, r.z - p.z); else g.moveTo(r.x - p.x, r.z - p.z); });
      g.lineJoin = g.lineCap = 'round';
      g.strokeStyle = '#06213f'; g.lineWidth = 11 / z; g.stroke();
      g.strokeStyle = ROUTE; g.lineWidth = 7.5 / z; g.stroke();
      if (this.turn) { g.beginPath(); g.arc(this.turn.x - p.x, this.turn.z - p.z, 5 / z, 0, 7); g.fillStyle = '#fff'; g.fill(); g.strokeStyle = '#06213f'; g.lineWidth = 2 / z; g.stroke(); }
    }
    for (const [id, m] of this.markers) {
      let x = m.x - p.x, y = m.z - p.z;
      const l = Math.hypot(x, y), max = reach - (id === this.aim ? 13 : 8) / z;
      if (m.area && l < max) { g.beginPath(); g.arc(x, y, m.area, 0, 7); g.fillStyle = `${m.color}55`; g.fill(); }
      if (l > max) { x *= max / l; y *= max / l; }
      g.beginPath();
      const main = id === this.aim;
      g.arc(x, y, (main ? 9.5 : 6.3) / z, 0, 7);
      g.fillStyle = m.color;
      g.fill();
      g.lineWidth = (main ? 3 : 1.7) / z;
      g.strokeStyle = main ? '#fff' : '#12181a';
      g.stroke();
    }
    g.rotate(-facing + Math.PI);
    g.scale(1.2 / z, 1.2 / z);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(5.5, 6);
    g.lineTo(0, 3);
    g.lineTo(-5.5, 6);
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
    g.stroke();
    g.restore();
    const a = yaw + Math.PI, r = w / 2 - 11;
    g.fillStyle = '#fff';
    g.font = '600 15px system-ui';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('U', w / 2 + Math.sin(a) * r, w / 2 - Math.cos(a) * r);
  }

  private turn: Turn | null = null;
  private aim = '';
  private readonly touch = matchMedia('(pointer: coarse)').matches;
  private left: number | null = null;
  /** Kotak petunjuk jalan; `key` = penanda yang dituju, `left` = sisa jarak lewat jalan. */
  guide(a: Advice | null, key: string, left: number | null, turn: Turn | null): void {
    this.turn = turn; this.aim = key; this.left = left;
    const box = byId('arah');
    box.hidden = !a;
    if (!a) return;
    const put = (id: string, t: string) => { const e = byId(id); if (e.textContent !== t) e.textContent = t; };
    if (box.dataset.jenis !== a.kind) { box.dataset.jenis = a.kind; byId('arah-ikon').querySelector('path')!.setAttribute('d', ICONS[a.kind]); }
    put('arah-jarak', a.kind === 'balik' && !a.gap ? 'Sekarang' : a.gap < 12 && a.kind !== 'lurus' ? 'Di sini' : meters(a.gap));
    put('arah-teks', a.text); put('arah-lalu', a.then);
    put('arah-sisa', a.kind === 'sampai' || a.kind === 'lurus' ? '' : `Sisa ${meters(a.left)}`);
    box.classList.toggle('dekat', a.gap < 45 && a.kind !== 'lurus');
  }

  /** Penanda melayang di dunia dan label gunung; dipanggil tiap frame. */
  project(camera: PerspectiveCamera, player: Vector3, height: (x: number, z: number) => number, dt = 0): void {
    this.float(camera, dt);
    const set = (el: HTMLElement, at: Vector3): void => {
      this.v.copy(at).applyMatrix4(camera.matrixWorldInverse);
      const ok = this.v.z < 0;
      this.v.applyMatrix4(camera.projectionMatrix);
      const x = ((this.v.x + 1) / 2) * innerWidth, y = ((1 - this.v.y) / 2) * innerHeight;
      el.style.visibility = ok && x > -60 && x < innerWidth + 60 && y > 0 && y < innerHeight ? 'visible' : 'hidden';
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    };
    if (!this.labels.hidden) for (const { at, el } of this.peaks) set(el, at);
    for (const [id, el] of this.tags) if (!this.markers.has(id) || (this.only && !this.only.test(id))) { el.remove(); this.tags.delete(id); }
    const at = new Vector3();
    const taruh: [number, number][] = [];
    for (const [id, m] of [...this.markers].sort(([a], [b]) => Number(b === this.aim) - Number(a === this.aim))) {
      if (this.only && !this.only.test(id)) continue;
      if (m.area) continue;
      let el = this.tags.get(id);
      if (!el) { el = document.createElement('span'); el.style.setProperty('--c', m.color); this.world.append(el); this.tags.set(id, el); }
      const main = id === this.aim, d = main && this.left !== null ? this.left : Math.hypot(m.x - player.x, m.z - player.z), text = `${m.label}  ${d > 1500 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(d)} m`}`;
      if (el.textContent !== text) el.textContent = text;
      set(el, at.set(m.x, height(m.x, m.z) + 2.3, m.z));
      if (this.touch && innerWidth > innerHeight) { // HP mendatar: jangan menimpa kolom kiri dan deret tombol atas
        const x = ((this.v.x + 1) / 2) * innerWidth, y = ((1 - this.v.y) / 2) * innerHeight;
        if (x < 260 && y < 206) { if (main) el.style.transform = `translate(${Math.max(x, 70).toFixed(0)}px, 232px) translate(-50%, -100%)`; else el.style.visibility = 'hidden'; }
        else if (y < 74 || (y < 168 && x > innerWidth - 205)) el.style.transform = `translate(${Math.min(x, innerWidth - 205).toFixed(0)}px, ${Math.max(y, 92).toFixed(0)}px) translate(-50%, -100%)`;
      }
      { // Label yang bertumpuk tidak terbaca: yang bukan tujuan mengalah.
        const q = /translate\((-?[\d.]+)px, (-?[\d.]+)px/.exec(el.style.transform), x = Number(q?.[1]), y = Number(q?.[2]);
        if (!main && taruh.some(([a, b]) => Math.abs(a - x) < 120 && Math.abs(b - y) < 26)) el.style.visibility = 'hidden'; else if (el.style.visibility !== 'hidden') taruh.push([x, y]);
      }
      if (main) { // tujuan utama di luar layar: tempel di tepi dengan panah
        const x = ((this.v.x + 1) / 2) * innerWidth, behind = at.applyMatrix4(camera.matrixWorldInverse).z >= 0, right = behind ? at.x > 0 : x > innerWidth / 2, out = behind || x < 70 || x > innerWidth - 70;
        el.dataset.sisi = out ? (right ? 'kanan' : 'kiri') : '';
        if (out) { el.style.visibility = 'visible'; el.style.transform = `translate(${right ? innerWidth - 12 : !this.touch ? 296 : 12}px, ${innerHeight * (!this.touch ? 0.47 : innerWidth > innerHeight ? (right ? 0.4 : 0.66) : right ? 0.585 : 0.73)}px) translate(${right ? -100 : 0}%, -50%)`; }
      } else if (el.dataset.sisi) el.dataset.sisi = '';
    }
  }

  private readonly bubbles: { bone: Object3D; el: HTMLElement; left: number }[] = [];
  /** Balon ucapan di atas kepala orang; `arti` = terjemahannya. */
  bubble(bone: Object3D, text: string, seconds: number, arti = ''): void {
    if (!text) return;
    const old = this.bubbles.findIndex((b) => b.bone === bone);
    if (old >= 0) this.bubbles.splice(old, 1)[0].el.remove();
    if (this.bubbles.length > 3) this.bubbles.shift()!.el.remove();
    const el = document.createElement('p');
    el.append(text, ...(arti && arti !== text ? [Object.assign(document.createElement('small'), { textContent: arti })] : []));
    byId('balon').append(el);
    this.bubbles.push({ bone, el, left: seconds });
  }
  /** Hapus semua balon, mis. saat masuk ruangan. */
  hush(): void { for (const b of this.bubbles.splice(0)) b.el.remove(); }
  private float(camera: PerspectiveCamera, dt: number): void {
    for (const b of [...this.bubbles]) {
      b.left -= dt;
      this.v.setFromMatrixPosition(b.bone.matrixWorld);
      const far = this.v.distanceTo(camera.position);
      if (b.left <= 0 || far > 22) { b.el.remove(); this.bubbles.splice(this.bubbles.indexOf(b), 1); continue; }
      this.v.y += 0.34;
      this.v.applyMatrix4(camera.matrixWorldInverse);
      const ok = this.v.z < 0;
      this.v.applyMatrix4(camera.projectionMatrix);
      const w = b.el.offsetWidth / 2 + 8, x = Math.min(Math.max(((this.v.x + 1) / 2) * innerWidth, w), innerWidth - w), y = Math.max(((1 - this.v.y) / 2) * innerHeight, b.el.offsetHeight + 8);
      el(b.el, ok && !this.talking && Math.abs(this.v.x) < 1.25, x, y, Math.min(b.left / 0.3, 1));
    }
  }
  /** Kilat kamera. */
  flash(): void { const el = byId('kilat'); el.classList.remove('nyala'); void el.offsetWidth; el.classList.add('nyala'); }

  prompt(text: string): void {
    const el = byId('petunjuk');
    if (el.textContent === text) return;
    el.textContent = text;
    el.hidden = !text;
    const b = byId('b-aksi'); b.hidden = !text; b.querySelector('span')!.textContent = text || 'Aksi'; b.classList.toggle('kembar', text === 'Turun');
  }

  /** Panel misi. `steps` = jumlah langkah (0 = tanpa titik kemajuan), `now` = langkah sekarang. */
  mission(title: string, detail = '', steps = 0, now = 0, reward = '', papers: { have: boolean[]; lost: boolean; left: string } | null = null): void {
    const box = byId('misi-kuitansi'); box.hidden = !papers;
    if (papers) box.replaceChildren(...papers.have.map((q) => Object.assign(document.createElement('i'), { className: papers.lost ? 'hilang' : q ? 'ada' : '' })), Object.assign(document.createElement('span'), { textContent: papers.lost ? 'Kuitansi direbut!' : `Kuitansi Bapa ${papers.have.filter(Boolean).length}/5` }), ...(papers.left ? [Object.assign(document.createElement('b'), { textContent: `Digusur ${papers.left}` })] : []));
    byId('misi').hidden = !title;
    if (this.touch && `${title}|${detail}` !== this.misiKini) { this.misiKini = `${title}|${detail}`; this.lipat(6); }
    byId('misi-langkah').replaceChildren(...Array.from({ length: steps > 1 ? steps : 0 }, (_, i) => Object.assign(document.createElement('i'), { className: i < now ? 'beres' : i === now ? 'kini' : '' })));
    byId('misi-hadiah').textContent = reward;
    byId('misi-judul').textContent = title;
    byId('misi-isi').textContent = detail;
  }

  private lipatan = 0;
  /** Di HP kartu misi menyusut jadi satu baris setelah terbaca; ketuk untuk membukanya lagi. */
  private lipat(detik: number): void {
    const el = byId('misi'); clearTimeout(this.lipatan); el.classList.toggle('ringkas', detik <= 0);
    if (detik > 0) this.lipatan = window.setTimeout(() => el.classList.add('ringkas'), detik * 1000);
  }

  /** Hitung mundur besar di atas layar; null = sembunyikan. */
  timer(left: number | null, part = 1): void {
    const el = byId('waktu');
    el.hidden = left === null;
    if (left === null) return;
    const s = Math.max(Math.ceil(left), 0);
    el.textContent = `${Math.floor(s / 60)}.${String(s % 60).padStart(2, '0')}`;
    el.classList.toggle('genting', part < 0.18);
  }

  toast(text: string, seconds = 3.5): void {
    const el = byId('kabar');
    el.textContent = text;
    el.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { el.hidden = true; }, seconds * 1000);
  }

  /** Kartu judul bab di tengah layar. */
  chapter(no: string, title: string, tip: string): void {
    byId('babak-no').textContent = no; byId('babak-judul').textContent = title; byId('babak-tip').textContent = tip;
    const el = byId('babak');
    el.hidden = false;
    el.classList.remove('tampil');
    void el.offsetWidth;
    el.classList.add('tampil');
    clearTimeout(this.cardTimer);
    this.cardTimer = window.setTimeout(() => { el.hidden = true; }, 7000);
  }

  /** Kartu kuitansi yang baru diterima; ditutup dengan tombol. */
  receipt(n: number, from: string, clue: string, back: string, done: () => void): void { this.paper({ label: 'KUITANSI', title: `Cicilan ke-${n} dari 5`, big: 'Rp150.000', text: [clue, `Di baliknya ada tulisan tangan Bapa, terpotong: “${back}”`], foot: `Disimpan oleh ${from}`, button: 'Simpan di Buku Bapa' }, done); }
  /** Selembar kertas di tengah layar: kuitansi, foto lama, atau surat. */
  paper(q: { label: string; title: string; big?: string; text: string[]; foot?: string; button: string; image?: string; letter?: boolean }, done: () => void): void {
    const el = byId('kuitansi'), img = byId<HTMLImageElement>('kuitansi-foto');
    byId('kuitansi-label').textContent = q.label; byId('kuitansi-no').textContent = q.title; byId('kuitansi-uang').textContent = q.big ?? ''; byId('kuitansi-uang').hidden = !q.big; byId('kuitansi-dari').textContent = q.foot ?? ''; byId('kuitansi-tutup').textContent = q.button;
    byId('kuitansi-isi').replaceChildren(...q.text.map((t, i) => { const p = Object.assign(document.createElement('span'), { textContent: t }); p.style.animationDelay = `${0.6 + i * 1.5}s`; return p; }));
    el.classList.toggle('surat', !!q.letter); img.hidden = !q.image; if (q.image) img.src = q.image;
    el.hidden = false; el.classList.remove('tampil'); void el.offsetWidth; el.classList.add('tampil');
    const b = byId<HTMLButtonElement>('kuitansi-tutup'), key = (e: KeyboardEvent) => { if (['KeyE', 'Enter', 'Space', 'Escape'].includes(e.code)) { e.stopPropagation(); e.preventDefault(); shut(); } }, shut = () => { el.hidden = true; b.removeEventListener('click', shut); removeEventListener('keydown', key, true); done(); };
    b.addEventListener('click', shut); setTimeout(() => { if (!el.hidden) addEventListener('keydown', key, true); }, 500);
  }

  /** Kartu misi selesai berisi hadiahnya. */
  reward(title: string, items: string[]): void {
    const el = byId('hadiah');
    byId('hadiah-judul').textContent = title;
    byId('hadiah-isi').replaceChildren(...items.map((t) => Object.assign(document.createElement('li'), { textContent: t })));
    el.hidden = false;
    el.classList.remove('tampil'); void el.offsetWidth; el.classList.add('tampil');
    clearTimeout(this.rewardTimer);
    this.rewardTimer = window.setTimeout(() => { el.hidden = true; }, 6000);
  }
  private rewardTimer = 0;

  /** Teks ucapan di bawah layar, selama klipnya; `arti` = terjemahannya. */
  subtitle(name: string, text: string, seconds: number, arti = ''): void {
    if (this.talking || !text) return;
    const el = byId('ucapan');
    el.replaceChildren(Object.assign(document.createElement('b'), { textContent: name }), ` ${text}`, ...(arti && arti !== text ? [Object.assign(document.createElement('small'), { textContent: arti })] : []));
    el.hidden = false;
    clearTimeout(this.subTimer);
    this.subTimer = window.setTimeout(() => { el.hidden = true; }, seconds * 1000);
  }

  get talking(): boolean { return !byId('dialog').hidden; }

  say(name: string, sunda: string, indonesia: string, choices: Choice[] = [], done?: () => void): void {
    byId('dialog-nama').textContent = name;
    byId('dialog-sunda').textContent = sunda;
    byId('dialog-indo').textContent = indonesia;
    byId('dialog').hidden = false;
    const box = byId('dialog-pilihan');
    this.dialogDone = done ?? null;
    box.replaceChildren(...(choices.length ? choices : [{ text: 'Mangga', run: () => undefined }]).map((c, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = choices.length > 1 ? `${i + 1}. ${c.text}` : c.text;
      b.addEventListener('click', () => { this.close(); c.run(); });
      return b;
    }));
    if (document.pointerLockElement) document.exitPointerLock();
    (box.firstElementChild as HTMLElement).focus({ preventScroll: true });
  }

  /** Pilih jawaban lewat angka. */
  choose(n: number): void { if (document.activeElement instanceof HTMLInputElement) return; (byId('dialog-pilihan').children[n] as HTMLElement | undefined)?.click(); }

  close(): void {
    byId('dialog').hidden = true;
    const d = this.dialogDone;
    this.dialogDone = null;
    d?.();
  }

  drawDebug(renderer: WebGPURenderer, fps: number, worst: number, chunks: ChunkManager, p: Vector3, extra: string): void {
    if (this.debug.hidden) return;
    const { render, memory } = renderer.info, mb = (b: number) => (b / 1048576).toFixed(1);
    const backend = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? 'WebGPU' : 'WebGL 2';
    this.debug.textContent = [
      `${backend}  ${fps.toFixed(0)} FPS (terburuk ${worst.toFixed(0)} ms)`, `draw call  ${render.drawCalls} / 150`, `segitiga   ${(render.triangles / 1000).toFixed(0)}k / 300k`,
      `geometri   ${memory.geometries}`, `tekstur    ${memory.textures}, ${mb(memory.texturesSize)} / 200 MB`, `GPU total  ${mb(memory.total)} MB`,
      `chunk      ${chunks.loaded} / ${chunks.total}`, `posisi     ${p.x.toFixed(0)}, ${p.z.toFixed(0)}`, extra,
    ].join('\n');
  }
}
