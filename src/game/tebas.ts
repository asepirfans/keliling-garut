import { Quaternion, Vector3, type Group } from 'three/webgpu';
import { susun, type Barang } from '../actor/barang.ts';
import { grasp } from '../actor/laku.ts';
import type { Input } from '../core/input.ts';
import { byId } from '../ui/hud.ts';
import type { Vehicle } from '../vehicle/vehicle.ts';
import type { Deps, Game } from './game.ts';
import { change } from './outfit.ts';

/** Barang yang bisa dipakai dari atas motor. `dmg` = isi meter tertangkap sekali kena. */
interface Senjata { id: string; name: string; model: Barang; reach: number; dmg: number; uses: number; hit: string; miss: string; gone: string }
const SENJATA: Senjata[] = [
  { id: 'sapu', name: 'Sapu', model: 'sapu', reach: 2.9, dmg: 0.17, uses: 7, hit: 'PLAK! Disapu bersih!', miss: 'Cuma nyapu angin.', gone: 'Sapunya patah jadi dua.' },
  { id: 'helm', name: 'Helm', model: 'helm', reach: 2.05, dmg: 0.25, uses: 5, hit: 'DUG! Helm ber-SNI!', miss: 'Helmnya nyaris copot.', gone: 'Helmnya menggelinding ke selokan.' },
  { id: 'dodol', name: 'Lempar dodol', model: 'gumpal', reach: 19, dmg: 0.14, uses: 8, hit: 'CEPLOK! Lengket!', miss: 'Dodolnya mubazir.', gone: 'Dodolnya habis. Teh Euis bakal nagih.' },
];
const FIST = { reach: 1.95, dmg: 0.11 }, TIME = 0.46, HIT = 0.2;
const p = new Vector3(), f = new Vector3(), n = new Vector3(), o = new Vector3(), pole = new Vector3(), DOWN = new Vector3(0, -1, 0), q = new Quaternion();
const smooth = (t: number) => { const k = Math.min(Math.max(t, 0), 1); return k * k * (3 - 2 * k); };

/** Memukul dan melempar sambil naik motor saat mengejar: sisi pukulannya otomatis ke arah lawan. */
export class Tebas {
  private readonly d: Deps;
  private readonly g: Game;
  private pick = 0;
  private left = SENJATA.map((s) => s.uses);
  private swing: { t: number; side: 1 | -1; w: Senjata | null; done: boolean } | null = null;
  private throwing: { mesh: Group; t: number; time: number; from: Vector3; to: Vehicle } | null = null;
  private readonly props = new Map<string, Group>();
  private was = false;
  private told = false;
  /** Berapa kali kena, untuk uji. */
  hits = 0;
  constructor(d: Deps, g: Game) {
    this.d = d; this.g = g;
    d.player.strike = (a) => this.pose(a);
    byId('b-ganti').addEventListener('click', () => this.next());
  }
  private get target(): Vehicle | null { return this.g.aksi.quarry ?? this.g.cerita.quarry; }
  private get w(): Senjata { return SENJATA[this.pick]; }
  /** Sedang dalam pengejaran di atas motor. */
  get on(): boolean { const v = this.d.player.vehicle, t = this.target; return !!t && v?.kind === 'motor' && Math.hypot(t.x - v.x, t.z - v.z) < 45 && !this.d.hud.talking; }
  /** Isi ulang barang, dipanggil saat pengejaran baru dimulai. */
  refill(): void { this.left = SENJATA.map((s) => s.uses); }
  private next(): void {
    for (let i = 1; i <= SENJATA.length; i++) { const k = (this.pick + i) % SENJATA.length; if (this.left[k] > 0) { this.pick = k; break; } }
    this.d.sound.click(); this.label();
  }
  private label(): void { const b = byId('b-barang'), t = `${this.w.name} ${this.left[this.pick]}`; if (b.textContent !== t) b.textContent = t; }

  update(dt: number, input: Input): void {
    const on = this.on, { hud } = this.d;
    if (on !== this.was) { this.was = on; document.body.classList.toggle('tebas', on); if (on) { this.label(); if (!this.told) { this.told = true; hud.toast(input.touch ? 'Dekati dari samping: Tinju, atau pakai barang. Ketuk Ganti buat tukar barang.' : 'Dekati dari samping: J tinju, K pakai barang, G ganti barang.', 6); } } }
    if (on) {
      const jab = input.take('pukul'), tool = input.take('tendang');
      if (input.take('ganti')) this.next();
      if ((jab || tool) && !this.swing) this.start(jab ? null : this.w);
    }
    const s = this.swing;
    if (s) {
      s.t += dt;
      if (!s.done && s.t >= HIT) { s.done = true; this.land(s.w, s.side); }
      if (s.t > TIME) { if (s.w) this.prop(s.w).visible = false; this.swing = null; }
    }
    this.fly(dt);
  }
  private prop(w: Senjata): Group { let m = this.props.get(w.id); if (!m) { m = susun(w.model); m.visible = false; this.d.scene.add(m); this.props.set(w.id, m); } return m; }
  private start(w: Senjata | null): void {
    const v = this.d.player.vehicle!, t = this.target!, i = this.pick;
    if (w && this.left[i] <= 0) { this.next(); if (this.left[this.pick] <= 0) { this.d.hud.toast('Barangnya habis semua. Tinggal kepalan tangan.', 2.5); w = null; } else w = this.w; }
    const side = (t.x - v.x) * Math.cos(v.yaw) - (t.z - v.z) * Math.sin(v.yaw) >= 0 ? 1 : -1;
    this.swing = { t: 0, side, w, done: false };
    this.d.sound.whoosh();
  }
  /** Saat ayunan sampai: kena, meleset, atau dilempar. */
  private land(w: Senjata | null, side: 1 | -1): void {
    const v = this.d.player.vehicle, t = this.target; if (!v || !t) return;
    if (w) { const i = SENJATA.indexOf(w); this.left[i]--; this.label(); if (this.left[i] <= 0) { this.d.hud.toast(w.gone, 2.6); setTimeout(() => this.next(), 350); } }
    const dx = t.x - v.x, dz = t.z - v.z, u = (dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw)) * side, a = dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw);
    if (w?.id === 'dodol') {
      const m = this.prop(w), l = Math.hypot(dx, dz); m.visible = true;
      this.throwing = { mesh: m, t: 0, time: Math.min(0.18 + l / 26, 0.9), from: v.point(side * 0.7, 1.35, 0.35, new Vector3()), to: t };
      return;
    }
    const reach = w?.reach ?? FIST.reach;
    if (u > -0.3 && u < reach && Math.abs(a) < 1.5 + reach * 0.22) this.hurt(t, w?.dmg ?? FIST.dmg, side, w ? w.hit : ['BUK!', 'JEDUG!', 'Kena rahangnya!'][this.hits % 3]);
    else this.g.aksi.shout(w ? w.miss : 'Meleset!', true);
  }
  private hurt(t: Vehicle, dmg: number, side: number, text: string): void {
    const v = this.d.player.vehicle!;
    this.hits++;
    this.d.sound.hit(1); this.d.player.rig.shake = 0.16;
    this.g.tabrak.fx.burst(o.set(t.x, t.y + 1.15, t.z), Math.cos(v.yaw) * side, -Math.sin(v.yaw) * side, 3, t.tone);
    if (!this.g.aksi.hurt(dmg, side, text)) { this.g.cerita.whack(dmg); this.g.aksi.shout(text); }
  }
  private fly(dt: number): void {
    const b = this.throwing; if (!b) return;
    b.t += dt; const k = b.t / b.time;
    if (k >= 1) {
      b.mesh.visible = false; this.throwing = null;
      if (b.to !== this.target) return;
      // Makin jauh makin besar kemungkinan meleset.
      const v = this.d.player.vehicle, l = v ? Math.hypot(b.to.x - v.x, b.to.z - v.z) : 99, w = SENJATA[2];
      if (l < w.reach + 3 && Math.random() > (l - 7) * 0.05) this.hurt(b.to, w.dmg, 1, w.hit); else this.g.aksi.shout(w.miss, true);
      return;
    }
    p.set(b.to.x, b.to.y + 1.25, b.to.z).sub(b.from).multiplyScalar(k).add(b.from); p.y += Math.sin(k * Math.PI) * 0.7;
    b.mesh.position.copy(p); b.mesh.rotation.set(b.t * 11, b.t * 7, 0);
  }

  /** Lengan yang mengayun, dipasang setelah pose duduk di motor. */
  private pose(a: import('../actor/actor.ts').Actor): void {
    const s = this.swing, v = this.d.player.vehicle; if (!s || !v || v.kind !== 'motor') return;
    // Ancang-ancang ke belakang, menghantam ke samping depan, lalu kembali ke setang.
    const k = s.t < HIT ? smooth(s.t / HIT) : 1, back = smooth((s.t - 0.31) / (TIME - 0.31)), wind = s.t < 0.09 ? smooth(s.t / 0.09) : 1 - smooth((s.t - 0.09) / 0.1), side = s.side, L = side > 0 ? 'Left' : 'Right';
    const [x, y, z] = v.style.duduk, h = y + 0.52;
    v.point(x + side * (0.36 + 0.42 * k * (1 - wind)), h + 0.1 * wind, z + 0.02 - 0.3 * wind + 0.32 * k, p);
    f.set(Math.cos(v.yaw) * side, 0.08, -Math.sin(v.yaw) * side).addScaledVector(v.forward, 0.35).normalize(); n.copy(DOWN);
    pole.set(Math.cos(v.yaw) * side * 0.5, -0.7, -Math.sin(v.yaw) * side * 0.5).addScaledVector(v.forward, -0.5);
    grasp(a, L, p, f, n, 1, pole.clone(), 1 - back);
    if (s.w) {
      const m = this.prop(s.w); if (s.w.id === 'dodol' && s.done) return;
      m.visible = true; a.bones[`${L}Hand`].getWorldPosition(o); m.position.copy(o).addScaledVector(f, 0.08);
      // Sapu dan helm menjulur searah ayunan: dari belakang menyapu ke depan.
      const turn = s.w.id === 'sapu' ? (1 - k) * -1.5 : 0; f.applyAxisAngle(DOWN, turn * side); m.quaternion.copy(q.setFromUnitVectors(DOWN, f));
    }
  }
  /** Copet menendang balik. */
  static shove(d: Deps, side: number): void { const v = d.player.vehicle; if (!v) return; v.speed *= 0.62; v.yaw += side * 0.16; d.player.rig.shake = 0.28; }
  static tire(g: Game): void { change(g.save, { energi: -0.04 }); }
}
