import { CompressedArrayTexture, type CompressedTexture, type WebGPURenderer } from 'three/webgpu';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { ambil } from './berkas.ts';

/** Pembuka KTX2. Di HP satu pekerja saja: tiap pekerja memegang memori sendiri. */
export const ktx = new KTX2Loader().setWorkerLimit(typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches ? 1 : 3);
let buka!: () => void;
const siap = new Promise<void>((ok) => { buka = ok; });
/** Dipanggil setelah renderer siap: baru diketahui format padat apa yang didukung GPU-nya. */
export function kenali(renderer: WebGPURenderer): void { ktx.detectSupport(renderer); buka(); }
export const ktxSiap = (): Promise<void> => siap;
const urai = (b: ArrayBuffer): Promise<CompressedTexture> => siap.then(() => new Promise((ok, no) => { void ktx.parse(b, (t) => ok(t as CompressedTexture), no); }));
export const loadKtx = async (file: string): Promise<CompressedTexture> => urai(await ambil(file));

/** Beberapa lapis KTX2 dalam satu berkas (`gabung` di tools/ktx.ts) menjadi satu susunan tekstur. */
export async function loadLapis(file: string): Promise<CompressedArrayTexture> {
  const b = await ambil(file), n = new DataView(b).getUint32(0, true), panjang = new Uint32Array(b, 4, n), l: CompressedTexture[] = []; let at = (4 + n * 4 + 7) & ~7;
  for (let i = 0; i < n; i++) { l.push(await urai(b.slice(at, at + panjang[i]))); at += (panjang[i] + 7) & ~7; }
  const [a] = l, mip = a.mipmaps!.map((m, k) => { const s = m.data.byteLength, data = new Uint8Array(s * n); l.forEach((t, i) => { const d = t.mipmaps![k].data; data.set(new Uint8Array(d.buffer as ArrayBuffer, d.byteOffset, d.byteLength), i * s); }); return { data, width: m.width, height: m.height, depth: n }; });
  const t = new CompressedArrayTexture(mip as never, a.image.width, a.image.height, n, a.format, a.type); t.minFilter = a.minFilter; t.magFilter = a.magFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
