import { sekilas } from '../../shared/petak.ts';
import { ROUTE } from '../world/guide.ts';
import type { MapData } from '../../shared/map-types.ts';
import { byId, type Hud } from './hud.ts';

export type PoiKind = 'landmark' | 'jajanan' | 'kerja' | 'rumah' | 'halte';
export interface Poi { id: string; x: number; z: number; name: string; kind: PoiKind; note?: string; known: boolean }
export interface MapHost { pois(): Poi[]; player(): { x: number; z: number; yaw: number }; mark(x: number, z: number, label: string): void; unmark(): void; street(x: number, z: number): string; reach(x: number, z: number): boolean }
const COLOR: Record<PoiKind, string> = { landmark: '#ffcf5a', jajanan: '#ff8a4c', kerja: '#8fe08a', rumah: '#7fd1ff', halte: '#c9a7ff' };
const LABEL: Record<PoiKind, string> = { landmark: 'Landmark', jajanan: 'Jajanan', kerja: 'Kerja', rumah: 'Tempatmu', halte: 'Halte angkot' };

/** Peta kota layar penuh: geser, perbesar, ketuk untuk memasang tanda. */
export class BigMap {
  private readonly el = byId('petabesar');
  private readonly canvas = byId<HTMLCanvasElement>('petabesar-kanvas');
  private readonly list = byId('petabesar-daftar');
  private readonly hud: Hud;
  private readonly map: MapData;
  private readonly host: MapHost;
  private readonly fields = new Path2D();
  private readonly woods = new Path2D();
  private readonly ponds = new Path2D();
  private readonly rivers: { path: Path2D; w: number }[] = [];
  private readonly roads: { path: Path2D; width: number; foot: boolean; main: boolean; x0: number; x1: number; z0: number; z1: number }[] = [];
  private readonly names: { text: string; x: number; z: number; angle: number; length: number }[] = [];
  /** Batas peta: kota ditambah koridor jalan raya. */
  private readonly edge = { x0: -500, x1: 500, z0: -500, z1: 500 };
  private x = 0; private z = 0; private zoom = 1.6;
  private filter: PoiKind | null = null;
  private readonly touches = new Map<number, { x: number; y: number }>();
  private moved = 0;
  private dirty = true;

  /** Bangunan per petak 500 m; hanya petak yang terlihat digambar. */
  private readonly blocks: { x: number; z: number; houses: Path2D; shops: Path2D }[] = [];

  constructor(hud: Hud, map: MapData, host: MapHost) {
    this.hud = hud; this.map = map; this.host = host;
    const reach = new Map<string, number>(), best = new Map<string, { text: string; x: number; z: number; angle: number; length: number }>();
    for (const r of [...map.roads].sort((a, b) => a.width - b.width)) {
      const path = new Path2D();
      for (let i = 0; i < r.pts.length; i += 2) if (i) path.lineTo(r.pts[i], r.pts[i + 1]); else path.moveTo(r.pts[0], r.pts[1]);
      const xs = r.pts.filter((_, i) => i % 2 === 0), zs = r.pts.filter((_, i) => i % 2);
      this.roads.push({ path, width: Math.max(r.width, 2.2), foot: r.foot, main: /primary|secondary|tertiary|trunk/.test(r.kind), x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
      if (r.name) for (let i = 2; i < r.pts.length; i += 2) {
        const [ax, az, bx, bz] = r.pts.slice(i - 2, i + 2), length = Math.hypot(bx - ax, bz - az);
        if (!r.out && Math.hypot((ax + bx) / 2, (az + bz) / 2) > map.playRadius) continue;
        // Jalan panjang diberi nama lagi tiap 900 m.
        const key = r.name + Math.floor((ax + bx) / 1800) + ',' + Math.floor((az + bz) / 1800);
        reach.set(key, (reach.get(key) ?? 0) + length);
        if (length < (best.get(key)?.length ?? 8)) continue;
        let angle = Math.atan2(bz - az, bx - ax);
        if (Math.cos(angle) < 0) angle += Math.PI;
        best.set(key, { text: r.name.replace('Jalan ', 'Jl. ').replace('Jenderal ', ''), x: (ax + bx) / 2, z: (az + bz) / 2, angle, length });
      }
    }
    for (const [key, n] of best) this.names.push({ ...n, length: Math.max(n.length, (reach.get(key) ?? 0) * 0.45) });
    const q = map.luar?.route ?? [];
    for (let i = 0; i < q.length; i += 2) { this.edge.x0 = Math.min(this.edge.x0, q[i] - 220); this.edge.x1 = Math.max(this.edge.x1, q[i] + 220); this.edge.z0 = Math.min(this.edge.z0, q[i + 1] - 220); this.edge.z1 = Math.max(this.edge.z1, q[i + 1] + 220); }
    if (map.luar?.box) { const b = map.luar.box; this.edge.x0 = Math.min(this.edge.x0, b[0]); this.edge.x1 = Math.max(this.edge.x1, b[1]); this.edge.z0 = Math.min(this.edge.z0, b[2]); this.edge.z1 = Math.max(this.edge.z1, b[3]); }
    for (const r of map.luar?.rivers ?? []) { const p = new Path2D(); for (let i = 0; i < r.pts.length; i += 2) if (i) p.lineTo(r.pts[i], r.pts[i + 1]); else p.moveTo(r.pts[0], r.pts[1]); this.rivers.push({ path: p, w: r.w }); }
    for (const w of map.luar?.green ?? []) if (w.k !== 'kampung') { const p = w.k === 'air' ? this.ponds : w.k === 'hutan' ? this.woods : this.fields; for (let i = 0; i < w.ring.length; i += 2) if (i) p.lineTo(w.ring[i], w.ring[i + 1]); else p.moveTo(w.ring[0], w.ring[1]); p.closePath(); }
    this.bind();
  }

  get shown(): boolean { return !this.el.hidden; }

  /** Tapak bangunan baru disusun saat peta pertama dibuka. */
  private susun(): void {
    if (this.blocks.length) return; const { map } = this;
    const blocks = new Map<string, (typeof this.blocks)[number]>();
    for (const c of Object.values(map.chunks)) for (const b of sekilas(c)) {
      const bx = Math.floor(b.ring[0] / 500), bz = Math.floor(b.ring[1] / 500), k = `${bx},${bz}`;
      let o = blocks.get(k);
      if (!o) { blocks.set(k, o = { x: bx * 500 + 250, z: bz * 500 + 250, houses: new Path2D(), shops: new Path2D() }); this.blocks.push(o); }
      const p = b.shop ? o.shops : o.houses;
      for (let i = 0; i < b.ring.length; i += 2) if (i) p.lineTo(b.ring[i], b.ring[i + 1]); else p.moveTo(b.ring[0], b.ring[1]);
      p.closePath();
    }
  }
  toggle(on = !this.shown): void {
    if (on) this.susun();
    this.el.hidden = !on;
    byId('b-peta').setAttribute('aria-expanded', String(on));
    if (!on) return;
    if (document.pointerLockElement) document.exitPointerLock();
    const p = this.host.player();
    this.x = p.x; this.z = p.z;
    this.zoom = innerWidth < 700 ? 1.3 : 1.9;
    this.refresh();
  }

  refresh(): void {
    this.dirty = true;
    const p = this.host.player(), pois = this.host.pois();
    byId('petabesar-hapus').hidden = !this.hud.markers.has('tanda');
    const kinds = [...new Set(pois.map((q) => q.kind))];
    byId('petabesar-saring').replaceChildren(...[null, ...kinds].map((k) => {
      const b = document.createElement('button');
      b.type = 'button'; b.textContent = k ? LABEL[k] : 'Semua';
      b.setAttribute('aria-pressed', String(this.filter === k));
      if (k) b.style.setProperty('--c', COLOR[k]);
      b.addEventListener('click', () => { this.filter = k; this.refresh(); });
      return b;
    }));
    const mark = this.hud.markers.get('tanda');
    this.list.replaceChildren(...pois.filter((q) => !this.filter || q.kind === this.filter).map((q) => ({ q, d: Math.hypot(q.x - p.x, q.z - p.z) })).sort((a, b) => a.d - b.d).map(({ q, d }) => {
      const b = document.createElement('button'), name = document.createElement('strong'), info = document.createElement('small');
      b.type = 'button';
      b.style.setProperty('--c', COLOR[q.kind]);
      name.textContent = q.known ? q.name : 'Belum ditemukan';
      info.textContent = `${d > 1500 ? `${(d / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(d)} m`}${q.known && q.note ? `. ${q.note}` : ''}`;
      b.append(name, info);
      b.setAttribute('aria-pressed', String(!!mark && Math.hypot(mark.x - q.x, mark.z - q.z) < 1));
      b.addEventListener('click', () => { this.x = q.x; this.z = q.z; this.host.mark(q.x, q.z, q.known ? q.name : 'Tempat baru'); this.refresh(); });
      return b;
    }));
  }

  private bind(): void {
    const c = this.canvas;
    byId('petabesar-tutup').addEventListener('click', () => this.toggle(false));
    byId('petabesar-hapus').addEventListener('click', () => { this.host.unmark(); this.refresh(); });
    byId('petabesar-aku').addEventListener('click', () => { const p = this.host.player(); this.x = p.x; this.z = p.z; this.dirty = true; });
    for (const [id, k] of [['petabesar-dekat', 1.4], ['petabesar-jauh', 1 / 1.4]] as const) byId(id).addEventListener('click', () => this.scale(k, c.clientWidth / 2, c.clientHeight / 2));
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.scale(e.deltaY < 0 ? 1.18 : 1 / 1.18, e.offsetX, e.offsetY); }, { passive: false });
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); this.touches.set(e.pointerId, { x: e.offsetX, y: e.offsetY }); if (this.touches.size === 1) this.moved = 0; });
    c.addEventListener('pointermove', (e) => {
      const t = this.touches.get(e.pointerId);
      if (!t) return;
      const others = [...this.touches].filter(([id]) => id !== e.pointerId).map(([, q]) => q);
      if (others.length) { // cubit
        const o = others[0], before = Math.hypot(t.x - o.x, t.y - o.y), now = Math.hypot(e.offsetX - o.x, e.offsetY - o.y);
        this.scale(now / Math.max(before, 1), (e.offsetX + o.x) / 2, (e.offsetY + o.y) / 2);
        this.moved = 99;
      } else { this.x -= (e.offsetX - t.x) / this.zoom; this.z -= (e.offsetY - t.y) / this.zoom; this.moved += Math.hypot(e.offsetX - t.x, e.offsetY - t.y); }
      t.x = e.offsetX; t.y = e.offsetY;
      this.clampView();
    });
    const up = (e: PointerEvent) => { const t = this.touches.get(e.pointerId); this.touches.delete(e.pointerId); if (t && e.type === 'pointerup' && this.moved < 7 && !this.touches.size) this.tap(e.offsetX, e.offsetY); };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
  }

  private scale(k: number, px: number, py: number): void {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, wx = this.x + (px - w / 2) / this.zoom, wz = this.z + (py - h / 2) / this.zoom;
    this.zoom = Math.min(Math.max(this.zoom * k, 0.035), 9);
    this.x = wx - (px - w / 2) / this.zoom; this.z = wz - (py - h / 2) / this.zoom;
    this.clampView();
  }
  private clampView(): void { const e = this.edge; this.x = Math.min(Math.max(this.x, e.x0), e.x1); this.z = Math.min(Math.max(this.z, e.z0), e.z1); this.dirty = true; }

  private tap(px: number, py: number): void {
    const x = this.x + (px - this.canvas.clientWidth / 2) / this.zoom, z = this.z + (py - this.canvas.clientHeight / 2) / this.zoom, mark = this.hud.markers.get('tanda'), reach = 20 / this.zoom;
    const hit = this.host.pois().map((q) => ({ q, d: Math.hypot(q.x - x, q.z - z) })).filter((q) => q.d < reach).sort((a, b) => a.d - b.d)[0]?.q;
    if (mark && Math.hypot(mark.x - x, mark.z - z) < reach) this.host.unmark();
    else if (hit) this.host.mark(hit.x, hit.z, hit.known ? hit.name : 'Tempat baru');
    else if (Math.hypot(x, z) < this.map.playRadius - 6 || this.host.reach(x, z)) this.host.mark(x, z, this.host.street(x, z) || 'Tanda');
    this.refresh();
  }

  /** Dipanggil tiap frame; hanya menggambar kalau ada yang berubah. */
  draw(): void {
    if (!this.shown || !this.dirty) return;
    this.dirty = false;
    const c = this.canvas, w = c.clientWidth, h = c.clientHeight, r = Math.min(devicePixelRatio, 2), g = c.getContext('2d')!, k = this.zoom;
    if (c.width !== Math.round(w * r) || c.height !== Math.round(h * r)) { c.width = Math.round(w * r); c.height = Math.round(h * r); }
    g.setTransform(r, 0, 0, r, 0, 0);
    g.fillStyle = '#1d2624'; g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, h / 2); g.scale(k, k); g.translate(-this.x, -this.z);
    g.beginPath(); g.arc(0, 0, this.map.playRadius, 0, 7); g.fillStyle = '#2c3834'; g.fill();
    g.fillStyle = '#33462f'; g.fill(this.fields); g.fillStyle = '#27402b'; g.fill(this.woods); g.fillStyle = '#35566b'; g.fill(this.ponds);
    g.strokeStyle = '#3d6680'; for (const q of this.rivers) { g.lineWidth = Math.max(q.w, 1.5 / k); g.stroke(q.path); }
    g.fillStyle = '#3f5a43'; g.beginPath(); for (const [i, [x, z]] of [[23.5, -32.2], [113.8, -25.1], [107, 60.1], [16.8, 53]].entries()) if (i) g.lineTo(x, z); else g.moveTo(x, z); g.fill();
    const vx = w / 2 / k, vz = h / 2 / k, sees = (x0: number, x1: number, z0: number, z1: number) => x1 > this.x - vx && x0 < this.x + vx && z1 > this.z - vz && z0 < this.z + vz;
    if (k > 0.3) for (const b of this.blocks) if (sees(b.x - 290, b.x + 290, b.z - 290, b.z + 290)) { g.fillStyle = '#4d5a54'; g.fill(b.houses); g.fillStyle = '#75695a'; g.fill(b.shops); }
    g.lineCap = g.lineJoin = 'round';
    for (const o of this.roads) { if ((k < 0.11 && !o.main) || !sees(o.x0, o.x1, o.z0, o.z1)) continue; g.strokeStyle = o.foot ? '#7d827a' : o.width > 6 ? '#efe6ca' : '#bdbbad'; g.lineWidth = Math.max(o.width, 1.6 / k); g.stroke(o.path); }
    if (this.hud.route.length) {
      const p = this.host.player();
      g.beginPath(); g.moveTo(p.x, p.z);
      for (const q of this.hud.route) g.lineTo(q.x, q.z);
      g.strokeStyle = '#06213f'; g.lineWidth = Math.max(10 / k, 6); g.stroke();
      g.strokeStyle = ROUTE; g.lineWidth = Math.max(6.5 / k, 4); g.stroke();
    }
    g.restore();
    const at = (x: number, z: number): [number, number] => [w / 2 + (x - this.x) * k, h / 2 + (z - this.z) * k];
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = '600 12px system-ui';
    for (const n of this.names) {
      if (n.length * k < g.measureText(n.text).width * 0.9) continue;
      const [x, y] = at(n.x, n.z);
      g.save(); g.translate(x, y); g.rotate(n.angle); g.lineWidth = 3; g.strokeStyle = '#efe6ca'; g.fillStyle = '#3a352a'; g.strokeText(n.text, 0, 0); g.fillText(n.text, 0, 0); g.restore();
    }
    const dot = (x: number, y: number, s: number, color: string) => { g.beginPath(); g.arc(x, y, s, 0, 7); g.fillStyle = color; g.fill(); g.lineWidth = 2; g.strokeStyle = '#12181a'; g.stroke(); };
    const label = (t: string, x: number, y: number, color = '#fff') => { g.font = '700 13px system-ui'; g.lineWidth = 4; g.strokeStyle = '#12181a'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y); };
    // Diperkecil: nama daerah saja, supaya tidak bertumpuk.
    const wide = k < 0.3;
    if (wide) for (const [name, x0, z0] of [['Garut Kota', 0, 0], ...this.map.places.filter((p) => ['tarogong', 'leuweungtiis', 'leles', 'kadungora'].includes(p.id)).map((p) => [p.name.replace(/^(Alun-alun|Pasar) /, ''), p.x, p.z] as const)] as [string, number, number][]) { const [x, y] = at(x0, z0); g.textAlign = 'left'; label(name, x + 15, y); g.textAlign = 'center'; }
    for (const q of this.host.pois()) {
      if (wide && Math.hypot(q.x, q.z) < 2600 && q.kind !== 'rumah') continue;
      if (this.filter && q.kind !== this.filter) continue;
      const [x, y] = at(q.x, q.z);
      if (x < -40 || y < -40 || x > w + 40 || y > h + 40) continue;
      dot(x, y, q.kind === 'landmark' ? 8 : 6, q.known ? COLOR[q.kind] : '#8b938f');
      if (!q.known) { g.font = '800 11px system-ui'; g.fillStyle = '#12181a'; g.fillText('?', x, y + 0.5); }
      if (!wide && q.known && (q.kind === 'landmark' || k > 2.4)) label(q.name, x, y - 17);
    }
    for (const [id, m] of this.hud.markers) if (id !== 'tanda' && id !== 'kos' && !m.area) { const [x, y] = at(m.x, m.z); dot(x, y, 9, m.color); if (!wide || Math.hypot(m.x, m.z) > 700) label(m.label, x, y - 18, m.color); }
    const t = this.hud.markers.get('tanda');
    if (t) { const [x, y] = at(t.x, t.z); g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x - 5, y - 10, x - 13, y - 14, x - 13, y - 23); g.arc(x, y - 23, 13, Math.PI, 0); g.bezierCurveTo(x + 13, y - 14, x + 5, y - 10, x, y); g.fillStyle = '#b98cff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#12181a'; g.stroke(); dotIn(g, x, y - 23); label(t.label, x, y - 47, '#e3d2ff'); }
    const p = this.host.player(), [x, y] = at(p.x, p.z);
    g.save(); g.translate(x, y); g.rotate(Math.PI - p.yaw); g.beginPath(); g.moveTo(0, -12); g.lineTo(8.5, 9); g.lineTo(0, 4.5); g.lineTo(-8.5, 9); g.closePath(); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#12181a'; g.stroke(); g.restore();
    label('U', 28, 84);
    g.beginPath(); g.moveTo(28, 94); g.lineTo(33, 106); g.lineTo(28, 103); g.lineTo(23, 106); g.closePath(); g.fillStyle = '#fff'; g.fill();
  }
}
const dotIn = (g: CanvasRenderingContext2D, x: number, y: number): void => { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = '#1a1326'; g.fill(); };
