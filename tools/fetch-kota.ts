/** Unduh OSM Garut Kota (6,4 x 6 km) per petak dari API resmi ke data/raw/kota/. Petak yang sudah ada dilewati; data akun pemeta dibuang. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url).pathname, lat0 = -7.216139, lon0 = 107.900889, kx = 111320 * Math.cos((lat0 * Math.PI) / 180), ky = 110574;
const [X0, X1, Z0, Z1, N] = [-3200, 3200, -3400, 2600, 1070], dir = `${root}data/raw/kota`;
mkdirSync(dir, { recursive: true });
interface Raw { user?: string; uid?: number; changeset?: number; timestamp?: string; version?: number; visible?: boolean }
async function grab(name: string, x0: number, x1: number, z0: number, z1: number, depth = 0): Promise<void> {
  const file = `${dir}/${name}.json`;
  if (existsSync(file)) return;
  const box = [lon0 + x0 / kx, lat0 - z1 / ky, lon0 + x1 / kx, lat0 - z0 / ky].map((v) => v.toFixed(6)).join(',');
  const r = await fetch(`https://api.openstreetmap.org/api/0.6/map.json?bbox=${box}`, { headers: { 'User-Agent': 'map-tile-fetch/1.0' } });
  if (r.status === 400 && depth < 3) { const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2; for (const [i, q] of [[x0, mx, z0, mz], [mx, x1, z0, mz], [x0, mx, mz, z1], [mx, x1, mz, z1]].entries()) await grab(`${name}${'abcd'[i]}`, q[0], q[1], q[2], q[3], depth + 1); writeFileSync(file, '{"elements":[]}'); return; }
  if (!r.ok) throw new Error(`${name}: ${r.status} ${(await r.text()).slice(0, 120)}`);
  const { elements } = await r.json() as { elements: Raw[] };
  for (const e of elements) for (const k of ['user', 'uid', 'changeset', 'timestamp', 'version', 'visible'] as const) delete e[k];
  writeFileSync(file, JSON.stringify({ elements }));
  console.log(name, elements.length);
  await new Promise((ok) => setTimeout(ok, 1200)); // jangan membebani server
}
for (let j = 0; Z0 + j * N < Z1; j++) for (let i = 0; X0 + i * N < X1; i++) await grab(`${i}_${j}`, X0 + i * N, Math.min(X0 + (i + 1) * N, X1), Z0 + j * N, Math.min(Z0 + (j + 1) * N, Z1));
