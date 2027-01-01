import { BufferAttribute, BufferGeometry, SkinnedMesh } from 'three/webgpu';

/**
 * Raut wajah. Tabel ekspresi, irama bicara, dan kedipan mengikuti `character.js` pustaka chalidade/character-3d.
 * Urutan bentuk wajah sama dengan MORPH di tools/chalidade/orang.ts.
 */
export const FACE = ['blink', 'mouthOpen', 'smile', 'mouthWide', 'pucker', 'frown', 'browUp', 'browInnerUp', 'browDown', 'squint', 'eyesWide', 'sneer'] as const;
type Shape = (typeof FACE)[number];
/** Bentuk yang dipisah kiri dan kanan saat model dimuat; bagian kanannya ditaruh sesudah FACE dengan urutan ini. */
export const SIDED: Shape[] = ['smile', 'browUp', 'squint', 'frown'];
/** Raut sekilas (0,2-0,7 detik) yang muncul sendiri: orang hidup tidak pernah diam total. */
const MICRO: [Shape, number][] = [['browUp', 0.22], ['browInnerUp', 0.25], ['squint', 0.22], ['smile', 0.16], ['pucker', 0.14], ['browDown', 0.16], ['frown', 0.12], ['mouthWide', 0.1]];
export type Expression = 'neutral' | 'happy' | 'sad' | 'angry' | 'surprised' | 'thinking' | 'laughing' | 'afraid' | 'disgusted' | 'sleepy';
export const EXPRESSIONS: Record<Expression, Partial<Record<Shape, number>>> = {
  neutral: { smile: 0.05, browInnerUp: 0.05 }, happy: { smile: 0.7, squint: 0.2 }, sad: { frown: 0.75, browInnerUp: 1 },
  angry: { browDown: 1, squint: 0.4, sneer: 0.5, frown: 0.25 }, surprised: { browUp: 1, eyesWide: 1, mouthOpen: 0.7 },
  thinking: { browDown: 0.35, browInnerUp: 0.3, pucker: 0.35, squint: 0.3 }, laughing: { smile: 1, mouthOpen: 0.32, squint: 0.55, browUp: 0.25 },
  afraid: { browInnerUp: 1, browUp: 0.5, eyesWide: 1, mouthOpen: 0.22, mouthWide: 0.45 }, disgusted: { sneer: 1, browDown: 0.6, squint: 0.45, frown: 0.5 },
  sleepy: { blink: 0.5, browInnerUp: 0.3, mouthOpen: 0.06 },
};
/** Raut yang menyertai gerakan, kalau tidak diminta raut lain. */
const DURING: Record<string, Expression> = {
  wave: 'happy', lambai: 'happy', joget: 'happy', salam: 'happy', sorak: 'laughing', sorak2: 'laughing', tepuk: 'happy', laugh: 'laughing', marah: 'angry', omel: 'angry', omel2: 'angry', arah: 'angry', guard: 'angry',
  punch: 'angry', punch2: 'angry', hook: 'angry', kick: 'angry', kick2: 'angry', kena: 'surprised', fall: 'surprised', getup: 'sad', angkat: 'afraid', text: 'thinking',
};
const damp = (a: number, b: number, k: number, dt: number): number => b + (a - b) * Math.exp(-k * dt);

export class Raut {
  /** Raut yang diminta; null = ikut gerakan. */
  want: Expression | null = null;
  left = Infinity;
  private readonly now = new Float32Array(FACE.length);
  private clock = Math.random() * 50;
  private blinkAt = 1 + Math.random() * 4;
  private blinkFor = 0.26;
  private blinkDeep = 1;
  private micro = { shape: 0, size: 0, at: 1 + Math.random() * 3, long: 0.4, side: 0 };
  /** -1..1: sisi wajah yang sedang lebih kuat. */
  private skew = Math.random() * 2 - 1;
  /** Mata baru saja pindah jauh: biasanya disertai kedipan. */
  nudge(): void { if (this.clock > this.blinkAt + 0.9 || this.blinkAt - this.clock > 0.6) this.blinkAt = this.clock; }

  /** Hitung bobot dan tulis ke `out` (morphTargetInfluences). */
  update(dt: number, out: number[], pose: string | null, talking: boolean, smile: number, asleep: boolean): void {
    this.clock += dt; this.left -= dt; if (this.left <= 0) { this.want = null; this.left = Infinity; }
    const base = EXPRESSIONS[this.want ?? (pose ? DURING[pose] : undefined) ?? 'neutral'], t = this.clock, syllable = Math.max(0, Math.sin(t * 17) * 0.6 + Math.sin(t * 10.3 + 1) * 0.5), rate = talking ? 22 : 9;
    // Kelopak turun cepat, membuka pelan; kadang dobel, kadang hanya setengah.
    if (t > this.blinkAt + this.blinkFor) { this.blinkAt = t + (Math.random() < 0.14 ? 0.09 : 1.7 + Math.random() * 3.6); this.blinkFor = 0.22 + Math.random() * 0.12; this.blinkDeep = Math.random() < 0.12 ? 0.55 : 1; }
    const b = (t - this.blinkAt) / this.blinkFor, soft = (k: number) => k * k * (3 - 2 * k), lid = asleep ? 1 : b < 0 || b > 1 ? 0 : (b < 0.3 ? soft(b / 0.3) : b < 0.4 ? 1 : 1 - soft((b - 0.4) / 0.6)) * this.blinkDeep;
    const m = this.micro; if (t > m.at + m.long) { const pick = MICRO[Math.floor(Math.random() * MICRO.length)]; m.shape = FACE.indexOf(pick[0]); m.size = pick[1] * (0.5 + Math.random() * 0.8) * (talking ? 1.5 : 1); m.at = t + (talking ? 0.5 + Math.random() * 1.2 : 1.4 + Math.random() * 3.4); m.long = 0.3 + Math.random() * 0.6; m.side = Math.random() * 2 - 1; }
    const flash = t > m.at && !asleep ? Math.sin(((t - m.at) / m.long) * Math.PI) ** 2 * m.size : 0;
    this.skew = damp(this.skew, Math.sin(t * 0.23) * 0.7 + Math.sin(t * 0.61 + 2) * 0.3, 1.2, dt);
    FACE.forEach((n, i) => {
      let goal = base[n] ?? 0;
      if (n === 'smile') goal = Math.max(goal, smile * 0.7) * (talking ? 0.6 : 1);
      if (n === 'squint') goal = Math.max(goal, smile * 0.2);
      if (talking) { if (n === 'mouthOpen') goal = 0.08 + syllable * 0.5; else if (n === 'pucker') goal = Math.max(0, Math.sin(t * 6.1)) * 0.35; }
      this.now[i] = damp(this.now[i], goal, rate, dt);
      let w = this.now[i];
      if (n === 'blink') w = Math.max(lid, w); else if (n === 'squint' || n === 'eyesWide') w *= 1 - lid; // keduanya juga mendorong kelopak
      if (i === m.shape) w = Math.min(w + flash * (n === 'squint' ? 1 - lid : 1), 1);
      // Dua sisi wajah tidak pernah bergerak sama persis.
      const twin = SIDED.indexOf(n), lop = Math.min(Math.max(this.skew * 0.26 + (i === m.shape ? m.side * 0.5 * Math.min(flash * 8, 1) : 0), -0.6), 0.6);
      if (twin >= 0 && out.length > FACE.length + twin) { out[i] = Math.min(w * (1 + lop * 0.5) * (lop < 0 ? 1 + lop : 1), 1); out[FACE.length + twin] = Math.min(w * (1 - lop * 0.5) * (lop > 0 ? 1 - lop : 1), 1); } else out[i] = w;
    });
  }
}

/** Pisahkan bentuk di SIDED menjadi separuh kiri dan kanan, dengan peralihan halus di tengah wajah. */
export function splitFace(g: BufferGeometry): void {
  const all = g.morphAttributes.position, p = g.getAttribute('position'); if (!all || all.length !== FACE.length) return;
  // Tengah wajah dan lebarnya diambil dari titik yang digerakkan kedipan: selalu simetris.
  const b = all[0]; let lo = Infinity, hi = -Infinity, top = 0;
  for (let i = 0; i < b.count; i++) top = Math.max(top, Math.abs(b.getY(i)));
  for (let i = 0; i < b.count; i++) if (Math.abs(b.getY(i)) > top * 0.2) { lo = Math.min(lo, p.getX(i)); hi = Math.max(hi, p.getX(i)); }
  const mid = (lo + hi) / 2, half = (hi - lo) / 2; if (!(half > 0)) return;
  for (const n of SIDED) {
    const k = FACE.indexOf(n), left = all[k].clone(), right = all[k].clone();
    for (let i = 0; i < p.count; i++) {
      const u = Math.min(Math.max(((p.getX(i) - mid) / half) * 1.6 * 0.5 + 0.5, 0), 1), w = u * u * (3 - 2 * u);
      for (const [q, f] of [[left, w], [right, 1 - w]] as const) q.setXYZ(i, q.getX(i) * f, q.getY(i) * f, q.getZ(i) * f);
    }
    all[k] = left; all.push(right);
  }
}

/**
 * Pisahkan bagian yang bisa bergerak (muka) dari badan. Tekstur mimik di GPU dihitung untuk seluruh titik jala, 32 bita per titik per
 * mimik; dengan dipisah, hanya seperlima titik yang ikut, jadi memorinya 5 kali lebih kecil. Mukanya jadi anak badan, ikut tampil dan hilang.
 */
export function pisahMuka(m: SkinnedMesh): void {
  const g = m.geometry, all = g.morphAttributes.position, index = g.index; if (!all?.length || !index) return;
  const n = g.getAttribute('position').count, gerak = new Uint8Array(n);
  for (const a of all) for (let i = 0; i < n; i++) if (Math.abs(a.getX(i)) + Math.abs(a.getY(i)) + Math.abs(a.getZ(i)) > 1e-6) gerak[i] = 1;
  const badan: number[] = [], muka: number[] = [], baru = new Int32Array(n).fill(-1), lama: number[] = [];
  for (let t = 0; t < index.count; t += 3) { const v = [index.getX(t), index.getX(t + 1), index.getX(t + 2)]; if (v.some((i) => gerak[i])) for (const i of v) { if (baru[i] < 0) { baru[i] = lama.length; lama.push(i); } muka.push(baru[i]); } else badan.push(...v); }
  if (!muka.length || !badan.length) return;
  const f = new BufferGeometry();
  for (const [k, a] of Object.entries(g.attributes)) { const T = (a.array as Uint8Array).constructor as Uint8ArrayConstructor, o = new BufferAttribute(new T(lama.length * a.itemSize), a.itemSize, a.normalized); lama.forEach((i, j) => { for (let c = 0; c < a.itemSize; c++) o.setComponent(j, c, a.getComponent(i, c)); }); f.setAttribute(k, o); }
  f.morphAttributes.position = all.map((a) => { // Hanya dibaca sekali saat tekstur mimiknya dirakit: 16 bit cukup kalau gesernya muat di -1..1.
    let puncak = 0; for (const i of lama) puncak = Math.max(puncak, Math.abs(a.getX(i)), Math.abs(a.getY(i)), Math.abs(a.getZ(i)));
    const o = puncak <= 1 ? new BufferAttribute(new Int16Array(lama.length * 3), 3, true) : new BufferAttribute(new Float32Array(lama.length * 3), 3); lama.forEach((i, j) => o.setXYZ(j, a.getX(i), a.getY(i), a.getZ(i))); return o; }); f.morphTargetsRelative = g.morphTargetsRelative;
  f.setIndex(muka); f.boundingSphere = g.boundingSphere?.clone() ?? null;
  g.morphAttributes = {}; g.setIndex(badan); m.updateMorphTargets(); m.morphTargetInfluences = undefined;
  const q = new SkinnedMesh(f, m.material); q.name = 'Muka'; q.bind(m.skeleton, m.bindMatrix); q.bindMode = m.bindMode; q.updateMorphTargets(); m.add(q);
}
