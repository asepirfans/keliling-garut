import { Color, CylinderGeometry, Matrix4, Mesh, MeshStandardNodeMaterial, Quaternion, SphereGeometry, Vector3, type Group, type Object3D } from 'three/webgpu';
import type { Actor } from './actor.ts';
import { susun, uap, type Barang } from './barang.ts';
import { rotateWorld } from './ik.ts';

type Side = 'Left' | 'Right';
type P3 = [number, number, number];
const v = () => new Vector3(), w1 = v(), w2 = v(), w3 = v(), F0 = v(), N0 = v(), L0 = v(), F1 = v(), N1 = v(), L1 = v(), q1 = new Quaternion(), q2 = new Quaternion(), m1 = new Matrix4(), m2 = new Matrix4();
const ease = (t: number): number => { const k = Math.min(Math.max(t, 0), 1); return k * k * (3 - 2 * k); };
const mix3 = (a: P3, b: P3, k: number): P3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
/** Rentang t di antara a dan b, dihaluskan, 0-1. */
const span = (t: number, a: number, b: number): number => ease((t - a) / (b - a));

/** Taruh telapak di titik ini: jari ke arah F, telapak menghadap N, jari menekuk sebesar `curl`. */
export function grasp(a: Actor, side: Side, palm: Vector3, F: Vector3, N: Vector3, curl: number, pole: Vector3, k = 1): void {
  const b = a.bones, s = side === 'Left' ? 1 : -1, H = b[`${side}Hand`];
  F1.copy(F).normalize(); N1.copy(N).addScaledVector(F1, -N.dot(F1)).normalize();
  w1.copy(palm).addScaledVector(F1, -0.078).addScaledVector(N1, -0.022);
  H.getWorldPosition(w2);
  w2.lerp(w1, k);
  a.reach(`${side}Arm`, w2.clone(), pole);
  H.getWorldPosition(w1);
  F0.copy(b[`${side}HandMiddle1`].getWorldPosition(w2)).sub(w1).normalize();
  L0.copy(b[`${side}HandIndex1`].getWorldPosition(w2)).sub(b[`${side}HandPinky1`].getWorldPosition(w3)).normalize();
  N0.crossVectors(F0, L0).multiplyScalar(s).normalize();
  L0.crossVectors(F0, N0); L1.crossVectors(F1, N1);
  q1.setFromRotationMatrix(m1.makeBasis(F0, N0, L0)).invert();
  q2.setFromRotationMatrix(m2.makeBasis(F1, N1, L1)).multiply(q1);
  rotateWorld(H, q1.identity().slerp(q2, k).clone());
  a.curl(side, curl * k);
}

/** Kegiatan satu orang: benda-benda yang ia pakai dan gerak tangannya, ditumpuk di atas pose badan. */
export abstract class Laku {
  t = 0;
  /** 0-1: seberapa jauh tangan sudah mengambil alih; dipakai saat mulai dan selesai. */
  mix = 0;
  ending = false;
  /** Sudah berapa suap, teguk, atau potongan. */
  count = 0;
  onBeat: ((n: number) => void) | null = null;
  protected readonly props = new Map<string, Object3D>();
  protected a!: Actor;
  private host: Object3D | null = null;

  protected abstract step(dt: number): void;
  protected add(name: string, o: Object3D): void { this.props.set(name, o); }
  protected get(name: string): Object3D { return this.props.get(name)!; }
  protected beat(): void { this.count++; this.onBeat?.(this.count); }

  update(a: Actor, dt: number): void {
    this.a = a;
    if (!this.host && a.root.parent) { this.host = a.root.parent; for (const o of this.props.values()) this.host.add(o); }
    this.t += dt;
    this.mix = Math.min(Math.max(this.mix + (this.ending ? -dt : dt) * 3.4, 0), 1);
    this.show(a.root.visible);
    this.step(dt);
  }
  show(on: boolean): void { for (const o of this.props.values()) o.visible = on && !o.userData.off; }
  dispose(): void { for (const o of this.props.values()) o.removeFromParent(); this.host = null; }

  /** Titik di ruang badan: x ke kiri, y di atas pinggul, z ke depan. */
  protected at(p: P3, out = v()): Vector3 { const h = this.a.bones.Hips.getWorldPosition(out), s = Math.sin(this.a.yaw), c = Math.cos(this.a.yaw); return h.set(h.x + p[0] * c + p[2] * s, h.y + p[1], h.z - p[0] * s + p[2] * c); }
  protected dir(x: number, y: number, z: number, out = v()): Vector3 { const s = Math.sin(this.a.yaw), c = Math.cos(this.a.yaw); return out.set(x * c + z * s, y, -x * s + z * c).normalize(); }
  protected mouth(out = v()): Vector3 { const h = this.a.bones.Head; h.getWorldPosition(out); h.getWorldQuaternion(q2); const e = this.a.bones.LeftEye.position; return out.add(w3.set(e.x - 0.088, e.y + 0.044, 0).applyQuaternion(q2).multiplyScalar(this.a.root.scale.y)); }
  /** Condongkan kepala (dan badan) ke depan. */
  protected bow(head: number, back = 0): void { const s = this.dir(1, 0, 0, w1).clone(); if (back) rotateWorld(this.a.bones.Spine1, q1.setFromAxisAngle(s, back * this.mix)); rotateWorld(this.a.bones.Neck, q1.setFromAxisAngle(s, head * 0.5 * this.mix)); rotateWorld(this.a.bones.Head, q1.setFromAxisAngle(s, head * 0.5 * this.mix)); }

  /** Telapak tangan di titik ini, jari ke arah F, telapak menghadap N. */
  protected hand(side: Side, palm: Vector3, F: Vector3, N: Vector3, curl = 1, pole?: Vector3): void { grasp(this.a, side, palm, F, N, curl, pole ?? this.dir((side === 'Left' ? 1 : -1) * 0.55, -1, -0.3, w3).clone(), ease(this.mix)); }
  /** Titik genggam tangan sekarang (setelah IK). */
  protected grip(side: Side, out = v()): Vector3 {
    const b = this.a.bones, s = side === 'Left' ? 1 : -1;
    b[`${side}Hand`].getWorldPosition(w1); b[`${side}HandMiddle1`].getWorldPosition(w2);
    F0.copy(w2).sub(w1); L0.copy(b[`${side}HandIndex1`].getWorldPosition(w3)).sub(b[`${side}HandPinky1`].getWorldPosition(out)); N0.crossVectors(F0, L0).multiplyScalar(s).normalize();
    return out.copy(w1).addScaledVector(F0, 0.92).addScaledVector(N0, 0.024);
  }
  /** Letakkan benda: titik nol di p, sumbu Z ke arah z, sumbu Y sedekat mungkin ke y. */
  protected lay(o: Object3D, p: Vector3, z: Vector3, y: Vector3): void { const Z = w1.copy(z).normalize(), X = w2.crossVectors(y, Z).normalize(), Y = w3.crossVectors(Z, X); o.position.copy(p); o.quaternion.setFromRotationMatrix(m1.makeBasis(X, Y, Z)); }
}

const UP = new Vector3(0, 1, 0);

export type Santap = 'piring' | 'nasigoreng' | 'nasi' | 'kuah' | 'mi' | 'goyobod';
/** Makan dengan sendok: piring di meja, atau mangkuk di tangan kiri. */
export class Makan extends Laku {
  private readonly table: Vector3 | null;
  private readonly fill: Object3D;
  private readonly total: number;
  private last = 0;
  readonly pace: number;
  /** `table` = letak piring di dunia; tanpa itu mangkuknya dipegang. */
  constructor(what: Santap, total = 6, table: Vector3 | null = null, pace = 2.7) {
    super();
    this.table = table; this.total = total; this.pace = pace;
    const flat = what === 'piring' || what === 'nasi' || what === 'nasigoreng', dish = flat ? susun('piring', what === 'nasigoreng' ? 'nasigoreng' : 'nasi') : what === 'goyobod' ? susun('goyobod') : susun(what === 'mi' ? 'mangkukbiru' : 'mangkuk', what);
    this.fill = dish.children[1] ?? dish.children[0];
    this.add('wadah', dish);
    this.add('sendok', susun('sendok', flat ? 'suap' : 'suapkuah'));
    if (what === 'kuah' || what === 'mi' || what === 'nasigoreng') this.add('uap', uap());
  }
  /** Warga: piringnya terisi lagi, makan terus. */
  endless = false;
  protected step(dt: number): void {
    if (this.endless && this.count >= this.total) this.count = 0;
    const c = (this.t % this.pace) / this.pace, up = span(c, 0.26, 0.5) * (1 - span(c, 0.62, 0.84)), eat = c > 0.5 && c < 0.62, seated = !!this.table;
    this.bow(0.16 + up * 0.1 - (seated ? 0 : 0.05), seated ? 0.1 + up * 0.05 : 0.03);
    const plate = this.table ?? this.at([0.05, 0.3, 0.27]), out = this.get('wadah');
    if (this.table) this.hand('Left', plate.clone().add(this.dir(1, 0, 0).multiplyScalar(0.17)).add(this.dir(0, 0, -1).multiplyScalar(0.04)).setY(plate.y + 0.03), this.dir(-0.35, 0, 1), this.dir(0, -1, 0), 0.25);
    else this.hand('Left', plate.clone().setY(plate.y - 0.004), this.dir(-0.62, 0.05, 0.75), UP, 0.35);
    out.position.copy(plate); out.rotation.y = this.a.yaw;
    if (!this.table) { this.grip('Left', w1); out.position.lerp(w1.clone().setY(w1.y + 0.004), 1 - this.mix); }
    const food = Math.max(1 - this.count / this.total, 0);
    if (this.fill !== out.children[0]) { this.fill.scale.set(0.45 + food * 0.55, Math.max(food, 0.12), 0.45 + food * 0.55); if (this.fill.userData.wet) this.fill.scale.set(1, 1, 1); this.fill.visible = food > 0.02; }
    // Ujung sendok: menyendok sambil sedikit memutar, lalu ke mulut.
    const scoop = span(c, 0.06, 0.24), top = this.table ? 0.035 : 0.062, low = plate.clone().add(this.dir(-1, 0, 0).multiplyScalar(0.025 - scoop * 0.04)).add(this.dir(0, 0, 1).multiplyScalar(0.02 - scoop * 0.045)).setY(plate.y + top + 0.01 - Math.sin(Math.min(c / 0.24, 1) * Math.PI) * 0.018);
    const tip = low.lerp(this.mouth().add(this.dir(-0.2, 0, 1).multiplyScalar(eat ? 0.004 : 0.02)), up);
    const D = this.dir(...mix3([0.35, -0.62, 0.5], [0.72, 0.06, -0.6], up)), palm = tip.clone().addScaledVector(D, -0.13);
    this.hand('Right', palm, this.dir(...mix3([0.55, -0.35, 0.75], [0.92, 0.12, -0.12], up)), this.dir(...mix3([0.35, -0.8, -0.3], [0.1, -0.35, -0.9], up)), 0.86);
    const s = this.get('sendok');
    this.lay(s, this.grip('Right'), tip.sub(this.grip('Right', w2.clone())).clone(), this.dir(0, 1, -0.1));
    s.children[1].visible = c > 0.16 && c < 0.56 && food > 0;
    this.props.get('uap')?.position.copy(plate).setY(plate.y + 0.06);
    const n = Math.floor(this.t / this.pace + 0.45);
    if (n > this.last) { this.last = n; this.beat(); }
    if (c > 0.6 || c < 0.2) this.a.talking = Math.max(this.a.talking, dt * 1.5); // mengunyah
  }
}

export type Wadah = 'teh' | 'cangkir' | 'botol' | 'kopi';
const TALL: Record<Wadah, [h: number, r: number]> = { teh: [0.1, 0.034], cangkir: [0.08, 0.039], botol: [0.198, 0.013], kopi: [0.13, 0.036] };
/** Minum dari gelas, cangkir, botol, atau gelas kopi. */
export class Minum extends Laku {
  private readonly kind: Wadah;
  private last = 0;
  private readonly total: number;
  constructor(kind: Wadah, total = 3) { super(); this.kind = kind; this.total = total; this.add('gelas', kind === 'teh' ? susun('gelas', 'teh') : susun(kind)); if (kind === 'teh' || kind === 'cangkir') this.add('uap', uap()); }
  protected step(): void {
    const T = 2.9, c = (this.t % T) / T, up = span(c, 0.1, 0.34) * (1 - span(c, 0.72, 0.94)), tip = span(c, 0.32, 0.46) * (1 - span(c, 0.62, 0.74)), [h, r] = TALL[this.kind];
    this.bow(0.05 - tip * 0.42);
    const th = 0.12 * up + tip * (this.kind === 'botol' ? 1.05 : 0.75) + (this.count / this.total) * tip * 0.3;
    const U = this.dir(0, Math.cos(th), -Math.sin(th)), W = this.dir(0, Math.sin(th), Math.cos(th)), high = this.mouth().addScaledVector(U, -h).addScaledVector(W, this.kind === 'botol' ? 0.004 : r * 0.92), low = this.at([-0.13, 0.27, 0.27]), base = low.lerp(high, up);
    const mid = base.clone().addScaledVector(U, this.kind === 'botol' ? 0.09 : h * 0.48), R = this.kind === 'botol' ? 0.033 : r;
    this.hand('Right', mid.clone().add(this.dir(-1, 0, 0).multiplyScalar(R + 0.006)), this.dir(0.45, 0.02, 0.9), this.dir(1, 0, 0.1), 0.62);
    const g = this.get('gelas');
    this.lay(g, base, W, U);
    if (this.kind === 'teh') { const k = Math.max(1 - this.count / this.total, 0.06); g.children[1].scale.set(1, k, 1); }
    this.props.get('uap')?.position.copy(base).setY(base.y + h);
    const n = Math.floor(this.t / T + 0.42);
    if (n > this.last) { this.last = n; this.beat(); }
  }
}

export type Camilan = 'sate' | 'kerupuk' | 'burayot' | 'dodol' | 'popcorn';
/** Camilan yang digigit langsung dari tangan; bungkusnya di tangan kiri. */
export class Gigit extends Laku {
  private readonly kind: Camilan;
  private last = 0;
  constructor(kind: Camilan) { super(); this.kind = kind; this.add('wadah', susun(kind === 'sate' ? 'pincuk' : kind === 'popcorn' ? 'popcorn' : 'bungkus')); this.add('isi', kind === 'sate' ? susun('sate', 'satekosong') : susun(kind === 'popcorn' ? 'kerupuk' : kind)); if (kind === 'sate') this.add('uap', uap()); }
  protected step(dt: number): void {
    const T = this.kind === 'sate' ? 2.5 : 2.1, c = (this.t % T) / T, up = span(c, 0.2, 0.44) * (1 - span(c, 0.62, 0.84)), pull = span(c, 0.5, 0.62), sate = this.kind === 'sate';
    this.bow(0.1 + up * 0.08);
    const box = this.at([0.08, 0.3, 0.27]), hold = this.get('wadah');
    if (sate) { this.hand('Left', box, this.dir(-0.6, 0.05, 0.75), UP, 0.3); hold.position.copy(box); hold.rotation.y = this.a.yaw + 0.4; } else { this.hand('Left', box.clone().add(this.dir(1, 0, 0).multiplyScalar(0.054)).setY(box.y + 0.06), this.dir(-0.3, 0.1, 0.9), this.dir(-1, 0, 0), 0.55); hold.position.copy(box); hold.rotation.y = this.a.yaw; }
    const len = sate ? 0.09 : 0.03, m = this.mouth().add(this.dir(0, 0, 1).multiplyScalar(0.012)).add(this.dir(-1, 0, 0).multiplyScalar(sate ? pull * 0.09 : 0));
    const tip = box.clone().setY(box.y + (sate ? 0.05 : 0.13)).lerp(m, up), D = this.dir(...mix3([0.5, -0.7, 0.4], sate ? [0.96, 0.02, -0.2] : [0.6, 0.15, -0.75], up));
    this.hand('Right', tip.clone().addScaledVector(D, -len - 0.02), this.dir(...mix3([0.5, -0.6, 0.6], [0.88, 0.3, -0.2], up)), this.dir(...mix3([0.5, -0.5, -0.6], [0.1, -0.5, -0.85], up)), 0.8);
    const s = this.get('isi');
    this.lay(s, this.grip('Right'), D, this.dir(0, 1, 0.1));
    const bitten = c > 0.56;
    if (sate) { s.children[0].visible = !bitten; s.children[1].visible = bitten; } else s.children[0].scale.setScalar(bitten ? 0.001 : 1);
    this.props.get('uap')?.position.copy(box).setY(box.y + 0.03);
    const n = Math.floor(this.t / T + 0.44);
    if (n > this.last) { this.last = n; this.beat(); }
    if (c > 0.6 || c < 0.18) this.a.talking = Math.max(this.a.talking, dt * 1.5);
  }
}

/** Memotong bumbu di talenan. `chop()` mengayun pisau sekali. */
export class Potong extends Laku {
  private readonly board: Vector3;
  private swing = 1;
  constructor(board: Vector3) { super(); this.board = board; this.add('talenan', susun('talenan')); this.add('bawang', susun('bawang')); this.add('irisan', susun('irisan')); this.add('pisau', susun('pisau')); }
  chop(): void { this.swing = 0; }
  protected step(dt: number): void {
    const before = this.swing;
    this.swing = Math.min(this.swing + dt * 4.2, 1);
    if (before < 0.5 && this.swing >= 0.5) this.beat();
    const b = this.board, lift = Math.sin(this.swing < 0.5 ? this.swing * Math.PI * 0.6 : (1 - this.swing) * Math.PI * 0.6 + 0.0) * 0.055, done = Math.min(this.count / 6, 1);
    this.bow(0.4, 0.14);
    const yaw = this.a.yaw, side = this.dir(1, 0, 0), front = this.dir(0, 0, 1);
    for (const n of ['talenan', 'bawang', 'irisan']) { const o = this.get(n); o.position.copy(b); o.rotation.y = yaw; }
    const raw = this.get('bawang'), cut = this.get('irisan');
    raw.position.copy(b).addScaledVector(side, 0.02 + done * 0.02).setY(b.y + 0.018); raw.scale.setScalar(Math.max(1 - done, 0.001));
    cut.position.copy(b).addScaledVector(side, -0.07); cut.scale.setScalar(0.25 + done * 0.95); cut.userData.off = !this.count;
    this.hand('Left', b.clone().addScaledVector(side, 0.095).setY(b.y + 0.05), this.dir(-0.75, -0.35, 0.5), this.dir(-0.25, -0.9, -0.1), 0.6);
    const D = this.dir(0.12, -0.05 + lift * 2.2, 1), tip = b.clone().addScaledVector(side, -0.005 - done * 0.012).addScaledVector(front, -0.09).setY(b.y + 0.05 + lift);
    this.hand('Right', tip.clone().addScaledVector(front, -0.05), this.dir(0.55, -0.25, 0.8), this.dir(0.75, -0.35, -0.3), 1);
    this.lay(this.get('pisau'), this.grip('Right').addScaledVector(D, 0.04), D, this.dir(0, 1, 0));
  }
}

/** Mengaduk masakan di wajan atau panci di atas api. */
export class Aduk extends Laku {
  private readonly pan: Vector3;
  /** 0-1: kecepatan aduk, dan matang 0-1 (warnanya makin cokelat lewat isi yang muncul). */
  speed = 1;
  heat = 1;
  private spin = 0;
  readonly soup: boolean;
  constructor(pan: Vector3, soup = false) {
    super(); this.pan = pan; this.soup = soup;
    this.add('api', susun('api')); this.add('wajan', soup ? susun('panci', 'mienamel') : susun('wajan', 'masakan')); this.add('spatula', susun('spatula')); this.add('uap', uap('uap')); this.add('asap', uap('asap'));
  }
  protected step(dt: number): void {
    const p = this.pan, before = this.spin, yaw = this.a.yaw;
    this.spin += dt * (1.2 + this.speed * 4.4);
    if (Math.floor(before / 6.283) !== Math.floor(this.spin / 6.283)) this.beat();
    this.bow(0.34, 0.08);
    const jig = this.soup ? 0 : Math.max(Math.sin(this.spin * 0.5), 0) * 0.012 * this.speed;
    this.get('api').position.copy(p); this.get('api').scale.setScalar(0.6 + this.heat * 0.5);
    const pan = this.get('wajan'), c = pan as Group;
    pan.position.copy(p).addScaledVector(this.dir(0, 0, 1), jig).setY(p.y + 0.03); pan.rotation.y = yaw + (this.soup ? 0 : 2.55);
    c.children[1].rotation.y = this.spin * 0.22; c.children[1].position.y = Math.abs(Math.sin(this.spin)) * 0.006 * this.speed;
    const r = this.soup ? 0.05 : 0.07, tip = p.clone().add(this.dir(Math.cos(this.spin), 0, Math.sin(this.spin)).multiplyScalar(r)).setY(p.y + (this.soup ? 0.09 : 0.065) + Math.max(Math.sin(this.spin * 2), 0) * 0.02), D = this.dir(0.22, -0.74, 0.55);
    this.hand('Right', tip.clone().addScaledVector(D, -0.28), this.dir(0.5, -0.5, 0.7), this.dir(0.7, -0.5, -0.45), 1);
    const g = this.grip('Right');
    this.lay(this.get('spatula'), g, tip.clone().sub(g), this.dir(0, 0.5, 1));
    if (this.soup) this.hand('Left', p.clone().add(this.dir(1, 0, 0).multiplyScalar(0.26)).add(this.dir(0, 0, -1).multiplyScalar(0.16)).setY(p.y + 0.04), this.dir(-0.2, 0, 1), this.dir(0, -1, 0), 0.3);
    else { const h = this.dir(Math.sin(2.55), 0, Math.cos(2.55)); this.hand('Left', p.clone().addScaledVector(h, 0.27).setY(p.y + 0.13), this.dir(-0.55, -0.1, 0.8), this.dir(-0.35, -0.9, -0.2), 1); }
    for (const [n, k] of [['uap', 1], ['asap', this.heat > 1.05 ? 1 : 0]] as const) { const o = this.get(n); o.position.copy(p).setY(p.y + 0.12); o.scale.setScalar(1.5); o.userData.off = !k; }
  }
}

/** Sikat gigi, lalu cuci muka dengan gayung. */
export class Basuh extends Laku {
  stage: 'sikat' | 'gayung' | 'handuk' = 'sikat';
  private readonly tub: Vector3;
  private last = 0;
  constructor(tub: Vector3) { super(); this.tub = tub; this.add('sikat', susun('sikat')); this.add('gayung', susun('gayung')); this.add('handuk', susun('handuk')); this.add('air', uap('air')); }
  protected step(): void {
    const m = this.mouth(), S = this.stage;
    for (const n of ['sikat', 'gayung', 'handuk'] as const) this.get(n).userData.off = n !== S;
    const drop = this.get('air');
    drop.userData.off = true;
    if (S === 'sikat') {
      const k = Math.sin(this.t * 15) * 0.017, tip = m.clone().add(this.dir(-1, 0, 0).multiplyScalar(0.012 + k)).add(this.dir(0, 0, 1).multiplyScalar(0.008)), D = this.dir(0.97, 0.02, -0.12);
      this.bow(0.1);
      this.hand('Right', tip.clone().addScaledVector(D, -0.1), this.dir(0.75, 0.55, -0.1), this.dir(0.15, -0.35, -0.95), 0.9);
      const g = this.grip('Right');
      this.lay(this.get('sikat'), g, tip.clone().sub(g), this.dir(0, 0, -1));
      if (Math.floor(this.t * 2.4) > this.last) { this.last = Math.floor(this.t * 2.4); this.beat(); }
      this.a.smile = 0.8;
    } else if (S === 'gayung') {
      const T = 2.3, c = (this.t % T) / T, up = span(c, 0.22, 0.52) * (1 - span(c, 0.76, 0.98)), pour = span(c, 0.52, 0.64) * (1 - span(c, 0.7, 0.8));
      this.bow(0.35 + up * 0.25, 0.16);
      const p = this.tub.clone().lerp(m.clone().add(this.dir(-0.35, 0.35, 0.75).multiplyScalar(0.17)), up), th = pour * 1.5, U = this.dir(0, Math.cos(th), -Math.sin(th)), W = this.dir(-0.75, Math.sin(th) * 0.66, Math.cos(th) * 0.66);
      this.hand('Right', p.clone().addScaledVector(W, 0.15).addScaledVector(U, 0.075), this.dir(0.7, 0.05, 0.5), this.dir(0.45, -0.3, -0.7), 1);
      this.lay(this.get('gayung'), p, W, U);
      this.hand('Left', m.clone().add(this.dir(0.45, -0.1, 0.8).multiplyScalar(up > 0.5 ? 0.09 : 0.2)), this.dir(-0.3, 0.95, -0.1), this.dir(-0.3, 0.1, -1), 0.15);
      drop.userData.off = pour < 0.2; drop.position.copy(m);
      const n = Math.floor(this.t / T + 0.42);
      if (n > this.last) { this.last = n; this.beat(); }
      this.a.wet = Math.min(this.a.wet + 0.004, 0.5);
    } else {
      const k = Math.sin(this.t * 8) * 0.045, h = this.a.bones.Head.getWorldPosition(v()).add(this.dir(0, 1, 0.1).multiplyScalar(0.17));
      this.bow(0.22);
      this.hand('Right', h.clone().add(this.dir(-0.09, 0, k).multiplyScalar(0.1)), this.dir(0.4, 0.5, -0.3), this.dir(0.5, -0.8, 0), 0.35);
      this.hand('Left', h.clone().add(this.dir(0.09, 0, -k).multiplyScalar(0.1)), this.dir(-0.4, 0.5, -0.3), this.dir(-0.5, -0.8, 0), 0.35);
      const t = this.get('handuk'); t.position.copy(h).addScaledVector(this.dir(0, 0, 1), k); t.rotation.set(0.1, this.a.yaw, k * 3, 'YXZ');
    }
  }
}

/** Memetik gitar di pangkuan sambil duduk. */
export class Gitar extends Laku {
  private chord = 0;
  constructor(mesh: Object3D) { super(); this.add('gitar', mesh); }
  protected step(): void {
    const g = this.get('gitar'), n = Math.floor(this.t / 1.6) % 4;
    if (n !== this.chord) { this.chord = n; this.beat(); }
    // Badan gitar di paha kanan, lehernya ke kiri agak naik.
    const neck = this.dir(0.93, 0.3, 0.12), face = this.dir(0.05, 0.18, 1), body = this.at([-0.33, 0.055, 0.2]);
    this.lay(g, body, face, neck);
    this.bow(0.2 + Math.sin(this.t * 3.9) * 0.05, 0.06);
    const s = Math.sin(this.t * 7.85), hole = body.clone().addScaledVector(neck, 0.27).addScaledVector(face, 0.075);
    this.hand('Right', hole.clone().addScaledVector(this.dir(0.2, 1, 0), 0.03 + s * 0.045).addScaledVector(neck, -0.03), this.dir(0.75, -0.55, 0.15), this.dir(0.05, 0.05, -1), 0.45, this.dir(-1, 0.1, 0.2));
    const fret = body.clone().addScaledVector(neck, [0.72, 0.62, 0.69, 0.58][n]).addScaledVector(face, 0.012);
    this.hand('Left', fret.addScaledVector(this.dir(0, -1, 0), 0.022), this.dir(-0.1, 0.8, 0.45), this.dir(-0.25, 0.45, -0.8), 0.7);
    this.a.smile = 0.5;
  }
}

/** Menonton TV sambil memegang remote; `press()` mengacungkannya. */
export class Remote extends Laku {
  private aim = 0;
  constructor() { super(); this.add('remote', susun('remote')); }
  press(): void { this.aim = 1; this.beat(); }
  protected step(dt: number): void {
    this.aim = Math.max(this.aim - dt * 0.9, 0);
    const k = ease(Math.min(this.aim * 2.2, 1)), D = this.dir(...mix3([0.2, 0.1, 0.9], [0.05, 0.22, 1], k));
    this.hand('Right', this.at(mix3([-0.16, 0.12, 0.3], [-0.12, 0.33, 0.44], k)), this.dir(0.1, 0.12, 1), this.dir(0.75, 0.55, -0.1), 0.65);
    this.lay(this.get('remote'), this.grip('Right'), D, UP);
  }
}

/** Mengetik di laptop di meja. */
export class Ketik extends Laku {
  private readonly keys: Vector3;
  constructor(keys: Vector3) { super(); this.keys = keys; }
  protected step(): void {
    this.bow(0.16, 0.08);
    for (const [side, s] of [['Left', 1], ['Right', -1]] as const) { const j = Math.max(Math.sin(this.t * 13 + s * 1.9) * Math.sin(this.t * 2.3 + s), 0) * 0.014; this.hand(side, this.keys.clone().add(this.dir(s * 0.075 + Math.sin(this.t * 1.7 + s) * 0.018, 0, 0.0001).multiplyScalar(0.075)).setY(this.keys.y + 0.035 + j), this.dir(-s * 0.15, -0.2, 1), this.dir(0, -1, -0.1), 0.42); }
    if (Math.floor(this.t * 5) > this.count) this.beat();
  }
}

/** Berdiri dengan tangan bersedekap. */
export class Sedekap extends Laku {
  protected step(): void {
    this.bow(0.24);
    this.hand('Left', this.at([0.06, 0.24, 0.14]), this.dir(-1, 0.05, 0.05), this.dir(0, 0, -1), 0.1);
    this.hand('Right', this.at([-0.02, 0.255, 0.165]), this.dir(1, 0.05, 0.02), this.dir(0, 0, -1), 0.2);
  }
}

/** Mengulurkan uang, atau mengambil benda dari rak. */
export class Ulur extends Laku {
  private readonly goal: Vector3 | null;
  private readonly item: Barang | null;
  private readonly back: boolean;
  /** `back` = bendanya dibawa pulang (mengambil), bukan diberikan. */
  constructor(item: Barang | null, goal: Vector3 | null = null, back = false) { super(); this.item = item; this.goal = goal; this.back = back; if (item) this.add('benda', susun(item)); }
  protected step(): void {
    const k = span(this.t, 0.1, 0.55) * (1 - span(this.t, 0.95, 1.5)), rest = this.at([-0.16, 0.2, 0.24]), far = this.goal ?? this.at([-0.08, 0.36, 0.52]), p = rest.lerp(far, k);
    this.hand('Right', p, this.dir(0.12, 0.08, 1), this.dir(0.5, this.back ? 0 : 0.85, 0), 0.5);
    if (!this.item) return;
    const o = this.get('benda');
    o.userData.off = this.back ? this.t < 0.72 : this.t > 0.85;
    this.lay(o, this.grip('Right'), this.dir(0.1, 0.1, 1), UP);
  }
}

// --- Pekerjaan warga
/** Menyapu jalan dengan sapu lidi. */
export class Sapu extends Laku {
  constructor() { super(); this.t = Math.random() * 4; this.add('sapu', susun('sapu')); }
  protected step(): void {
    const s = Math.sin(this.t * 2.6), top = this.at([-0.1 + s * 0.05, 0.42, 0.24]), D = this.dir(0.12 + s * 0.4, -1, 0.42);
    this.bow(0.35, 0.16);
    this.hand('Right', top, this.dir(0.6, -0.1, 0.8), this.dir(0.8, 0.1, -0.5), 1);
    this.hand('Left', top.clone().addScaledVector(D, 0.34), this.dir(-0.6, -0.1, 0.8), this.dir(-0.8, 0.1, -0.5), 1);
    this.lay(this.get('sapu'), top.addScaledVector(D, 0.12), this.dir(1, 0, 0.1), D.negate());
  }
}
/** Mengipasi bakaran sate dengan hihid. */
export class Kipas extends Laku {
  constructor() { super(); this.t = Math.random() * 4; this.add('hihid', susun('hihid')); this.add('asap', uap('asap')); }
  protected step(): void {
    const s = Math.sin(this.t * 13), p = this.at([-0.14, 0.2, 0.36]);
    this.bow(0.3, 0.1);
    this.hand('Right', p, this.dir(0.35, 0.05 + s * 0.28, 0.9), this.dir(0.9, 0.2, -0.3), 1);
    this.lay(this.get('hihid'), this.grip('Right'), this.dir(0.45, -0.15 + s * 0.55, 0.8), this.dir(0, 1, 0.3));
    this.hand('Left', this.at([0.2, 0.12, 0.4]), this.dir(-0.2, -0.4, 0.9), this.dir(0, -1, 0), 0.8);
    this.get('asap').position.copy(this.at([0.02, 0.12, 0.62]));
  }
}
/** Menyendok dan mengaduk kuah di gerobak. */
export class Sendok extends Laku {
  constructor(steam = true) { super(); this.t = Math.random() * 4; this.add('spatula', susun('spatula')); if (steam) this.add('uap', uap()); }
  protected step(): void {
    const a = this.t * 2.6, lift = Math.max(Math.sin(this.t * 0.7), 0) ** 3 * 0.12, tip = this.at([-0.05 + Math.cos(a) * 0.06, 0.06 + lift, 0.5 + Math.sin(a) * 0.05]), D = this.dir(0.2, -0.75, 0.5);
    this.bow(0.32, 0.08);
    this.hand('Right', tip.clone().addScaledVector(D, -0.28), this.dir(0.5, -0.5, 0.7), this.dir(0.7, -0.5, -0.45), 1);
    const g = this.grip('Right');
    this.lay(this.get('spatula'), g, tip.sub(g), this.dir(0, 0.5, 1));
    this.hand('Left', this.at([0.2, 0.1, 0.38]), this.dir(-0.2, -0.3, 0.9), this.dir(0, -1, 0), 0.4);
    const u = this.props.get('uap'); if (u) { u.position.copy(this.at([-0.05, 0.12, 0.55])); u.scale.setScalar(1.6); }
  }
}
/** Memutar kunci pas di mesin. */
export class Bengkel extends Laku {
  constructor() { super(); this.add('kunci', susun('kunci')); }
  protected step(): void {
    const s = Math.sin(this.t * 3.2), nut = this.at([-0.02, -0.2, 0.46]), D = this.dir(0.5 + s * 0.35, -0.1, 0.6);
    this.bow(0.5, 0.3);
    this.hand('Right', nut.clone().addScaledVector(D, -0.13), this.dir(0.6, -0.3, 0.7), this.dir(0.5, -0.7, -0.2), 1);
    this.lay(this.get('kunci'), this.grip('Right'), nut.clone().sub(this.grip('Right', v())), UP);
    this.hand('Left', nut.clone().add(this.dir(1, 0.3, 0).multiplyScalar(0.12)), this.dir(-0.4, -0.3, 0.8), this.dir(-0.5, -0.8, 0), 0.5);
  }
}

// --- Khas Garut
/** Mengaduk dodol di kawah dengan dayung panjang, dua tangan. `turn` = putaran sekarang (radian). */
export class Ngaduk extends Laku {
  private readonly pan: Vector3;
  turn = 0; speed = 0; heavy = 0; smoky = 0; fire = 0.5;
  private readonly dough: Mesh;
  private readonly tone = new Color();
  private readonly lump: Mesh;
  constructor(pan: Vector3) {
    super(); this.pan = pan;
    const m = new MeshStandardNodeMaterial({ roughness: 0.32 }), g = new CylinderGeometry(0.535, 0.4, 0.05, 28);
    this.dough = new Mesh(g, m); this.dough.receiveShadow = true;
    this.lump = new Mesh(new SphereGeometry(0.11, 14, 8).scale(1.7, 0.34, 1), m);
    this.add('adonan', this.dough); this.add('gumpal', this.lump); this.add('dayung', susun('dayung')); this.add('uap', uap()); this.add('asap', uap('asap')); this.add('api', susun('apikayu')); this.add('api2', susun('apikayu'));
  }
  /** 0 = santan dan gula, 1 = dodol matang. */
  ripe(k: number): void { (this.dough.material as MeshStandardNodeMaterial).color.copy(this.tone.set(k < 0.5 ? 0xcfaa6c : 0x4c2a12).lerp(new Color(k < 0.5 ? 0x4c2a12 : 0x1e0d05), (k % 0.5) * 2)); this.heavy = k; }
  protected step(dt: number): void {
    this.turn += dt * this.speed; this.smoky = Math.max(this.smoky - dt * 0.5, 0);
    const p = this.pan, c = Math.cos(this.turn), s = Math.sin(this.turn), y = p.y + 0.6 + this.heavy * 0.025, tip = p.clone().add(this.dir(1, 0, 0).multiplyScalar(s * 0.27)).add(this.dir(0, 0, 1).multiplyScalar(-c * 0.24)).setY(y + 0.02);
    // Badan ikut mengayun: condong saat mendorong, tegak saat menarik.
    this.bow(0.2, 0.16 - c * 0.12);
    const top = this.at([0.04 + s * 0.13, 0.36 - (0.5 - c * 0.5) * 0.05, 0.3 - c * 0.09]), D = tip.clone().sub(top).normalize();
    this.hand('Right', top, this.dir(0.65, 0.1, 0.75), this.dir(0.6, -0.4, -0.6), 1);
    this.hand('Left', top.clone().addScaledVector(D, 0.3), this.dir(-0.75, -0.05, 0.6), this.dir(-0.5, -0.3, -0.7), 1);
    this.lay(this.get('dayung'), tip.clone().addScaledVector(D, -0.86), D, this.dir(1, 0.2, 0));
    this.dough.position.set(p.x, y - 0.012, p.z); this.dough.scale.y = 1;
    this.lump.position.copy(tip).setY(y + 0.012 + this.heavy * 0.02); this.lump.rotation.y = this.a.yaw + this.turn; this.lump.scale.setScalar(0.7 + this.heavy * 0.65);
    for (const [n, k] of [['api', 0], ['api2', 1.2]] as const) { const o = this.get(n), f = 2.2 + this.fire * 4.4; o.position.copy(p).add(this.dir(Math.sin(k) * 0.1, 0, 0.5).multiplyScalar(0.5)).setY(p.y + 0.02); o.scale.set(f * 0.8, f, f * 0.8); o.rotation.y = k; }
    for (const [n, on] of [['uap', true], ['asap', this.smoky > 0]] as const) { const o = this.get(n); o.position.copy(p).setY(y + 0.08); o.scale.setScalar(n === 'asap' ? 4 : 3); o.userData.off = !on; }
  }
  override dispose(): void { super.dispose(); this.dough.geometry.dispose(); this.lump.geometry.dispose(); }
}

export type AlatCukur = 'semprot' | 'mesin' | 'gunting' | 'silet';
export type SisiKepala = 'atas' | 'kiri' | 'kanan' | 'belakang';
/** Mencukur orang yang duduk: alat di tangan kanan, sisir di kiri, dan potongan rambut berjatuhan selama alatnya jalan. */
export class Nyukur extends Laku {
  private readonly head: () => Vector3;
  /** Arah hadap orang yang dicukur. */
  private readonly facing: number;
  private readonly bits: { m: Mesh; v: number; x: number; z: number; live: boolean }[] = [];
  tool: AlatCukur = 'semprot'; side: SisiKepala = 'atas'; busy = false;
  private drop = 0;
  private stroke = 0;
  private readonly at0 = new Vector3();
  private fresh = true;
  constructor(head: () => Vector3, facing: number, hair = 0x17120f) {
    super(); this.head = head; this.facing = facing;
    for (const n of ['semprot', 'mesin', 'gunting', 'silet'] as const) this.add(n, susun(n));
    this.add('sisir', susun('sisir')); this.add('air', uap('air'));
    const g = new SphereGeometry(0.011, 5, 4).scale(1.7, 0.6, 0.8), m = new MeshStandardNodeMaterial({ color: hair, roughness: 0.9 });
    for (let i = 0; i < 18; i++) { const q = new Mesh(g, m); q.position.y = -99; this.bits.push({ m: q, v: 0, x: 0, z: 0, live: false }); this.add(`helai${i}`, q); }
  }
  /** Arah keluar dari kepala untuk sisi yang sedang dikerjakan. */
  outward(out = new Vector3()): Vector3 { const f = this.facing, s = Math.sin(f), c = Math.cos(f), [x, y, z] = { atas: [0, 1, -0.25], kiri: [1, 0.12, -0.15], kanan: [-1, 0.12, -0.15], belakang: [0, 0.1, -1] }[this.side]; return out.set(x * c + z * s, y, -x * s + z * c).normalize(); }
  protected step(dt: number): void {
    const h = this.head(), N = this.outward(), cutting = this.busy && this.tool !== 'semprot';
    this.stroke = this.busy ? (this.stroke + dt * (this.tool === 'silet' ? 0.6 : 1)) % 1 : this.stroke * (1 - Math.min(dt * 5, 1));
    const lift = (this.side === 'atas' ? 0 : this.stroke * 0.13 - 0.05), away = this.tool === 'semprot' ? 0.24 : this.busy ? 0.112 : 0.15, sway = this.side === 'atas' ? this.stroke * 0.1 - 0.05 : 0;
    const want = h.clone().addScaledVector(N, away).add(new Vector3(Math.sin(this.facing) * sway, lift + (this.busy && this.tool === 'mesin' ? Math.sin(this.t * 90) * 0.001 : 0), Math.cos(this.facing) * sway));
    if (this.fresh) { this.at0.copy(want); this.fresh = false; }
    const p = this.at0.lerp(want, 1 - Math.exp(-14 * dt)), D = this.side === 'atas' ? this.dir(0.15, -0.1, 1) : this.dir(0.15, 0.8, 0.45);
    this.bow(this.side === 'atas' ? 0.34 : 0.26, 0.08);
    this.hand('Right', p.clone().addScaledVector(D, -0.09).addScaledVector(N, 0.035), this.dir(0.5, 0.4, 0.75), N.clone().negate(), 0.88);
    for (const n of ['semprot', 'mesin', 'gunting', 'silet'] as const) this.get(n).userData.off = n !== this.tool;
    this.lay(this.get(this.tool), this.grip('Right').addScaledVector(D, 0.02), this.tool === 'semprot' ? N.clone().negate() : D, this.tool === 'semprot' ? UP : N);
    const mist = this.get('air'); mist.userData.off = !(this.busy && this.tool === 'semprot'); mist.position.copy(h).addScaledVector(N, 0.1); mist.scale.setScalar(1.4);
    const q = h.clone().add(this.dir(0.1, 0.09, -0.06).multiplyScalar(0.16)).setY(h.y + 0.1 + Math.sin(this.t * 1.3) * 0.02);
    this.hand('Left', q.clone().add(this.dir(0.5, 0.35, -0.6).multiplyScalar(0.05)), this.dir(-0.45, 0.35, 0.7), this.dir(-0.75, -0.35, 0.2), 0.75);
    this.lay(this.get('sisir'), this.grip('Left'), this.dir(-0.75, 0.1, 0.55), UP);
    this.drop -= dt;
    if (cutting && this.drop < 0) { this.drop = this.tool === 'mesin' ? 0.05 : 0.13; const b = this.bits.find((o) => !o.live); if (b) { const a = Math.random() * 6.28; b.live = true; b.v = 0; b.x = Math.sin(a) * 0.12 + N.x * 0.2; b.z = Math.cos(a) * 0.12 + N.z * 0.2; b.m.position.copy(p).addScaledVector(N, -0.02); b.m.rotation.set(a, a * 2, 0); } }
    for (const b of this.bits) if (b.live) { b.v += dt * 6; b.m.position.x += b.x * dt; b.m.position.z += b.z * dt; b.m.position.y -= b.v * dt; if (b.v > 3.6) { b.live = false; b.m.position.y = -99; } }
  }
}
/** Mengulurkan segenggam rumput. */
export class Jukut extends Laku {
  constructor() { super(); this.add('jukut', susun('jukut')); }
  protected step(): void { this.bow(0.3, 0.22); this.hand('Right', this.at([-0.1, 0.1, 0.52]), this.dir(0.1, -0.2, 1), this.dir(0.6, 0.6, 0), 0.9); this.lay(this.get('jukut'), this.grip('Right'), this.dir(0, 0.2, 1), UP); }
}
