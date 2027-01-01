import type { Building, MapData } from './map-types.ts';

/**
 * Petak 100 m yang bangunannya baru dijadikan objek saat didatangi, dan bisa dilepas lagi. Tanpa ini, 75 ribu bangunan di sepanjang 17 km
 * jalan memenuhi memori sejak awal padahal yang dipakai hanya beberapa ratus di sekitar pemain.
 */
export class Petak {
  readonly trees: number[] = [];
  private readonly nomor: number[];
  private readonly buat: (i: number) => Building;
  private isi: Building[] | null = null;
  constructor(nomor: number[], buat: (i: number) => Building) { this.nomor = nomor; this.buat = buat; }
  get buildings(): Building[] { return this.isi ??= this.nomor.map(this.buat); }
  /** Sekali pakai: tidak ikut disimpan. */
  sementara(): Building[] { return this.isi ?? this.nomor.map(this.buat); }
  /** Lupakan objeknya, kecuali petaknya sudah ditambahi bangunan lain. */
  lepas(): void { if (this.isi?.length === this.nomor.length) this.isi = null; }
}
type Isi = MapData['chunks'][string];
/** Isi petak untuk dilihat sekali, tanpa membuatnya menetap di memori. */
export const sekilas = (c: Isi): Building[] => (c instanceof Petak ? c.sementara() : c.buildings);
/** Semua petak yang mungkin menyentuh kotak setengah lebar `r` di pusat kota. */
export const sekitar = (map: Pick<MapData, 'chunks'>, r: number): Isi[] => Object.entries(map.chunks).filter(([k]) => { const [a, b] = k.split(',').map(Number); return Math.max(Math.abs(a * 100 + 50), Math.abs(b * 100 + 50)) < r + 150; }).map(([, c]) => c);
