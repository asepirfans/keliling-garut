import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CylinderGeometry, SphereGeometry, TubeGeometry, Vector3, LinearMipmapLinearFilter, MeshStandardNodeMaterial, PlaneGeometry, SRGBColorSpace, type Mesh, type MeshStandardMaterial, type Texture } from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, float, normalize, positionGeometry, texture, uv, vec2, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshoptSimplifier } from 'meshoptimizer';
import type { DecorKind } from '../../shared/map-types.ts';
import { inModelSpace, loadGltf, loadTexture, loadProp, loadVehicle, type PropPart } from '../core/assets.ts';
import { propMaterial, through, treeMaterial, vehicleMaterial } from '../core/materials.ts';
import type { DecorModel } from './decor.ts';
import { cartForm, tentForm } from '../game/food.ts';

/** Versi ringan untuk benda jauh. Dihitung sekali saat memuat. */
async function lighten(g: BufferGeometry, triangles: number): Promise<BufferGeometry> {
  if (g.index!.count / 3 <= triangles) return g;
  await MeshoptSimplifier.ready;
  const idx = new Uint32Array(g.index!.array);
  const pos = g.getAttribute('position').array as Float32Array, map = g.getAttribute('uv') as BufferAttribute | undefined;
  // Benda bertekstur harus menjaga UV; benda polos boleh disederhanakan kasar.
  const [out] = map ? MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, map.array as Float32Array, 2, [0.5, 0.5], null, triangles * 3, 1, ['Permissive', 'Prune']) : MeshoptSimplifier.simplifySloppy(idx, pos, 3, null, triangles * 3, 0.3);
  if (out.length < 30) return g;
  const far = new BufferGeometry();
  for (const k of Object.keys(g.attributes)) far.setAttribute(k, g.getAttribute(k));
  far.setIndex(new BufferAttribute(new Uint32Array(out), 1));
  return far;
}
const whole = (parts: PropPart[], level: 'near' | 'far'): BufferGeometry => (parts.length === 1 ? parts[0][level] : mergeGeometries(parts.map((p) => p[level])));

const LIST: { kind: DecorKind; file: string; near: number; radius: number; far: number }[] = [
  { kind: 'tenda', file: 'tenda_biru', near: 26, radius: 170, far: 1300 }, { kind: 'lapak', file: 'lapak_bensin', near: 48, radius: 48, far: 300 }, { kind: 'becak', file: 'becak', near: 18, radius: 90, far: 700 }, { kind: 'gerobak', file: 'gerobak_kayu', near: 26, radius: 150, far: 700 }, { kind: 'dodol', file: 'rak_dodol', near: 24, radius: 90, far: 700 },
  { kind: 'tiang', file: 'tiang', near: 35, radius: 260, far: 160 }, { kind: 'lampu', file: 'lampu', near: 30, radius: 220, far: 130 }, { kind: 'bangku', file: 'bangku', near: 25, radius: 100, far: 220 },
  { kind: 'pot', file: 'pot', near: 11, radius: 62, far: 140 }, { kind: 'tong', file: 'tong', near: 20, radius: 70, far: 90 }, { kind: 'motor', file: 'motor_matic', near: 9, radius: 70, far: 420 }, { kind: 'mobil', file: 'mobil_keluarga', near: 14, radius: 160, far: 1000 },
];

/** Pohon jauh: satu gambar yang selalu menghadap kamera. */
const treeCard = async () => cardOf(await loadTexture('textures/pohon.webp'));
export function cardOf(map: Texture): { geometry: BufferGeometry; material: MeshStandardNodeMaterial } {
  const size = 7.47, geometry = new PlaneGeometry(size, size).translate(0, size / 2, 0), m = new MeshStandardNodeMaterial({ roughness: 0.95 });
  map.colorSpace = SRGBColorSpace; map.generateMipmaps = true; map.minFilter = LinearMipmapLinearFilter; map.flipY = false; map.needsUpdate = true;
  const c = texture(map, vec2(uv().x, uv().y.oneMinus()));
  m.colorNode = c.rgb; m.alphaTestNode = float(0.35); m.opacityNode = c.a; m.normalNode = normalize(cameraViewMatrix.transformDirection(vec3(0, 1, 0)).add(vec3(uv().x.sub(0.5).mul(1.1), 0, 0.75)));
  m.emissiveNode = through(c.rgb.mul(vec3(0.95, 1.05, 0.34)), 0.3);
  // `spot` = letak dan ukuran tiap pohon; sisi gambar mengikuti kanan kamera.
  const p = positionGeometry, spot = attribute<'vec4'>('spot', 'vec4');
  const to = normalize(cameraPosition.sub(spot.xyz).mul(vec3(1, 0, 1)));
  m.positionNode = spot.xyz.add(vec3(to.z, 0, to.x.negate()).mul(p.x.mul(spot.w))).add(vec3(0, p.y.mul(spot.w), 0));
  return { geometry, material: m };
}

/** Nomor bentuk lapak pinggir jalan (bensin, tambal ban, cukur, warkop); diisi saat lapaknya ditaruh. */
export const LAPAK: number[] = [];
const lapakForm = (i: number): number => LAPAK[i] ?? 0, others = (...files: string[]) => Promise.all(files.map(async (f) => whole(await loadProp(f), 'near')));
export async function loadDecorModels(): Promise<DecorModel[]> {
  const tree = async (): Promise<DecorModel> => {
    const { scene } = await loadGltf('benda/pohon.glb');
    scene.updateMatrixWorld(true);
    const [near, far] = ['pohon', 'pohon_lod1'].map((n) => scene.getObjectByName(n) as Mesh);
    return { kind: 'pohon', near: inModelSpace(near, true), far: inModelSpace(far, true), material: treeMaterial(near.material as MeshStandardMaterial), nearRadius: 17, radius: 300, card: { ...await treeCard(), from: 58 } };
  };
  const kerb = (): DecorModel => {
    // Satu keping 2 m: separuh putih, separuh hitam. Sisi depan (+Z) menghadap aspal.
    const pos: number[] = [], nor: number[] = [], tone: number[] = [], idx: number[] = [], h = 0.17, d = 0.11;
    for (const [x0, x1, c] of [[-1, 0, 0.62], [0, 1, 0.035]]) {
      for (const [quad, n] of [[[[x0, -0.1, d], [x1, -0.1, d], [x1, h, d], [x0, h, d]], [0, 0, 1]], [[[x0, h, d], [x1, h, d], [x1, h, -d], [x0, h, -d]], [0, 1, 0]], [[[x1, -0.1, -d], [x0, -0.1, -d], [x0, h, -d], [x1, h, -d]], [0, 0, -1]]] as [number[][], number[]][]) {
        const s = pos.length / 3;
        for (const p of quad) { const k = p[1] < 0 ? 0.55 : 1; pos.push(...p); nor.push(...n); tone.push(c * k, c * k * 0.97, c * k * 0.9, 1); }
        idx.push(s, s + 1, s + 2, s, s + 2, s + 3);
      }
    }
    const g = new BufferGeometry(), n = pos.length / 3;
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('tone', new BufferAttribute(new Float32Array(tone), 4));
    g.setAttribute('surf', new BufferAttribute(new Float32Array(n * 2).map((_, i) => (i % 2 ? 0 : 0.85)), 2));
    g.setAttribute('flag', new BufferAttribute(new Float32Array(n * 2), 2));
    g.setIndex(idx);
    return { kind: 'kerb', near: g, far: g, nearRadius: 0, radius: 130 };
  };
  /** Tiang lampu emas melengkung dengan bola putih, seperti di trotoar baru Jl. Ahmad Yani. */
  const golden = (): DecorModel => {
    const parts: { g: BufferGeometry; c: number[]; r: number; m: number; f: number }[] = [], gold = [0.62, 0.33, 0.05];
    const curve = new CatmullRomCurve3([[0, 3.3, 0], [0.05, 3.9, 0], [0.35, 4.3, 0], [0.8, 4.3, 0], [1.05, 3.95, 0], [1.05, 3.75, 0]].map((p) => new Vector3(...(p as [number, number, number]))));
    parts.push({ g: new CylinderGeometry(0.05, 0.075, 3.35, 8).translate(0, 1.67, 0), c: gold, r: 0.35, m: 0.7, f: 0 }, { g: new CylinderGeometry(0.13, 0.17, 0.45, 8).translate(0, 0.22, 0), c: gold, r: 0.4, m: 0.7, f: 0 }, { g: new TubeGeometry(curve, 14, 0.035, 6), c: gold, r: 0.35, m: 0.7, f: 0 }, { g: new SphereGeometry(0.17, 12, 8).translate(1.05, 3.6, 0), c: [0.9, 0.88, 0.8], r: 0.3, m: 0, f: 0.5 }, { g: new CylinderGeometry(0.09, 0.13, 0.09, 8).translate(1.05, 3.79, 0), c: gold, r: 0.4, m: 0.6, f: 0 });
    const g = mergeGeometries(parts.map(({ g: q, c, r, m, f }) => {
      q.rotateY(-Math.PI / 2); // lengkung mengarah ke jalan (+Z)
      const n = q.getAttribute('position').count, fill = (v: number[]) => new BufferAttribute(new Float32Array(n * v.length).map((_, i) => v[i % v.length]), v.length);
      q.deleteAttribute('uv'); q.setAttribute('tone', fill([...c, 1])); q.setAttribute('surf', fill([r, m])); q.setAttribute('flag', fill([0, f]));
      return q;
    }));
    return { kind: 'lampu_emas', near: g, far: g, nearRadius: 0, radius: 190 };
  };
  /** Rakit benda dari potongan berwarna; +Z = menghadap jalan. */
  const craft = (kind: DecorKind, parts: { g: BufferGeometry; c: number[]; r?: number; m?: number }[], radius: number): DecorModel => {
    const g = mergeGeometries(parts.map(({ g: raw, c, r = 0.75, m = 0 }) => {
      const q = raw, n = q.getAttribute('position').count, fill = (v: number[]) => new BufferAttribute(new Float32Array(n * v.length).map((_, i) => v[i % v.length]), v.length);
      q.deleteAttribute('uv'); q.setAttribute('tone', fill([...c, 1])); q.setAttribute('surf', fill([r, m])); q.setAttribute('flag', fill([0, 0]));
      return q;
    }));
    return { kind, near: g, far: g, nearRadius: 0, radius };
  };
  const block = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => new BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z), bar = (len: number, r: number, x: number, y: number, z: number, side = false) => { const g = new CylinderGeometry(r, r, len, 6); if (side) g.rotateZ(Math.PI / 2); return g.translate(x, y, z); };
  /** Rak baju di depan toko: pipa besi dan deretan kaus gantung. */
  const rack = (): DecorModel => {
    const pipe = { c: [0.55, 0.56, 0.58], r: 0.3, m: 0.8 }, tones = [[0.55, 0.06, 0.07], [0.8, 0.78, 0.72], [0.05, 0.13, 0.36], [0.72, 0.42, 0.05], [0.04, 0.04, 0.05], [0.08, 0.33, 0.24], [0.62, 0.2, 0.36], [0.36, 0.5, 0.62], [0.42, 0.06, 0.24], [0.7, 0.68, 0.2]];
    return craft('rakbaju', [
      { g: bar(1.6, 0.016, 0, 1.5, 0, true), ...pipe }, ...[-0.8, 0.8].flatMap((x) => [{ g: bar(1.5, 0.016, x, 0.75, 0), ...pipe }, { g: block(0.03, 0.03, 0.52, x, 0.03, 0), ...pipe }]),
      ...tones.flatMap((c, i) => { const x = -0.7 + i * 0.155, l = 0.62 + ((i * 7) % 4) * 0.07; return [{ g: block(0.05, l, 0.4, x, 1.42 - l / 2, 0), c, r: 0.95 }, { g: block(0.045, 0.2, 0.62, x, 1.32, 0), c: c.map((v) => v * 0.9), r: 0.95 }]; }),
    ], 60);
  };
  return Promise.all([tree(), kerb(), golden(), rack(), ...LIST.map(async ({ kind, file, near, radius, far }) => {
    if (kind === 'motor' || kind === 'mobil') {
      const { parts: all, source } = await loadVehicle(file), parts = all.filter((p) => p.name !== 'kaca'), full = whole(parts, 'far');
      const dense = kind === 'mobil' ? await lighten(whole(parts, 'near'), 4200) : full;
      return { kind, near: dense, far: await lighten(full, far), material: vehicleMaterial(source, { instanced: true, glass: kind === 'mobil' }), nearRadius: near, radius };
    }
    const full = whole(await loadProp(file), 'near');
    const extra: Partial<DecorModel> = kind === 'gerobak' ? { others: await others('gerobak_bakso', 'gerobak_goreng'), form: cartForm } : kind === 'tenda' ? { others: await others('tenda_kuning'), form: tentForm } : kind === 'lapak' ? { others: await others('lapak_ban', 'lapak_cukur', 'lapak_warkop'), form: lapakForm } : {};
    return { kind, near: full, far: await lighten(full, far), nearRadius: near, radius, ...extra, ...(kind === 'tenda' ? { material: propMaterial({ plain: true, cloth: true }) } : {}) };
  })]);
}
