/** Kisi tinggi persegi yang berpusat di titik nol. Baris = z (utara ke selatan), kolom = x (barat ke timur). */
export class Heightfield {
  readonly data: Int16Array;
  readonly size: number;
  readonly half: number;
  readonly unit: number;
  readonly step: number;

  /** @param unit meter per satuan Int16 */
  constructor(data: Int16Array, size: number, half: number, unit: number) {
    if (data.length !== size * size) throw new Error(`Heightfield: ${data.length} sampel, seharusnya ${size * size}`);
    this.data = data;
    this.size = size;
    this.half = half;
    this.unit = unit;
    this.step = (2 * half) / (size - 1);
  }

  sample(x: number, z: number): number {
    const m = this.size - 1;
    const fx = Math.min(Math.max((x + this.half) / this.step, 0), m);
    const fz = Math.min(Math.max((z + this.half) / this.step, 0), m);
    const ix = Math.min(Math.floor(fx), m - 1), iz = Math.min(Math.floor(fz), m - 1);
    const tx = fx - ix, tz = fz - iz, i = iz * this.size + ix, d = this.data;
    const top = d[i] * (1 - tx) + d[i + 1] * tx;
    const bottom = d[i + this.size] * (1 - tx) + d[i + this.size + 1] * tx;
    return (top * (1 - tz) + bottom * tz) * this.unit;
  }
}

/** Sungai: sumbu dan lebar. Tanah dikeruk di sepanjangnya. */
export interface River { w: number; pts: number[] }
/** Jembatan: sumbu, lebar, dan tinggi lantai di kedua ujungnya. */
export interface Deck { pts: number[]; w: number; run: number[]; length: number; y0: number; y1: number }
const CELL = 60;
const cell = (x: number, z: number): number => Math.floor(x / CELL) * 65536 + Math.floor(z / CELL);

/**
 * Tinggi gabungan: kisi 5 m di pusat kota, 10 m di seluruh kota, 60 m untuk latar.
 * `ground` = muka tanah termasuk lembah sungai; `height` = pijakan, yaitu tanah atau lantai jembatan di atasnya.
 */
export class Terrain {
  readonly near: Heightfield;
  readonly far: Heightfield;
  readonly mid: Heightfield | null;
  readonly decks: Deck[] = [];
  private readonly beds = new Map<number, [ax: number, az: number, bx: number, bz: number, half: number, deep: number][]>();
  /** Badan jalan di dekat sungai: tanahnya tidak ikut terkeruk, jadi alur kecil lewat di bawahnya seperti gorong-gorong. */
  private readonly banks = new Map<number, [ax: number, az: number, bx: number, bz: number, half: number][]>();
  private readonly spans = new Map<number, { d: Deck; i: number }[]>();

  constructor(near: Heightfield, far: Heightfield, mid: Heightfield | null = null) { this.near = near; this.far = far; this.mid = mid; }

  /** Muka tanah sebelum dikeruk sungai. */
  base(x: number, z: number): number {
    const m = Math.max(Math.abs(x), Math.abs(z));
    return (m < this.near.half ? this.near : this.mid && m < this.mid.half ? this.mid : this.far).sample(x, z);
  }
  /** Dalamnya kerukan sungai di titik ini. */
  bed(x: number, z: number): number {
    let deep = 0;
    for (const [ax, az, bx, bz, half, d] of this.beds.get(cell(x, z)) ?? []) {
      const dx = bx - ax, dz = bz - az, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1), far = Math.hypot(x - ax - t * dx, z - az - t * dz), k = Math.min(Math.max((half * 1.75 - far) / (half * 0.85), 0), 1);
      deep = Math.max(deep, d * k * k * (3 - 2 * k));
    }
    if (deep > 0) for (const [ax, az, bx, bz, half] of this.banks.get(cell(x, z)) ?? []) {
      const dx = bx - ax, dz = bz - az, t = Math.min(Math.max(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0), 1), k = Math.min(Math.max((Math.hypot(x - ax - t * dx, z - az - t * dz) - half - 1.5) / 5, 0), 1);
      deep *= k * k * (3 - 2 * k);
    }
    return deep;
  }
  ground(x: number, z: number): number { return this.beds.size ? this.base(x, z) - this.bed(x, z) : this.base(x, z); }
  height(x: number, z: number): number {
    const y = this.ground(x, z);
    if (!this.spans.size) return y;
    const d = this.deck(x, z);
    return d !== null && d > y ? d : y;
  }
  /** Tinggi lantai jembatan tepat di sini; null kalau bukan di atas jembatan. */
  deck(x: number, z: number): number | null {
    let best: number | null = null;
    for (const { d, i } of this.spans.get(cell(x, z)) ?? []) {
      const ax = d.pts[i - 2], az = d.pts[i - 1], dx = d.pts[i] - ax, dz = d.pts[i + 1] - az, l = Math.hypot(dx, dz) || 1, along = ((x - ax) * dx + (z - az) * dz) / l, side = Math.abs((x - ax) * dz - (z - az) * dx) / l;
      if (along < (i === 2 ? 0 : -1) || along > l + (i === d.pts.length - 2 ? 0 : 1) || side > d.w / 2) continue;
      const t = Math.min(Math.max((d.run[i / 2 - 1] + along) / d.length, 0), 1), y = d.y0 + (d.y1 - d.y0) * t + Math.sin(t * Math.PI) * Math.min(d.length * 0.012, 0.5);
      if (best === null || y > best) best = y;
    }
    return best;
  }

  /** Keruk sungai lalu bentangkan jembatan di atasnya. */
  shape(rivers: River[], bridges: { pts: number[]; w: number }[], roads: { pts: number[]; width: number }[] = []): void {
    const each = (pts: number[], i: number, pad: number, put: (k: number) => void) => { for (let x = Math.floor((Math.min(pts[i - 2], pts[i]) - pad) / CELL); x <= Math.floor((Math.max(pts[i - 2], pts[i]) + pad) / CELL); x++) for (let z = Math.floor((Math.min(pts[i - 1], pts[i + 1]) - pad) / CELL); z <= Math.floor((Math.max(pts[i - 1], pts[i + 1]) + pad) / CELL); z++) put(x * 65536 + z); };
    for (const r of rivers) if (r.w >= 10) for (let i = 2; i < r.pts.length; i += 2) {
      const s: [number, number, number, number, number, number] = [r.pts[i - 2], r.pts[i - 1], r.pts[i], r.pts[i + 1], r.w / 2, Math.min(1.1 + r.w * 0.14, 4.4)];
      each(r.pts, i, r.w, (k) => { const a = this.beds.get(k); if (a) a.push(s); else this.beds.set(k, [s]); });
    }
    for (const q of roads) for (let i = 2; i < q.pts.length; i += 2) {
      const s: [number, number, number, number, number] = [q.pts[i - 2], q.pts[i - 1], q.pts[i], q.pts[i + 1], q.width / 2];
      each(q.pts, i, q.width / 2 + 7, (k) => { if (!this.beds.has(k)) return; const a = this.banks.get(k); if (a) a.push(s); else this.banks.set(k, [s]); });
    }
    for (const b of bridges) {
      // Ujung jembatan dimundurkan sampai berdiri di tanah yang tidak ikut terkeruk.
      const pts = [...b.pts], n = pts.length, grow = (ax: number, az: number, bx: number, bz: number): [number, number] => { const l = Math.hypot(ax - bx, az - bz) || 1, ux = (ax - bx) / l, uz = (az - bz) / l; let d = 1; while (d < 26 && this.bed(ax + ux * d, az + uz * d) > 0.04) d += 1; return [ax + ux * d, az + uz * d]; };
      [pts[0], pts[1]] = grow(b.pts[0], b.pts[1], b.pts[2], b.pts[3]); [pts[n - 2], pts[n - 1]] = grow(b.pts[n - 2], b.pts[n - 1], b.pts[n - 4], b.pts[n - 3]);
      const run = [0];
      for (let i = 2; i < n; i += 2) run.push(run[run.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
      const d: Deck = { pts, w: b.w, run, length: run[run.length - 1], y0: this.ground(pts[0], pts[1]), y1: this.ground(pts[n - 2], pts[n - 1]) };
      this.decks.push(d);
      for (let i = 2; i < n; i += 2) each(pts, i, b.w / 2, (k) => { const a = this.spans.get(k); if (a) a.push({ d, i }); else this.spans.set(k, [{ d, i }]); });
    }
  }
}
