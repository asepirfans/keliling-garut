import type { Road } from '../../shared/map-types.ts';

export interface Edge { to: number; length: number; road: Road; forward: boolean }
export interface RoadNode { x: number; z: number; edges: Edge[] }

/** Graf jalan dari titik OSM yang dipakai bersama. Dipakai lalu lintas, pejalan kaki, dan penunjuk arah. */
export class RoadGraph {
  readonly nodes: RoadNode[] = [];
  private readonly ids = new Map<string, number>();

  constructor(roads: Road[], ok: (x: number, z: number) => boolean) {
    const { ids } = this;
    const id = (x: number, z: number): number => {
      const k = `${x.toFixed(1)},${z.toFixed(1)}`;
      let i = ids.get(k);
      if (i === undefined) { i = this.nodes.length; ids.set(k, i); this.nodes.push({ x, z, edges: [] }); }
      return i;
    };
    for (const road of roads) {
      for (let i = 2; i < road.pts.length; i += 2) {
        const [ax, az, bx, bz] = road.pts.slice(i - 2, i + 2);
        if (!ok(ax, az) || !ok(bx, bz)) continue;
        const a = id(ax, az), b = id(bx, bz), length = Math.hypot(bx - ax, bz - az);
        if (a === b) continue;
        this.nodes[a].edges.push({ to: b, length, road, forward: true });
        this.nodes[b].edges.push({ to: a, length, road, forward: false });
      }
    }
  }

  /** Simpul tepat di titik ini, -1 kalau tidak ada. */
  find(x: number, z: number): number { return this.ids.get(`${x.toFixed(1)},${z.toFixed(1)}`) ?? -1; }

  private grid: Map<number, number[]> | null = null;
  /** Titik-titik dalam jarak ini. */
  *within(x: number, z: number, r: number): Generator<number> {
    if (!this.grid) { this.grid = new Map(); this.nodes.forEach((n, i) => { const k = Math.floor(n.x / 100) * 65536 + Math.floor(n.z / 100), a = this.grid!.get(k); if (a) a.push(i); else this.grid!.set(k, [i]); }); }
    for (let a = Math.floor((x - r) / 100); a <= Math.floor((x + r) / 100); a++) for (let b = Math.floor((z - r) / 100); b <= Math.floor((z + r) / 100); b++) for (const i of this.grid.get(a * 65536 + b) ?? []) if (Math.hypot(this.nodes[i].x - x, this.nodes[i].z - z) <= r) yield i;
  }
  nearest(x: number, z: number, ok: (n: RoadNode) => boolean = () => true): number {
    let best = Infinity, at = -1;
    for (let r = 100; r < 40000 && at < 0; r *= 3) for (const i of this.within(x, z, r)) { const n = this.nodes[i], d = Math.hypot(n.x - x, n.z - z); if (d < best && ok(n)) { best = d; at = i; } }
    return at;
  }

  private dist = new Float32Array(0);
  private prev = new Int32Array(0);
  private mark = new Uint32Array(0);
  private stamp = 0;
  /** 'bebas' = jalan kendaraan tanpa menghiraukan satu arah (patroli). Rute tersingkat (A*); jalan besar sedikit diutamakan. Mengembalikan daftar titik. */
  route(from: number, to: number, driving: boolean | 'bebas' = false): number[] {
    const N = this.nodes, n = N.length;
    if (from < 0 || to < 0) return [];
    if (this.dist.length !== n) { this.dist = new Float32Array(n); this.prev = new Int32Array(n); this.mark = new Uint32Array(n); this.stamp = 0; }
    const { dist, prev, mark } = this, id = ++this.stamp, goal = N[to], heap: number[] = [], cost: number[] = [], h = (i: number) => Math.hypot(N[i].x - goal.x, N[i].z - goal.z);
    const push = (i: number, f: number) => { let k = heap.length; heap.push(i); cost.push(f); while (k) { const p = (k - 1) >> 1; if (cost[p] <= f) break; heap[k] = heap[p]; cost[k] = cost[p]; k = p; } heap[k] = i; cost[k] = f; };
    const pop = (): [number, number] => { const i = heap[0], f = cost[0], e = heap.pop()!, c = cost.pop()!, m = heap.length; if (m) { let k = 0; for (;;) { let q = k * 2 + 1; if (q >= m) break; if (q + 1 < m && cost[q + 1] < cost[q]) q++; if (cost[q] >= c) break; heap[k] = heap[q]; cost[k] = cost[q]; k = q; } heap[k] = e; cost[k] = c; } return [i, f]; };
    dist[from] = 0; prev[from] = -1; mark[from] = id;
    push(from, h(from));
    let found = false;
    while (heap.length) {
      const [cur, f] = pop();
      if (cur === to) { found = true; break; }
      const g = dist[cur];
      if (f > g + h(cur) + 0.01) continue; // entri lama
      for (const e of N[cur].edges) {
        if (driving && (e.road.foot || (driving !== 'bebas' && e.road.oneway && !e.forward))) continue;
        const d = g + e.length * (driving && e.road.width < 6.6 ? 1.35 : 1);
        if (mark[e.to] !== id || d < dist[e.to]) { mark[e.to] = id; dist[e.to] = d; prev[e.to] = cur; push(e.to, d + h(e.to)); }
      }
    }
    if (!found) return driving ? this.route(from, to) : [];
    const path = [to];
    while (path[path.length - 1] !== from) path.push(prev[path[path.length - 1]]);
    return path.reverse();
  }
}
