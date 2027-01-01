import { BufferAttribute, BufferGeometry, Matrix3, Mesh, Texture, Vector3, type MeshStandardMaterial, type Object3D } from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

import { ambil, hemat } from './berkas.ts';
import { ktx, ktxSiap } from './ktx.ts';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx);
const cache = new Map<string, Promise<GLTF>>();
export const url = (file: string): string => `${import.meta.env.BASE_URL}${file}`;

export function loadGltf(file: string): Promise<GLTF> {
  let p = cache.get(file);
  if (!p) {
    // `parser` dilepas: ia menahan salinan semua data mentah.
    p = Promise.all([ambil(`models/${file}`), ktxSiap()]).then(([b]) => loader.parseAsync(b, '')).then((g) => { (g as { parser?: unknown }).parser = undefined; if (hemat) ringankan(g.scene); return g; }).catch((e: unknown) => {
      cache.delete(file);
      throw new Error(`Gagal memuat model ${file}: ${e instanceof Error ? e.message : String(e)}`);
    });
    cache.set(file, p);
  }
  return p;
}

/** Buang salinan gambar di memori begitu sudah sampai di kartu grafis. Jangan dipakai untuk gambar yang masih dibaca lagi. */
export function lepas<T extends Texture>(t: T): T {
  t.onUpdate = () => { if ((t as { isCompressedTexture?: boolean }).isCompressedTexture) { for (const m of t.mipmaps as { data: Uint8Array }[]) m.data = new Uint8Array(0); t.source.dataReady = false; t.onUpdate = null; return; } const i = t.image as { width: number; height: number; depth?: number; close?: () => void; data?: unknown } | null; if (!i) return; const kosong = { width: i.width, height: i.height, depth: i.depth ?? 1, data: null }; t.source.dataReady = false; i.close?.(); t.image = kosong as never; t.onUpdate = null; };
  return t;
}

/** Bentuk ini tidak dibaca lagi setelah sampai di GPU: salinannya di memori dibuang, lihat `pelepas`. */
export function sekali(g: BufferGeometry): void { g.computeBoundingSphere(); for (const a of [...Object.values(g.attributes), g.index]) if (a) (a as { sekali?: boolean }).sekali = true; }
/** Dipasang sekali di renderer: buang isi atribut bertanda `sekali` begitu terunggah. */
export function pelepas(renderer: { backend: unknown }): void {
  const b = renderer.backend as Record<'createAttribute' | 'createIndexAttribute', (a: BufferAttribute & { sekali?: boolean }) => void>;
  for (const k of ['createAttribute', 'createIndexAttribute'] as const) { const asli = b[k].bind(b); b[k] = (a) => { asli(a); if (a.sekali) a.array = new (a.array.constructor as Uint8ArrayConstructor)(0); }; }
}

/** Lepas semua gambar model ini, kecuali yang dipakai lebih dari satu tekstur. */
function ringankan(scene: Object3D): void {
  const all = new Set<Texture>(), kali = new Map<unknown, number>();
  scene.traverse((o) => { if (o instanceof Mesh) for (const m of [o.material].flat() as MeshStandardMaterial[]) for (const v of Object.values(m)) if (v instanceof Texture) all.add(v); });
  for (const t of all) kali.set(t.source, (kali.get(t.source) ?? 0) + 1);
  for (const t of all) if (kali.get(t.source) === 1) lepas(t);
}

/** `kecil` mengecilkan gambarnya sebelum masuk memori GPU. */
export async function loadTexture(file: string, kecil = 1): Promise<Texture> {
  const o = { colorSpaceConversion: 'none', premultiplyAlpha: 'none' } as const; let b = await createImageBitmap(new Blob([await ambil(file)]), o);
  if (kecil < 1) { const s = await createImageBitmap(b, { ...o, resizeWidth: Math.round(b.width * kecil), resizeHeight: Math.round(b.height * kecil), resizeQuality: 'high' }).catch(() => null); if (s) { b.close(); b = s; } }
  const t = new Texture(b);
  t.flipY = false;
  return t;
}


/** Bagian benda dalam satuan meter di ruang model; `centre` = titik tengah, dipakai sebagai poros roda. */
export interface PropPart { name: string; near: BufferGeometry; far: BufferGeometry; centre: Vector3 }

export async function loadProp(name: string): Promise<PropPart[]> {
  const { scene } = await loadGltf(`benda/${name}.glb`);
  scene.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  scene.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
  return meshes.filter((m) => !m.name.endsWith('_lod1')).map((m) => {
    const far = meshes.find((q) => q.name === `${m.name}_lod1`);
    const near = inModelSpace(m);
    near.computeBoundingBox();
    return { name: m.name, near, far: far ? inModelSpace(far) : near, centre: near.boundingBox!.getCenter(new Vector3()) };
  });
}

/** Kendaraan bertekstur; poros roda disimpan di data simpulnya. */
export interface VehicleModel { parts: PropPart[]; source: MeshStandardMaterial; style?: BikeStyle }
/** Ukuran satu jenis motor: poros setang, jari-jari roda, jok, pegangan, dan pijakan (sisi kiri). */
export interface BikeStyle { setang: number[]; roda: number; duduk: number[]; bonceng: number[]; pegang: number[]; pijak: number[]; /** Mobil: jarak sumbu, setengah panjang, dan tinggi. */ base?: number; panjang?: number; tinggi?: number }
export async function loadVehicle(name: string, folder = 'benda'): Promise<VehicleModel> {
  const { scene } = await loadGltf(`${folder}/${name}.glb`);
  scene.updateMatrixWorld(true);
  const meshes: Mesh[] = [];
  scene.traverse((o) => { if (o instanceof Mesh) meshes.push(o); });
  const parts = meshes.filter((m) => !m.name.endsWith('_lod1')).map((m) => {
    const far = meshes.find((q) => q.name === `${m.name}_lod1`) ?? m, axle = m.userData.poros as [number, number, number] | undefined;
    return { name: m.name, near: inModelSpace(m, true), far: inModelSpace(far, true), centre: new Vector3(...(axle ?? [0, 0, 0])) };
  });
  const style = meshes.find((m) => m.name === 'bodi' && m.userData.setang)?.userData as BikeStyle | undefined;
  return { parts, source: meshes[0].material as MeshStandardMaterial, style };
}

/** Kuantisasi menaruh skala di simpul; dipanggang ke Float32 supaya bisa di-instance dan diputar dari poros sendiri. */
export function inModelSpace(m: Mesh, keep = false): BufferGeometry {
  const src = m.geometry as BufferGeometry, out = new BufferGeometry();
  const v = new Vector3(), pos = src.getAttribute('position'), nor = src.getAttribute('normal');
  const normalMatrix = new Matrix3().getNormalMatrix(m.matrixWorld);
  const p = new Float32Array(pos.count * 3), n = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld).toArray(p, i * 3);
    v.fromBufferAttribute(nor, i).applyMatrix3(normalMatrix).normalize().toArray(n, i * 3);
  }
  out.setAttribute('position', new BufferAttribute(p, 3));
  out.setAttribute('normal', new BufferAttribute(n, 3));
  for (const k of ['color', 'uv', 'uv1']) {
    const a = src.getAttribute(k);
    if (!a) continue;
    const flat = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < a.itemSize; c++) flat[i * a.itemSize + c] = a.getComponent(i, c);
    out.setAttribute(keep ? k : k === 'color' ? 'tone' : k === 'uv' ? 'surf' : 'flag', new BufferAttribute(flat, a.itemSize));
  }
  out.setIndex(src.index);
  out.computeBoundingSphere();
  return out;
}
