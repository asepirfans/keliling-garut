import { BufferAttribute, DataTexture, DoubleSide, DataUtils, FloatType, HalfFloatType, InstancedBufferAttribute, InstancedBufferGeometry, LinearMipmapLinearFilter, Mesh, MeshStandardNodeMaterial, NearestFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType, type Node, type Scene } from 'three/webgpu';
import { attribute, cameraViewMatrix, cos, float, int, ivec2, max, mix, normalize, sin, smoothstep, step, texture, textureLoad, varying, vec3, vertexIndex } from 'three/tsl';
import { loadTexture } from '../core/assets.ts';
import { ambil } from '../core/berkas.ts';
import { stageLight } from '../core/materials.ts';
import { env } from '../core/env.ts';
import data from './satwa.json';

export type Kind = 'kucing' | 'jago' | 'betina' | 'anak' | 'bebek' | 'kambing' | 'sapi' | 'burung' | 'domba';
type Pose = 'jalan' | 'lari' | 'diam' | 'makan' | 'duduk' | 'terbang' | 'seruduk' | 'jatuh' | 'bangun' | 'lompat';
/** Gerakan yang dimainkan sekali lalu berhenti di bingkai terakhir. */
const SEKALI = new Set<Pose>(['seruduk', 'jatuh', 'bangun', 'lompat']);
/** Panjang tanduk yang tersisa setelah patah. */
export const PUNTUNG = 0.34;
interface Info { name: string; size: number; rows: Partial<Record<Pose, [first: number, frames: number, seconds: number, speed: number]>> }
const KINDS = data.kinds as unknown as Info[], { tri: TRI, v: V, rows: ROWS } = data, ID = new Map(KINDS.map((k, i) => [k.name, i])), MAX = 16, CELL = 55, SEE = 48;
/** Laju jalan dan lari (m/dtk), jarak kaget, dan skala. */
const TRAIT: Record<Kind, { walk: number; run: number; shy: number; big: number; eats: number }> = {
  kucing: { walk: 0.75, run: 3.4, shy: 0.7, big: 1.15, eats: 0 }, jago: { walk: 0.55, run: 2.8, shy: 2.1, big: 1, eats: 0.6 }, betina: { walk: 0.5, run: 2.6, shy: 2.1, big: 1, eats: 0.75 }, anak: { walk: 0.35, run: 1.7, shy: 1.6, big: 1.25, eats: 0.6 },
  bebek: { walk: 0.4, run: 1.6, shy: 2.2, big: 1, eats: 0.4 }, kambing: { walk: 0.8, run: 3.8, shy: 1.5, big: 1, eats: 0.75 }, sapi: { walk: 0.7, run: 2.4, shy: 1, big: 1, eats: 0.75 }, burung: { walk: 0.3, run: 0.9, shy: 4.6, big: 1.35, eats: 0.75 }, domba: { walk: 1.15, run: 4.2, shy: 0, big: 1.22, eats: 0.7 },
};
export interface Animal { kind: Kind; x: number; y: number; z: number; yaw: number; size: number; tone: number; home: { x: number; z: number; r: number }; pose: Pose; clock: number; left: number; goal: { x: number; z: number } | null; fear: number; /** Kepala tambahan (angguk, toleh, miring), noda darah 0-1, dan panjang tanduk kiri-kanan 0-1. */ kepala?: [number, number, number]; darah?: number; tanduk?: [number, number]; lead: Animal | null; up: number; vy: number; calm: number; seed: number; /** Condong ke depan (radian), untuk ancang-ancang dan menanduk. */ tilt?: number }
export interface Ground { height(x: number, z: number): number; vacant(x: number, z: number, r: number): boolean; road(x: number, z: number): boolean; zone(x: number, z: number): [number, number, number]; houses(x: number, z: number): number }
interface Threat { x: number; z: number; speed: number; r: number }

const hash = (a: number, b: number, k = 0): number => { const s = Math.sin(a * 127.1 + b * 311.7 + k * 74.7) * 43758.5453; return s - Math.floor(s); };

/**
 * Hewan di sekitar pemain: kucing di dekat rumah, ayam sekeluarga di kampung, bebek dan sapi di tepi sawah, kambing di
 * pinggir desa, dan burung gereja yang terbang kalau didekati. Semuanya satu kali gambar; posenya dibaca dari tekstur.
 */
export class Satwa {
  readonly list: Animal[] = [];
  /** Hewan yang digerakkan dari luar, mis. domba di cerita; digambar bersama yang lain. */
  readonly guests: Animal[] = [];
  private ready = false;
  get loaded(): boolean { return this.ready; }
  private asked = false;
  private readonly cells = new Map<string, Animal[]>();
  private readonly who = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly at = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly look = new InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
  private readonly gaya = new InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private readonly utuh = new InstancedBufferAttribute(new Float32Array(MAX * 2).fill(1), 2);
  private readonly geometry = new InstancedBufferGeometry();
  private readonly ground: Ground;
  private readonly scene: Scene;
  private tick = 0;
  constructor(scene: Scene, ground: Ground) { this.scene = scene; this.ground = ground; }

  load(): void {
    if (this.asked) return;
    this.asked = true;
    void Promise.all([ambil('models/satwa.bin'), loadTexture('textures/satwa.webp')]).then(([b, t]) => this.build(b, t)).catch((e: unknown) => console.warn('Hewan tidak termuat', e));
  }
  private build(b: ArrayBuffer, skin: Awaited<ReturnType<typeof loadTexture>>): void {
    const n = KINDS.length * TRI * 9, corners = new Uint16Array(b, 0, n), p = new Int16Array(b, n * 2, ROWS * V * 3), q = new Int8Array(b, n * 2 + ROWS * V * 6, ROWS * V * 3), half = new Uint16Array(ROWS * V * 4), side = new Uint8Array(ROWS * V * 4), info = new Float32Array(KINDS.length * TRI * 3 * 4);
    for (const k of KINDS) for (const [first, frames] of Object.values(k.rows)) for (let i = first * V; i < (first + frames) * V; i++) for (let c = 0; c < 3; c++) { half[i * 4 + c] = DataUtils.toHalfFloat((p[i * 3 + c] / 32767) * k.size); side[i * 4 + c] = q[i * 3 + c] + 128; }
    for (let i = 0; i < KINDS.length * TRI * 3; i++) { info[i * 4] = corners[i * 3]; info[i * 4 + 1] = corners[i * 3 + 1] / 65535; info[i * 4 + 2] = corners[i * 3 + 2] / 65535; }
    // Domba: seberapa ikut kepala dan letak di sepanjang tanduk, lihat tools/chalidade/satwa.ts.
    { const mark = new Uint8Array(b, n * 2 + ROWS * V * 9, TRI * 3), from = ID.get('domba')! * TRI * 3; mark.forEach((w, i) => { info[(from + i) * 4 + 3] = w; }); }
    const poses = new DataTexture(half, V, ROWS, RGBAFormat, HalfFloatType), normals = new DataTexture(side, V, ROWS, RGBAFormat, UnsignedByteType), table = new DataTexture(info, TRI * 3, KINDS.length, RGBAFormat, FloatType);
    for (const t of [poses, normals, table]) { t.minFilter = t.magFilter = NearestFilter; t.needsUpdate = true; }
    skin.colorSpace = SRGBColorSpace; skin.generateMipmaps = true; skin.minFilter = LinearMipmapLinearFilter; skin.anisotropy = 4; skin.needsUpdate = true;
    const g = this.geometry;
    g.setAttribute('position', new BufferAttribute(new Float32Array(TRI * 9), 3)); g.setAttribute('who', this.who); g.setAttribute('at', this.at); g.setAttribute('look', this.look); g.setAttribute('gaya', this.gaya); g.setAttribute('utuh', this.utuh); g.instanceCount = 0;
    const who = attribute<'vec4'>('who', 'vec4'), at = attribute<'vec4'>('at', 'vec4'), look = attribute<'vec3'>('look', 'vec3'), c = textureLoad(table, ivec2(int(vertexIndex), int(who.x))), id = int(c.x.add(0.5));
    const read = (t: DataTexture, r: typeof who.y) => textureLoad(t, ivec2(id, int(r.add(0.5)))).xyz, s = sin(at.w), k = cos(at.w);
    const gaya = attribute<'vec4'>('gaya', 'vec4'), utuh = attribute<'vec2'>('utuh', 'vec2'), mark = c.w, horn = step(100.5, mark), right = step(177.5, mark), along = mark.sub(mix(float(101), float(178), right)).div(76).mul(horn), part = mix(mark.div(100), float(1), horn);
    // Leher menekuk: kepala diputar di pangkal leher, makin ke ujung makin ikut.
    const nod = (p: Node<'vec3'>, hinge: Node<'vec3'>): Node<'vec3'> => {
      const a = gaya.x.mul(part), b = gaya.y.mul(part), e = gaya.z.mul(part), q = p.sub(hinge), ca = cos(a), sa = sin(a), cb = cos(b), sb = sin(b), ce = cos(e), se = sin(e);
      const u = vec3(q.x.mul(ce).sub(q.y.mul(se)), q.x.mul(se).add(q.y.mul(ce)), q.z), w = vec3(u.x, u.y.mul(ca).sub(u.z.mul(sa)), u.y.mul(sa).add(u.z.mul(ca)));
      return vec3(w.x.mul(cb).add(w.z.mul(sb)), w.y, w.z.mul(cb).sub(w.x.mul(sb))).add(hinge);
    };
    const raw = nod(mix(read(poses, who.y), read(poses, who.z), who.w), vec3(0, 0.56, 0.16)).mul(look.x), low = float(0.45), ct = cos(look.z), st = sin(look.z), v = vec3(raw.x, raw.y.sub(low).mul(ct).sub(raw.z.mul(st)).add(low), raw.y.sub(low).mul(st).add(raw.z.mul(ct))), d = nod(mix(read(normals, who.y), read(normals, who.z), who.w).mul(255).sub(128), vec3(0));
    const m = new MeshStandardNodeMaterial({ roughness: 0.82, side: DoubleSide });
    m.positionNode = vec3(v.x.mul(k).add(v.z.mul(s)).add(at.x), v.y.add(at.y), v.z.mul(k).sub(v.x.mul(s)).add(at.z));
    m.normalNode = normalize(cameraViewMatrix.transformDirection(normalize(varying(vec3(d.x.mul(k).add(d.z.mul(s)), d.y, d.z.mul(k).sub(d.x.mul(s)))))));
    // Darah: bercak di kepala dulu, lalu menjalar ke leher dan dada. Tanduk patah dipotong tidak rata, pangkalnya merah.
    const spot = varying(raw), bled = varying(gaya.w), close = varying(part.mul(0.55).add(smoothstep(0.05, 0.5, raw.z).mul(0.45))), blot = sin(spot.x.mul(31).add(1.3)).mul(sin(spot.y.mul(27))).mul(sin(spot.z.mul(23).add(0.7))).mul(0.5).add(sin(spot.y.mul(71).add(spot.z.mul(53))).mul(0.16)).add(0.5);
    const left = varying(along), isHorn = varying(horn), whole = varying(mix(utuh.x, utuh.y, right)), broken = step(whole, 0.98).mul(isHorn), red = smoothstep(0, 0.16, bled.mul(close.mul(0.95).add(0.12)).sub(blot.mul(0.62))).mul(float(1).sub(isHorn.mul(0.6)));
    m.maskNode = left.add(sin(spot.x.mul(260).add(spot.y.mul(190))).mul(0.022)).lessThan(mix(float(2), whole, broken));
    const fur = texture(skin, varying(c.yz)).rgb.mul(varying(look.y)).mul(mix(float(1), float(0.7), env.wet));
    m.colorNode = mix(fur, vec3(0.2, 0.012, 0.01).mul(blot.mul(0.5).add(0.75)), max(red.mul(0.9), broken.mul(smoothstep(whole.sub(0.11), whole.sub(0.02), left)).mul(0.85)));
    m.roughnessNode = mix(float(0.82), float(0.34), red);
    stageLight(m, 1.3);
    const mesh = new Mesh(g, m);
    mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.ready = true;
  }

  /** Penghuni satu petak; selalu sama untuk petak yang sama. */
  private settle(cx: number, cz: number): Animal[] {
    const out: Animal[] = [], g = this.ground, spot = (k: number): { x: number; z: number } | null => { for (let i = 0; i < 9; i++) { const x = (cx + hash(cx, cz, k + i * 2)) * CELL, z = (cz + hash(cx, cz, k + i * 2 + 1)) * CELL; if (g.vacant(x, z, 1.1) && !g.road(x, z)) return { x, z }; } return null; };
    const put = (kind: Kind, p: { x: number; z: number }, r: number, lead: Animal | null, k: number): Animal => {
      const a = hash(cx, cz, k) * 6.28, d = lead ? 0.5 + hash(cx, cz, k + 1) * 1.6 : 0, x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d, ok = g.vacant(x, z, 0.3);
      const q: Animal = { kind, x: ok ? x : p.x, y: 0, z: ok ? z : p.z, yaw: a * 1.7, size: TRAIT[kind].big * (0.92 + hash(cx, cz, k + 2) * 0.16), tone: 0.82 + hash(cx, cz, k + 3) * 0.32, home: { x: p.x, z: p.z, r }, pose: 'diam', clock: hash(cx, cz, k + 4) * 6, left: hash(cx, cz, k + 5) * 4, goal: null, fear: 0, lead, up: 0, vy: 0, calm: 0, seed: hash(cx, cz, k + 6) };
      q.y = g.height(q.x, q.z); out.push(q); return q;
    };
    const p = spot(1); if (!p) return out;
    const roll = hash(cx, cz, 40), [town, field] = g.zone(p.x, p.z), rural = field > 0.25 || town < 0.6, homes = g.houses(p.x, p.z);
    const family = () => { const j = put('jago', p, 5, null, 50); put('betina', p, 5, j, 60); const b = put('betina', p, 5, j, 70), n = 2 + Math.floor(hash(cx, cz, 41) * 3); for (let i = 0; i < n; i++) put('anak', p, 4, b, 80 + i * 10); };
    if (rural) {
      if (roll < 0.2 && homes) family();
      else if (roll < 0.34) { const a = put('kambing', p, 7, null, 50); put('kambing', p, 7, a, 60); if (roll < 0.28) put('kambing', p, 7, a, 70); }
      else if (roll < 0.46 && field > 0.2) { const a = put('sapi', p, 6, null, 50); if (roll < 0.4) put('sapi', p, 6, a, 60); }
      else if (roll < 0.62 && field > 0.2) { const a = put('bebek', p, 6, null, 50); for (let i = 1; i < 5; i++) put('bebek', p, 6, a, 50 + i * 10); }
      else if (roll < 0.7 && homes) put('kucing', p, 5, null, 50);
      else if (roll < 0.8) for (let i = 0; i < 5; i++) put('burung', p, 3, null, 50 + i * 10);
    } else if (roll < 0.24 && homes > 1) put('kucing', p, 6, null, 50);
    else if (roll < 0.4 && homes > 4) family();
    else if (roll < 0.6) for (let i = 0; i < 6; i++) put('burung', p, 3, null, 50 + i * 10);
    // Beberapa burung berangkat dari titik yang berdekatan, bukan persis sama.
    for (const q of out) if (q.kind === 'burung') { const a = q.seed * 6.28, d = 0.3 + q.tone * 1.4, x = q.x + Math.sin(a) * d, z = q.z + Math.cos(a) * d; if (g.vacant(x, z, 0.15)) { q.x = x; q.z = z; } }
    return out;
  }

  /** Kucing terdekat yang bisa dielus. */
  cat(x: number, z: number): Animal | null { return this.list.find((a) => a.kind === 'kucing' && Math.hypot(a.x - x, a.z - z) < 1.6 && a.fear <= 0) ?? null; }
  pet(a: Animal, x: number, z: number): void { a.calm = 6; a.goal = null; a.pose = 'duduk'; a.left = 6; a.yaw = Math.atan2(x - a.x, z - a.z); }

  update(dt: number, p: { x: number; z: number }, eye: { x: number; z: number; fx: number; fz: number }, threats: Threat[], calm: number): void {
    if (!this.ready) return;
    if (this.tick++ % 20 === 0) {
      const a = Math.floor(p.x / CELL), b = Math.floor(p.z / CELL);
      for (const k of this.cells.keys()) { const [x, z] = k.split(',').map(Number); if (Math.max(Math.abs(x - a), Math.abs(z - b)) > 2) this.cells.delete(k); }
      // Paling banyak satu petak baru sekali jalan, supaya tidak tersendat.
      for (let i = -1; i <= 1 && p.x < 6000; i++) for (let j = -1; j <= 1; j++) { const k = `${a + i},${b + j}`; if (!this.cells.has(k)) { this.cells.set(k, this.settle(a + i, b + j)); i = j = 9; } }
      this.list.length = 0; for (const l of this.cells.values()) this.list.push(...l);
    }
    const shown: [Animal, number][] = [];
    for (const a of this.list) {
      const d = Math.hypot(a.x - p.x, a.z - p.z);
      if (d > SEE + 14) continue;
      this.live(a, dt, threats, calm);
      const ex = a.x - eye.x, ez = a.z - eye.z, l = Math.hypot(ex, ez) || 1;
      if (d < SEE * (a.size > 1.2 || a.kind === 'sapi' || a.kind === 'kambing' ? 1 : 0.7) && (l < 3 || (ex * eye.fx + ez * eye.fz) / l > 0.4) && a.up < 9) shown.push([a, l]);
    }
    for (const a of this.guests) { const l = Math.hypot(a.x - eye.x, a.z - eye.z); if (l < SEE + 30) shown.push([a, l - 100]); }
    shown.sort((x, y) => x[1] - y[1]);
    const n = Math.min(shown.length, MAX);
    for (let i = 0; i < n; i++) {
      const a = shown[i][0], id = ID.get(a.kind)!, rows = KINDS[id].rows, [first, frames, seconds] = (rows[a.pose] ?? rows.diam)!, once = SEKALI.has(a.pose) && !!rows[a.pose], f = once ? Math.min(Math.max(a.clock / seconds, 0), 0.9999) * (frames - 1) : ((a.clock / seconds) % 1) * frames, k = Math.floor(f);
      this.who.setXYZW(i, id, first + k, first + ((k + 1) % frames), f - k); this.at.setXYZW(i, a.x, a.y + a.up, a.z, a.yaw); this.look.setXYZ(i, a.size, a.tone, a.tilt ?? 0);
      const h = a.kepala; this.gaya.setXYZW(i, h?.[0] ?? 0, h?.[1] ?? 0, h?.[2] ?? 0, a.darah ?? 0); this.utuh.setXY(i, a.tanduk?.[0] ?? 1, a.tanduk?.[1] ?? 1);
    }
    this.geometry.instanceCount = n;
    for (const t of [this.who, this.at, this.look, this.gaya, this.utuh]) { t.clearUpdateRanges(); t.addUpdateRange(0, Math.max(n, 1) * t.itemSize); t.needsUpdate = true; }
  }

  free(x: number, z: number, r: number): boolean { return this.ground.vacant(x, z, r); }
  /** Hewan jenis ini yang terdekat. */
  closest(kinds: Kind[], x: number, z: number, r: number): Animal | null { let out: Animal | null = null; for (const a of this.list) { const d = Math.hypot(a.x - x, a.z - z); if (kinds.includes(a.kind) && a.fear <= 0 && d < r) { r = d; out = a; } } return out; }
  /** Buat hewan di sekitar sini kabur. */
  scatter(x: number, z: number, r: number): void { for (const a of this.list) { const dx = a.x - x, dz = a.z - z, d = Math.hypot(dx, dz) || 1; if (d < r && a.kind !== 'domba' && a.kind !== 'sapi') { a.fear = 2.2; a.goal = { x: a.x + (dx / d) * 7, z: a.z + (dz / d) * 7 }; a.pose = 'lari'; a.calm = 0; } } }
  /** Hewan baru di luar petak, untuk `guests`. */
  make(kind: Kind, x: number, z: number, yaw = 0): Animal { return { kind, x, y: this.ground.height(x, z), z, yaw, size: TRAIT[kind].big, tone: 1, home: { x, z, r: 3 }, pose: 'diam', clock: 0, left: 1, goal: null, fear: 0, lead: null, up: 0, vy: 0, calm: 0, seed: 0.5 }; }
  /** Gerakkan ke arah titik ini dengan laju tertentu; mengembalikan sisa jaraknya. `free` = boleh menembus halangan. */
  steer(a: Animal, dt: number, x: number, z: number, v: number, free = false): number {
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz), aim = Math.atan2(dx, dz), turn = Math.atan2(Math.sin(aim - a.yaw), Math.cos(aim - a.yaw)), k = (v > 2 ? 8 : 4.5) * dt;
    if (d < 0.12) { this.rest(a, dt); return d; }
    a.yaw += Math.max(Math.min(turn, k), -k);
    const s = Math.min(v * Math.max(Math.cos(turn), 0.2) * dt, d); let nx = a.x + Math.sin(a.yaw) * s, nz = a.z + Math.cos(a.yaw) * s;
    if (!free && !this.ground.vacant(nx, nz, 0.3)) { for (const w of [0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) { const px = a.x + Math.sin(aim + w) * s, pz = a.z + Math.cos(aim + w) * s; if (this.ground.vacant(px, pz, 0.3)) { nx = px; nz = pz; break; } } }
    a.x = nx; a.z = nz; a.y += (this.ground.height(nx, nz) - a.y) * Math.min(dt * 12, 1); a.pose = v > 2 ? 'lari' : 'jalan';
    a.clock += (dt * v) / ((KINDS[ID.get(a.kind)!].rows[a.pose]![3] || v) * a.size);
    return d;
  }
  rest(a: Animal, dt: number, pose: 'diam' | 'makan' = 'diam'): void { a.pose = pose; a.clock += dt; }

  private live(a: Animal, dt: number, threats: Threat[], quiet: number): void {
    const t = TRAIT[a.kind], g = this.ground;
    a.calm -= dt; a.fear -= dt; a.left -= dt;
    // Kaget oleh orang yang terlalu dekat atau kendaraan yang ngebut.
    if (a.calm <= 0) for (const q of threats) {
      const dx = a.x - q.x, dz = a.z - q.z, d = Math.hypot(dx, dz), r = t.shy * (q.speed > 2.2 ? 1.5 : q.speed > 0.4 ? 1 : 0.55) + q.r;
      if (d > r) continue;
      const w = Math.atan2(dx, dz) + (a.seed - 0.5) * 1.1;
      if (a.kind === 'burung') { if (a.pose !== 'terbang') { a.pose = 'terbang'; a.clock = a.seed; a.vy = 1.8 + a.seed; a.left = 14 + a.seed * 10; } a.yaw = w; } else { a.fear = 1.1 + a.seed; a.goal = { x: a.x + Math.sin(w) * 5, z: a.z + Math.cos(w) * 5 }; }
      break;
    }
    if (a.pose === 'terbang') {
      a.clock += dt; a.up += a.vy * dt; a.vy = Math.min(a.vy + dt * 1.2, 3.4);
      a.x += Math.sin(a.yaw) * 4.6 * dt; a.z += Math.cos(a.yaw) * 4.6 * dt;
      if (a.up > 9 && a.left < 0) { a.x = a.home.x + (a.seed - 0.5) * 3; a.z = a.home.z + (a.tone - 1) * 6; a.y = g.height(a.x, a.z); a.up = 0; a.pose = 'diam'; a.left = 2; } // kembali saat sudah sepi
      return;
    }
    if (!a.goal && a.left < 0) {
      const o = a.lead ?? a, wide = a.lead ? 1.8 : a.home.r, r = Math.random();
      if (r < t.eats) { a.pose = 'makan'; a.left = 3 + Math.random() * 7; } else if (r < t.eats + 0.14 || quiet > 0.6 && r < 0.9 || a.kind === 'kucing' && r < 0.45) { a.pose = a.kind === 'kucing' || quiet > 0.6 ? 'duduk' : 'diam'; a.left = 4 + Math.random() * 9; }
      else { const w = Math.random() * 6.28, d = 0.6 + Math.random() * wide, x = (a.lead ? o.x : a.home.x) + Math.sin(w) * d, z = (a.lead ? o.z : a.home.z) + Math.cos(w) * d; if (g.vacant(x, z, 0.35) && !g.road(x, z)) a.goal = { x, z }; else a.left = 0.4; }
      if (a.lead && Math.hypot(a.x - o.x, a.z - o.z) > 4) a.goal = { x: o.x + (a.seed - 0.5) * 2, z: o.z + (a.tone - 1) * 4 };
      if (!KINDS[ID.get(a.kind)!].rows[a.pose]) a.pose = 'diam';
    }
    if (!a.goal) { a.clock += dt; return; }
    const dx = a.goal.x - a.x, dz = a.goal.z - a.z, d = Math.hypot(dx, dz), run = a.fear > 0, v = run ? t.run : t.walk, turn = Math.atan2(Math.sin(Math.atan2(dx, dz) - a.yaw), Math.cos(Math.atan2(dx, dz) - a.yaw));
    a.yaw += Math.max(Math.min(turn, (run ? 9 : 3.4) * dt), -(run ? 9 : 3.4) * dt);
    const s = v * Math.max(Math.cos(turn), 0.15) * dt, x = a.x + Math.sin(a.yaw) * s, z = a.z + Math.cos(a.yaw) * s;
    if (d < 0.18 || (run && a.fear < 0.1)) { a.goal = null; a.pose = 'diam'; a.left = 0.4 + Math.random() * 2; return; }
    if (!g.vacant(x, z, 0.14)) { if (run) a.yaw += 1.2; else { a.goal = null; a.left = 0.5; } a.pose = 'diam'; return; }
    a.x = x; a.z = z; a.y += (g.height(x, z) - a.y) * Math.min(dt * 12, 1);
    a.pose = run ? 'lari' : 'jalan';
    const [, , seconds, speed] = KINDS[ID.get(a.kind)!].rows[a.pose]!;
    a.clock += (dt * v) / ((speed || v) * a.size); void seconds; // langkah kaki mengikuti laju
  }
}
