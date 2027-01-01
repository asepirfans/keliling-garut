import { tajam } from '../ui/settings.ts';
import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';
import names from '../../public/textures/kota.json';
import { lepas } from '../core/assets.ts';
import { ambil } from '../core/berkas.ts';

export type Layer = 'polos' | 'jendela' | 'teralis' | 'pintu' | 'rolling' | 'kios' | 'kaca' | 'atas' | 'roster' | 'lumut' | 'rusak' | 'genteng' | 'genteng_lumut' | 'seng' | 'dak' | 'aspal' | 'aspal_retak' | 'conblock' | 'rumput' | 'tanah' | 'keramik' | 'kayu' | 'papan0' | 'papan1';
export const layer = (n: Layer): number => names.indexOf(n);
export interface CityTextures { color: DataArrayTexture; detail: DataArrayTexture }

async function pixels(file: string): Promise<{ data: Uint8ClampedArray; size: number }> {
  const image = await createImageBitmap(new Blob([await ambil(`textures/${file}`)]), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas');
  c.width = image.width;
  c.height = image.height;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  const out = { data: g.getImageData(0, 0, c.width, c.height).data, size: image.width }; c.width = c.height = 1; image.close();
  return out;
}

/**
 * Semua permukaan kota dalam satu susunan tekstur, jadi dinding, atap, dan tanah tidak menambah draw call.
 * color: RGB + A = di atas 0,5 boleh diwarnai, di bawahnya kaca yang menyala malam. detail: RG normal, B kasar, A = kedalaman.
 */
export async function loadCityTextures(): Promise<CityTextures> {
  const [a, d, m] = await Promise.all([pixels('kota-warna.webp'), pixels('kota-detail.webp'), pixels('kota-masker.png')]);
  const color = new Uint8Array(a.data), detail = new Uint8Array(d.data), k = m.size / d.size;
  for (let i = 0; i < a.size * a.size * names.length; i++) color[i * 4 + 3] = 128 + (m.data[i * 4] - m.data[i * 4 + 1]) * 0.498;
  for (let y = 0; y < d.size * names.length; y++) for (let x = 0; x < d.size; x++) detail[(y * d.size + x) * 4 + 3] = m.data[(y * k * m.size + x * k) * 4 + 2];
  // Kompresi gambar mencampur warna lapis yang bersebelahan di berkas; dua baris tepi tiap lapis diganti baris di dalamnya
  // supaya sambungan ubin di jalan tidak terlihat sebagai garis.
  const seal = (data: Uint8Array, size: number) => { const row = size * 4; for (let n = 0; n < names.length; n++) for (const [to, from] of [[0, 2], [1, 2], [size - 1, size - 3], [size - 2, size - 3]]) data.copyWithin((n * size + to) * row, (n * size + from) * row, (n * size + from + 1) * row); };
  seal(color, a.size); seal(detail, d.size);
  const make = (data: Uint8Array, size: number): DataArrayTexture => {
    const t = new DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, names.length);
    t.format = RGBAFormat;
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = tajam();
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return lepas(t);
  };
  const out = { color: make(color, a.size), detail: make(detail, d.size) };
  out.color.colorSpace = SRGBColorSpace;
  return out;
}
