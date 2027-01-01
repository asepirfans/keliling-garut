export type HeightSource = 'height' | 'levels' | 'estimate';

export interface Building {
  /** Mis. "way/123", untuk dilacak balik ke OSM. */
  id: string;
  type: string;
  name?: string;
  /** Tinggi dinding dalam meter. */
  h: number;
  levels: number;
  hSource: HeightSource;
  /** Atap miring adalah perkiraan bentuk, bukan data OSM. */
  roof: 'flat' | 'hip';
  area: number;
  /** [x, z, x, z, ...], tidak diulang di ujung. */
  ring: number[];
  holes?: number[][];
  /** Satu huruf per sisi dinding: b = menempel tetangga, s = samping/belakang, f = menghadap jalan. */
  walls: string;
  /** Kotak batas [x0, z0, x1, z1], dihitung saat pertama dipakai (bukan bagian data). */
  box?: number[];
  /** Lantai dasar berupa kios (di jalan utama atau bertag toko). Bentuk mukanya perkiraan. */
  shop?: boolean;
}

/** Rumah isian: pusat, arah muka (0 = +Z), lebar, dalam. */
export interface Filler { x: number; z: number; rot: number; w: number; d: number; levels: number; shop: boolean }

export interface Road {
  id: string;
  kind: string;
  name?: string;
  width: number;
  widthSource: 'width' | 'lanes' | 'estimate';
  /** true = masuk kanal jalan kaki pada masker tanah. */
  foot: boolean;
  oneway: boolean;
  /** Di luar kota: digambar sebagai pita, bukan lewat masker tanah. */
  out?: boolean;
  bridge?: boolean;
  pts: number[];
}

/** Isi jalan buatan sendiri (bukan data OSM). [x, z, arah radian]; arah 0 menghadap selatan (+Z). */
export type DecorKind = 'tenda' | 'gerobak' | 'dodol' | 'tiang' | 'lampu' | 'bangku' | 'pot' | 'tong' | 'motor' | 'mobil' | 'pohon' | 'ngobrol' | 'sapu' | 'kerb' | 'lampu_emas' | 'becak' | 'rakbaju' | 'lapak';
export type Decor = Record<DecorKind, number[]>;

export interface Peak {
  name: string;
  x: number;
  z: number;
  /** Meter di atas laut menurut DEM. */
  elevation: number;
  distance: number;
  bearing: number;
}

export interface TerrainMeta {
  source: string;
  baseElevation: number;
  near: { file: string; size: number; half: number; unit: number };
  mid?: { file: string; size: number; half: number; unit: number };
  far: { file: string; size: number; half: number; unit: number };
  peaks: Peak[];
}

export interface MapData {
  attribution: string;
  osmTimestamp: string;
  chunkSize: number;
  playRadius: number;
  masks: { half: number; range: number; surface: string; cover: string };
  /** Kunci "cx,cz". */
  chunks: Record<string, { buildings: Building[]; trees: number[] }>;
  roads: Road[];
  decor: Decor;
  /** Rentang kabel: [x1, z1, x2, z2, ...] antar tiang. */
  wires: number[];
  /** Garis putus-putus tengah jalan utama: [x, z, arah] per garis. */
  dashes: number[];
  /** Jalan raya luar kota (jalur.json): sumbu jalan, tata guna lahan, dan pom bensin. */
  luar?: { route: number[]; green: { k: 'air' | 'sawah' | 'hutan' | 'kampung'; ring: number[] }[]; fuel: number[][];
    /** Kotak kota yang seluruhnya boleh dijelajahi: [x0, x1, z0, z1]. */
    box?: number[];
    /** Sungai dan alur air: lebar dan sumbunya. */
    rivers?: { w: number; name?: string; pts: number[] }[];
    /** Ruas jalan pusat kota yang berupa jembatan. */
    spans?: string[];
    /** Titik lampu merah di OSM: [x, z, ...]. */
    signals?: number[];
    /** Pulau di tengah bundaran: pusat, jari-jari, nama. */
    rounds?: { x: number; z: number; r: number; name: string }[];
    rails?: { live: boolean; pts: number[] }[];
    /** Rumah perkiraan di permukiman yang belum digambar di OSM. */
    isi?: Filler[] };
  places: { id: string; name: string; x: number; z: number; radius: number }[];
}

export const CHUNK = 100;
export const PLAY_RADIUS = 500;
export const chunkKey = (x: number, z: number): string => `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
