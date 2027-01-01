import { Petak } from '../../shared/petak.ts';
import { sekali } from '../core/assets.ts';
import { Group, Mesh, type MeshStandardNodeMaterial, type Scene } from 'three/webgpu';
import type { Building } from '../../shared/map-types.ts';
import { boxOf } from '../player/collide.ts';
import type { World } from './data.ts';
import { Mesher, addBuildings, cityMaterial } from './buildings.ts';

interface Chunk { cx: number; cz: number; group: Group | null; petak: World['map']['chunks'][string]; readonly buildings: Building[] }

/** Memasang chunk bangunan di sekitar pemain, dan melepas yang jauh. */
export class ChunkManager {
  radius = 450;
  private readonly chunks: Map<string, Chunk>;
  private readonly walls: MeshStandardNodeMaterial;
  private readonly world: World;
  private readonly scene: Scene;

  constructor(world: World, scene: Scene) {
    this.world = world;
    this.scene = scene;
    this.walls = cityMaterial(world.city);
    this.chunks = new Map(Object.entries(world.map.chunks).map(([key, c]) => {
      const [cx, cz] = key.split(',').map(Number);
      return [key, { cx, cz, group: null, petak: c, get buildings() { return c.buildings; } }];
    }));
  }

  get loaded(): number {
    let n = 0;
    for (const c of this.chunks.values()) if (c.group) n++;
    return n;
  }

  get total(): number { return this.chunks.size; }

  /** Petak yang sedang dirakit, dan bangunan berikutnya. */
  private work: { c: Chunk; g: Mesher; next: number } | null = null;
  /** Pasang paling banyak `budget` chunk per panggilan; chunk padat dirakit bertahap supaya tidak ada frame yang tersendat. */
  update(x: number, z: number, budget = 1): void {
    const size = this.world.map.chunkSize;
    const missing: { c: Chunk; d: number }[] = [];
    for (const c of this.chunks.values()) {
      const dx = Math.max(c.cx * size - x, 0, x - (c.cx + 1) * size), dz = Math.max(c.cz * size - z, 0, z - (c.cz + 1) * size);
      const d = Math.hypot(dx, dz);
      if (c.group && d > this.radius + 40) this.unload(c);
      else if (!c.group && d <= this.radius) missing.push({ c, d });
    }
    missing.sort((a, b) => a.d - b.d);
    if (budget > 1) { this.work = null; for (const { c } of missing.slice(0, budget)) this.load(c); return; }
    if (this.work && !missing.some((m) => m.c === this.work!.c)) this.work = null;
    if (!this.work && missing[0]) this.work = { c: missing[0].c, g: new Mesher(), next: 0 };
    const w = this.work;
    if (!w) return;
    // Hitungan sudut, bukan jumlah bangunan: gudang besar dan rumah kecil sama-sama kira-kira 2 ms.
    for (let n = 0; w.next < w.c.buildings.length && n < 130; w.next++) { const b = w.c.buildings[w.next]; addBuildings(w.g, [b], this.world.terrain); n += b.ring.length / 2; }
    if (w.next >= w.c.buildings.length) { this.work = null; this.load(w.c, w.g); }
  }

  /** Bangunan di chunk pemain dan delapan tetangganya, untuk tabrakan sederhana. */
  near(x: number, z: number): Building[] {
    const size = this.world.map.chunkSize, cx = Math.floor(x / size), cz = Math.floor(z / size);
    const out: Building[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(...(this.chunks.get(`${cx + i},${cz + j}`)?.buildings ?? []));
    return out;
  }

  private readonly cells = new Map<number, Building[]>();
  /** Bangunan yang kotaknya menyentuh petak 24 m di titik ini (dilebihkan 7 m); untuk tabrakan tiap bingkai. */
  close(x: number, z: number): Building[] {
    const i = Math.floor(x / 24), j = Math.floor(z / 24), k = i * 65536 + j;
    let a = this.cells.get(k);
    if (!a) {
      if (this.cells.size > 900) this.cells.clear();
      const x0 = i * 24 - 7, z0 = j * 24 - 7, x1 = x0 + 38, z1 = z0 + 38;
      this.cells.set(k, a = this.near((x0 + x1) / 2, (z0 + z1) / 2).filter((b) => { const q = boxOf(b); return q[0] < x1 && q[2] > x0 && q[1] < z1 && q[3] > z0; }));
    }
    return a;
  }

  private load(c: Chunk, ready?: Mesher): void {
    c.group = new Group();
    if (c.buildings.length) {
      const g = ready ?? new Mesher();
      if (!ready) addBuildings(g, c.buildings, this.world.terrain);
      const mesh = new Mesh(g.geometry(), this.walls); sekali(mesh.geometry);
      mesh.castShadow = mesh.receiveShadow = true;
      c.group.add(mesh);
    }
    this.scene.add(c.group);
  }

  private unload(c: Chunk): void {
    for (const o of c.group!.children) if (o instanceof Mesh) o.geometry.dispose();
    this.scene.remove(c.group!);
    c.group = null; if (c.petak instanceof Petak) { c.petak.lepas(); this.cells.clear(); }
  }
}
