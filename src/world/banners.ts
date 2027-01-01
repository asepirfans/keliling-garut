import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshStandardNodeMaterial, SRGBColorSpace, type Scene } from 'three/webgpu';
import { float, positionWorld, texture, uv } from 'three/tsl';
import { env } from '../core/env.ts';
import { through } from '../core/materials.ts';
import { sharedNoise } from '../core/noise.ts';
import { lepas, url } from '../core/assets.ts';

export interface Stand { /** Lapak pinggir jalan, bukan gerobak atau tenda. */ stall?: boolean; x: number; y: number; z: number; rot: number; dish: string; tent: boolean; /** Bentuk warungnya, lihat food.ts. */ form: number }
/** Tulisan spanduk: judul besar, tulisan kecil, warna kain, huruf, dan bayangan huruf. */
const CLOTH: Record<string, [string, string, string, string, string]> = {
  burayot: ['Burayot', 'asli Garut, gula aren', '#f4ecd6', '#a3281f', '#e8b53a'], basoaci: ['Baso Aci', 'kuah pedas gurih', '#f7f1e2', '#1d5a3a', '#e8b53a'],
  goyobod: ['Es Goyobod', 'santan, alpukat, kelapa', '#eef4f2', '#1c4f8a', '#e2553d'], sate: ['Sate Domba', 'empuk, bumbu kacang', '#f6e9c8', '#8f1d18', '#1a1512'],
  liwet: ['Nasi Liwet', 'lalap, sambal, ikan asin', '#f4eddb', '#1d5a3a', '#a3281f'], dorokdok: ['Dorokdok', 'kerupuk kulit renyah', '#f5ead0', '#7a3b12', '#e8b53a'], cuanki: ['Cuanki', 'baso, tahu, siomay', '#f7f1e2', '#a3281f', '#1c4f8a'],
  // Papan lapak pinggir jalan
  bensin: ['Bensin Eceran', 'botol 1 liter', '#f7f4ea', '#b3211f', '#d9d2bd'], ban: ['Tambal Ban', 'isi angin, tubeless', '#f3dfa8', '#7a1f16', '#e8b53a'], cukur: ['Pangkas Rambut', 'dewasa dan anak', '#efe6cf', '#1c3f6a', '#d9c48a'], warkop: ['Warkop', 'kopi seduh, mi rebus', '#f3ead2', '#5a2c12', '#e8b53a'],
};
const W = 1024, ROW = 108, PW = 340, PH = 112;

/** Spanduk warung tenda dan papan gerobak sesuai jajanan yang dijual. Semuanya satu geometri dan satu tekstur. */
export async function createBanners(scene: Scene, stands: Stand[]): Promise<void> {
  const face = new FontFace('Lukis', `url(${url('font/lukis.woff2')})`);
  try { document.fonts.add(await face.load()); } catch { /* huruf bawaan tetap terbaca */ }
  const c = document.createElement('canvas'), g = c.getContext('2d')!, ids = Object.keys(CLOTH);
  c.width = W; c.height = Math.ceil((ids.length * ROW + Math.ceil(ids.length / 3) * PH) / 4) * 4;
  const write = (t: string, x: number, y: number, size: number, max: number, ink: string, drop: string) => {
    let s = size;
    do g.font = `${s}px Lukis, serif`; while (g.measureText(t).width > max && --s > 14);
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = drop; g.fillText(t, x + s * 0.055, y + s * 0.06);
    g.fillStyle = ink; g.fillText(t, x, y);
  };
  ids.forEach((id, i) => {
    const [title, note, cloth, ink, drop] = CLOTH[id], y = i * ROW;
    g.fillStyle = cloth; g.fillRect(0, y, W, ROW);
    g.fillStyle = ink; g.fillRect(0, y + 5, W, 5); g.fillRect(0, y + ROW - 10, W, 5);
    write(title, W * 0.5, y + ROW * 0.52, 84, W * 0.42, ink, drop);
    g.fillStyle = ink; g.font = '600 27px Isi, sans-serif'; g.textAlign = 'center';
    const words = note.split(' '), half = Math.ceil(words.length / 2);
    for (const side of [0.14, 0.86]) { g.fillText(words.slice(0, half).join(' '), W * side, y + ROW * 0.36, W * 0.24); g.fillText(words.slice(half).join(' '), W * side, y + ROW * 0.66, W * 0.24); }
    const px = (i % 3) * PW, py = ids.length * ROW + Math.floor(i / 3) * PH;
    g.fillStyle = cloth; g.fillRect(px, py, PW, PH);
    g.strokeStyle = ink; g.lineWidth = 5; g.strokeRect(px + 7, py + 7, PW - 14, PH - 14);
    write(title, px + PW / 2, py + PH * 0.45, 58, PW * 0.82, ink, drop);
    g.fillStyle = ink; g.font = '600 18px Isi, sans-serif'; g.fillText(note, px + PW / 2, py + PH * 0.8, PW * 0.84);
  });
  const map = new CanvasTexture(c), pos: number[] = [], nor: number[] = [], tex: number[] = [], idx: number[] = [];
  map.colorSpace = SRGBColorSpace; map.anisotropy = 8; lepas(map);
  const plate = (s: Stand, y: number, z: number, w: number, h: number, [u0, v0, u1, v1]: number[]) => {
    const sin = Math.sin(s.rot), cos = Math.cos(s.rot), n = pos.length / 3;
    for (const [a, b, u, v] of [[-w / 2, y - h / 2, u0, v1], [w / 2, y - h / 2, u1, v1], [w / 2, y + h / 2, u1, v0], [-w / 2, y + h / 2, u0, v0]]) { pos.push(s.x + a * cos + z * sin, s.y + b, s.z - a * sin + z * cos); nor.push(sin, 0, cos); tex.push(u / W, 1 - v / c.height); }
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (const s of stands) {
    const i = ids.indexOf(s.dish);
    if (i < 0) continue;
    const long = [0, i * ROW, W, (i + 1) * ROW], px = (i % 3) * PW, py = ids.length * ROW + Math.floor(i / 3) * PH, board = [px, py, px + PW, py + PH];
    // Letak papan mengikuti tiap model; gerobak bertulisan di dua sisi.
    if (s.stall) { const [x, y, z, w, h] = [[0, 0.505, 0.418, 0.5, 0.33], [1.455, 1.53, 1.436, 0.66, 0.39], [1.37, 1.58, 1.366, 0.75, 0.37], [0, 1.85, 1.222, 2.32, 0.22]][s.form]; plate({ ...s, x: s.x + x * Math.cos(s.rot), z: s.z - x * Math.sin(s.rot) }, y, z, w, h, s.form === 3 ? long : board); continue; }
    if (s.tent) { if (s.form) plate(s, 1.85, 1.43, 2.3, 0.29, long); else plate(s, 1.68, 1.36, 3.1, 0.33, long); continue; }
    const [y, z, w, h] = ([[1.58, 0.352, 1.38, 0.17], [1.66, 0.336, 1.17, 0.17], [1.665, 0.318, 1.2, 0.26]] as const)[s.form] ?? [1.58, 0.352, 1.38, 0.17];
    for (const k of [1, -1]) plate(k > 0 ? s : { ...s, rot: s.rot + Math.PI }, y, z, w, h, s.form === 2 ? board : long);
  }
  const geometry = new BufferGeometry();
  for (const [k, a, n] of [['position', pos, 3], ['normal', nor, 3], ['uv', tex, 2]] as const) geometry.setAttribute(k, new BufferAttribute(new Float32Array(a), n));
  geometry.setIndex(idx);
  const m = new MeshStandardNodeMaterial({ roughness: 0.85 });
  // Kain lusuh: noda dan warna yang memudar tidak rata.
  const worn = texture(sharedNoise(), positionWorld.xy.add(positionWorld.zx).mul(0.21)), cloth = texture(map, uv()).rgb;
  m.colorNode = cloth.mul(worn.r.mul(0.42).add(0.66)).mul(float(1).sub(env.wet.mul(0.25)));
  m.emissiveNode = cloth.mul(env.night).mul(0.10).add(through(cloth, 0.45)); // lampu warung menerangi spanduknya sendiri
  const mesh = new Mesh(geometry, m);
  mesh.receiveShadow = true;
  scene.add(mesh);
}
