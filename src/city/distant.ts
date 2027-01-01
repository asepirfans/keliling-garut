import { DataTexture, FloatType, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, HalfFloatType, Mesh, MeshStandardNodeMaterial, NearestFilter, RGBAFormat, type Scene } from 'three/webgpu';
import { DataUtils } from 'three/webgpu';
import { attribute, cos, cross, dFdx, dFdy, float, int, ivec2, mix, normalize, positionView, sin, textureLoad, varying, vec3, vertexIndex } from 'three/tsl';
import { env } from '../core/env.ts';
import { ambil } from '../core/berkas.ts';

/** Urutan orang dan pose sama dengan tools/jauh.ts. */
const NAMES = ['dadang', 'ujang', 'haji', 'jajang', 'maman', 'cecep', 'rizki', 'iwan', 'pardi', 'dedi', 'yayan', 'satpam', 'agus', 'parkir', 'ojol', 'jek', 'pns', 'kuli', 'polisi', 'neng', 'euis', 'emak', 'rina', 'siti', 'lilis', 'imas', 'wulan', 'lia', 'santi', 'jamu', 'kopi'];
const TRI = 620, V = 704, WALK = 12, ROWS = WALK + 6, MAX = 170;
const POSE: Record<string, [number, number]> = { idle: [12, 12], talk: [13, 14], listen: [15, 12], text: [16, 16], sit: [17, 17] };
const poseOf = (clip: string | null): [number, number] => (!clip ? POSE.idle : clip.startsWith('sit') || clip === 'eat' ? POSE.sit : clip.startsWith('talk') || clip === 'laugh' || clip === 'invite' ? POSE.talk : clip === 'text' || clip === 'telepon' ? POSE.text : clip === 'listen' ? POSE.listen : POSE.idle);

/** Orang di kejauhan: semuanya satu kali gambar, posenya dibaca dari tekstur. */
export class Distant {
  ready = false;
  private n = 0;
  private readonly who = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly at = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly size = new InstancedBufferAttribute(new Float32Array(MAX), 1);
  private readonly geometry = new InstancedBufferGeometry();
  private clock = 0;

  private asked = false;
  load(scene: Scene): void {
    if (this.asked) return;
    this.asked = true;
    void ambil('models/jauh.bin').then((b) => this.build(scene, b)).catch((e: unknown) => console.warn('Warga jauh tidak termuat', e));
  }

  has(model: string): boolean { return this.ready && NAMES.includes(model); }

  /** Rakit dari isi berkas `jauh.bin`. */
  build(scene: Scene, data: ArrayBuffer): void {
    const count = NAMES.length, src = new Int16Array(data, 0, count * ROWS * V * 3), half = new Uint16Array(count * ROWS * V * 4);
    for (let i = 0; i < count * ROWS * V; i++) { for (let k = 0; k < 3; k++) half[i * 4 + k] = DataUtils.toHalfFloat((src[i * 3 + k] / 32767) * 1.3 + (k === 1 ? 1 : 0)); half[i * 4 + 3] = 15360; }
    const poses = new DataTexture(half, V, count * ROWS, RGBAFormat, HalfFloatType), raw = new Uint8Array(data, count * ROWS * V * 6), info = new Float32Array(count * TRI * 3 * 4);
    for (let i = 0; i < count * TRI * 3; i++) { for (let k = 0; k < 3; k++) info[i * 4 + k] = (raw[i * 5 + k] / 255) ** 2.2; info[i * 4 + 3] = raw[i * 5 + 3] + raw[i * 5 + 4] * 256; }
    const corners = new DataTexture(info, TRI * 3, count, RGBAFormat, FloatType);
    for (const t of [poses, corners]) { t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; }
    const g = this.geometry;
    g.setAttribute('position', new BufferAttribute(new Float32Array(TRI * 9), 3));
    g.setAttribute('who', this.who); g.setAttribute('at', this.at); g.setAttribute('size', this.size);
    g.instanceCount = 0;
    const who = attribute<'vec4'>('who', 'vec4'), at = attribute<'vec4'>('at', 'vec4'), scale = attribute<'float'>('size', 'float');
    const c = textureLoad(corners, ivec2(int(vertexIndex), int(who.x))), row = who.x.mul(ROWS), pick = (r: typeof who.y) => textureLoad(poses, ivec2(int(c.w.add(0.5)), int(row.add(r).add(0.5)))).xyz;
    const p = mix(pick(who.y), pick(who.z), who.w).mul(scale), s = sin(at.w), k = cos(at.w), m = new MeshStandardNodeMaterial({ roughness: 0.85 });
    m.positionNode = vec3(p.x.mul(k).add(p.z.mul(s)).add(at.x), p.y.add(at.y), p.z.mul(k).sub(p.x.mul(s)).add(at.z));
    m.colorNode = varying(c.rgb).mul(mix(float(1), float(0.72), env.wet));
    m.normalNode = normalize(cross(dFdx(positionView), dFdy(positionView)));
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false;
    scene.add(mesh);
    this.ready = true;
  }

  begin(dt: number): void { this.n = 0; this.clock += dt; }
  /** `step` = putaran langkah (1 = dua langkah). */
  put(model: string, x: number, y: number, z: number, yaw: number, size: number, speed: number, step: number, clip: string | null, seed: number): void {
    if (this.n >= MAX) return;
    const i = this.n++, id = NAMES.indexOf(model);
    if (speed > 0.15) { const f = (((step % 1) + 1) % 1) * WALK, a = Math.floor(f); this.who.setXYZW(i, id, a, (a + 1) % WALK, f - a); } else { const [a, b] = poseOf(clip); this.who.setXYZW(i, id, a, b, Math.sin(this.clock * 1.1 + seed * 7) * 0.5 + 0.5); }
    this.at.setXYZW(i, x, y, z, yaw);
    this.size.setX(i, size);
  }
  end(): void {
    this.geometry.instanceCount = this.n;
    for (const a of [this.who, this.at, this.size]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(this.n, 1) * a.itemSize); a.needsUpdate = true; }
  }
}
