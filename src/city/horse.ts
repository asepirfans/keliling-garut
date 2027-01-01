import { Group, Quaternion, SkinnedMesh, Sphere, Vector3, type Bone, type MeshStandardMaterial } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';
import { texture } from 'three/tsl';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { rotateWorld, solveLimb } from '../actor/ik.ts';
import { loadGltf } from '../core/assets.ts';
import { env } from '../core/env.ts';
import { stageLight } from '../core/materials.ts';

const q = new Quaternion(), v = new Vector3(), side = new Vector3(), fwd = new Vector3(), aim = new Vector3();
interface Leg { shoulder: Bone; upper: Bone; lower: Bone; end: Bone; rest: Vector3; hind: boolean; walk: number; trot: number; down: boolean }
let source: Promise<Group> | null = null;

export function coatMaterial(old: MeshStandardMaterial): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial({ side: old.side });
  m.colorNode = texture(old.map!).rgb.mul(env.wet.mul(-0.35).add(1.15));
  m.roughnessNode = env.wet.mul(-0.3).add(0.62);
  stageLight(m, 1.4);
  return m;
}

export function loadHorse(): Promise<Group> {
  source ??= loadGltf('benda/kuda.glb').then(({ scene }) => {
    scene.traverse((o) => {
      if (!(o instanceof SkinnedMesh)) return;
      o.material = coatMaterial(o.material as MeshStandardMaterial);
      o.boundingSphere = new Sphere(new Vector3(0, 0.8, 0), 2);
      o.castShadow = o.receiveShadow = true;
    });
    return scene as Group;
  });
  return source;
}

/**
 * Kuda dengan langkah prosedural: jalan empat ketukan saat pelan, derap dua ketukan saat cepat.
 * Kuku menapak diam selama fase tumpuan (geraknya sama dengan laju kereta), lalu diayun ke depan.
 */
export class Horse {
  readonly root: Group;
  /** Dipanggil tiap kuku menapak, untuk suara. */
  onStep: (() => void) | null = null;
  private readonly b: Record<string, Bone> = {};
  private readonly rest = new Map<Bone, Quaternion>();
  private readonly hips = new Vector3();
  private readonly legs: Leg[];
  private phase = Math.random();
  private trot = 0;
  private shade = true;
  private go = 0;
  private clock = Math.random() * 50;

  constructor(model: Group) {
    this.root = clone(model) as Group;
    this.root.traverse((o) => { if ((o as Bone).isBone || o.name === 'Pelvis') { this.b[o.name] = o as Bone; this.rest.set(o as Bone, o.quaternion.clone()); } });
    this.hips.copy(this.b.Pelvis.position);
    this.root.updateMatrixWorld(true);
    const leg = (s: 'L' | 'R', hind: boolean, walk: number, trot: number): Leg => {
      const n = hind ? ['Thigh', 'Calf', 'Foot', 'Toe0'] : ['UpperArm', 'Forearm', 'Hand', 'Finger0'], [shoulder, upper, lower, end] = n.map((k) => this.b[s + k]);
      return { shoulder, upper, lower, end, rest: this.root.worldToLocal(end.getWorldPosition(new Vector3())), hind, walk, trot, down: true };
    };
    this.legs = [leg('L', true, 0, 0), leg('L', false, 0.25, 0.5), leg('R', true, 0.5, 0.5), leg('R', false, 0.75, 0)];
  }

  update(dt: number, speed: number, turn: number, far = false): void {
    this.clock += dt;
    if (far === this.shade) { this.shade = !far; this.root.traverse((o) => { if (o instanceof SkinnedMesh) o.castShadow = !far; }); }
    const damp = (a: number, b: number, k: number) => a + (b - a) * (1 - Math.exp(-k * dt)), t = this.clock, { b } = this;
    this.go = damp(this.go, Math.min(speed / 0.8, 1), 5);
    this.trot = damp(this.trot, speed > 1.9 ? 1 : 0, 2.5);
    const duty = 0.62 - this.trot * 0.14, rate = 0.72 + speed * (0.26 - this.trot * 0.04), stride = (speed * duty) / Math.max(rate, 0.3);
    if (speed > 0.05) this.phase = (this.phase + rate * dt) % 1;
    for (const [k, r] of this.rest) k.quaternion.copy(r);
    // Badan naik turun dua kali per langkah saat derap, kepala mengangguk saat jalan.
    const beat = this.phase * Math.PI * 4, amp = this.go * (0.012 + this.trot * 0.026);
    b.Pelvis.position.copy(this.hips).y += Math.sin(beat) * amp - this.go * 0.012;
    this.root.updateMatrixWorld(true);
    this.root.getWorldQuaternion(q);
    side.set(1, 0, 0).applyQuaternion(q);
    fwd.set(0, 0, 1).applyQuaternion(q);
    const pitch = (n: string, a: number) => rotateWorld(b[n], q.setFromAxisAngle(side, a)), up = v.set(0, 1, 0).applyQuaternion(this.root.getWorldQuaternion(new Quaternion())).clone(), yaw = (n: string, a: number) => rotateWorld(b[n], q.setFromAxisAngle(up, a));
    pitch('Spine2', Math.sin(beat + 0.6) * 0.012 * this.go);
    const nod = Math.sin(beat - 0.5) * this.go * (0.05 - this.trot * 0.025), idle = (1 - this.go) * (Math.sin(t * 0.35) * 0.16 + Math.max(Math.sin(t * 0.13), 0) * 0.28);
    pitch('Neck1', nod + idle * 0.6 + 0.04); pitch('Head', nod * 0.6 + idle * 0.3);
    yaw('Neck1', turn * 0.22 + Math.sin(t * 0.21) * 0.1 * (1 - this.go)); yaw('Neck2', turn * 0.18);
    // Ekor menggantung dan mengibas, telinga bergerak sendiri-sendiri.
    pitch('Tail', -0.95 + Math.sin(beat * 0.5) * 0.05 * this.go); pitch('Tail1', -0.42); pitch('Tail2', -0.12);
    const swish = Math.sin(t * 1.7) * 0.16 + (Math.sin(t * 0.47) > 0.8 ? Math.sin(t * 9) * 0.35 : 0);
    yaw('Tail', swish); yaw('Tail1', Math.sin(t * 1.7 - 0.7) * 0.22 + swish * 0.6); yaw('Tail2', Math.sin(t * 1.7 - 1.3) * 0.25);
    for (const s of ['L', 'R'] as const) yaw(`Ear${s}`, Math.sin(t * (s === 'L' ? 0.9 : 1.13) + (s === 'L' ? 0 : 2)) ** 5 * 0.6);
    for (const l of this.legs) {
      const p = (this.phase + l.walk * (1 - this.trot) + l.trot * this.trot) % 1, stance = p < duty, w = stance ? p / duty : (p - duty) / (1 - duty);
      // Tumpuan: mundur lurus sejauh laju badan. Ayunan: maju dengan kurva halus dan kuku terangkat.
      const z = stance ? stride * (0.5 - w) : stride * (w * w * (3 - 2 * w) - 0.5), lift = stance ? 0 : Math.sin(w * Math.PI) ** 1.2 * (0.085 + this.trot * 0.09) * this.go;
      if (stance && !l.down && this.go > 0.4 && !far) this.onStep?.();
      l.down = stance;
      rotateWorld(l.shoulder, q.setFromAxisAngle(side, -Math.atan2(z, 0.95) * (l.hind ? 0.55 : 0.42)));
      aim.copy(l.rest); aim.z += z; aim.y += lift + (stance ? Math.max(w - 0.86, 0) * 0.25 * this.go : 0);
      this.root.localToWorld(aim);
      v.copy(fwd).multiplyScalar(l.hind ? -1 : 1);
      solveLimb(l.upper, l.lower, l.end, aim, v);
      const fold = stance ? -Math.max(w - 0.8, 0) * 1.8 * this.go : Math.sin(Math.min(w * 1.25, 1) * Math.PI) * -0.9 * this.go;
      rotateWorld(l.end, q.setFromAxisAngle(side, -fold));
    }
  }

  /** Titik kekang di mulut, untuk tali kendali. */
  bit(s: number, out: Vector3): Vector3 { return this.b.Head.localToWorld(out.set(0.055 * s, -0.17, 0.04)); }
}
