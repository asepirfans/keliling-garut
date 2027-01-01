import { Vector3 } from 'three/webgpu';
import { Gigit, Laku, Makan, Minum, type Wadah } from '../actor/laku.ts';
import { byId } from '../ui/hud.ts';
import type { Deps, Game } from './game.ts';

/** Potongan adegan: hasilkan detik untuk menunggu, atau fungsi yang ditunggu sampai bernilai benar. */
export type Script = Generator<number | (() => boolean), void, void>;
type Spot = [side: number, up: number, front: number];
const v = new Vector3(), head = new Vector3(), look = new Vector3(), want = new Vector3();

/** Menjalankan kegiatan sehari-hari langkah demi langkah: benda di tangan, kamera, bunyi, dan tombol percepat. */
export class Kegiatan {
  private script: Script | null = null;
  private left = 0;
  private until: (() => boolean) | null = null;
  private after: (() => void) | null = null;
  private fast = 1;
  private lens = 40;
  private cut = true;
  private spot: Spot = [0.8, 0.2, 1.2];
  private asked: Spot = this.spot;
  private choose = true;
  private aim: Spot = [0, 0.25, 0.2];
  private readonly eye = new Vector3();
  private readonly mark = new Vector3();
  private clock = 0;
  /** Tekanan tombol aksi yang diterima adegan, mis. memotong; tanpa ini tombol aksi mempercepat. */
  tap: (() => void) | null = null;
  hint = '';
  private readonly d: Deps;
  private readonly g: Game;
  constructor(d: Deps, g: Game) { this.d = d; this.g = g; }

  get on(): boolean { return !!this.script; }
  run(s: Script, done?: () => void): void {
    if (this.script) return;
    this.script = s; this.after = done ?? null; this.left = 0; this.until = null; this.fast = 1; this.cut = true; this.tap = null; this.hint = '';
    this.d.player.frozen = true;
    this.d.player.view = (dt) => this.film(dt);
  }
  /** Pasang kegiatan di tubuh Asep. */
  hands(l: Laku | null): void { this.d.player.actor.do(l); }
  /** Kamera terhadap badan: letaknya dan titik yang dilihat, dalam [kiri, atas pinggul, depan]. */
  shot(spot: Spot, aim: Spot = [0, 0.28, 0.15], lens = 40, cut = true): void { this.still = null; this.asked = spot; this.choose = true; this.aim = aim; this.lens = lens; this.cut = cut || this.cut; }
  /** Kamera tetap di titik dunia, tanpa mengikuti badan. */
  fix(eye: Vector3, aim: Vector3, lens = 44, cut = true): void { this.still = { eye, aim }; this.lens = lens; this.cut = cut || this.cut; }
  private still: { eye: Vector3; aim: Vector3 } | null = null;
  /** Pilih ulang sisi kamera setelah badan berpindah, mis. selesai duduk. */
  reframe(): void { this.choose = true; }

  private place(p: Spot, out: Vector3): Vector3 {
    const a = this.d.player.actor, s = Math.sin(a.yaw), c = Math.cos(a.yaw);
    a.bones.Hips.getWorldPosition(out);
    return out.set(out.x + p[0] * c + p[2] * s, out.y + p[1], out.z - p[0] * s + p[2] * c);
  }
  private film(dt: number): void {
    const { player, camera } = { player: this.d.player, camera: this.g.life.d.camera };
    this.clock += dt;
    this.place(this.aim, look);
    head.copy(look);
    if (this.still) look.copy(this.still.aim);
    if (this.choose && !this.still) {
      this.choose = false;
      this.spot = this.asked;
      // Pilih sisi yang tidak terhalang dinding.
      let best = -1, pick = this.spot;
      for (const s of [this.spot, [-this.spot[0], this.spot[1], this.spot[2]], [this.spot[0] * 1.5, this.spot[1], this.spot[2] * 0.35], [-this.spot[0] * 1.5, this.spot[1], this.spot[2] * 0.35], [this.spot[0] * 0.8, this.spot[1] + 0.35, -this.spot[2] * 0.8]] as Spot[]) {
        this.place(s, want); v.copy(want).sub(head); const l = v.length(), f = this.d.player.rig.free(head, v.normalize(), l, this.d.player.mover) / l;
        if (f > best + 0.04) { best = f; pick = s; }
        if (f > 0.97) break;
      }
      this.spot = pick;
    }
    if (this.still) want.copy(this.still.eye); else {
      this.place(this.spot, want);
      v.copy(want).sub(head); const l = v.length(), f = player.rig.free(head, v.normalize(), l + 0.1, player.mover);
      want.copy(head).addScaledVector(v, Math.max(Math.min(l, f - 0.1), 0.35));
    }
    want.x += Math.sin(this.clock * 0.5) * 0.03; want.y += Math.sin(this.clock * 0.37) * 0.02;
    const k = this.cut ? 1 : 1 - Math.exp(-2.6 * dt);
    this.cut = false;
    this.eye.lerp(want, k); this.mark.lerp(look, k);
    camera.position.copy(this.eye);
    camera.rotation.order = 'YXZ';
    camera.up.set(0, 1, 0);
    camera.lookAt(this.mark);
    if (Math.abs(camera.fov - this.lens) > 0.05) { camera.fov += (this.lens - camera.fov) * k; camera.updateProjectionMatrix(); }
    camera.updateMatrixWorld();
  }

  /** Dipanggil tiap bingkai, juga di dalam ruangan. */
  update(dt: number): void {
    if (!this.script) return;
    const { hud, input } = this.d;
    if (!hud.talking) {
      if (input.take('aksi')) { if (this.tap) this.tap(); else this.fast = 5; }
      hud.prompt(this.hint || (this.fast > 1 || this.tap ? '' : input.touch ? 'Percepat' : 'E: percepat'));
    }
    this.left -= dt * this.fast;
    let guard = 0;
    while (this.script && this.left <= 0 && (!this.until || this.until()) && guard++ < 20) {
      this.until = null;
      const n = this.script.next();
      if (n.done) { this.stop(); return; }
      if (typeof n.value === 'number') this.left = n.value; else this.until = n.value;
    }
  }
  private stop(): void {
    const { player } = this.d, done = this.after;
    this.script = null; this.after = null; this.tap = null; this.hint = '';
    this.hands(null); this.still = null;
    player.view = null; player.pinned = null;
    player.frozen = false;
    byId('masak').hidden = true;
    if (!player.vehicle && !player.resting && player.actor.posing) player.actor.play(null);
    done?.();
  }
  /** Lepas benda dengan halus lalu selesai. */
  *finish(): Script { const l = this.d.player.actor.doing; if (l) { l.ending = true; yield 0.34; } this.hands(null); }

  /** Makan sampai sekian suap, dengan bunyi yang cocok. */
  *bites(l: Laku, n: number, sound: 'crunch' | 'slurp' | 'gulp' | 'clink' | 'none' = 'clink'): Script {
    const { sound: s } = this.d;
    l.onBeat = () => { if (sound === 'crunch') s.crunch(); else if (sound === 'slurp') s.slurp(); else if (sound === 'gulp') s.gulp(); else if (sound === 'clink') s.clink(); };
    this.hands(l);
    const from = this.clock;
    yield () => l.count >= n || (this.fast > 1 && this.clock - from > 1.2);
  }

  /** Jajan di tempat: tangan yang tepat untuk tiap makanan. */
  *snack(id: string): Script {
    const near = [0.62, 0.42, 1.25] as Spot;
    this.shot(near, [0, 0.42, 0.1], 38);
    if (id === 'baksoaci' || id === 'basoaci' || id === 'cuanki') yield* this.bites(new Makan('kuah', 4), 4, 'slurp');
    else if (id === 'liwet') yield* this.bites(new Makan('nasi', 5), 5, 'clink');
    else if (id === 'goyobod') yield* this.bites(new Makan('goyobod', 4), 4, 'slurp');
    else if (id === 'sate') yield* this.bites(new Gigit('sate'), 4, 'none');
    else yield* this.bites(new Gigit(id === 'burayot' ? 'burayot' : id === 'dodol' ? 'dodol' : 'kerupuk'), 4, id === 'dorokdok' ? 'crunch' : 'none');
    yield* this.finish();
  }
  *sip(kind: Wadah, n = 3): Script {
    this.shot([0.6, 0.45, 1.2], [0, 0.44, 0.08], 38);
    yield* this.bites(new Minum(kind, n), n, 'gulp');
    yield 0.4;
    yield* this.finish();
  }
  /** Bilah api: jarumnya bolak-balik, tekan saat di daerah hijau. Hasil 0-1. */
  meter(show: boolean, pos = 0, a = 0, b = 0, label = ''): void {
    byId('masak').hidden = !show;
    if (!show) return;
    byId('masak-teks').textContent = label;
    byId('masak-jarum').style.left = `${pos * 100}%`;
    Object.assign(byId('masak-pas').style, { left: `${a * 100}%`, width: `${(b - a) * 100}%` });
  }
}
/** Titik dunia. */
export const di = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
