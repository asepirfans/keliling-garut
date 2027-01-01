import { hemat } from '../core/berkas.ts';
import { Color, Group, type Mesh, Quaternion, Skeleton, SkinnedMesh, Sphere, Vector3, Vector4, type Bone, type MeshStandardMaterial, type MeshStandardNodeMaterial, type Texture } from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { lepas, loadGltf } from '../core/assets.ts';
import { loadKtx } from '../core/ktx.ts';
import { humanMaterial } from '../core/materials.ts';
import { Inertia, Motions, Pose, type Baked, type ClipInfo } from './motion.ts';
import female from './gerak_f.json';
import female2 from './gerak2_f.json';
import female3 from './gerak3_f.json';
import female4 from './gerak4_f.json';
import male from './gerak_m.json';
import male2 from './gerak2_m.json';
import male3 from './gerak3_m.json';
import male4 from './gerak4_m.json';
import { kresek, phone, umbrella } from './held.ts';
import type { Laku } from './laku.ts';
import { Raut, pisahMuka, splitFace, type Expression } from './raut.ts';
import { strands } from './helai.ts';
import { aimPole, rotateWorld, solveLimb } from './ik.ts';

export type ClipName = keyof typeof male | keyof typeof male2 | keyof typeof male3 | keyof typeof male4;
const INFO = { m: { ...male, ...male2, ...male3, ...male4 } as Record<ClipName, ClipInfo>, f: { ...female, ...female2, ...female3, ...female4 } as Record<ClipName, ClipInfo> };
export type Sex = 'm' | 'f';
export interface Model { scene: Group; material: MeshStandardNodeMaterial; motions: Motions; hip: number; sex: Sex; scale: number; overlays: Map<string, Map<string, Quaternion>>; textures: Texture[] }
/** Tekstur tajam untuk orang di dekat kamera; yang lama dibuang supaya memori GPU tetap kecil. */
const sharp = new Map<string, { textures: Texture[]; on: boolean }>();
export function focus(names: string[]): void {
  if (hemat) names = names.filter((n) => n.startsWith('asep')); // setengah MB per orang: di mode hemat hanya untuk pemain
  for (const [n, s] of sharp) if (s.on && !names.includes(n)) { swap(n, null); for (const t of s.textures) t.dispose(); sharp.delete(n); ready.get(n)?.scene.traverse((o) => { if (o instanceof SkinnedMesh && !o.name.endsWith('_lod1')) o.geometry.dispose(); }); }
  for (const n of names) {
    if (sharp.has(n) || !ready.has(n)) continue;
    const s = { textures: [] as Texture[], on: false };
    sharp.set(n, s);
    void Promise.all([loadKtx(`models/warga/${n}.ktx2`), loadKtx(`models/warga/${n}_n.ktx2`)]).then((t) => {
      if (sharp.get(n) !== s) { for (const q of t) q.dispose(); return; }
      t[0].anisotropy = 8; for (const q of t) lepas(q);
      s.textures = t; s.on = true;
      swap(n, t);
    }).catch(() => sharp.delete(n));
  }
}
const ready = new Map<string, Model>();
function swap(name: string, t: Texture[] | null): void {
  const m = ready.get(name), nodes = m?.material.userData.nodes as { albedo: { value: Texture }; detail: { value: Texture } } | undefined;
  if (!m || !nodes) return;
  nodes.albedo.value = t?.[0] ?? m.textures[0];
  nodes.detail.value = t?.[1] ?? m.textures[1];
}
const sets = new Map<Sex, Motions>();
/** Gerakan ngobrol, jalan, dan duduk yang lain: menyusul setelah permainan jalan. */
export async function gerakLain(): Promise<void> { await Promise.all([...sets].map(async ([s, m]) => m.tambah((await loadGltf(`gerak3_${s}.glb`)).animations))); }
const models = new Map<string, Promise<Model>>();

/** Gerakan dibagi semua orang sejenis; tinggi pinggulnya disesuaikan panjang kaki masing-masing. */
export function loadModel(name: string, sex: Sex, scale: number): Promise<Model> {
  let m = models.get(name);
  if (!m) {
    m = Promise.all([loadGltf(`warga/${name}.glb`), ...['gerak', 'gerak2', 'gerak4'].map((g) => loadGltf(`${g}_${sex}.glb`))]).then(([{ scene }, ...moves]) => {
      let material: MeshStandardNodeMaterial | null = null;
      const textures: Texture[] = [], bermimik: SkinnedMesh[] = [];
      scene.traverse((o) => {
        if (!(o instanceof SkinnedMesh)) return;
        if (!material) { const m = o.material as MeshStandardMaterial; textures.push(...[m.map, m.normalMap].filter((t) => t !== null)); material = humanMaterial(m); }
        o.material = material;
        if (o.morphTargetInfluences) { splitFace(o.geometry); o.updateMorphTargets(); bermimik.push(o); }
      });
      for (const o of bermimik) pisahMuka(o);
      const hip = scene.getObjectByName('Hips')!.position.y;
      let motions = sets.get(sex);
      if (!motions) sets.set(sex, motions = new Motions(new Map(moves.flatMap((g) => g.animations).map((c) => [c.name, c])), INFO[sex], scene));
      // Pose lengan dari satu saat dalam klip, untuk ditumpuk di atas gerak kaki (payung, main HP, jinjing tas).
      const overlays = new Map(['umbrella', 'text', 'bag'].map((n) => {
        const p = new Pose(motions.bones.length);
        p.sample(motions.get(n), 1.2);
        return [n, new Map(motions.bones.map((k, i) => [k, new Quaternion().fromArray(p.rot, i * 4)]))];
      }));
      const model = { scene: scene as Group, material: material!, motions, hip, sex, scale, overlays, textures };
      ready.set(name, model);
      return model;
    });
    models.set(name, m);
  }
  return m;
}

/** Lapisan benda yang hanya terlihat oleh kamera bayangan. */
export const SHADOW = 3;
const UP = new Vector3(0, 1, 0), v1 = new Vector3(), v2 = new Vector3(), v3 = new Vector3(), q1 = new Quaternion();
const damp = (a: number, b: number, k: number, dt: number): number => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => Math.min(Math.max(v, a), b);

const IDLES: ClipName[] = ['idle', 'idle', 'idle', 'look', 'breathe'];
/** Pose yang kedua telapaknya di tanah: tetap menapak dan mengikuti miringnya tanah. */
const BERDIRI = /^(idle|talk|listen|laugh|nod|wave|lambai|invite|text|telepon|omel|marah|tepuk|arah|salam|look|wait|breathe|umbrella|work|bag|sorak)\d?$/;
export type Walk = 'walk' | 'walk2' | 'walk3' | 'walk4' | 'walk5' ;
export type Item = 'umbrella' | 'phone' | 'kresek';
const LENGAN = [['LeftArm', 'LeftForeArm'], ['RightArm', 'RightForeArm']] as const;
const LEFT_ARM = ['LeftShoulder', 'LeftArm', 'LeftForeArm', 'LeftHand'], RIGHT_ARM = LEFT_ARM.map((n) => n.replace('Left', 'Right'));
const OVER: Record<Overlay, string[]> = { umbrella: LEFT_ARM, text: [...RIGHT_ARM, 'Neck', 'Head'], bag: RIGHT_ARM };
export type Overlay = 'umbrella' | 'text' | 'bag';

/**
 * Satu manusia. Penggeraknya (pemain, warga) menentukan posisi, laju, dan arah; di sini laju itu menjadi langkah
 * dengan fase yang pas, pergantian gerak dihaluskan inersia, dan telapak dikunci ke tanah.
 */
export class Actor {
  readonly root = new Group();
  readonly bones: Record<string, Bone> = {};
  /** Tinggi pinggul dalam meter dunia. */
  readonly hip: number;
  readonly sex: Sex;
  yaw = 0;
  /** Laju badan sebenarnya (m/dtk); fase langkah mengikutinya. */
  speed = 0;
  lookAt: Vector3 | null = null;
  talking = 0;
  smile = 0;
  /** 0 kering, 1 kuyup. */
  wet = 0;
  /** Seberapa pendek rambutnya sudah dicukur, 0-1: atas, kiri, kanan, belakang. */
  readonly trim = new Vector4(0, 0, 0, 0);
  ground: ((x: number, z: number) => number) | null = null;
  /** Gaya jalan orang ini, supaya kerumunan tidak seragam. */
  walk: Walk = 'walk';
  /** Kemiringan pijakan searah jalan (0,5 = tangga naik, -0,5 = turun). */
  slope = 0;
  private climb = 0;
  /** Letak di garis gaya langkah: 0 pelan, 1 jalan, 2 lari kecil, 3 lari; -1 = belum melangkah. */
  private gait = -1;
  /** Laju putar badan (radian/detik) dan arah hadap bingkai lalu. */
  private whirl = 0;
  private facing = NaN;
  private shear = 0;
  /** Sentakan badan karena terpukul: sumbu datar di dunia dan sisa ayunannya. */
  private readonly blow = new Vector3();
  private jolt = 0;
  private joltV = 0;
  /** Orientasi penuh (ikut miring kendaraan); null = tegak menurut yaw. */
  rig: Quaternion | null = null;
  overlay: Overlay | null = null;
  /** Raut wajah selama sekian detik; null = kembali mengikuti kegiatannya. */
  express(name: Expression | null, seconds = Infinity): void { this.raut.want = name; this.raut.left = seconds; }
  /** Mata tertutup, mis. saat tidur. */
  asleep = false;
  private chore: Laku | null = null;
  private over = 0;
  private held: { kind: Item; object: Group; bone: string } | null = null;
  private swing = { x: 0, z: 0, vx: 0, vz: 0, px: 0, pz: 0 };
  private overName: Overlay = 'umbrella';
  private readonly overlays: Model['overlays'];
  private near: SkinnedMesh;
  private far: SkinnedMesh;
  private readonly motions: Motions;
  private readonly list: Bone[];
  private readonly pose0: Pose;
  private readonly pose1: Pose;
  private readonly last: Pose;
  private readonly before: Pose;
  private readonly inertia: Inertia;
  /** Tinggi pinggul dalam satuan model, sebelum skala. */
  private readonly unit: number;
  private readonly feet = [0, 1].map(() => ({ ready: false, down: false, x: 0, z: 0, yaw: 0, ox: 0, oz: 0, turn: 0, step: 0, sx: 0, sz: 0, st: 0, floor: 0, lift: 0, world: NaN, vx: 0, vz: 0, wx: 0, wz: 0, px: 0, pz: 0, free: false, pitch: 0, roll: 0 }));
  private readonly eyes: Quaternion[] = [];
  private pose: ClipName | null = null;
  private once = false;
  private source = '';
  private moving = false;
  private lastDt = 1 / 60;
  private face: number | null = null;
  private lead = Math.random() < 0.5;
  private time = 0;
  private fade = 0.12;
  private phase = Math.random();
  private idle: ClipName = 'idle';
  private idleAt = 3 + Math.random() * 6;
  private reachDrop = 0;
  private lastSpeed = 0;
  private surge = 0;
  private readonly raut = new Raut();
  private clock = Math.random() * 100;
  /** Pusat batok kepala, dan rambut serta kain yang tertinggal di belakang gerak badan: ruang jala, dibaca material. */
  readonly crown = new Vector3(0, 1.6, 0);
  readonly sway = new Vector3();
  loose = 0;
  /** Kelopak menutup, 0-1. */
  lid = 0;
  private readonly drag = { at: new Vector3(), v: new Vector3(), pull: new Vector3(), pullV: new Vector3(), ready: false };
  private fly: Mesh | null | undefined = undefined;
  /** Napas: fase 0-1 dan sisa engah sesudah berlari. */
  private air = Math.random();
  private pant = 0;
  private wring = 0;
  /** Pegas badan: dada dan lengan tertinggal saat badan mulai, berhenti, atau berbelok, lalu berayun balik. */
  private readonly slack = { at: new Vector3(), v: new Vector3(), x: 0, z: 0, vx: 0, vz: 0, ready: false };
  private headYawV = 0;
  private headPitchV = 0;
  private eyePitch = 0;
  /** Lompatan mata: titik kecil yang dilihat di sekitar sasaran, pindah tiap beberapa ratus milidetik. */
  private readonly gaze = { yaw: 0, pitch: 0, next: 0, was: 0 };
  private headYaw = 0;
  private headPitch = 0;
  private eyeYaw = 0;
  private lean = 0;
  private twist = 0;
  private lastYaw = 0;
  private drop = 0;
  private skipped = 0;

  constructor(model: Model, tint?: Color) {
    const copy = clone(model.scene) as Group;
    this.root.add(copy);
    this.root.scale.setScalar(model.scale);
    this.motions = model.motions;
    this.unit = model.hip;
    this.overlays = model.overlays;
    this.sex = model.sex;
    this.hip = model.hip * model.scale;
    const meshes: SkinnedMesh[] = [];
    copy.traverse((o) => {
      if (o instanceof SkinnedMesh) meshes.push(o);
      else if ((o as Bone).isBone || o.name === 'Hips') this.bones[o.name] = o as Bone;
    });
    this.eyes = [this.bones.LeftEye.quaternion.clone(), this.bones.RightEye.quaternion.clone()];
    this.near = meshes.find((m) => !m.name.endsWith('_lod1') && m.name !== 'Muka')!;
    this.far = meshes.find((m) => m.name.endsWith('_lod1'))!;
    for (const m of meshes) {
      m.castShadow = m.name.endsWith('_lod1'); m.receiveShadow = true;
      m.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 1.5);
      if (tint) m.userData.tint = tint;
      m.userData.actor = this;
    }
    const n = this.motions.bones.length;
    this.list = this.motions.bones.map((k) => this.bones[k]);
    this.pose0 = new Pose(n); this.pose1 = new Pose(n); this.last = new Pose(n); this.before = new Pose(n);
    this.inertia = new Inertia(n);
    this.setLod(1);
  }

  /** Ganti badan dan baju tanpa mengganti rangka, jadi gerak yang sedang berjalan tidak terputus. */
  dress(model: Model): void {
    const next: SkinnedMesh[] = [], parent = this.near.parent!, level = this.near.visible ? 0 : 1, shadow = this.far.castShadow;
    model.scene.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      const m = new SkinnedMesh(o.geometry, model.material);
      m.name = o.name;
      m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
      m.bind(new Skeleton(o.skeleton.bones.map((b) => this.bones[b.name]), o.skeleton.boneInverses.map((i) => i.clone())), o.bindMatrix);
      m.bindMode = o.bindMode;
      Object.assign(m, { castShadow: shadow && m.name.endsWith('_lod1'), receiveShadow: true, boundingSphere: new Sphere(new Vector3(0, 0.9, 0), 1.5) });
      m.userData = this.near.userData;
      next.push(m);
    });
    this.fly?.removeFromParent(); this.fly = undefined;
    for (const old of [this.near, this.far, ...this.near.children as SkinnedMesh[]]) { old.skeleton?.dispose(); old.removeFromParent(); }
    const muka = next.find((m) => m.name === 'Muka'); this.near = next.find((m) => !m.name.endsWith('_lod1') && m.name !== 'Muka')!;
    parent.add(...next.filter((m) => m !== muka)); if (muka) this.near.add(muka);
    this.far = next.find((m) => m.name.endsWith('_lod1'))!;
    this.setLod(level);
  }

  /** Model halus hanya digambar kamera; bayangannya selalu dari model kasar (lapisan SHADOW, dilihat matahari saja). */
  setLod(level: 0 | 1): void { this.near.visible = level === 0; this.far.visible = level === 1 || this.far.castShadow; this.far.layers.set(level === 1 ? 0 : SHADOW); }
  shadow(on: boolean): void { this.near.castShadow = false; this.far.castShadow = on; this.far.visible = on || !this.near.visible; }
  /** Payung di tangan kiri atau HP di tangan kanan; null = tangan kosong. */
  hold(kind: Item | null, color?: number): void {
    if ((this.held?.kind ?? null) === kind) return;
    this.held?.object.removeFromParent();
    this.held = kind ? { kind, object: kind === 'umbrella' ? umbrella(color) : kind === 'kresek' ? kresek(color) : phone(), bone: kind === 'umbrella' ? 'LeftHand' : 'RightHand' } : null;
    if (this.held) this.root.add(this.held.object);
    this.overlay = kind === 'umbrella' ? 'umbrella' : kind === 'kresek' ? 'bag' : null;
  }
  get holding(): Item | null { return this.held?.kind ?? null; }
  /** 0-1: posisi dalam siklus langkah, untuk suara kaki. */
  get step(): number { return this.phase; }
  get posing(): ClipName | null { return this.pose; }
  /** Sedang berputar di tempat. */
  get rotating(): boolean { return this.face !== null; }

  /** Pose khusus (duduk, melambai). null = kembali ke gerak biasa. */
  play(name: ClipName | null, once = false, fade = 0.12, from = 0): void {
    if (this.pose === name && !once) return;
    this.start = from;
    if (once) this.source = this.source === name ? `${name}*` : this.source;
    this.pose = name;
    this.once = once;
    this.rate = 1;
    this.fade = fade;
    this.moving = false;
  }

  private start = 0;
  /** Kecepatan putar klip pose sekali jalan. */
  rate = 1;
  /** Pindahkan pusat badan ke pinggul klip sekarang tanpa ada bagian yang bergerak di layar. Mengembalikan geseran di dunia. */
  rebase(): { x: number; z: number } {
    const lx = this.last.hip[0], lz = this.last.hip[2], s = Math.sin(this.yaw), c = Math.cos(this.yaw), k = this.hip;
    for (const p of [this.last, this.before]) { p.hip[0] -= lx; p.hip[2] -= lz; }
    const out = { x: (lx * c + lz * s) * k, z: (lz * c - lx * s) * k };
    this.root.position.x += out.x; this.root.position.z += out.z;
    return out;
  }
  /** Detik berjalan di klip pose sekarang. */
  get clock01(): number { return this.time; }
  /** Lama klip pose sekarang. */
  length(name: ClipName): number { return this.motions.get(name).duration; }
  /** Letak pinggul (meter, ruang badan) di ujung klip. */
  hipAt(name: ClipName, end: boolean): Vector3 { const c = this.motions.get(name), i = (end ? c.n - 1 : 0) * 3; return new Vector3(c.hip[i], c.hip[i + 1], c.hip[i + 2]).multiplyScalar(this.hip); }
  /** Terpukul dari arah (x, z) dengan kekuatan 0-1. */
  hit(x: number, z: number, power: number): void { const l = Math.hypot(x, z) || 1; this.blow.set(z / l, 0, -x / l); this.joltV += power * 9; }

  /** Hadapkan badan ke arah ini; kaki melangkah kecil mengikuti. */
  turnTo(yaw: number): void { this.face = yaw; }

  /** Pilih sumber gerak bingkai ini dan cuplik posenya. Mengembalikan kontak telapak (bit 1 kiri, 2 kanan). */
  private evaluate(dt: number): number {
    const m = this.motions, out = this.pose0;
    this.time += dt * (this.pose && this.once ? this.rate : 1);
    let source: string;
    if (this.pose) source = this.pose;
    else {
      const s = this.speed / this.hip;
      // Batas berbeda untuk mulai dan berhenti supaya tidak bolak-balik di ambang.
      if (this.moving ? s < (this.surge < -0.6 ? 0.62 : 0.12) : s > 0.22 && this.surge > -0.6) { this.moving = !this.moving; if (this.moving) this.phase = this.lead ? 0.42 : 0.92; else this.idleAt = 4 + Math.random() * 5; }
      if (this.moving) source = 'langkah';
      else {
        this.idleAt -= dt;
        if (this.idleAt < 0) { this.idle = IDLES[Math.floor(Math.random() * IDLES.length)]; this.idleAt = 6 + Math.random() * 9; }
        source = this.idle;
      }
    }
    const change = source !== this.source;
    if (change) this.time = this.once || !this.pose ? this.start : Math.random() * m.get(source).duration;
    let contact = 3;
    if (source === 'langkah') {
      // Berputar di tempat juga butuh langkah: busur telapak di sekitar pinggul dihitung sebagai laju.
      const s = Math.max(this.speed, Math.min(Math.abs(this.whirl) * 0.15, 0.95)) / this.hip, walk = m.get(this.walk), stroll = m.get('stroll'), jog = m.get('santai'), run = m.get('lari');
      // Jalan dipercepat dulu sampai batas wajar, baru beralih ke lari; campuran jalan-lari sengaja sempit.
      const line = [stroll, walk, jog, run], want = s < walk.speed ? clamp((s - stroll.speed) / (walk.speed - stroll.speed), 0, 1) : s < 2.35 ? 1 + clamp((s - 2.05) / 0.3, 0, 1) : 2 + clamp((s - jog.speed) / (run.speed - jog.speed), 0, 1);
      // Letak di garis pelan-jalan-lari kecil-lari digeser bertahap: laju boleh melonjak, gayanya tetap berubah dalam beberapa ayunan lengan.
      if (this.gait < 0) this.gait = Math.min(want, 1); this.gait += clamp((want - this.gait) * (1 - Math.exp(-10 * dt)), -4.2 * dt, 4.2 * dt);
      const seat = Math.min(Math.floor(this.gait), 2), a = line[seat], b = line[seat + 1], k = this.gait - seat;
      // Tangga: campur langkah datar dengan klip naik atau turun menurut kemiringannya.
      this.climb = damp(this.climb, clamp((Math.abs(this.slope) - 0.1) / 0.18, 0, 1), 9, dt);
      const stair = m.get(this.slope >= 0 ? 'up' : 'down');
      const stride = (a.speed * a.duration * (1 - k) + b.speed * b.duration * k) * (1 - this.climb) + stair.speed * stair.duration * 1.12 * this.climb;
      this.phase = (this.phase + Math.min(Math.max(s, 0.3, (Math.abs(this.whirl) * 0.3) / this.hip) / stride, 1.75) * dt) % 1;
      const at = (c: Baked) => ((this.phase + c.phase0) % 1) * c.duration;
      out.sample(a, at(a));
      if (k > 0) { this.pose1.sample(b, at(b)); out.blend(this.pose1, k); }
      const c = k > 0.5 ? b : a;
      // Klip lari direkam sedikit melayang: turunkan sampai telapak tumpunya benar-benar menyentuh tanah.
      out.hip[1] -= Math.max(a.low * (1 - k) + b.low * k - m.sole - 0.004, 0) * (1 - this.climb);
      contact = c.contact[Math.min(Math.round(at(c) * 30), c.n - 1)];
      if (this.climb > 0.01) { this.pose1.sample(stair, at(stair)); out.blend(this.pose1, this.climb); if (this.climb > 0.5) contact = stair.contact[Math.min(Math.round(at(stair) * 30), stair.n - 1)]; }
      this.shear = stair.slope * this.climb;
      // Laju sangat rendah: langkah mengecil menuju pose berdiri.
      if (s < stroll.speed) { const w = 1 - s / stroll.speed; this.pose1.sample(m.get('idle'), 0); out.blend(this.pose1, w * w * 0.8); }
    } else {
      this.climb = this.shear = 0; this.gait = -1;
      const c = m.get(source.replace('*', ''));
      let t = this.time;
      if (this.once) t = Math.min(t, c.duration); else if (t > c.duration) { t -= c.duration; this.time = t; }
      out.sample(c, t);
    }
    source = source.replace('*', '');
    if (change && this.source) this.inertia.start(this.last, this.before, out, Math.max(this.lastDt, 1 / 120), this.pose ? this.fade : this.moving ? 0.085 : IDLES.includes(this.source as ClipName) ? 0.32 : 0.11);
    this.source = source;
    this.inertia.apply(out, dt);
    this.before.copy(this.last);
    this.last.copy(out);
    this.lastDt = dt;
    const names = m.bones, r = out.rot;
    for (let i = 0; i < names.length; i++) this.list[i].quaternion.fromArray(r, i * 4);
    this.bones.Hips.position.set(out.hip[0] * this.unit, out.hip[1] * this.unit, out.hip[2] * this.unit);
    return contact;
  }

  /** far = true: orang jauh, diperbarui dengan laju lebih rendah tanpa lapisan halus. */
  update(dt: number, far = false): void {
    this.clock += dt;
    if (far) {
      this.skipped += dt;
      if (this.skipped < 0.045) { this.place(); return; }
      dt = this.skipped;
      this.skipped = 0;
    }
    if (dt <= 0) { this.place(); return; }
    if (this.face !== null) {
      const d = wrap(this.face - this.yaw);
      this.yaw += clamp(d * (1 - Math.exp(-5 * dt)), -3.2 * dt, 3.2 * dt);
      if (Math.abs(d) < 0.03 || this.speed > 0.5) this.face = null;
    }
    this.whirl = Number.isFinite(this.facing) ? damp(this.whirl, wrap(this.yaw - this.facing) / Math.max(dt, 1 / 240), 18, dt) : 0; this.facing = this.yaw;
    const contact = this.evaluate(dt);
    this.stack(dt);
    if (!far) this.settle(dt);
    this.place();
    if (far) { this.feet.forEach((f) => { f.ready = false; }); this.chore?.show(false); return; }
    this.alive(dt);
    if (this.ground && (!this.pose || BERDIRI.test(this.pose))) this.plant(dt, contact); else this.feet.forEach((f) => { f.ready = false; });
    this.chore?.update(this, dt);
  }

  private place(): void {
    if (this.rig) this.root.quaternion.copy(this.rig); else this.root.rotation.set(0, this.yaw, 0);
    this.root.updateMatrixWorld(true);
    if (!this.held) return;
    // Benda dipegang tegak lurus di kepalan, bukan ikut miring tulang tangan.
    const { object, bone, kind } = this.held;
    this.bones[bone].getWorldPosition(v1);
    this.bones[`${bone}Middle1`]?.getWorldPosition(v2);
    this.root.worldToLocal(v1.lerp(v2, 0.75));
    object.position.copy(v1);
    if (kind === 'kresek') {
      // Kantong berayun seperti bandul, tertinggal saat badan mulai jalan atau berhenti.
      this.root.localToWorld(v2.copy(v1));
      const w = this.swing, h = Math.min(Math.max(this.lastDt, 1 / 120), 1 / 20), ax = v2.x - w.px, az = v2.z - w.pz;
      if (Math.hypot(ax, az) > 1) { w.px = v2.x; w.pz = v2.z; } else { w.vx += (-w.x * 38 - w.vx * 3.2) * h - ax * 2.1; w.vz += (-w.z * 38 - w.vz * 3.2) * h - az * 2.1; w.x = clamp(w.x + w.vx * h, -0.6, 0.6); w.z = clamp(w.z + w.vz * h, -0.6, 0.6); w.px = v2.x; w.pz = v2.z; }
      const c = Math.cos(this.yaw), s = Math.sin(this.yaw);
      object.rotation.set(-(w.x * s + w.z * c), 0.3, w.x * c - w.z * s);
    }
    if (kind === 'umbrella') { object.visible = this.over > 0.5; object.rotation.set(0.05 + this.speed * 0.035, 0, clamp(v1.x * 0.8, -0.2, 0.2)); }
    object.updateMatrixWorld(true);
  }

  /** Lapisan lengan: payung, main HP, atau tas, di atas gerak kaki apa pun. */
  private stack(dt: number): void {
    if (this.overlay && this.over < 0.02) this.overName = this.overlay;
    this.over = damp(this.over, this.overlay === this.overName ? 1 : 0, 6, dt);
    if (this.over < 0.01) return;
    const pose = this.overlays.get(this.overName)!, side = this.overName === 'umbrella' ? 'LeftHand' : 'RightHand';
    for (const [n, q] of pose) {
      if (!OVER[this.overName].includes(n) && !n.startsWith(side)) continue;
      this.bones[n]?.quaternion.slerp(q, n === 'Head' || n === 'Neck' ? this.over * 0.8 : this.over * 0.94);
    }
  }

  /** Berat badan pindah pelan dari satu kaki ke kaki lain saat berdiri; telapaknya tetap dikunci oleh plant. */
  private settle(dt: number): void {
    const still = !this.moving && !this.pose && !this.rig ? 1 : 0; this.stand = damp(this.stand, still, 2.5, dt); if (this.stand < 0.02) return;
    const t = this.clock * 0.21, k = Math.sin(t * 6.283 * 0.55 + Math.sin(t * 2.1) * 1.4), h = this.bones.Hips.position, u = this.stand / this.root.scale.x;
    h.x += Math.tanh(k * 1.6) * 0.017 * u; h.y -= Math.abs(k) * 0.0035 * u;
  }
  private stand = 0;
  /** Rambut, kain, dan helai lepas mengikuti kepala dengan jeda: pegas yang terlempar oleh percepatan, lalu berayun balik. */
  private trail(dt: number): void {
    const d = this.drag, h = Math.min(dt, 1 / 24), head = this.bones.Head.getWorldPosition(v1);
    if (!d.ready || d.at.distanceTo(head) > 1.5) { d.at.copy(head); d.v.set(0, 0, 0); d.pull.set(0, 0, 0); d.pullV.set(0, 0, 0); d.ready = true; }
    v2.copy(head).sub(d.at).divideScalar(Math.max(dt, 1 / 120)); d.at.copy(head);
    const jerk = v3.copy(v2).sub(d.v); d.v.copy(v2);
    d.pullV.addScaledVector(jerk, -0.085).addScaledVector(d.pull, -95 * h).multiplyScalar(Math.exp(-7.5 * h)); d.pull.addScaledVector(d.pullV, h);
    // Angin lawan saat bergerak: tertinggal tetap di belakang selama melaju.
    v3.copy(d.pull).addScaledVector(d.v, -0.0045); if (v3.length() > 0.05) v3.setLength(0.05);
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), k = 1 / this.root.scale.x; this.sway.set((v3.x * c - v3.z * s) * k, v3.y * 0.4 * k, (v3.x * s + v3.z * c) * k);
    this.loose = damp(this.loose, clamp(0.35 + d.v.length() * 0.35, 0, 1.6), 3, dt);
    this.crown.copy(head); this.crown.y += 0.09; this.near.worldToLocal(this.crown);
  }
  private flail(dt: number): void {
    const s = this.slack, b = this.bones, h = Math.min(dt, 1 / 24), p = this.root.position;
    if (!s.ready || Math.hypot(s.at.x - p.x, s.at.z - p.z) > 1 || this.rig) { s.at.copy(p); s.v.set(0, 0, 0); s.x = s.z = s.vx = s.vz = 0; s.ready = !this.rig; return; }
    const vx = (p.x - s.at.x) / Math.max(dt, 1 / 120), vz = (p.z - s.at.z) / Math.max(dt, 1 / 120), jx = clamp(vx - s.v.x, -0.6, 0.6), jz = clamp(vz - s.v.z, -0.6, 0.6); s.at.copy(p); s.v.set(vx, 0, vz);
    s.vx += -jx * 0.55 - s.x * 130 * h; s.vz += -jz * 0.55 - s.z * 130 * h; const e = Math.exp(-9.5 * h); s.vx *= e; s.vz *= e; s.x = clamp(s.x + s.vx * h, -0.16, 0.16); s.z = clamp(s.z + s.vz * h, -0.16, 0.16);
    const l = Math.hypot(s.x, s.z); if (l < 0.004 || this.chore) return;
    // Sumbu mendatar tegak lurus arah tertinggal: ujung lengan ikut terlempar ke arah itu.
    v1.set(-s.z / l, 0, s.x / l); const free = this.pose ? 0.5 : 1;
    rotateWorld(b.Spine2, q1.setFromAxisAngle(v1, -l * 0.35 * free));
    for (const n of LENGAN) { if (this.held && this.held.bone.startsWith(n[0].startsWith('Left') ? 'Left' : 'Right')) continue; rotateWorld(b[n[0]], q1.setFromAxisAngle(v1, l * 1.5 * free)); rotateWorld(b[n[1]], q1.setFromAxisAngle(v1, l * 1.1 * free)); }
  }
  /** Helai rambut lepas hanya untuk orang yang mengisi layar. */
  strands(on: boolean): void {
    if (on && this.fly === undefined) { this.fly = strands(this.near, this.sway); if (this.fly) this.bones.Head.add(this.fly); }
    if (this.fly) this.fly.visible = on && this.near.visible && this.trim.lengthSq() < 0.05;
  }

  private alive(dt: number): void {
    const b = this.bones, t = this.clock;
    const side = v3.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).clone();
    // Napas: tarik cepat, buang lebih panjang, jeda sebentar; dada terangkat, bahu ikut naik, kepala menahan tetap tegak.
    this.pant = Math.max(this.speed > 2.6 ? Math.min(this.pant + dt * 0.16, 1) : this.pant - dt * 0.055, 0);
    this.air = (this.air + dt * (this.asleep ? 0.18 : 0.25 + this.pant * 0.42 + Math.min(this.speed, 3) * 0.03)) % 1;
    const u = this.air, ease = (k: number) => k * k * (3 - 2 * k), full = u < 0.38 ? ease(u / 0.38) : u < 0.86 ? 1 - ease((u - 0.38) / 0.48) : 0, deep = 0.017 + this.pant * 0.03, front = v2.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)).clone();
    rotateWorld(b.Spine2, q1.setFromAxisAngle(side, -full * deep));
    rotateWorld(b.LeftShoulder, q1.setFromAxisAngle(front, full * deep * 1.5)); rotateWorld(b.RightShoulder, q1.setFromAxisAngle(front, -full * deep * 1.5));
    rotateWorld(b.Neck, q1.setFromAxisAngle(side, full * deep * 0.8));
    // Badan atas mengimbangi pindahnya berat, juga saat berpose sambil bicara.
    const lull = Math.sin(t * 0.72 + Math.sin(t * 0.31) * 1.7) * 0.011 * (this.speed < 0.3 ? 1 : 0.2);
    rotateWorld(b.Spine, q1.setFromAxisAngle(front, lull)); rotateWorld(b.Neck, q1.setFromAxisAngle(front, -lull * 0.8));
    if (this.joltV || Math.abs(this.jolt) > 0.002) {
      this.joltV += (-this.jolt * 120 - this.joltV * 13) * dt; this.jolt = clamp(this.jolt + this.joltV * dt, -0.55, 0.55);
      for (const [k, w] of [[b.Spine, 0.45], [b.Spine2, 0.5], [b.Head, 0.7]] as const) rotateWorld(k, q1.setFromAxisAngle(this.blow, this.jolt * w));
      if (Math.abs(this.jolt) < 0.002 && Math.abs(this.joltV) < 0.02) this.jolt = this.joltV = 0;
    }
    // Badan memulai belokan lebih dulu, lalu miring ke dalam.
    let turn = wrap(this.yaw - this.lastYaw) / Math.max(dt, 0.001);
    this.lastYaw = this.yaw;
    if (this.speed < 0.6) turn = 0;
    // Mulai jalan mencondongkan badan, mengerem menegakkannya.
    this.surge = damp(this.surge, clamp((this.speed - this.lastSpeed) / Math.max(dt, 0.001), -7, 7), 7, dt);
    this.lastSpeed = this.speed;
    if (Math.abs(this.surge) > 0.05) rotateWorld(b.Spine, q1.setFromAxisAngle(side, this.surge * 0.016));
    this.lean = damp(this.lean, clamp(-turn * this.speed * 0.02, -0.2, 0.2), 6, dt);
    this.twist = damp(this.twist, clamp(turn * 0.07, -0.3, 0.3), 7, dt);
    if (Math.abs(this.lean) > 0.002) rotateWorld(b.Spine, q1.setFromAxisAngle(v1.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)), this.lean));
    if (Math.abs(this.twist) > 0.002) rotateWorld(b.Spine2, q1.setFromAxisAngle(UP, this.twist));
    // Mata lebih dulu, kepala menyusul
    let yaw = Math.sin(t * 0.31) * 0.08 * Math.sin(t * 0.13), pitch = 0;
    if (this.lookAt) {
      b.Head.getWorldPosition(v1);
      v2.copy(this.lookAt).sub(v1);
      yaw = wrap(Math.atan2(v2.x, v2.z) - this.yaw);
      pitch = -Math.atan2(v2.y, Math.hypot(v2.x, v2.z));
      if (Math.abs(yaw) > 1.9) { yaw = 0; pitch = 0; }
    }
    // Mata melompat dulu; kepala menyusul dengan pegas yang sedikit kelewat lalu kembali.
    const g = this.gaze; if (t > g.next || t < g.next - 3) {
      const wide = this.lookAt ? 0.045 : 0.16, away = this.lookAt && Math.random() < 0.16; g.yaw = (Math.random() - 0.5) * (away ? 0.42 : wide); g.pitch = (Math.random() - 0.62) * (away ? 0.2 : wide * 0.9);
      g.next = t + (away ? 0.35 + Math.random() * 0.4 : 0.28 + Math.random() * Math.random() * 2.2); if (away) this.raut.nudge();
    }
    if (Math.abs(wrap(yaw - g.was)) > 0.35) this.raut.nudge(); g.was = yaw;
    const hy = clamp(yaw + g.yaw * 0.35, -1.25, 1.25), hp = clamp(pitch + g.pitch * 0.3, -0.45, 0.45), h = Math.min(dt, 1 / 24);
    this.headYawV += ((hy - this.headYaw) * 46 - this.headYawV * 10.5) * h; this.headYaw = clamp(this.headYaw + this.headYawV * h, -1.3, 1.3);
    this.headPitchV += ((hp - this.headPitch) * 46 - this.headPitchV * 10.5) * h; this.headPitch = clamp(this.headPitch + this.headPitchV * h, -0.5, 0.5);
    this.eyeYaw = damp(this.eyeYaw, clamp(yaw + g.yaw - this.headYaw * (this.lookAt ? 0.85 : 0.5), -0.42, 0.42), 38, dt);
    this.eyePitch = damp(this.eyePitch, clamp((this.lookAt ? pitch - this.headPitch : 0) + g.pitch, -0.22, 0.2), 38, dt);
    // Menoleh jauh memutar dada sedikit, bukan leher saja.
    const chest = clamp(this.headYaw, -1.1, 1.1) * (this.lookAt && !this.rig ? 0.2 : 0) * clamp(1.4 - this.speed * 0.3, 0.3, 1); this.wring = damp(this.wring, chest, 7, dt);
    if (Math.abs(this.wring) > 0.003) rotateWorld(b.Spine2, q1.setFromAxisAngle(UP, this.wring));
    for (const [bone, k] of [[b.Neck, 0.4], [b.Head, 0.6]] as const) {
      rotateWorld(bone, q1.setFromAxisAngle(UP, (this.headYaw * (this.lookAt ? 0.9 : 0.5) - this.wring) * k));
      if (this.lookAt) rotateWorld(bone, q1.setFromAxisAngle(side, this.headPitch * k));
    }
    this.flail(dt);
    if (!this.near.visible) return;
    this.trail(dt);
    const tremor = Math.sin(t * 41) * 0.0012;
    [b.LeftEye, b.RightEye].forEach((e, i) => { e.quaternion.copy(this.eyes[i]); e.updateMatrixWorld(true); rotateWorld(e, q1.setFromAxisAngle(UP, this.eyeYaw + tremor)); rotateWorld(e, q1.setFromAxisAngle(side, this.eyePitch)); });
    const w = (this.near.children[0] as SkinnedMesh | undefined)?.morphTargetInfluences ?? this.near.morphTargetInfluences;
    this.talking = Math.max(0, this.talking - dt);
    if (w) this.raut.update(dt, w, this.pose, this.talking > 0, this.smile, this.asleep), this.lid = w[0];
  }

  /**
   * Kunci telapak: selama kontak, ujung kaki diam di dunia walau badan berputar atau laju tidak pas dengan klip.
   * Saat berdiri, kaki yang tertinggal terlalu jauh melangkah kecil ke tempat barunya.
   */
  private plant(dt: number, contact: number): void {
    const b = this.bones, g = this.ground!, base = this.root.position.y, still = !this.moving, scale = this.root.scale.y;
    const legs = this.feet, hold = (still ? 0.42 : 0.3 + Math.min(Math.abs(this.whirl) / 6, 1) * 0.12) * scale, h = Math.max(dt, 1 / 240);
    legs.forEach((f, i) => {
      const s = i ? 'Right' : 'Left', toe = b[`${s}ToeBase`].getWorldPosition(v1), x = toe.x, z = toe.z, sole = this.motions.sole * this.hip;
      const rise = toe.y - base - sole - this.shear * ((x - this.root.position.x) * Math.sin(this.yaw) + (z - this.root.position.z) * Math.cos(this.yaw));
      // Saat berhenti, kaki yang masih di udara mendarat dulu baru dikunci; yang sudah menapak tidak diseret.
      const stand = still ? (f.down ? rise < 0.07 : rise < 0.022) : (contact & (1 << i)) !== 0, other = legs[1 - i];
      if (!stand || still) f.free = false;
      const down = stand && !f.free;
      if (f.ready && Math.abs(f.x - x) + Math.abs(f.z - z) > 4) f.ready = false; // baru dipindah jauh
      if (!f.ready) { Object.assign(f, { ready: true, down: false, ox: 0, oz: 0, turn: 0, step: 0, vx: 0, vz: 0, wx: 0, wz: 0, px: x, pz: z, x, z }); f.floor = g(x, z) - base; }
      // Menapak: laju mendaratnya diredam dalam sekejap, bukan dihentikan mendadak.
      if (down && !f.down) { f.x = x + f.ox; f.z = z + f.oz; f.yaw = this.yaw + f.turn; f.step = 0; f.wx = clamp((f.x - f.px) / h, -1.6, 1.6); f.wz = clamp((f.z - f.pz) / h, -1.6, 1.6); }
      f.down = down;
      let lift = 0; const ox = f.ox, oz = f.oz;
      if (down) {
        const fade = Math.exp(-42 * dt); f.x += (f.wx * (1 - fade)) / 42; f.z += (f.wz * (1 - fade)) / 42; f.wx *= fade; f.wz *= fade;
        const dx = f.x - x, dz = f.z - z, far = Math.hypot(dx, dz), twist = wrap(f.yaw - this.yaw);
        if (still && f.step <= 0 && (other.step <= 0.35 || !other.down) && other.down && (far > 0.075 || Math.abs(twist) > 0.4)) { f.step = 1; f.sx = dx; f.sz = dz; f.st = twist; }
        if (f.step > 0) {
          // Langkah kecil membetulkan kuda-kuda; makin jauh makin tinggi diangkat dan makin cepat.
          f.step = Math.max(f.step - dt / (0.34 - Math.min(Math.hypot(f.sx, f.sz) * 0.3, 0.08)), 0);
          const u = 1 - f.step, go = clamp((u - 0.12) / 0.76, 0, 1), k = 1 - go * go * (3 - 2 * go);
          f.ox = dx * k; f.oz = dz * k; f.turn = twist * k;
          lift = Math.sin(Math.min(u / 0.94, 1) * Math.PI) ** 0.8 * Math.min(0.04 + Math.hypot(f.sx, f.sz) * 0.24 + Math.abs(f.st) * 0.035, 0.11);
          if (f.step <= 0) { f.x = x; f.z = z; f.yaw = this.yaw; }
        } else if (far > hold || Math.abs(twist) > 1.15) {
          // Tertarik terlalu jauh: angkat dan langkahkan, asal kaki satunya menapak. Kalau tidak bisa, ikuti badan.
          if (!still && other.down) f.free = true;
          const k = Math.min(hold / Math.max(far, 1e-3), 1);
          f.ox = dx * k; f.oz = dz * k; f.turn = clamp(twist, -1.15, 1.15);
          f.x = x + f.ox; f.z = z + f.oz; f.yaw = this.yaw + f.turn;
        } else { f.ox = dx; f.oz = dz; f.turn = twist; }
        f.vx = clamp((f.ox - ox) / h, -2.5, 2.5); f.vz = clamp((f.oz - oz) / h, -2.5, 2.5);
      } else {
        // Baru diangkat: selisihnya diluruhkan pegas redam kritis yang meneruskan laju terakhir, dan baru bekerja penuh setelah telapak lepas dari tanah.
        const air = f.free ? 0.7 : clamp((rise + f.lift) / 0.04, 0, 1), y = 3 + air * 21, e = Math.exp(-y * dt), jx = f.vx + f.ox * y, jz = f.vz + f.oz * y;
        f.ox = e * (f.ox + jx * dt); f.oz = e * (f.oz + jz * dt); f.vx = e * (f.vx - jx * y * dt); f.vz = e * (f.vz - jz * y * dt); f.turn *= Math.exp(-(2 + air * 11) * dt);
      }
      // Kaki ayun tidak boleh menyapu tanah: makin cepat ia lewat, makin tinggi diangkat.
      const pass = Math.hypot(x + f.ox - f.px, z + f.oz - f.pz) / h;
      if (!down) lift = Math.max(lift, clamp((pass - 0.12) / 0.7, 0, 1) * 0.036 - Math.max(rise, 0));
      f.px = x + f.ox; f.pz = z + f.oz;
      // Jari tidak boleh masuk tanah, mis. saat peralihan pose.
      const tilt = this.shear * ((x - this.root.position.x) * Math.sin(this.yaw) + (z - this.root.position.z) * Math.cos(this.yaw)); // tinggi bidang miring klip di bawah kaki ini
      lift = Math.max(lift, this.motions.sole * this.hip - (toe.y - base - tilt));
      f.floor = damp(f.floor, clamp(g(x + f.ox, z + f.oz) - base, -0.7, 0.7) - tilt, this.climb > 0.3 ? 30 : 18, dt);
      if (this.climb > 0.3) {
        // Di tangga tinggi kaki dihitung langsung di ruang dunia: menapak persis di anak tangga, dan yang melayang lewat di atas bibirnya.
        const w = this.slope > 0 ? 0.26 : -0.1, sole = this.motions.sole * this.hip, here = g(x + f.ox, z + f.oz), ahead = down ? here : Math.min(g(x + f.ox + Math.sin(this.yaw) * w, z + f.oz + Math.cos(this.yaw) * w), base + 0.75), top = Math.max(here, ahead);
        f.world = Math.max(Number.isFinite(f.world) ? damp(f.world, top, top > f.world ? 24 : 13, dt) : here, here);
        f.floor = f.world + sole + Math.max(toe.y - base - tilt - sole, down ? 0 : 0.025) * (down ? 0.3 : 0.75) - toe.y;
        f.lift = 0;
      } else f.world = NaN, f.lift = lift > f.lift ? lift : damp(f.lift, lift, 25, dt);
    });
    this.drop = damp(this.drop, Math.min(legs[0].floor, legs[1].floor, 0), 10, dt);
    v3.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    const goals = legs.map((f, i) => {
      // Yang dikunci ujung kaki, sedangkan telapak diputar di pergelangan: pergelangannya digeser supaya ujungnya tetap di tempat.
      const s = i ? 'Right' : 'Left', ankle = b[`${s}Foot`].getWorldPosition(new Vector3()), toe = b[`${s}ToeBase`].getWorldPosition(v1), ax = toe.x - ankle.x, az = toe.z - ankle.z, c = Math.cos(f.turn), n = Math.sin(f.turn);
      // Telapak mengikuti miringnya tanah: tumit dan ujung kaki sama-sama menempel, kecuali di bibir undakan.
      const tx = toe.x + f.ox, tz = toe.z + f.oz, hx = tx - (ax * c + az * n) * 1.25, hz = tz - (az * c - ax * n) * 1.25, long = Math.max(Math.hypot(tx - hx, tz - hz), 0.05), sx = (tz - hz) / long, sz = -(tx - hx) / long;
      const up = g(tx, tz) - g(hx, hz), lean = g(tx + sx * 0.06, tz + sz * 0.06) - g(tx - sx * 0.06, tz - sz * 0.06), near = this.climb > 0.3 ? 0 : 1 - clamp((toe.y - base - this.motions.sole * this.hip) / 0.09, 0, 1);
      f.pitch = damp(f.pitch, Math.abs(up) < 0.1 ? clamp(Math.atan2(up, long), -0.45, 0.45) * near : 0, 16, dt); f.roll = damp(f.roll, Math.abs(lean) < 0.05 ? clamp(Math.atan2(lean, 0.12), -0.3, 0.3) * near : 0, 16, dt);
      return ankle.add(v2.set(f.ox + ax - (ax * c + az * n), f.floor + f.lift - Math.sin(f.pitch) * long * 0.8, f.oz + az - (az * c - ax * n)));
    });
    // Turunkan pinggul secukupnya agar kaki terjauh tetap sampai tanpa lurus kaku.
    let need = 0;
    goals.forEach((t, i) => {
      const s = i ? 'Right' : 'Left', hip = b[`${s}UpLeg`].getWorldPosition(v1), knee = b[`${s}Leg`].getWorldPosition(v2), l = (hip.distanceTo(knee) + knee.distanceTo(b[`${s}Foot`].getWorldPosition(v2.clone()))) * 0.996;
      const h = Math.hypot(t.x - hip.x, t.z - hip.z), reach = Math.sqrt(Math.max(l * l - h * h, 0.01));
      need = Math.min(need, t.y + reach - hip.y);
    });
    this.reachDrop = damp(this.reachDrop, clamp(need, still ? -0.16 : this.climb > 0.3 ? -0.2 : -0.05, 0), 22, dt);
    b.Hips.position.y += Math.min(this.drop, this.reachDrop) / scale;
    b.Hips.updateMatrixWorld(true);
    legs.forEach((f, i) => {
      const s = i ? 'Right' : 'Left', foot = b[`${s}Foot`], keep = foot.getWorldQuaternion(new Quaternion());
      solveLimb(b[`${s}UpLeg`], b[`${s}Leg`], foot, goals[i], v3, 1, 0.022);
      if (f.turn) keep.premultiply(q1.setFromAxisAngle(UP, f.turn));
      if (Math.abs(f.pitch) > 0.004 || Math.abs(f.roll) > 0.004) { const w = this.yaw + f.turn; keep.premultiply(q1.setFromAxisAngle(v1.set(Math.cos(w), 0, -Math.sin(w)), -f.pitch)); keep.premultiply(q1.setFromAxisAngle(v1.set(Math.sin(w), 0, Math.cos(w)), f.roll)); }
      foot.getWorldQuaternion(q1);
      rotateWorld(foot, keep.multiply(q1.invert()));
    });
  }

  /** Mulai kegiatan dengan benda di tangan; null = lepaskan. */
  do(l: Laku | null): void { if (this.chore === l) return; this.chore?.dispose(); this.chore = l; }
  get doing(): Laku | null { return this.chore; }
  /** Tekuk jari satu tangan, 0 = terbuka, 1 = mengepal. */
  curl(side: 'Left' | 'Right', k: number): void {
    const L = `${side}Hand`;
    for (const [n, q] of this.overlays.get(side === 'Left' ? 'umbrella' : 'bag')!) if (n !== L && n.startsWith(L)) this.bones[n]?.quaternion.slerp(q, k);
  }

  /** Kepalkan jari, mis. menggenggam setang. */
  fist(): void {
    for (const [n, q] of this.overlays.get('umbrella')!) {
      if (n === 'LeftHand' || !n.startsWith('LeftHand')) continue;
      this.bones[n]?.quaternion.copy(q);
      this.bones[n.replace('Left', 'Right')]?.quaternion.set(q.x, -q.y, -q.z, q.w); // tangan kanan = cermin tangan kiri
    }
  }

  /** Tempelkan tangan/kaki ke titik dunia, mis. setang dan pijakan motor. */
  reach(limb: 'LeftArm' | 'RightArm' | 'LeftUpLeg' | 'RightUpLeg', target: Vector3, pole: Vector3): void {
    const s = limb.startsWith('Left') ? 'Left' : 'Right', b = this.bones;
    const [u, l, e] = limb.endsWith('Arm') ? [b[`${s}Arm`], b[`${s}ForeArm`], b[`${s}Hand`]] : [b[`${s}UpLeg`], b[`${s}Leg`], b[`${s}Foot`]];
    solveLimb(u, l, e, target, pole);
    aimPole(u, l, e, pole);
  }

  dispose(): void {
    this.chore?.dispose(); this.chore = null;
    for (const m of [this.near, this.far, ...this.near.children as SkinnedMesh[]]) m.skeleton?.dispose();
    this.root.removeFromParent();
  }
}
