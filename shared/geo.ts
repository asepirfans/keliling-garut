/** Proyeksi lokal: 1 unit = 1 meter, +X timur, +Y atas, -Z utara. */
export const ORIGIN = { lat: -7.216139, lon: 107.900889 } as const;

// Panjang satu derajat di lintang titik nol, elipsoid WGS84.
const A = 6378137;
const E2 = 0.00669437999014;
const RAD = Math.PI / 180;
const s = Math.sin(ORIGIN.lat * RAD);
const w = 1 - E2 * s * s;
export const M_PER_DEG_LAT = (RAD * A * (1 - E2)) / Math.pow(w, 1.5);
export const M_PER_DEG_LON = (RAD * A * Math.cos(ORIGIN.lat * RAD)) / Math.sqrt(w);

export function toLocal(lat: number, lon: number): { x: number; z: number } {
  return { x: (lon - ORIGIN.lon) * M_PER_DEG_LON, z: -(lat - ORIGIN.lat) * M_PER_DEG_LAT };
}

export function toGeo(x: number, z: number): { lat: number; lon: number } {
  return { lat: ORIGIN.lat - z / M_PER_DEG_LAT, lon: ORIGIN.lon + x / M_PER_DEG_LON };
}

/** Azimut kompas dalam derajat: 0 = utara, 90 = timur. */
export function bearing(x: number, z: number): number {
  return (Math.atan2(x, -z) / RAD + 360) % 360;
}

/**
 * Turunnya permukaan akibat lengkung bumi, dikurangi refraksi atmosfer standar (k = 0,13).
 * Sekitar 61 m pada jarak 30 km, jadi berpengaruh pada tinggi gunung di cakrawala.
 */
export function curvatureDrop(distance: number): number {
  return ((1 - 0.13) * distance * distance) / (2 * 6371000);
}
