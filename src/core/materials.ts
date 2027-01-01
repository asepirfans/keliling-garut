import { Color, DataTexture, DoubleSide, LinearFilter, LinearMipmapLinearFilter, MeshStandardNodeMaterial, PhysicalLightingModel, RepeatWrapping, SRGBColorSpace, Vector3, Vector4, type MeshStandardMaterial, type Node, type Object3D } from 'three/webgpu';
import { abs, attribute, cameraViewMatrix, clamp, cos, dFdx, dFdy, dot, float, fract, frontFacing, fwidth, max, mix, normalMap, normalize, normalFlat, varying, normalView, normalViewGeometry, normalWorldGeometry, positionGeometry, positionLocal, positionView, positionViewDirection, positionWorld, pow, saturate, sin, smoothstep, step, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { env } from './env.ts';
import { sharedNoise } from './noise.ts';

const WHITE = new Color(0xffffff);
/** Warna per objek dari userData.tint, tanpa menggandakan material. */
const tint = uniform(new Color(0xffffff)).onObjectUpdate((frame, self) => {
  self.value.copy(((frame.object as Object3D | null)?.userData.tint as Color | undefined) ?? WHITE);
});

/** Warna bagian atas bodi (angkot berkelir dua); sama dengan tint kalau tidak diisi. */
const upper = uniform(new Color(0xffffff)).onObjectUpdate((frame, self) => {
  const d = (frame.object as Object3D | null)?.userData;
  self.value.copy((d?.tint2 as Color | undefined) ?? (d?.tint as Color | undefined) ?? WHITE);
});

type Rupa = { coat: Vector4; livery: Vector4; rims: Vector4 } | undefined;
/** Ubahan bengkel per kendaraan, lihat game/bengkel.ts. Tanpa ubahan nilainya netral. */
const rupa = (k: 'coat' | 'livery' | 'rims') => uniform(new Vector4()).onObjectUpdate((frame, self) => { const d = (frame.object as Object3D | null)?.userData, r = d?.rupa as Rupa, v = self.value as Vector4; if (!r) v.set(k === 'coat' ? 1 : 0, k === 'coat' ? 0.12 : 0, 0, 0); else if (k === 'rims' && !d!.roda) v.set(0, 0, 0, 0); else v.copy(r[k]); });
/** Pusat dan jari-jari roda ini di ruang jala: velg = bagian di dalam karetnya. */
const hub = uniform(new Vector4(0, 0, 1, 0)).onObjectUpdate((frame, self) => { const q = (frame.object as Object3D | null)?.userData.hub as Vector4 | undefined; if (q) (self.value as Vector4).copy(q); });
const coat = rupa('coat'), livery = rupa('livery'), rims = rupa('rims');
/** Corak cat: garis balap, sayat, dua warna, batik kawung, dan lidah api; 0-1 seberapa kena. */
function corak(p: Node<'vec3'>, jenis: Node<'float'>, motor: Node<'float'>): Node<'float'> {
  const on = (n: number) => step(abs(jenis.sub(n)), 0.5), edge = (d: Node<'float'>, w: number) => smoothstep(w, w - 0.012, d);
  const along = p.z.add(p.y.mul(0.55)), stripes = mix(edge(abs(abs(p.x).sub(0.13)), 0.05), edge(abs(fract(along.mul(1.5)).sub(0.5)), 0.06).add(edge(abs(fract(along.mul(1.5).add(0.13)).sub(0.5)), 0.025)), motor);
  const slash = edge(abs(fract(p.z.mul(mix(float(0.7), float(1.3), motor)).sub(p.y.mul(mix(float(0.9), float(1.5), motor)))).sub(0.5)), 0.17), split = smoothstep(mix(float(0.78), float(0.56), motor), mix(float(0.765), float(0.55), motor), p.y.add(p.z.mul(0.06)));
  const q = fract(vec2(p.z.add(p.x), p.y).mul(mix(float(4.2), float(9), motor))).sub(0.5), l = q.length(), batik = smoothstep(0.1, 0.07, abs(abs(q.x).sub(abs(q.y)))).mul(smoothstep(0.1, 0.14, l)).mul(smoothstep(0.6, 0.55, l)).add(smoothstep(0.075, 0.05, l)).add(smoothstep(0.46, 0.48, max(abs(q.x), abs(q.y))).mul(0.6));
  const w = p.z.mul(mix(float(2.4), float(5), motor)), tongue = abs(fract(w).sub(0.5)).mul(2), flame = smoothstep(0, 0.02, mix(float(0.72), float(0.5), motor).add(tongue.pow(2).mul(mix(float(0.42), float(0.24), motor))).add(sin(w.mul(3.1)).mul(0.03)).sub(p.y));
  return saturate(stripes.mul(on(1)).add(slash.mul(on(2))).add(split.mul(on(3))).add(batik.mul(on(4))).add(flame.mul(on(5))));
}

type Haired = { trim: Vector4; crown: Vector3; sway: Vector3; loose: number; lid: number; bones: Record<string, Object3D> } | undefined;
/** Rambut yang sudah dicukur, 0-1 untuk atas, kiri, kanan, dan belakang kepala: helaiannya merapat ke kulit. */
const trimmed = uniform(new Vector4()).onObjectUpdate((frame, self) => { const a = (frame.object as Object3D | null)?.userData.actor as Haired; if (a) (self.value as Vector4).copy(a.trim); else (self.value as Vector4).set(0, 0, 0, 0); });
/** Pusat batok kepala di ruang jala, dihitung Actor tiap bingkai untuk orang yang dekat. */
const crown = uniform(new Vector3()).onObjectUpdate((frame, self) => { const o = frame.object as Object3D | null, a = o?.userData.actor as Haired; if (a) (self.value as Vector3).copy(a.crown); });
/** Rambut dan kain yang tertinggal saat badannya bergerak (ruang jala, meter), dan seberapa longgar bajunya berkibar. */
const swayed = uniform(new Vector4()).onObjectUpdate((frame, self) => { const o = frame.object as Object3D | null, a = o?.userData.actor as Haired, v = self.value as Vector4; if (a && !o!.name.endsWith('_lod1')) v.set(a.sway.x, a.sway.y, a.sway.z, a.loose); else v.set(0, 0, 0, 0); });
/** 1 untuk badan halus; versi jauh matanya cuma beberapa segitiga, jadi tidak diberi kilau. */
const fineBody = uniform(1).onObjectUpdate((frame, self) => { self.value = (frame.object as Object3D | null)?.name.endsWith('_lod1') ? 0 : 1; });
/** Kelopak menutup 0-1: bola mata menggelap di baliknya, jadi tidak ada garis putih di celah bulu mata. */
const lidded = uniform(0).onObjectUpdate((frame, self) => { self.value = ((frame.object as Object3D | null)?.userData.actor as { lid: number } | undefined)?.lid ?? 0; });
const soaked = uniform(0).onObjectUpdate((frame, self) => { self.value = ((frame.object as Object3D | null)?.userData.actor as { wet: number } | undefined)?.wet ?? 0; });

/**
 * Tepi rambut dan daun yang halus lewat MSAA. Rumus bawaan three membagi dengan fwidth(alfa), yang nol di bagian
 * beralfa rata; di sebagian mesin WebGPU hasilnya 0 dan badan orang hilang. Di sini pembaginya dijaga di atas nol.
 */
function cutout(m: MeshStandardNodeMaterial, alpha: Node<'float'>, limit: number): void {
  m.maskNode = alpha.greaterThan(limit * 0.6);
  m.opacityNode = saturate(alpha.sub(limit).div(max(fwidth(alpha), 0.0001)).add(0.5));
  m.alphaToCoverage = true;
}

/** Tenunan kain dan pori kulit yang berulang: RG = kemiringan benang, B = tinggi benang, A = jaring pori. Dibuat sekali. */
let grain: DataTexture | null = null;
function fibres(): DataTexture {
  if (grain) return grain;
  const N = 128, T = 16, w = N / T; let seed = 5;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, a = Array.from({ length: T }, () => 0.75 + rnd() * 0.25), b = Array.from({ length: T }, () => 0.75 + rnd() * 0.25), dots = Array.from({ length: 220 }, () => [rnd() * N, rnd() * N]);
  const cloth = (x: number, y: number) => { x = (x + N) % N; y = (y + N) % N; const i = Math.floor(x / w), j = Math.floor(y / w), u = Math.sin(((x + 0.5) / w - i) * Math.PI), v = Math.sin(((y + 0.5) / w - j) * Math.PI); return (i + j) % 2 ? u * a[i] * (0.55 + 0.45 * v) : v * b[j] * (0.55 + 0.45 * u); };
  const near = (d: number) => { d = Math.abs(d); return Math.min(d, N - d); }, data = new Uint8Array(N * N * 4), byte = (v: number) => Math.min(Math.max(Math.round(v * 255), 0), 255);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let p = 1e9, q = 1e9; for (let i = 0; i < dots.length; i++) { const u = near(x - dots[i][0]), v = near(y - dots[i][1]), d = u * u + v * v; if (d < p) { q = p; p = d; } else if (d < q) q = d; } p = Math.sqrt(p); q = Math.sqrt(q);
    data.set([byte(0.5 + (cloth(x - 1, y) - cloth(x + 1, y)) * 0.5), byte(0.5 + (cloth(x, y - 1) - cloth(x, y + 1)) * 0.5), byte(cloth(x, y)), byte(Math.min((q - p) / 5, 1) * 0.7 + 0.3 * Math.min(p / 3, 1))], (y * N + x) * 4);
  }
  grain = new DataTexture(data, N, N);
  grain.wrapS = grain.wrapT = RepeatWrapping; grain.magFilter = LinearFilter; grain.minFilter = LinearMipmapLinearFilter; grain.generateMipmaps = true; grain.anisotropy = 8; grain.needsUpdate = true;
  return grain;
}

/** Kulit dari dekat: RG = kemiringan pori dan guratan halus, B = kasar yang tidak rata, A = dalam pori. Dibuat sekali. */
let pores: DataTexture | null = null;
function poreMap(): DataTexture {
  if (pores) return pores;
  const N = 256, h = new Float32Array(N * N); let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, wrap = (i: number) => (i + N) % N;
  // Pori: lekuk bundar berbagai ukuran. Guratan: garis pendek yang saling silang di antaranya.
  for (let i = 0; i < 900; i++) { const x = rnd() * N, y = rnd() * N, r = 1.3 + rnd() * rnd() * 2.6, d = 0.35 + rnd() * 0.65; for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) { const u = Math.floor(x) + a, v = Math.floor(y) + b, q = Math.hypot(u - x, v - y) / r; h[wrap(v) * N + wrap(u)] -= Math.exp(-q * q * 1.4) * d; } }
  for (let i = 0; i < 520; i++) { let x = rnd() * N, y = rnd() * N; const a = rnd() * 6.283, l = 8 + rnd() * 20, d = 0.05 + rnd() * 0.12; for (let k = 0; k < l; k++) { h[wrap(Math.floor(y)) * N + wrap(Math.floor(x))] -= d; x += Math.cos(a + Math.sin(k * 0.3) * 0.4); y += Math.sin(a + Math.sin(k * 0.3) * 0.4); } }
  const at = (x: number, y: number) => h[wrap(y) * N + wrap(x)], data = new Uint8Array(N * N * 4), byte = (v: number) => Math.min(Math.max(Math.round(v * 255), 0), 255);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const wide = Math.sin((x / N) * 6.283 * 3 + Math.sin((y / N) * 6.283 * 2)) * Math.sin((y / N) * 6.283 * 4); data.set([byte(0.5 + (at(x - 1, y) - at(x + 1, y)) * 0.42), byte(0.5 + (at(x, y - 1) - at(x, y + 1)) * 0.42), byte(0.5 + wide * 0.22 + (rnd() - 0.5) * 0.25), byte(1 + Math.max(at(x, y), -1))], (y * N + x) * 4); }
  pores = new DataTexture(data, N, N);
  pores.wrapS = pores.wrapT = RepeatWrapping; pores.magFilter = LinearFilter; pores.minFilter = LinearMipmapLinearFilter; pores.generateMipmaps = true; pores.anisotropy = 8; pores.needsUpdate = true;
  return pores;
}

/**
 * Cahaya untuk manusia, ditulis ulang untuk WebGPU dari `materials.js` pustaka chalidade/character-3d:
 * cahaya merembes di bawah kulit (merah paling jauh), rambut mengilap berpita melintang helainya, dan serat kain
 * menangkap cahaya di tepi.
 */
class HumanLight extends PhysicalLightingModel {
  private readonly part: { skin: Node<'float'>; hair: Node<'float'>; cloth: Node<'float'>; tone: Node<'vec3'>; strand: Node<'vec3'> };
  constructor(part: HumanLight['part']) { super(); this.part = part; }
  override direct(input: Parameters<PhysicalLightingModel['direct']>[0], builder: Parameters<PhysicalLightingModel['direct']>[1]): void {
    super.direct(input, builder);
    const { lightDirection: L, lightColor, reflectedLight: out } = input as unknown as { lightDirection: Node<'vec3'>; lightColor: Node<'vec3'>; reflectedLight: { directDiffuse: Node<'vec3'>; directSpecular: Node<'vec3'> } };
    const { skin, hair, cloth, tone, strand } = this.part, bleed = vec3(0.22, 0.09, 0.05), facing = dot(normalView, L), lit = saturate(facing);
    const soft = pow(saturate(facing.add(bleed).div(bleed.add(1))), bleed.add(1)).sub(lit).mul(skin), fuzz = lit.mul(pow(float(1).sub(saturate(dot(normalView, positionViewDirection))), 3)).mul(0.7).mul(cloth);
    out.directDiffuse.addAssign(lightColor.mul(tone).mul(soft.add(fuzz)).mul(1 / Math.PI));
    const luma = dot(tone, vec3(1 / 3)), shift = clamp(luma.sub(0.02).mul(6), -0.15, 0.25), gloss = clamp(luma.mul(45), 0.2, 2), H = normalize(L.add(positionViewDirection));
    const band = (k: number, p: number) => { const d = dot(normalize(strand.add(normalView.mul(shift.add(k)))), H); return pow(max(float(1).sub(d.mul(d)), 0).sqrt(), p); };
    // Kulit punya dua kilap: minyak tipis di permukaan yang rapat, dan lapisan di bawahnya yang melebar.
    const nh = saturate(dot(normalView, H));
    out.directSpecular.addAssign(lightColor.mul(lit).mul(pow(nh, 90).mul(0.05).add(pow(nh, 18).mul(0.012))).mul(skin));
    out.directSpecular.addAssign(lightColor.mul(lit).mul(vec3(0.030).mul(band(-0.12, 160)).add(vec3(0.014, 0.012, 0.010).mul(band(0.1, 28)))).mul(gloss).mul(hair));
  }
}
class HumanMaterial extends MeshStandardNodeMaterial {
  part!: ConstructorParameters<typeof HumanLight>[0];
  override setupLightingModel(): HumanLight { return new HumanLight(this.part); }
}

/** 1 di sekitar tokoh yang disorot, 0 jauh dari situ; tanpa sorotan (w = 0) berlaku untuk semua. */
const staged = saturate(float(1.35).sub(positionWorld.sub(env.stage.xyz).length().mul(env.stage.w)));
/** Cahaya adegan yang sama untuk hewan, kendaraan, dan barang di sekitar tokoh, supaya semuanya satu gambar. */
export function stageLight(m: MeshStandardNodeMaterial, fuzz = 0.6): void {
  const tone = m.colorNode as Node<'vec3'>, n = (m.normalNode as Node<'vec3'> | null) ?? normalView, K = cameraViewMatrix.transformDirection(env.key), B = cameraViewMatrix.transformDirection(env.rim);
  const edge = pow(saturate(dot(n, positionViewDirection)).oneMinus(), 2.6).mul(saturate(dot(n, B).mul(0.75).add(0.35)));
  const add = tone.mul(saturate(dot(n, K).add(0.2).div(1.2))).mul(env.keyTone).add(tone.mul(0.5).add(0.06).mul(edge).mul(env.rimTone).mul(fuzz)).mul(staged);
  m.emissiveNode = m.emissiveNode ? (m.emissiveNode as Node<'vec3'>).add(add) : add;
}

/**
 * Material manusia: satu atlas untuk kepala, badan, dan rambut.
 * Peta normal: RG = arah, B = kekasaran. uv(1).x = 1 untuk rambut; uv(1).y = 1 kulit, 0,5 kain, 0,25 mata.
 */
export function humanMaterial(source: MeshStandardMaterial): MeshStandardNodeMaterial {
  const m = new HumanMaterial({ metalness: 0 });
  const info = uv(1), albedo = texture(source.map!), detail = texture(source.normalMap!);
  m.userData.nodes = { albedo, detail }; // ditukar dengan tekstur tajam saat orangnya dekat
  source.map!.colorSpace = SRGBColorSpace;
  source.map!.anisotropy = 8;
  const skin = saturate(info.y.sub(0.75).mul(4)), hair = info.x, cloth = saturate(float(1).sub(info.y.sub(0.5).abs().mul(8))).mul(hair.oneMinus()), eye = saturate(float(1).sub(info.y.sub(0.25).abs().mul(8))).mul(hair.oneMinus());
  // Basah kuyup: kain menggelap dan mengilap, kulit berkilat, air mengalir turun sebagai alur tipis.
  const wet = soaked, noise = sharedNoise();
  const flow = texture(noise, uv().mul(vec2(26, 5)).add(vec2(0, env.time.mul(-0.32)))).r.mul(texture(noise, uv().mul(vec2(61, 9)).add(vec2(0.3, env.time.mul(-0.55)))).g);
  const beads = smoothstep(0.30, 0.42, flow).mul(wet);
  const patchy = saturate(wet.mul(1.6).sub(texture(noise, uv().mul(5)).b.mul(0.6)));
  // Benang kira-kira 1 mm dan pori: hanya terbaca dari dekat, di kejauhan rata oleh mipmap.
  const fine = texture(fibres(), uv().mul(mix(vec2(230, 115), vec2(420, 210), skin)));
  const pore = texture(poreMap(), uv().mul(vec2(92, 46)));
  const shade = mix(float(1), fine.b.add(0.55), cloth.mul(0.38)).mul(mix(float(1), pore.a, skin.mul(0.2)));
  // Cahaya langit game lebih dingin daripada studio asalnya; kulit dihangatkan sedikit supaya rona aslinya kembali.
  const warm = mix(vec3(1), vec3(1.10, 1.0, 0.86), skin);
  const inside = mix(vec3(1), mix(vec3(0.16, 0.05, 0.045), vec3(1), float(frontFacing)), skin); // rongga mulut: sisi belakang kulit
  const tone = albedo.rgb.mul(mix(vec3(1), tint, cloth)).mul(warm).mul(inside).mul(shade).mul(mix(float(1), mix(float(0.52), float(0.9), max(skin, hair.mul(0.4))), patchy));
  const shut = smoothstep(0.35, 0.95, lidded).mul(eye).mul(0.93).oneMinus();
  m.colorNode = tone.mul(mix(float(1), float(0.74), eye)).mul(shut);
  const from = positionLocal.sub(crown).normalize(), high = smoothstep(0.45, 0.8, from.y), low = high.oneMinus();
  const cut = trimmed.x.mul(high).add(trimmed.y.mul(low).mul(smoothstep(0.1, 0.55, from.x))).add(trimmed.z.mul(low).mul(smoothstep(0.1, 0.55, from.x.negate()))).add(trimmed.w.mul(low).mul(smoothstep(0.25, 0.7, from.z.negate())));
  // Gerak susulan: rambut makin ke bawah makin tertinggal; kain mengembang ke luar saja, jadi badan di dalamnya tidak tembus.
  const low2 = pow(saturate(crown.y.add(0.04).sub(positionLocal.y).div(0.34)), 1.4), t = env.time, gust = sin(t.mul(1.7).add(positionLocal.y.mul(9)).add(positionLocal.x.mul(5))).mul(0.6).add(sin(t.mul(3.1).add(positionLocal.z.mul(13))).mul(0.4));
  const blown = swayed.xyz.add(vec3(gust, 0, gust.mul(0.6)).mul(swayed.w.mul(0.006))).mul(low2).mul(hair).mul(eye.oneMinus());
  const out2 = vec3(positionLocal.x, 0, positionLocal.z.sub(0.01)), away2 = out2.div(max(out2.length(), 0.03)), push = max(dot(away2, swayed.xyz), 0).mul(0.45).add(gust.mul(0.5).add(0.5).mul(swayed.w.mul(0.0035)));
  m.positionNode = positionLocal.sub(from.mul(saturate(cut).mul(hair).mul(0.02))).add(blown).add(away2.mul(push.min(0.018)).mul(cloth));
  cutout(m, albedo.a, 0.45);
  const rough = mix(mix(detail.b, float(0.78), hair).add(pore.b.sub(0.5).mul(0.3).sub(pore.a.oneMinus().mul(0.1)).mul(skin)), float(0.13), eye);
  m.roughnessNode = mix(rough, mix(float(0.34), float(0.2), skin), patchy.mul(0.85)).sub(beads.mul(0.18)).max(0.06);
  const xy = detail.rg.mul(2).sub(1).mul(mix(float(1), float(0.8), skin)).add(fine.rg.mul(2).sub(1).mul(cloth.mul(0.26))).add(pore.rg.mul(2).sub(1).mul(skin.mul(0.85)));
  const n = vec3(xy.add(vec2(beads.mul(0.35), beads.mul(-0.2))), saturate(float(1).sub(dot(xy, xy))).sqrt());
  m.normalNode = normalMap(n.mul(0.5).add(0.5), vec2(hair.oneMinus(), hair.oneMinus()));
  // Petak peta bayangan 4 cm terlalu kasar untuk wajah: bayangan badan sendiri dilewati, bayangan pohon dan gedung tetap jatuh.
  m.receivedShadowPositionNode = positionWorld.add(env.sun.mul(0.6)).add(normalWorldGeometry.mul(0.03));
  // Titik kilau kecil di tiap mata: cukup untuk terlihat basah, ikut meredup bersama cahaya sekitarnya, dan hilang di malam gelap.
  const bounce = positionViewDirection.negate().reflect(normalViewGeometry), glint = smoothstep(0.976, 0.992, dot(bounce, normalize(vec3(-0.22, -0.3, 0.93))));
  // Cahaya adegan: lampu utama lembut dari samping kamera (kulit merembes merah di batas gelap), cahaya tepi dari belakang, dan pantulan tanah.
  const toView = (d: Node<'vec3'>) => cameraViewMatrix.transformDirection(d), K = toView(env.key), B = toView(env.rim), nk = dot(normalView, K), nv = saturate(dot(normalView, positionViewDirection)), halfway = normalize(K.add(positionViewDirection)), nh = saturate(dot(normalView, halfway));
  const seep = vec3(0.42, 0.24, 0.18), wrapped = pow(saturate(nk.add(seep).div(seep.add(1))), seep.add(1)), plainKey = saturate(nk.add(0.2).div(1.2));
  const keyed = tone.mul(mix(vec3(plainKey), wrapped, skin)).add(vec3(pow(nh, 70).mul(0.07).add(pow(nh, 14).mul(0.022)).mul(pore.a).mul(skin)).add(vec3(pow(nh, 9).mul(0.012).mul(cloth))).mul(saturate(nk.mul(3))));
  const edge = pow(nv.oneMinus(), 2.6).mul(saturate(dot(normalView, B).mul(0.75).add(0.35))), rimmed = tone.mul(0.55).add(0.10).mul(edge).mul(hair.mul(0.8).add(1));
  const softbox = smoothstep(0.952, 0.972, dot(bounce, K)).mul(1.4).add(smoothstep(0.90, 0.93, dot(bounce, normalize(K.add(vec3(0.55, -0.75, 0))))).mul(0.10));
  const stagelit = keyed.mul(env.keyTone).add(rimmed.mul(env.rimTone)).add(tone.mul(env.bounce).mul(saturate(dot(normalWorldGeometry, vec3(0, -1, 0)).mul(0.6).add(0.4)))).add(env.keyTone.mul(softbox).mul(eye).mul(1.6)).mul(eye.mul(0.35).oneMinus().add(eye.mul(softbox)));
  m.emissiveNode = stagelit.mul(staged).mul(shut).mul(mix(vec3(1), vec3(0.2, 0.08, 0.07), skin.mul(float(frontFacing).oneMinus()))).add(vec3(0.17).mul(glint).mul(eye).mul(shut).mul(fineBody).mul(mix(float(1), float(0.06), env.night)));
  const du = vec2(dFdx(uv().x), dFdy(uv().x)), raw = dFdy(positionView).mul(du.x).sub(dFdx(positionView).mul(du.y)), flat = raw.sub(normalViewGeometry.mul(dot(raw, normalViewGeometry)));
  m.part = { skin, hair: hair.mul(float(1).sub(eye)), cloth, tone, strand: flat.div(max(flat.length(), 1e-9)) };
  m.side = source.side;
  return m;
}

type Dented = { p: Vector3; d: Vector3; deep: number; wide: number }[] | undefined;
/** Empat penyok per kendaraan: (letak, jari-jari) dan (arah, dalam); kendaraan mulus bernilai nol. */
const DENTS = [0, 1, 2, 3].map((i) => ({
  at: uniform(new Vector4(0, 0, 0, 0.001)).onObjectUpdate((frame, self) => { const q = ((frame.object as Object3D | null)?.userData.dents as Dented)?.[i], v = self.value as Vector4; if (q) v.set(q.p.x, q.p.y, q.p.z, q.wide); else v.set(0, -99, 0, 0.001); }),
  push: uniform(new Vector4()).onObjectUpdate((frame, self) => { const q = ((frame.object as Object3D | null)?.userData.dents as Dented)?.[i], v = self.value as Vector4; if (q) v.set(q.d.x, q.d.y, q.d.z, q.deep); else v.set(0, 0, 0, 0); }),
}));
/** Bodi tertekan di sekitar tiap penyok, dengan lipatan kecil; mengembalikan letak baru dan seberapa rusak titik itu (0-1). */
function crumple(): { at: Node<'vec3'>; worn: Node<'float'> } {
  const p = positionGeometry, fold = sin(p.x.mul(31).add(p.y.mul(17))).mul(sin(p.z.mul(27).sub(p.y.mul(23)))).mul(0.42).add(1);
  let at: Node<'vec3'> = vec3(p), worn: Node<'float'> = float(0);
  for (const d of DENTS) { const k = saturate(float(1).sub(p.sub(d.at.xyz).length().div(d.at.w))), w = k.mul(k).mul(float(3).sub(k.mul(2))); at = at.add(d.push.xyz.mul(w.mul(d.push.w).mul(fold))); worn = worn.add(w.mul(saturate(d.push.w.mul(9)))); }
  return { at, worn: saturate(worn) };
}


const bening = uniform(0).onObjectUpdate((frame, self) => { self.value = ((frame.object as Object3D | null)?.userData.bening as number | undefined) ?? 0; });
/** Kaca mobil dekat: bening untuk mobil yang dinaiki pemain, kaca film gelap untuk mobil lain. */
let pane: MeshStandardNodeMaterial | null = null;
export function glassMaterial(): MeshStandardNodeMaterial {
  if (pane) return pane;
  const m = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, metalness: 0, roughness: 0.08, side: DoubleSide }), rim = pow(float(1).sub(saturate(dot(normalView, positionViewDirection).abs())), 3);
  m.colorNode = vec3(0.012, 0.016, 0.018);
  m.opacityNode = mix(float(0.86), float(0.2), bening).add(rim.mul(0.35)).min(0.95);
  m.positionNode = crumple().at;
  return pane = m;
}

/** Material benda dan kendaraan: warna per titik, `surf` = (kasar, logam), `flag` = (bisa diwarnai, jenis lampu). */
export function propMaterial(options: { instancedTint?: boolean; plain?: boolean; cloth?: boolean } = {}): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  const tone = attribute<'vec4'>('tone', 'vec4').rgb, surf = attribute<'vec2'>('surf', 'vec2'), flag = attribute<'vec2'>('flag', 'vec2');
  const paint = options.instancedTint ? attribute<'vec3'>('paint', 'vec3') : tint;
  m.colorNode = options.plain ? tone : mix(tone, paint.mul(tone.r.mul(1.55)), flag.x);
  m.roughnessNode = mix(surf.x, surf.x.mul(0.45), env.wet);
  m.metalnessNode = surf.y;
  const lamp = saturate(float(1).sub(flag.y.sub(0.5).abs().mul(8))), tail = saturate(flag.y.sub(0.75).mul(4));
  // Kendaraan parkir (instancedTint) lampunya padam.
  if (!options.instancedTint) m.emissiveNode = vec3(1, 0.86, 0.62).mul(lamp).mul(env.night.mul(5)).add(vec3(1, 0.06, 0.03).mul(tail).mul(env.night.mul(1.6).add(0.02)));
  // Terpal biru tenda: terang kalau matahari di baliknya.
  if (options.cloth) m.emissiveNode = through(tone.mul(smoothstep(1.5, 2.2, tone.b.div(tone.r.add(0.01)))), 0.7);
  if (!options.instancedTint && !options.cloth) stageLight(m);
  return m;
}

/**
 * Kendaraan bertekstur. Alfa warna = 0,5 + 0,5 x masker cat; peta normal: RG = arah, B = kekasaran;
 * uv1 = (1 kalau boleh dicat, lampu: 0,5 depan, 1 belakang).
 */
export function vehicleMaterial(source: MeshStandardMaterial, options: { instanced?: boolean; glass?: boolean; split?: number } = {}): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  source.map!.colorSpace = SRGBColorSpace;
  source.map!.anisotropy = 6;
  const c = texture(source.map!), d = texture(source.normalMap!), info = uv(1);
  const painted = saturate(c.a.sub(0.5).mul(2)).mul(info.x), colour = options.instanced ? attribute<'vec3'>('paint', 'vec3') : options.split ? mix(tint, upper, smoothstep(options.split - 0.01, options.split + 0.01, positionGeometry.y)) : tint;
  // Cat pada tekstur sudah abu-abu rata 0,72 (sRGB), sekitar 0,48 linear.
  const ubah = !options.instanced, ragam = ubah ? corak(varying(positionGeometry), livery.w, coat.z) : float(0), cat = ubah ? mix(colour, livery.rgb, ragam) : colour, dasar = mix(c.rgb, cat.mul(c.r.mul(2.05)), painted);
  // Velg: bagian dalam roda yang dicat, karet bannya tetap hitam.
  const jari = ubah ? smoothstep(0.72, 0.68, varying(vec2(positionGeometry.y.sub(hub.x), positionGeometry.z.sub(hub.y)).length().div(hub.z))).mul(rims.w) : float(0);
  m.colorNode = ubah ? mix(dasar, rims.rgb.mul(saturate(c.r.mul(2.2).add(0.34))), jari) : dasar;
  const luma = dot(c.rgb, vec3(0.3, 0.59, 0.11)), glass = options.glass ? info.x.mul(float(1).sub(painted)).mul(smoothstep(0.42, 0.2, luma)) : float(0);
  const rough = mix(mix(d.b, ubah ? saturate(d.b.mul(0.35).add(0.10).mul(coat.x)) : d.b.mul(0.35).add(0.10), painted), float(0.13), glass);
  m.roughnessNode = mix(rough, rough.mul(0.6), env.wet);
  m.metalnessNode = painted.mul(ubah ? coat.y : float(0.12));
  const xy = d.rg.mul(2).sub(1).mul(float(1).sub(glass.mul(0.8)));
  m.normalNode = normalMap(vec3(xy, saturate(float(1).sub(dot(xy, xy))).sqrt()).mul(0.5).add(0.5), vec2(0.8, 0.8));
  if (!options.instanced) {
    // Bekas tabrakan: cat terkelupas sampai logam dan permukaannya terlipat.
    const { at, worn } = crumple(), hurt = varying(worn), chip = smoothstep(0.42, 0.62, texture(sharedNoise(), positionGeometry.xy.add(positionGeometry.zz).mul(1.7)).r.mul(0.75).add(hurt.mul(0.5))).mul(smoothstep(0.12, 0.5, hurt));
    m.positionNode = at;
    m.colorNode = mix(m.colorNode as Node<'vec3'>, vec3(0.13, 0.125, 0.12), chip.mul(0.85)).mul(float(1).sub(hurt.mul(0.22)));
    m.roughnessNode = mix(m.roughnessNode as Node<'float'>, float(0.62), hurt);
    m.metalnessNode = mix(m.metalnessNode as Node<'float'>, float(0.7), chip);
    m.normalNode = normalize(mix(m.normalNode as Node<'vec3'>, normalFlat, smoothstep(0.08, 0.6, hurt).mul(0.8)));
  }
  const lamp = saturate(float(1).sub(info.y.sub(0.5).abs().mul(8))), tail = saturate(info.y.sub(0.75).mul(4));
  if (!options.instanced) m.emissiveNode = vec3(1, 0.88, 0.68).mul(smoothstep(0.12, 0.5, luma)).mul(lamp).mul(env.night.mul(5).add(env.rain.mul(1.2))).add(vec3(1, 0.05, 0.02).mul(tail).mul(env.night.mul(2.2).add(env.rain.mul(0.6)).add(0.02)));
  if (!options.instanced) stageLight(m, 1);
  return m;
}

/**
 * Benda tipis (daun, padi, kain) yang tembus cahaya: menyala kalau matahari ada di baliknya, sewarna dengan sinarnya,
 * dan padam saat mendung atau malam.
 */
export function through(tone: Node<'vec3'>, power: number): Node<'vec3'> {
  const facing = saturate(dot(positionViewDirection.negate(), cameraViewMatrix.transformDirection(env.sun)));
  return tone.mul(env.glow).mul(pow(facing, 4).mul(0.75).add(facing.mul(0.16)).add(0.04)).mul(env.sunDisk.mul(0.85).add(float(1).sub(env.night).mul(0.15))).mul(power);
}

/** Pohon: kartu daun beralfa, tembus cahaya dari belakang, bergoyang pelan. uv1 = (goyang, 1 kalau daun). */
export function treeMaterial(source: MeshStandardMaterial): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ metalness: 0, side: DoubleSide });
  const map = source.map!;
  map.anisotropy = 4;
  const c = texture(map), info = uv(1);
  m.colorNode = c.rgb.mul(mix(vec3(1), vec3(0.95, 1.02, 0.85), info.y));
  cutout(m, c.a, 0.42);
  // Normal tajuk sudah dihitung dari pusat pohon; jangan dibalik di sisi belakang kartu.
  // Yang membelakangi kamera dicondongkan ke kamera: tanpa itu pantulan tepinya membuat daun tampak memutih.
  const facing = dot(normalViewGeometry, positionViewDirection);
  m.normalNode = normalize(normalViewGeometry.add(positionViewDirection.mul(max(float(0.55).sub(facing), 0).mul(1.1))));
  m.roughnessNode = mix(float(0.9), float(0.62), info.y);
  const p = positionLocal, t = env.time;
  m.positionNode = p.add(vec3(sin(t.mul(1.3).add(p.y.mul(0.7))), sin(t.mul(2.1).add(p.x.mul(1.9))).mul(0.4), cos(t.mul(1.1).add(p.z.mul(0.8)))).mul(info.x).mul(0.55));
  // Daun yang disinari dari belakang tampak menyala kuning-hijau.
  m.emissiveNode = through(c.rgb.mul(vec3(0.95, 1.05, 0.34)).mul(info.y), 1);
  return m;
}
