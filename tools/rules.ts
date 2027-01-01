/** Aturan perkiraan. Semua yang keluar dari sini ditandai "estimate" di data hasil. */
import type { HeightSource } from '../shared/map-types.ts';
import type { Tags } from './osm.ts';

export const STOREY = 3.2;

const LEVELS_BY_TYPE: Record<string, number> = {
  house: 1, residential: 1, detached: 1, terrace: 1, hut: 1, shed: 1, roof: 1, garage: 1, kiosk: 1, warehouse: 1,
  mosque: 2, church: 2, retail: 2, commercial: 2, shop: 2, supermarket: 2, school: 2, kindergarten: 1, university: 2,
  government: 2, public: 2, civic: 2, office: 2, industrial: 2, dormitory: 2, apartments: 3, hospital: 3, hotel: 3,
};

/** Jenis bangunan: tag building kalau spesifik, kalau "yes" dibaca dari tag lain pada objek yang sama. */
export function buildingType(tags: Tags): string {
  const b = tags.building;
  if (b && b !== 'yes') return b;
  if (tags.amenity === 'place_of_worship') return tags.religion === 'muslim' ? 'mosque' : 'church';
  if (tags.amenity && tags.amenity in LEVELS_BY_TYPE) return tags.amenity;
  if (tags.shop) return 'retail';
  if (tags.tourism === 'hotel') return 'hotel';
  if (tags.office) return 'office';
  return 'yes';
}

const metres = (v: string | undefined): number | null => {
  const m = v?.trim().match(/^(\d+(?:[.,]\d+)?)\s*(m|meter|metres|meters)?$/i);
  return m ? parseFloat(m[1].replace(',', '.')) : null;
};

export function buildingHeight(tags: Tags, type: string, area: number, onMainRoad: boolean): { h: number; levels: number; hSource: HeightSource } {
  const height = metres(tags.height);
  const tagged = metres(tags['building:levels']);
  if (height && height >= 2) return { h: height, levels: Math.max(1, Math.round(tagged ?? height / STOREY)), hSource: 'height' };
  if (tagged && tagged >= 1) return { h: tagged * STOREY, levels: Math.round(tagged), hSource: 'levels' };
  const levels = LEVELS_BY_TYPE[type] ?? (onMainRoad || area > 500 ? 2 : 1);
  return { h: levels * STOREY, levels, hSource: 'estimate' };
}

/** Lebar badan jalan (m) per kelas kalau OSM tidak menyebutkannya. */
const ROAD_WIDTH: Record<string, number> = {
  trunk: 9, primary: 9, secondary: 8, tertiary: 7, unclassified: 5.5, residential: 4.5, living_street: 3.5, service: 3.5,
  pedestrian: 4, track: 2.5, footway: 1.8, path: 1.4, steps: 1.8, cycleway: 1.8,
};
export const FOOT_KINDS = new Set(['pedestrian', 'footway', 'path', 'steps', 'cycleway']);
export const MAIN_KINDS = new Set(['trunk', 'primary', 'secondary', 'tertiary']);

export function roadWidth(tags: Tags, kind: string): { width: number; widthSource: 'width' | 'lanes' | 'estimate' } | null {
  const width = metres(tags.width);
  if (width && width >= 0.5) return { width, widthSource: 'width' };
  const lanes = metres(tags.lanes);
  if (lanes && lanes >= 1) return { width: lanes === 1 ? 3.5 : lanes * 3, widthSource: 'lanes' };
  return kind in ROAD_WIDTH ? { width: ROAD_WIDTH[kind], widthSource: 'estimate' } : null;
}
