import { AdditiveBlending, BoxGeometry, Color, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, PlaneGeometry, Vector3, type BufferGeometry, type Material, type Object3D } from 'three/webgpu';
import { float, smoothstep, uniform, uv, vec2 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { byId } from '../ui/hud.ts';
import { env } from '../core/env.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import type { Game } from './game.ts';
import { PAINTS, PRICE, type LifeDeps } from './life.ts';
import { rupiah } from './state.ts';
import { Tabrak } from './tabrak.ts';

/** Semua ubahan satu kendaraan. Angka = nomor pilihan di `RAK`; nol = bawaan. */
export interface Modif { cat: number; kilap: number; corak: number; cw: number; velg: number; knalpot: number; kolong: number; tambah: number; ceper: number; klakson: number; mesin: number; rem: number; ban: number }
export type Bagian = keyof Modif;
const KOSONG: Modif = { cat: 0, kilap: 0, corak: 0, cw: 0, velg: 0, knalpot: 0, kolong: 0, tambah: 0, ceper: 0, klakson: 0, mesin: 0, rem: 0, ban: 0 };
interface Pilihan { name: string; harga: number; warna?: number; note?: string }
/** Warna cat: enam yang lama tetap di nomornya supaya simpanan lama cocok. */
const CAT: [string, number][] = [...PAINTS, ['Oranye', 0xc2541a], ['Ungu', 0x4b2a7a], ['Abu nardo', 0x6d7276], ['Hijau lumut', 0x39472c], ['Merah muda', 0xc95f85], ['Emas', 0x9c7430]];
const TERANG: [string, number][] = [['Putih', 0xf2efe6], ['Hitam', 0x101113], ['Emas', 0xb98a2e], ['Merah', 0xb01e16], ['Biru', 0x1c5fc4], ['Hijau', 0x3aa64c]];
export const RAK: Record<Bagian, { name: string; untuk?: 'motor' | 'mobil'; isi: Pilihan[] }> = {
  cat: { name: 'Cat', isi: [{ name: 'Bawaan', harga: 0 }, ...CAT.map(([name, warna]) => ({ name, warna, harga: PRICE.cat }))] },
  kilap: { name: 'Kilap', isi: [{ name: 'Standar', harga: 0 }, { name: 'Doff', harga: 45000, note: 'Tidak memantul, kesannya kalem' }, { name: 'Metalik', harga: 60000, note: 'Berkilau kena matahari' }, { name: 'Krom', harga: 150000, note: 'Silau sampai Cikajang' }] },
  corak: { name: 'Corak', isi: [{ name: 'Polos', harga: 0 }, { name: 'Garis balap', harga: 40000 }, { name: 'Sayat', harga: 45000 }, { name: 'Dua warna', harga: 50000 }, { name: 'Batik Garutan', harga: 75000, note: 'Motif kawung, dicat tangan' }, { name: 'Lidah api', harga: 65000 }] },
  cw: { name: 'Warna corak', isi: TERANG.map(([name, warna], i) => ({ name, warna, harga: i ? 10000 : 0 })) },
  velg: { name: 'Velg', isi: [{ name: 'Bawaan', harga: 0 }, ...([['Emas', 0xd09a30], ['Putih', 0xf0eee6], ['Merah', 0xb81f18], ['Hitam', 0x0e0f11], ['Biru', 0x1b63d0], ['Tembaga', 0xa8603a]] as const).map(([name, warna]) => ({ name, warna, harga: 85000 }))] },
  knalpot: { name: 'Knalpot', isi: [{ name: 'Standar', harga: 0 }, { name: 'Racing', harga: 95000, note: 'Suara lebih padat' }, { name: 'Brong', harga: 60000, note: 'Berisik. Warga pasti menoleh' }] },
  kolong: { name: 'Lampu kolong', isi: [{ name: 'Tidak pakai', harga: 0 }, ...([['Biru', 0x2a6bff], ['Hijau', 0x2aff6a], ['Ungu', 0xa23aff], ['Merah', 0xff2a2a], ['Kuning', 0xffb02a]] as const).map(([name, warna]) => ({ name, warna, harga: 70000 }))] },
  tambah: { name: 'Aksesori', isi: [] },
  ceper: { name: 'Suspensi', untuk: 'mobil', isi: [{ name: 'Standar', harga: 0 }, { name: 'Ceper', harga: 120000, note: 'Lebih rendah, lebih menempel di tikungan' }, { name: 'Jangkung', harga: 120000, note: 'Gagah di jalan rusak' }] },
  klakson: { name: 'Klakson', isi: [{ name: 'Standar', harga: 0 }, { name: 'Telolet', harga: 55000 }, { name: 'Domba', harga: 35000, note: 'Embéé!' }] },
  mesin: { name: 'Mesin', isi: [{ name: 'Standar', harga: 0 }, ...PRICE.mesin.map((harga, i) => ({ name: `Tingkat ${i + 1}`, harga, note: `Tenaga +${(i + 1) * 13}%` }))] },
  rem: { name: 'Rem', isi: [{ name: 'Standar', harga: 0 }, { name: 'Cakram besar', harga: 90000, note: 'Berhenti 25% lebih cepat' }, { name: 'Cakram balap', harga: 180000, note: 'Berhenti 50% lebih cepat' }] },
  ban: { name: 'Ban', isi: [{ name: 'Standar', harga: 0 }, { name: 'Ban basah', harga: 80000, note: 'Tidak gampang licin' }, { name: 'Ban balap', harga: 160000, note: 'Menikung lebih kencang' }] },
};
export const TAMBAH = { motor: [{ name: 'Tidak pakai', harga: 0 }, { name: 'Boks belakang', harga: 90000 }, { name: 'Kaca depan', harga: 65000 }, { name: 'Boks dan kaca depan', harga: 140000 }], mobil: [{ name: 'Tidak pakai', harga: 0 }, { name: 'Sayap belakang', harga: 110000 }, { name: 'Rak atap', harga: 130000 }, { name: 'Sayap dan rak atap', harga: 220000 }] };
export const rak = (b: Bagian, motor: boolean): Pilihan[] => (b === 'tambah' ? TAMBAH[motor ? 'motor' : 'mobil'] : RAK[b].isi);
/** Angka kemampuan 0-1 untuk papan. */
export const mampu = (m: Modif, motor: boolean): { laju: number; rem: number; lengket: number } => ({ laju: 0.4 + m.mesin * 0.18, rem: 0.45 + m.rem * 0.24, lengket: 0.45 + (m.ban === 2 ? 0.32 : m.ban ? 0.16 : 0) + (!motor && m.ceper === 1 ? 0.12 : 0) });

// --- Benda tempelan
const bahan = (o: { color: number; roughness?: number; metalness?: number }) => new MeshStandardNodeMaterial(o);
const KROM = bahan({ color: 0xc9ccd0, roughness: 0.22, metalness: 0.95 }), HITAM = bahan({ color: 0x141517, roughness: 0.5 }), KARET = bahan({ color: 0x0b0b0c, roughness: 0.85 }), TITAN = bahan({ color: 0x6a5f86, roughness: 0.3, metalness: 0.85 }), MIKA = new MeshStandardNodeMaterial({ color: 0x8fa3ad, roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.34, depthWrite: false }), MERAH = bahan({ color: 0xa3120e, roughness: 0.25 });
const put = (g: Group, geo: BufferGeometry, m: Material, x: number, y: number, z: number, r: [number, number, number] = [0, 0, 0]): Mesh => { const q = new Mesh(geo, m); q.position.set(x, y, z); q.rotation.set(...r); q.castShadow = true; g.add(q); return q; };
/** Cahaya lampu kolong di aspal, memudar ke tepi. */
function cahaya(c: number, w: number, l: number): Mesh {
  const m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending }), d = uv().sub(vec2(0.5)).length().mul(2);
  m.colorNode = uniform(new Color(c)).mul(float(1).sub(smoothstep(0.1, 1, d)).pow(1.6)).mul(env.night.mul(1.5).add(0.28));
  const q = new Mesh(new PlaneGeometry(w, l), m); q.rotation.x = -Math.PI / 2; q.renderOrder = 3; return q;
}
/** Ketinggian bodi tertinggi di jendela ini, supaya rak dan sayap menempel di atap yang benar. */
function atap(v: Vehicle, z0: number, z1: number): number { let y = 0; const p = v.badan?.getAttribute('position'); if (p) for (let i = 0; i < p.count; i++) if (p.getZ(i) > z0 && p.getZ(i) < z1 && Math.abs(p.getX(i)) < 0.45) y = Math.max(y, p.getY(i)); return y || v.spec.half[1] * 2; }

const warna = (c: number) => new Color(c);
/** Pasang semua ubahan ke kendaraan: warna, benda tempelan, dan kemampuannya. */
export function pasang(v: Vehicle, m: Modif, asli: Color): void {
  const motor = v.kind === 'motor', r = v.rupa, c = RAK.cat.isi[m.cat]?.warna;
  v.tone.copy(c === undefined ? asli : warna(c));
  r.coat.set([1, 2.1, 0.62, 0.16][m.kilap] ?? 1, [0.12, 0, 0.62, 0.96][m.kilap] ?? 0.12, motor ? 1 : 0, 0);
  const lw = warna(RAK.cw.isi[m.cw]?.warna ?? 0xffffff); r.livery.set(lw.r, lw.g, lw.b, m.corak);
  const vw = RAK.velg.isi[m.velg]?.warna; if (vw === undefined) r.rims.set(0, 0, 0, 0); else { const q = warna(vw); r.rims.set(q.r, q.g, q.b, 1); }
  v.power = 1 + m.mesin * 0.13; v.rem = 1 + m.rem * 0.25; v.ban = 1 + (m.ban === 2 ? 0.16 : 0) + (!motor && m.ceper === 1 ? 0.07 : 0); v.basah = m.ban === 1 ? 0.35 : 1;
  v.sag = motor ? 0 : [0, -0.075, 0.09][m.ceper] ?? 0; v.suara = m.knalpot; v.klakson = m.klakson;
  for (const o of v.tempelan) { o.removeFromParent(); o.traverse((q) => { if (q instanceof Mesh) q.geometry.dispose(); }); } v.tempelan.length = 0;
  const g = new Group(), [hx, , hz] = v.spec.half, add = (o: Object3D, x = 0, y = 0, z = 0, stang = false) => { v.attach(o, x, y, z, stang); v.tempelan.push(o); };
  if (motor) {
    const s = v.style, [, by, bz] = s.bonceng as [number, number, number], y0 = (s.roda as number) + 0.04;
    if (m.knalpot) { const k = m.knalpot === 2 ? 0.052 : 0.046, l = m.knalpot === 2 ? 0.34 : 0.44; put(g, new CylinderGeometry(k, k * 0.92, l, 16), m.knalpot === 2 ? KROM : TITAN, -0.2, y0 + 0.13, bz - 0.06, [-1.28, 0, 0]); put(g, new CylinderGeometry(k * 1.05, k * 1.05, 0.035, 16), HITAM, -0.2, y0 + 0.13 + 0.145 * l, bz - 0.06 - l * 0.49, [-1.28, 0, 0]); put(g, new CylinderGeometry(0.018, 0.02, 0.4, 8), KROM, -0.16, y0 + 0.05, bz + 0.3, [-1.45, 0, 0.14]); }
    if (m.tambah & 1) { put(g, new RoundedBoxGeometry(0.4, 0.27, 0.34, 3, 0.045), HITAM, 0, by + 0.19, bz - 0.27); put(g, new BoxGeometry(0.405, 0.018, 0.345), KROM, 0, by + 0.235, bz - 0.27); put(g, new BoxGeometry(0.3, 0.05, 0.012), MERAH, 0, by + 0.16, bz - 0.443); put(g, new BoxGeometry(0.2, 0.03, 0.34), KARET, 0, by + 0.04, bz - 0.24); }
    if (m.tambah & 2) { const t = new Group(), w = new CylinderGeometry(0.36, 0.3, 0.36, 14, 1, true, -0.62, 1.24); const q = new Mesh(w, MIKA); q.position.set(0, 0.16, -0.24); q.rotation.x = -0.34; q.renderOrder = 3; t.add(q); const [, sy, sz] = s.setang as [number, number, number]; for (const k of [-1, 1]) put(t, new CylinderGeometry(0.008, 0.008, 0.2, 6), HITAM, k * 0.1, 0.0, 0.05, [-0.34, 0, 0]); add(t, 0, sy + 0.02, sz + 0.07, true); }
  } else {
    if (m.knalpot) for (const x of m.knalpot === 2 ? [-0.5, -0.38] : [-0.46, 0.46]) { put(g, new CylinderGeometry(0.048, 0.044, 0.24, 16, 1, true), KROM, x * hx / 0.85, 0.27, -hz + 0.02, [Math.PI / 2, 0, 0]); put(g, new CylinderGeometry(0.043, 0.04, 0.2, 14), KARET, x * hx / 0.85, 0.27, -hz + 0.04, [Math.PI / 2, 0, 0]); }
    if (m.tambah & 1) { const y = atap(v, -hz, -hz + 0.9), w = hx * 1.55; put(g, new RoundedBoxGeometry(w, 0.035, 0.26, 2, 0.015), HITAM, 0, y + 0.1, -hz + 0.34, [0.14, 0, 0]); for (const s of [-1, 1]) { put(g, new BoxGeometry(0.02, 0.14, 0.1), HITAM, s * w * 0.34, y + 0.03, -hz + 0.38); put(g, new BoxGeometry(0.018, 0.1, 0.27), HITAM, s * w * 0.5, y + 0.1, -hz + 0.34); } }
    if (m.tambah & 2) { const y = atap(v, -0.6, 0.5) + 0.05, w = hx * 1.35; for (const s of [-1, 1]) put(g, new CylinderGeometry(0.016, 0.016, 1.5, 8), HITAM, s * w * 0.5, y + 0.05, -0.1, [Math.PI / 2, 0, 0]); for (let i = 0; i < 5; i++) put(g, new CylinderGeometry(0.013, 0.013, w, 8), HITAM, 0, y + 0.03, -0.75 + i * 0.33, [0, 0, Math.PI / 2]); put(g, new RoundedBoxGeometry(0.62, 0.2, 0.44, 2, 0.04), bahan({ color: 0x6b4a2a, roughness: 0.7 }), -0.16, y + 0.15, -0.4); put(g, new RoundedBoxGeometry(0.4, 0.15, 0.3, 2, 0.05), bahan({ color: 0x2f5a46, roughness: 0.8 }), 0.28, y + 0.12, 0.12); }
  }
  const kw = RAK.kolong.isi[m.kolong]?.warna;
  if (kw !== undefined) { const lamp = new MeshBasicNodeMaterial({ color: kw }), w = motor ? 0.06 : hx * 1.5, l = motor ? 0.55 : hz * 1.2; for (const s of motor ? [0] : [-1, 1]) put(g, new BoxGeometry(0.025, 0.02, l), lamp, s * w * 0.5, motor ? 0.2 : 0.2, 0).castShadow = false; const q = cahaya(kw, (motor ? 1.5 : hx * 3.1), (motor ? 2.5 : hz * 2.5)); q.position.y = 0.035; v.root.add(q); v.tempelan.push(q); }
  if (g.children.length) add(g);
}

const URUT: Bagian[] = ['cat', 'kilap', 'corak', 'cw', 'velg', 'knalpot', 'tambah', 'kolong', 'ceper', 'klakson', 'mesin', 'rem', 'ban'], eye = new Vector3(), aim = new Vector3();
const h = <K extends keyof HTMLElementTagNameMap>(t: K, o: Partial<HTMLElementTagNameMap[K]> = {}, ...c: (Node | string)[]): HTMLElementTagNameMap[K] => { const e = Object.assign(document.createElement(t), o); e.append(...c); return e; };

/** Bengkel modifikasi: kendaraan dipajang, pilihan dicoba langsung di bodinya, baru dibayar kalau cocok. */
export class Bengkel {
  private readonly d: LifeDeps;
  private readonly g: Game;
  readonly at: { x: number; z: number; yaw: number; dalam: number; nama: string; montir: string }[];
  private readonly asli = new Map<Vehicle, Color>();
  private readonly nama: Map<Vehicle, string>;
  private v: Vehicle | null = null;
  private bagian: Bagian = 'cat';
  private coba: Modif = { ...KOSONG };
  private putar = 0.6;
  private naik = 0.16;
  private dekat = 1;
  constructor(d: LifeDeps, g: Game, at: Bengkel['at'], nama: Map<Vehicle, string>) {
    this.d = d; this.g = g; this.at = at; this.nama = nama;
    for (const v of nama.keys()) this.asli.set(v, v.tone.clone());
    for (const v of nama.keys()) this.pakai(v);
    const el = byId('modif'); let drag = -1, px = 0, py = 0;
    el.addEventListener('pointerdown', (e) => { if (e.target !== el) return; drag = e.pointerId; px = e.clientX; py = e.clientY; el.setPointerCapture(e.pointerId); });
    el.addEventListener('pointermove', (e) => { if (e.pointerId !== drag) return; this.putar += (e.clientX - px) * -0.008; this.naik = Math.min(Math.max(this.naik + (e.clientY - py) * 0.004, -0.02), 0.85); px = e.clientX; py = e.clientY; });
    for (const t of ['pointerup', 'pointercancel'] as const) el.addEventListener(t, () => { drag = -1; });
    el.addEventListener('wheel', (e) => { this.dekat = Math.min(Math.max(this.dekat + Math.sign(e.deltaY) * 0.07, 0.62), 1.35); }, { passive: true });
    addEventListener('keydown', (e) => { if (!this.v || e.code !== 'Escape') return; e.preventDefault(); e.stopPropagation(); this.tutup(); }, true);
  }
  get buka2(): boolean { return !!this.v; }
  /** Nama simpanan kendaraan ini. */
  private kunci(v: Vehicle): string { return this.nama.get(v) ?? ''; }
  modif(v: Vehicle): Modif {
    const s = this.g.save, k = this.kunci(v), m = { ...KOSONG, ...s.modif?.[k] };
    // Motor Asep: warna dan mesin lama tersimpan di tempatnya sendiri (dipakai cerita).
    if (k === 'motor') { m.cat = s.modif?.motor ? m.cat : s.motor.warna + 1; m.mesin = Math.max(s.motor.mesin, m.mesin); }
    return m;
  }
  /** Terapkan simpanan ke satu kendaraan. */
  pakai(v: Vehicle): void { if (this.asli.has(v)) pasang(v, this.modif(v), this.asli.get(v)!); }

  target(x: number, z: number): { text: string; run: () => void } | null {
    const o = this.at.find((q) => Math.hypot(q.x + Math.sin(q.yaw) * 0.4 - x, q.z + Math.cos(q.yaw) * 0.4 - z) < 4.4); if (!o) return null;
    const mine = this.d.player.vehicle, near = [...this.nama.keys()].map((v) => ({ v, d: Math.hypot(v.x - o.x, v.z - o.z) })).sort((a, b) => a.d - b.d)[0], v = mine && this.nama.has(mine) ? mine : near && near.d < 16 ? near.v : null;
    if (mine && !this.nama.has(mine)) return { text: o.nama, run: () => this.d.hud.toast(`${o.montir}: "Ieu mah lain kendaraan manéh, Sép." Bawa kendaraanmu sendiri.`, 4) };
    return { text: v ? `Modif di ${o.nama}` : o.nama, run: () => { if (v) this.masuk(o, v); else this.d.hud.toast(`${o.montir}: "Kandaraanna mana, Sép?" Bawa motor atau mobilmu ke sini.`, 4); } };
  }

  private masuk(o: Bengkel['at'][number], v: Vehicle): void {
    const { player, hud, sound, camera, terrain } = this.d, g = this.g; if (g.laku.on) return;
    if (player.vehicle) { v.speed = 0; player.leave(); }
    const s = Math.sin(o.yaw), c = Math.cos(o.yaw), at = { x: o.x + s * o.dalam, z: o.z + c * o.dalam };
    v.place(at.x, at.z, o.yaw); v.setLod(0); this.v = v; this.coba = this.modif(v); this.putar = 0.65; this.naik = 0.16; this.dekat = 1; this.bagian = 'cat';
    const lebar = v.spec.half[0] + 1.1; player.place(at.x + c * lebar, at.z - s * lebar, o.yaw - Math.PI / 2); player.camYaw = o.yaw + Math.PI;
    byId('modif').hidden = false; document.body.classList.add('bermodif'); if (document.pointerLockElement) document.exitPointerLock(); sound.hit(0.3);
    hud.subtitle(o.montir, 'Hayu, rék dikumahakeun? Cobaan heula, mayarna engké.', 3.4, 'Ayo, mau diapakan? Coba dulu, bayarnya nanti.');
    let cut = true, kini = 0; const me = this; player.unseen = true;
    g.laku.run((function* () {
      g.laku.tap = () => undefined; yield () => me.v === null;
    })(), () => { player.unseen = false; v.place(at.x, at.z, o.yaw); const q = this.d.roadside(at.x + s * 2, at.z + c * 2); if (v.kind !== 'motor' || o.dalam < 0) { const m = o.dalam < 0 ? 3.4 : 0; if (m) v.place(at.x + s * (m + v.spec.half[2] * 0.4), at.z + c * (m + v.spec.half[2] * 0.4), o.yaw); } player.place(v.x + c * lebar, v.z - s * lebar, o.yaw); if (Math.hypot(...((w) => [w[0] - player.position.x, w[1] - player.position.z] as const)(player.push(player.position.x, player.position.z, 0.3, null as never))) > 0.2) player.place(q.x, q.z, q.yaw); });
    player.view = (dt) => {
      const big = v.kind === 'motor' ? 2.75 : 5.3, tegak = camera.aspect < 1, r = big * this.dekat * (tegak ? 1.3 : 1);
      // Meja putar: yang berputar kendaraannya, jadi semua sisinya kelihatan walau ruangannya sempit.
      const mau = kini + (this.putar - kini) * (cut ? 1 : 1 - Math.exp(-9 * dt)); if (Math.abs(mau - kini) > 1e-4 || cut) { kini = mau; v.place(at.x, at.z, o.yaw - kini); }
      const a = o.yaw + 0.16, y = terrain.height(v.x, v.z), mid = v.kind === 'motor' ? 0.55 : 0.75, side = tegak ? 0 : r * 0.2; // kendaraannya digeser ke kiri, panelnya di kanan
      eye.set(v.x + Math.sin(a) * r * Math.cos(this.naik), y + mid + 0.25 + Math.sin(this.naik) * r, v.z + Math.cos(a) * r * Math.cos(this.naik)); aim.set(v.x + Math.cos(a) * side, y + mid - (tegak ? r * 0.17 : 0), v.z - Math.sin(a) * side);
      const k = cut ? 1 : 1 - Math.exp(-9 * dt); cut = false; camera.position.lerp(eye, k); camera.rotation.order = 'YXZ'; camera.up.set(0, 1, 0); camera.lookAt(aim); if (Math.abs(camera.fov - 42) > 0.05) { camera.fov = 42; camera.updateProjectionMatrix(); } camera.updateMatrixWorld();
    };
    this.gambar();
  }
  private tutup(): void { const v = this.v; if (!v) return; this.pakai(v); this.v = null; byId('modif').hidden = true; document.body.classList.remove('bermodif'); this.g.persist(); if (!this.d.input.touch) (document.querySelector('canvas') as HTMLElement | null)?.focus(); }
  private punya(v: Vehicle, b: Bagian, i: number): boolean { return i === 0 || !!this.g.save.cerita.f[`mod.${this.kunci(v)}.${b}.${i}`] || this.modif(v)[b] === i; }
  private gambar(): void {
    const v = this.v!, el = byId('modif'), motor = v.kind === 'motor', now = this.modif(v), m = this.coba, s = this.g.save, list = rak(this.bagian, motor), i = m[this.bagian], pick = list[i], owned = this.punya(v, this.bagian, i), same = now[this.bagian] === i;
    const tab = h('div', { className: 'bagian' }, ...URUT.filter((b) => !RAK[b].untuk || (RAK[b].untuk === 'motor') === motor).filter((b) => b !== 'cw' || m.corak > 0).map((b) => h('button', { type: 'button', className: b === this.bagian ? 'kini' : '', textContent: RAK[b].name, onclick: () => { const q = m.corak; this.coba = this.modif(v); if (b === 'cw') this.coba.corak = q; this.bagian = b; this.terap(); } })));
    const isi = h('div', { className: 'isi' }, ...list.map((q, k) => { const o = h('button', { type: 'button', className: k === i ? 'kini' : '', onclick: () => { m[this.bagian] = k; if (this.bagian === 'klakson') this.d.sound.klakson(k, motor); else if (this.bagian === 'knalpot') this.d.sound.gas(k); else this.d.sound.click(); this.terap(); } }); if (q.warna !== undefined) { const w = h('i'); w.style.background = `#${q.warna.toString(16).padStart(6, '0')}`; o.append(w); } o.append(h('span', { textContent: q.name }), h('small', { textContent: now[this.bagian] === k ? 'Terpasang' : this.punya(v, this.bagian, k) ? 'Punya' : rupiah(q.harga) })); return o; }));
    const a = mampu(now, motor), b = mampu(m, motor), ukur = h('div', { className: 'ukur' }, ...([['Laju', 'laju'], ['Rem', 'rem'], ['Lengket', 'lengket']] as const).map(([n, k]) => { const u = h('u'), t = h('b'); t.style.width = `${Math.min(a[k], b[k]) * 100}%`; u.style.width = `${Math.max(a[k], b[k]) * 100}%`; u.className = b[k] >= a[k] ? '' : 'turun'; return h('div', {}, h('span', { textContent: n }), h('i', {}, u, t)); }));
    const buy = h('button', { type: 'button', className: 'utama', disabled: same, textContent: same ? 'Sudah terpasang' : owned ? 'Pasang' : `Pasang ${rupiah(pick.harga)}`, onclick: () => this.beli() });
    const dent = v.dents.length || v.damage > 0.02 ? [h('button', { type: 'button', className: 'ketok', textContent: Tabrak.label(v), onclick: () => { if (this.g.pay(Tabrak.price(v))) { v.repair(); this.d.sound.hit(0.6); this.d.sound.done(); this.gambar(); } } })] : [];
    el.replaceChildren(h('section', {}, h('header', {}, h('h2', { textContent: motor ? 'Motor Bapa' : v.kind === 'angkot' ? `Angkot ${v.trayek?.no ?? ''}` : 'Mobil' }), h('strong', { textContent: rupiah(s.uang) })), tab, isi, h('p', { textContent: pick.note ?? (this.bagian === 'cw' ? 'Warna untuk coraknya.' : ' ') }), ukur, ...dent, h('footer', {}, buy, h('button', { type: 'button', textContent: 'Selesai', onclick: () => this.tutup() }))));
    el.querySelector('.isi .kini')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }
  private terap(): void { pasang(this.v!, this.coba, this.asli.get(this.v!)!); this.gambar(); }
  private beli(): void {
    const v = this.v!, b = this.bagian, i = this.coba[b], k = this.kunci(v), s = this.g.save;
    if (!this.punya(v, b, i) && !this.g.pay(rak(b, v.kind === 'motor')[i].harga)) return;
    const m = this.modif(v); m[b] = i; if (b === 'cw' && this.coba.corak && this.punya(v, 'corak', this.coba.corak)) m.corak = this.coba.corak;
    if (i) s.cerita.f[`mod.${k}.${b}.${i}`] = 1; (s.modif ??= {})[k] = m;
    if (k === 'motor') { if (m.cat && m.cat <= PAINTS.length) s.motor.warna = m.cat - 1; s.motor.mesin = m.mesin; }
    this.coba = { ...m }; this.d.sound.hit(0.4); this.d.sound.done(); this.g.tabrak.fx.burst(v.point(0, 0.5, v.spec.half[2] * 0.6), 0, 0, 5, v.tone); this.g.persist(); this.terap();
  }
}
