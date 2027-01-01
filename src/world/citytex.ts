import { tajam } from '../ui/settings.ts';
import { type CompressedArrayTexture, type DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace } from 'three/webgpu';
import names from '../../public/textures/kota.json';
import { lepas } from '../core/assets.ts';
import { loadLapis } from '../core/ktx.ts';

export type Layer = 'polos' | 'jendela' | 'teralis' | 'pintu' | 'rolling' | 'kios' | 'kaca' | 'atas' | 'roster' | 'lumut' | 'rusak' | 'genteng' | 'genteng_lumut' | 'seng' | 'dak' | 'aspal' | 'aspal_retak' | 'conblock' | 'rumput' | 'tanah' | 'keramik' | 'kayu' | 'papan0' | 'papan1';
export const layer = (n: Layer): number => names.indexOf(n);
export interface CityTextures { color: DataArrayTexture | CompressedArrayTexture; detail: DataArrayTexture | CompressedArrayTexture }

/**
 * Semua permukaan kota dalam satu susunan tekstur padat (KTX2, disusun tools/ktx.ts), jadi dinding, atap, dan tanah tidak menambah draw call.
 * color: RGB + A = di atas 0,5 boleh diwarnai, di bawahnya kaca yang menyala malam. detail: RG normal, B kasar, A = kedalaman.
 */
export async function loadCityTextures(): Promise<CityTextures> {
  const [color, detail] = await Promise.all([loadLapis('textures/kota-warna-kecil.bin'), loadLapis('textures/kota-detail-kecil.bin')]), out = { color, detail };
  for (const t of [out.color, out.detail]) { t.wrapS = t.wrapT = RepeatWrapping; t.minFilter = LinearMipmapLinearFilter; t.magFilter = LinearFilter; t.anisotropy = tajam(); lepas(t); }
  out.color.colorSpace = SRGBColorSpace;
  return out;
}

/** Ganti isi tekstur kota dengan versi tajamnya; bahan yang memakainya tidak perlu disusun ulang. */
export async function pertajamKota(city: CityTextures): Promise<void> {
  for (const [t, f] of [[city.color, 'warna'], [city.detail, 'detail']] as const) {
    const b = await loadLapis(`textures/kota-${f}.bin`); t.dispose(); t.source = b.source; t.mipmaps = b.mipmaps; (t as { format: unknown }).format = b.format; lepas(t); t.needsUpdate = true;
  }
}
