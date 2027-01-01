import { BufferAttribute, BufferGeometry, DoubleSide, Matrix4, Mesh, MeshStandardNodeMaterial, Sphere, Vector3, type SkinnedMesh } from 'three/webgpu';
import { attribute, cameraPosition, cross, normalGeometry, normalize, positionGeometry, saturate, sin, transformNormalToView, uniform, uv, vec3, vec4, modelWorldMatrixInverse } from 'three/tsl';
import { env } from '../core/env.ts';

const RUAS = 5, JUMLAH = 210;
const cache = new WeakMap<BufferGeometry, BufferGeometry | null>();
const swing = uniform(new Vector3()).onObjectUpdate((frame, self) => { const s = (frame.object as { userData: { sway?: Vector3 } } | null)?.userData.sway; if (s) (self.value as Vector3).copy(s); else (self.value as Vector3).set(0, 0, 0); });

const inverse = (mesh: SkinnedMesh) => mesh.skeleton.boneInverses[mesh.skeleton.bones.findIndex((b) => b.name === 'Head')];
const headAt = (mesh: SkinnedMesh) => new Vector3().setFromMatrixPosition(inverse(mesh).clone().invert());
/** Tumbuhkan helai lepas dari permukaan rambut model ini, di ruang tulang kepala. null = rambutnya tertutup kerudung atau peci. */
function grow(mesh: SkinnedMesh): BufferGeometry | null {
  const src = mesh.geometry, known = cache.get(src); if (known !== undefined) return known;
  const p = src.getAttribute('position'), nr = src.getAttribute('normal'), info = src.getAttribute('uv1');
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  // Dihitung di ruang badan yang tegak (Y atas, Z depan), dengan pusat di tulang kepala; sumbu tulangnya sendiri miring.
  const base = headAt(mesh), eyes = new Vector3(), spot = (n: string) => new Vector3().setFromMatrixPosition(mesh.skeleton.boneInverses[mesh.skeleton.bones.findIndex((b) => b.name === n)].clone().invert()).sub(base); eyes.copy(spot('LeftEye')).add(spot('RightEye')).multiplyScalar(0.5);
  const v = new Vector3(), pts: { v: Vector3; n: Vector3 }[] = [], mid = new Vector3(0, eyes.y + 0.03, eyes.z - 0.09);
  for (let i = 0; i < p.count; i++) {
    if (info.getX(i) < 0.9 || Math.abs(info.getY(i) - 0.25) < 0.1) continue;
    v.fromBufferAttribute(p, i).applyMatrix4(mesh.bindMatrix).sub(base);
    // Rambut kepala saja: bukan alis, bulu mata, kumis, dan janggut di muka wajah.
    if (Math.abs(v.x) > 0.13 || v.y > eyes.y + 0.2 || v.y < eyes.y - 0.09 || (v.z > eyes.z - 0.075 && v.y < eyes.y + 0.045)) continue;
    pts.push({ v: v.clone(), n: new Vector3().fromBufferAttribute(nr, i).transformDirection(mesh.bindMatrix) });
  }
  if (pts.length < 250) { cache.set(src, null); return null; }
  // Yang terluar saja, supaya helainya tidak tumbuh dari lapisan dalam.
  const far = (q: Vector3) => q.distanceTo(mid), order = pts.map((q) => ({ ...q, k: far(q.v) * (0.93 + rnd() * 0.07) })).sort((a, b) => b.k - a.k).slice(0, Math.floor(pts.length * 0.55));
  const place = new Float32Array(JUMLAH * RUAS * 2 * 3), along = new Float32Array(JUMLAH * RUAS * 2 * 3), side = new Float32Array(JUMLAH * RUAS * 2 * 2), index: number[] = [], d = new Vector3(), at = new Vector3(), was = new Vector3();
  for (let s = 0; s < JUMLAH; s++) {
    const q = order[Math.floor(rnd() * order.length)], out = q.v.clone().sub(mid).normalize(), long = 0.018 + rnd() * rnd() * 0.05, lift = 0.35 + rnd() * 0.55, bend = (rnd() - 0.5) * 1.6;
    // Arah tumbuh: menyusuri permukaan ke bawah, terangkat sedikit, lalu melengkung turun oleh beratnya.
    d.set(0, -1, 0).addScaledVector(out, out.y).normalize().addScaledVector(out, lift).add(at.set((rnd() - 0.5) * 0.9, (rnd() - 0.5) * 0.4, (rnd() - 0.5) * 0.9)).normalize();
    at.copy(q.v).addScaledVector(out, -0.004);
    for (let k = 0; k < RUAS; k++) {
      was.copy(at); if (k) at.addScaledVector(d, long / (RUAS - 1));
      d.y -= 0.16; d.x += bend * 0.12 * out.z; d.z -= bend * 0.12 * out.x; d.normalize();
      for (const e of [0, 1]) { const i = (s * RUAS + k) * 2 + e; place.set([at.x, at.y, at.z], i * 3); along.set([d.x, d.y, d.z], i * 3); side.set([e ? 1 : -1, k / (RUAS - 1)], i * 2); }
      if (k) { const i = (s * RUAS + k) * 2; index.push(i - 2, i - 1, i, i, i - 1, i + 1); }
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(place, 3)); g.setAttribute('arah', new BufferAttribute(along, 3)); g.setAttribute('uv', new BufferAttribute(side, 2)); g.setIndex(index);
  g.setAttribute('normal', new BufferAttribute(place.map((c, i) => (i % 3 === 1 ? c - mid.y : i % 3 === 2 ? c - mid.z : c) * 9), 3));
  g.boundingSphere = new Sphere(new Vector3(0, 0.1, 0), 0.4);
  cache.set(src, g);
  return g;
}

let mat: MeshStandardNodeMaterial | null = null;
/** Tiap helai adalah pita setipis rambut yang selalu menghadap kamera, memudar ke ujung. */
export function strandMaterial(): MeshStandardNodeMaterial {
  if (mat) return mat;
  const m = mat = new MeshStandardNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide, roughness: 0.42, metalness: 0 });
  const e = uv(), base = positionGeometry, dir = attribute<'vec3'>('arah', 'vec3'), eye = modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz, to = normalize(eye.sub(base)), t = env.time;
  const flutter = vec3(sin(t.mul(2.3).add(base.x.mul(90))), sin(t.mul(1.7).add(base.z.mul(70))).mul(0.5), sin(t.mul(2.9).add(base.y.mul(80)))).mul(e.y.mul(e.y).mul(0.0022));
  m.positionNode = base.add(swing.mul(e.y.mul(1.3))).add(flutter).add(normalize(cross(dir, to)).mul(e.x.mul(0.00055).mul(e.y.mul(0.6).oneMinus())));
  m.colorNode = vec3(0.03, 0.02, 0.014);
  m.opacityNode = saturate(e.y.oneMinus().mul(1.5)).mul(0.75);
  // Helai lepas paling kentara saat disinari dari belakang.
  const n = transformNormalToView(normalize(normalGeometry));
  m.normalNode = n;
  m.emissiveNode = env.rimTone.mul(0.05).add(env.keyTone.mul(0.012)).add(env.glow.mul(env.sunDisk).mul(env.night.oneMinus()).mul(0.012));
  return m;
}
/** Helai lepas untuk satu orang; dipasang di tulang kepala. */
export function strands(mesh: SkinnedMesh, sway: Vector3): Mesh | null {
  const g = grow(mesh); if (!g) return null;
  const m = new Mesh(g, strandMaterial()); m.name = 'helai'; m.castShadow = m.receiveShadow = false; m.renderOrder = 4; m.userData.sway = sway;
  // Dari ruang badan tegak ke ruang tulang kepala.
  const at = headAt(mesh); inverse(mesh).clone().multiply(new Matrix4().makeTranslation(at.x, at.y, at.z)).decompose(m.position, m.quaternion, m.scale);
  return m;
}
