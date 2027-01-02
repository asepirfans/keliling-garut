import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, InstancedMesh, Matrix4, Mesh, MeshBasicNodeMaterial, Vector3, type Scene } from 'three/webgpu';
import { abs, attribute, float, fract, mix, positionLocal, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import type { Navigator } from '../city/arah.ts';
import { env } from '../core/env.ts';

const N = 56, STEP = 2, HALF = 0.72, SOFT = [-5, -2.5, 0, 2.5, 5];
/** Warna rute, sama di aspal, peta mini, dan peta besar. */
export const ROUTE = '#2492ff';

/** Penunjuk arah di dunia: pita biru di aspal sepanjang rute, panah besar di belokan, dan tiang cahaya di tujuan. */
export class Guide {
  private readonly band: Mesh;
  private readonly signs: InstancedMesh;
  private readonly beam: Mesh;
  private readonly hue = uniform(new Color(0xb98cff));
  private readonly fade = uniform(1);
  private readonly place: BufferAttribute;
  private readonly info: BufferAttribute;
  private readonly m = new Matrix4();
  private key = '';
  private readonly sinar = uniform(1);

  constructor(scene: Scene) {
    const g = new BufferGeometry(), index: number[] = [];
    for (let i = 0; i < N - 1; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    this.place = new BufferAttribute(new Float32Array(N * 6), 3).setUsage(DynamicDrawUsage);
    this.info = new BufferAttribute(new Float32Array(N * 6), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('position', this.place); g.setAttribute('info', this.info); g.setIndex(index);
    const mat = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    // info: jarak di rute, sisi (-1..1), kepekatan
    const q = attribute<'vec3'>('info', 'vec3'), side = abs(q.y), dash = fract(q.x.add(side.mul(0.95)).sub(env.time.mul(5)).div(5)), arrow = smoothstep(0.0, 0.03, dash).mul(float(1).sub(smoothstep(0.2, 0.23, dash))).mul(float(1).sub(smoothstep(0.74, 0.8, side)));
    mat.colorNode = mix(mix(vec3(0.018, 0.29, 1), vec3(0.004, 0.07, 0.3), smoothstep(0.84, 0.9, side)), vec3(1), arrow);
    mat.opacityNode = q.z.mul(0.86).mul(this.fade);
    mat.fog = false;
    this.band = new Mesh(g, mat);
    this.band.frustumCulled = false; this.band.renderOrder = 2;
    // Panah belokan: tegak, menunjuk ke arah keluar (+X lokal).
    const s = new BufferGeometry();
    s.setAttribute('position', new BufferAttribute(new Float32Array([-0.62, 0.95, 0, 0.1, 0.95, 0, 0.72, 0, 0, 0, 0, 0, -0.62, -0.95, 0, 0.1, -0.95, 0]), 3));
    s.setIndex([0, 3, 1, 1, 3, 2, 3, 4, 5, 3, 5, 2]);
    const plate = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
    plate.colorNode = mix(vec3(0.012, 0.2, 0.86), vec3(0.2, 0.62, 1), smoothstep(0.5, 1, fract(env.time.mul(1.3).sub(positionLocal.x.mul(0.1)))));
    plate.opacityNode = this.fade.mul(0.94);
    plate.fog = false;
    this.signs = new InstancedMesh(s, plate, 3);
    this.signs.frustumCulled = false; this.signs.renderOrder = 3;
    const ray = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending });
    ray.colorNode = this.hue;
    ray.opacityNode = float(1).sub(uv().y).pow(1.8).mul(0.42).mul(this.sinar);
    ray.fog = false;
    this.beam = new Mesh(new CylinderGeometry(1.1, 1.1, 26, 20, 1, true).translate(0, 13, 0), ray);
    this.band.visible = this.signs.visible = this.beam.visible = false;
    scene.add(this.band, this.signs, this.beam);
  }

  /** `show` 0-1: seberapa tampak pita dan panahnya; tiang cahaya di tujuan selalu ada. */
  update(p: Vector3, nav: Navigator | null, goal: { x: number; z: number; color: string } | null, height: (x: number, z: number) => number, show = 1): void {
    this.fade.value = show;
    // Dari dekat tiangnya menyilaukan dan menutupi orangnya: memudar mulai 16 m.
    const jarak = goal ? Math.hypot(goal.x - p.x, goal.z - p.z) : 0; this.sinar.value = Math.min(Math.max((jarak - 2.5) / 13.5, 0), 1);
    this.beam.visible = !!goal && jarak > 2.5;
    if (goal) { (this.hue.value as Color).set(goal.color); this.beam.position.set(goal.x, height(goal.x, goal.z), goal.z); }
    const trip = show > 0.01 ? nav?.trip : null;
    this.band.visible = !!trip;
    if (!nav || !trip) { this.signs.visible = false; this.key = ''; return; }
    // Pita menempel di rute, jadi cukup dihitung ulang tiap maju 2 m.
    const from = Math.floor((nav.at + 1.2) / STEP), key = `${from}:${trip.length.toFixed(2)}:${trip.pts[0].x.toFixed(1)}`;
    if (key !== this.key) { this.key = key; this.lay(nav, from, height); }
    const turn = nav.next(), near = !!turn && turn.at - nav.at < 95;
    this.signs.visible = near;
    if (near) {
      const y = height(turn.x, turn.z) + 2.7, dx = Math.sin(turn.yaw), dz = Math.cos(turn.yaw);
      for (let i = 0; i < 3; i++) { const o = (i - 1) * 1.15; this.m.makeBasis(new Vector3(dx, 0, dz), new Vector3(0, 1, 0), new Vector3(-dz, 0, dx)).setPosition(turn.x + dx * o, y, turn.z + dz * o); this.signs.setMatrixAt(i, this.m); }
      this.signs.instanceMatrix.needsUpdate = true;
    }
  }

  private lay(nav: Navigator, from: number, height: (x: number, z: number) => number): void {
    const trip = nav.trip!, end = trip.length;
    // Sudut dibulatkan dengan merata-ratakan beberapa titik di sekitarnya, lalu digeser ke lajur kiri.
    const at = (s: number) => { const r = nav.point(s).road, k = r ? 1 : 0.3; let x = 0, z = 0, w = 0; for (const o of SOFT) { const q = nav.point(s + o * k); x += q.x; z += q.z; w += Math.max((q.road?.width ?? 0) / 2 - 1.6, 0) * (q.road?.oneway ? 0.4 : 0.6); } return { x: x / 5, z: z / 5, w: w / 5 }; };
    for (let i = 0; i < N; i++) {
      const s = Math.min((from + i) * STEP, end), a = at(s), b = at(s + 0.8), c = at(s - 0.8), l = Math.hypot(b.x - c.x, b.z - c.z) || 1, dx = (b.x - c.x) / l, dz = (b.z - c.z) / l;
      const solid = Math.min(i / 1.5, (N - 1 - i) / 14, 1);
      for (const e of [0, 1]) {
        const o = a.w + (e ? -HALF : HALF), x = a.x + dz * o, z = a.z - dx * o, k = i * 2 + e;
        this.place.setXYZ(k, x, height(x, z) + 0.09, z); this.info.setXYZ(k, s, e ? -1 : 1, solid);
      }
    }
    this.place.needsUpdate = this.info.needsUpdate = true;
  }
}
