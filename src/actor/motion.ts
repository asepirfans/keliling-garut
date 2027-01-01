import { Quaternion, Vector3, type AnimationClip, type Object3D } from 'three/webgpu';

export interface ClipInfo { speed: number; duration: number; move?: number[]; turn?: number[]; slope?: number; fly?: number[] }
/** Klip yang sudah dicuplik rata 30 fps, supaya pose bisa dibaca di waktu mana pun tanpa AnimationMixer. */
export interface Baked { n: number; duration: number; speed: number; /** 16 bit per sumbu, dinormalkan lagi saat dicuplik. */ rot: Int16Array; hip: Float32Array; contact: Uint8Array; phase0: number;
  /** Kemiringan jalur klip (tangga); 0 = datar. Tinggi kaki di klip dihitung terhadap bidang miring ini. */
  slope: number; fly: number[] | null;
  /** Tinggi khas jari kaki saat menapak di klip ini (satuan tinggi pinggul). */
  low: number }
const FPS = 30;
const GAITS = new Set(['stroll', 'walk', 'walk2', 'walk3', 'walk4', 'walk5', 'jog', 'run', 'santai', 'lari', 'up', 'down']);
type Track = { name: string; createInterpolant(r: Float32Array): { evaluate(t: number): Float32Array } };

/** Kumpulan gerak satu jenis kelamin. Klip dicuplik saat pertama dipakai. */
export class Motions {
  readonly bones: string[] = [];
  /** Tinggi sendi jari kaki saat menapak (satuan tinggi pinggul). */
  sole = 0;
  private readonly baked = new Map<string, Baked>();
  private readonly clips: Map<string, AnimationClip>;
  private readonly info: Record<string, ClipInfo>;
  private readonly leg: { chain: number[]; offset: Vector3[] }[];

  constructor(clips: Map<string, AnimationClip>, info: Record<string, ClipInfo>, rest: Object3D) {
    this.clips = clips; this.info = info;
    for (const t of clips.values().next().value!.tracks) if (t.name.endsWith('.quaternion')) this.bones.push(t.name.split('.')[0]);
    const hip = rest.getObjectByName('Hips')!.position.y;
    this.leg = ['Left', 'Right'].map((s) => { 
      // Rantai dibaca dari rangka: di Rocketbox paha menempel ke tulang punggung, bukan ke pinggul.
      const names: string[] = [];
      for (let o = rest.getObjectByName(`${s}ToeBase`)!; o.name !== 'Hips'; o = o.parent!) names.unshift(o.name);
      return { chain: names.map((n) => this.bones.indexOf(n)), offset: names.map((n) => rest.getObjectByName(n)!.position.clone().divideScalar(hip)) }; });
    this.get('idle');
  }

  /** Gerakan tambahan yang menyusul diunduh. */
  tambah(clips: AnimationClip[]): void { for (const c of clips) if (!this.clips.has(c.name)) this.clips.set(c.name, c); }
  punya(name: string): boolean { return this.clips.has(name); }
  /** Cuplik satu klip yang belum siap; false kalau semua sudah. */
  warm(names: string[]): boolean {
    const n = names.find((k) => !this.baked.has(k) && this.clips.has(k));
    if (n) this.get(n);
    return !!n;
  }

  get(name: string): Baked {
    let b = this.baked.get(name);
    // Belum sampai: pakai saudaranya dulu (walk3 -> walk), lalu diam.
    if (!b && !this.clips.has(name)) { const s = name.replace(/\d$/, ''); return this.get(s !== name && this.clips.has(s) ? s : 'idle'); }
    if (!b) { b = this.bake(name); this.baked.set(name, b); this.clips.get(name)!.tracks.length = 0; } // cuplikannya sudah jadi, klip aslinya tidak dibaca lagi
    return b;
  }

  private bake(name: string): Baked {
    const clip = this.clips.get(name)!, info = this.info[name], asli = Math.max(Math.round(info.duration * FPS) + 1, 2), B = this.bones.length;
    // Duduk rendah: rekamannya cuma 0,9 detik dan badannya terayun 20 cm. Diam di tengahnya, bergeser sedikit dan pelan, ujungnya menyambung.
    const diam = name === 'sit_low', n = diam ? 6 * FPS + 1 : asli, duration = diam ? 6 : info.duration, di = (f: number) => (diam ? info.duration * (0.5 + 0.05 * Math.sin((f / (n - 1)) * Math.PI * 2)) : Math.min(f / FPS, info.duration));
    const rot = new Float32Array(n * B * 4), hip = new Float32Array(n * 3);
    for (const t of clip.tracks as unknown as Track[]) {
      const [bone, kind] = t.name.split('.'), at = t.createInterpolant(new Float32Array(kind === 'quaternion' ? 4 : 3)), k = this.bones.indexOf(bone);
      for (let f = 0; f < n; f++) {
        const v = at.evaluate(di(f));
        if (kind === 'position') hip.set(v, f * 3); else { const l = Math.hypot(v[0], v[1], v[2], v[3]) || 1; for (let c = 0; c < 4; c++) rot[(f * B + k) * 4 + c] = v[c] / l; }
      }
    }
    // Kontak telapak: ujung kaki rendah dan hampir diam di ruang dunia.
    const feet = this.leg.map(({ chain, offset }) => {
      const toe: Vector3[] = [], q = new Quaternion(), r = new Quaternion(), h = this.bones.indexOf('Hips');
      for (let f = 0; f < n; f++) {
        const read = (k: number) => r.fromArray(rot, (f * B + k) * 4);
        const p = new Vector3().fromArray(hip, f * 3);
        p.z += info.speed * (f / FPS);
        q.copy(read(h));
        chain.forEach((k, i) => { p.add(offset[i].clone().applyQuaternion(q)); q.multiply(read(k)); });
        toe.push(p);
      }
      return toe;
    });
    const contact = new Uint8Array(n), low = Math.min(...feet.flat().map((p) => p.y)), quick = GAITS.has(name) ? 0.35 + info.speed * 0.16 : 0.5, slope = info.slope ?? 0;
    if (name === 'idle') this.sole = low;
    feet.forEach((toe, s) => {
      for (let f = 0; f < n; f++) {
        const a = toe[Math.max(f - 1, 0)], b = toe[Math.min(f + 1, n - 1)], v = Math.hypot(b.x - a.x, b.z - a.z) * FPS / (Math.min(f + 1, n - 1) - Math.max(f - 1, 0));
        if (v < quick && (slope || toe[f].y < low + 0.045)) contact[f] |= 1 << s;
      }
    });
    // Fase nol semua gaya langkah = kaki kiri mulai menapak, jadi jalan dan lari bisa dicampur tanpa kaki bersilangan.
    let phase0 = 0;
    if (GAITS.has(name)) {
      let best = 0;
      for (let f = 0; f < n - 1; f++) { let l = 0; while (l < n && contact[(f + l) % (n - 1)] & 1) l++; if (l > best) { best = l; phase0 = f / (n - 1); } }
    }
    // Tinggi khas jari kaki selama menapak: nilai tengahnya, jadi tolakan ujung kaki tidak ikut dihitung.
    const plant = feet.flatMap((toe, s) => toe.filter((_, f) => contact[f] & (1 << s)).map((p) => p.y)).sort((a, b) => a - b);
    return { rot: Int16Array.from(rot, (v) => Math.round(v * 32767)), low: plant[Math.floor(plant.length / 2)] ?? low, n, duration, speed: info.speed, hip, contact, phase0, slope, fly: info.fly ?? null };
  }
}

/** Satu pose: rotasi lokal tiap tulang dan posisi pinggul (satuan tinggi pinggul). */
export class Pose {
  readonly rot: Float32Array;
  readonly hip = new Float32Array(3);
  constructor(bones: number) { this.rot = new Float32Array(bones * 4); }
  copy(p: Pose): void { this.rot.set(p.rot); this.hip.set(p.hip); }

  sample(c: Baked, time: number): void {
    const f = Math.min(Math.max(time * FPS, 0), c.n - 1.001), i = Math.floor(f), k = f - i, n = this.rot.length, a = i * n, b = a + n;
    for (let j = 0; j < n; j += 4) nlerp(c.rot, a + j, c.rot, b + j, k, this.rot, j);
    for (let j = 0; j < 3; j++) this.hip[j] = c.hip[i * 3 + j] * (1 - k) + c.hip[i * 3 + 3 + j] * k;
  }
  blend(p: Pose, k: number): void {
    for (let j = 0; j < this.rot.length; j += 4) nlerp(this.rot, j, p.rot, j, k, this.rot, j);
    for (let j = 0; j < 3; j++) this.hip[j] += (p.hip[j] - this.hip[j]) * k;
  }
}
function nlerp(a: Float32Array | Int16Array, i: number, b: Float32Array | Int16Array, j: number, k: number, out: Float32Array, o: number): void {
  const s = a[i] * b[j] + a[i + 1] * b[j + 1] + a[i + 2] * b[j + 2] + a[i + 3] * b[j + 3] < 0 ? -k : k, r = 1 - k;
  const x = a[i] * r + b[j] * s, y = a[i + 1] * r + b[j + 1] * s, z = a[i + 2] * r + b[j + 2] * s, w = a[i + 3] * r + b[j + 3] * s, l = 1 / (Math.sqrt(x * x + y * y + z * z + w * w) || 1);
  out[o] = x * l; out[o + 1] = y * l; out[o + 2] = z * l; out[o + 3] = w * l;
}

/**
 * Inersialisasi: saat gerakan diganti, selisih pose dan lajunya disimpan lalu diluruhkan oleh pegas redam kritis.
 * Tidak ada dua klip yang dicampur, jadi tidak ada pose setengah jadi dan tidak ada sentakan.
 */
export class Inertia {
  private readonly x: Float32Array;
  private readonly v: Float32Array;
  private half = 0.1;
  private left = 0;
  private readonly bones: number;
  constructor(bones: number) { this.bones = bones; this.x = new Float32Array(bones * 3 + 3); this.v = new Float32Array(bones * 3 + 3); }

  /** last dan before = dua pose keluaran terakhir, next = pose pertama gerakan baru. */
  start(last: Pose, before: Pose, next: Pose, dt: number, half: number): void {
    const a = [0, 0, 0], b = [0, 0, 0], n = this.bones * 3;
    for (let i = 0; i < this.bones; i++) {
      delta(last.rot, next.rot, i * 4, a);
      delta(last.rot, before.rot, i * 4, b);
      for (let c = 0; c < 3; c++) { this.x[i * 3 + c] = a[c]; this.v[i * 3 + c] = Math.min(Math.max(b[c] / dt, -9), 9); }
    }
    for (let c = 0; c < 3; c++) { this.x[n + c] = last.hip[c] - next.hip[c]; this.v[n + c] = Math.min(Math.max((last.hip[c] - before.hip[c]) / dt, -1.5), 1.5); }
    this.half = half;
    this.left = half * 8;
  }

  apply(p: Pose, dt: number): void {
    if (this.left <= 0) return;
    this.left -= dt;
    const y = (2 * Math.LN2) / this.half, e = Math.exp(-y * dt), { x, v } = this;
    for (let i = 0; i < x.length; i++) { const j = v[i] + x[i] * y; x[i] = e * (x[i] + j * dt); v[i] = e * (v[i] - j * y * dt); }
    for (let i = 0; i < this.bones; i++) {
      // selisih kecil sebagai vektor sudut, dikalikan dari kiri
      const ax = x[i * 3], ay = x[i * 3 + 1], az = x[i * 3 + 2], l = Math.sqrt(ax * ax + ay * ay + az * az);
      if (l < 1e-5) continue;
      const s = Math.sin(l / 2) / l, qx = ax * s, qy = ay * s, qz = az * s, qw = Math.cos(l / 2), o = i * 4, r = p.rot, bx = r[o], by = r[o + 1], bz = r[o + 2], bw = r[o + 3];
      r[o] = qw * bx + qx * bw + qy * bz - qz * by; r[o + 1] = qw * by - qx * bz + qy * bw + qz * bx; r[o + 2] = qw * bz + qx * by - qy * bx + qz * bw; r[o + 3] = qw * bw - qx * bx - qy * by - qz * bz;
    }
    const n = this.bones * 3;
    for (let c = 0; c < 3; c++) p.hip[c] += x[n + c];
  }
}
/** Vektor sudut dari b ke a. */
function delta(a: Float32Array, b: Float32Array, o: number, out: number[]): void {
  const ax = a[o], ay = a[o + 1], az = a[o + 2], aw = a[o + 3], bx = -b[o], by = -b[o + 1], bz = -b[o + 2], bw = b[o + 3];
  let x = aw * bx + ax * bw + ay * bz - az * by, y = aw * by - ax * bz + ay * bw + az * bx, z = aw * bz + ax * by - ay * bx + az * bw, w = aw * bw - ax * bx - ay * by - az * bz;
  if (w < 0) { x = -x; y = -y; z = -z; w = -w; }
  const l = Math.sqrt(x * x + y * y + z * z), k = l < 1e-6 ? 2 : (2 * Math.atan2(l, w)) / l;
  out[0] = x * k; out[1] = y * k; out[2] = z * k;
}
