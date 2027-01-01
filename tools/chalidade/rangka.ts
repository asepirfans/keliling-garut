/** Menyamakan rangka aset chalidade (pose A, semua tulang tanpa rotasi) dengan rangka game. */
import { NodeIO, type Document, type Node } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import { Matrix4, Quaternion, Vector3 } from 'three';

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready]);
export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

export interface Bone { name: string; parent: string | null; p: Vector3; q: Quaternion }
export type Rig = Map<string, Bone>;
/** Rangka dalam ruang dunia pose diam. */
export function rigOf(doc: Document): Rig {
  const out: Rig = new Map(), joints = doc.getRoot().listSkins()[0].listJoints(), set = new Set(joints);
  const walk = (n: Node, parent: Bone | null, m: Matrix4): void => {
    const w = m.clone().multiply(new Matrix4().compose(new Vector3(...n.getTranslation()), new Quaternion(...n.getRotation()), new Vector3(...n.getScale())));
    let b = parent;
    if (set.has(n)) { b = { name: n.getName(), parent: parent?.name ?? null, p: new Vector3().setFromMatrixPosition(w), q: new Quaternion().setFromRotationMatrix(w).normalize() }; out.set(b.name, b); }
    for (const c of n.listChildren()) walk(c, b, w);
  };
  for (const n of doc.getRoot().getDefaultScene()!.listChildren()) walk(n, null, new Matrix4());
  return out;
}

const frame = (a: Vector3, b: Vector3): Quaternion => { const x = a.clone().normalize(), z = x.clone().cross(b).normalize(), y = z.clone().cross(x); return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z)); };
/** Putaran dunia yang membawa tiap tulang sumber dari pose A-nya ke pose diam rangka game. */
export function repose(src: Rig, ref: Rig): Map<string, Quaternion> {
  const out = new Map<string, Quaternion>(), at = (r: Rig, n: string) => r.get(n)!.p, dir = (r: Rig, a: string, b: string) => at(r, b).clone().sub(at(r, a));
  const align = (name: string, f: (r: Rig) => [Vector3, Vector3]): Quaternion => { const q = frame(...f(ref)).multiply(frame(...f(src)).invert()); out.set(name, q); return q; };
  for (const n of ref.keys()) out.set(n, new Quaternion());
  for (const s of ['Left', 'Right']) {
    const hand = `${s}Hand`, across = (r: Rig) => dir(r, `${hand}Pinky1`, `${hand}Index1`);
    align(`${s}Arm`, (r) => [dir(r, `${s}Arm`, `${s}ForeArm`), dir(r, `${s}ForeArm`, hand)]);
    const fore = align(`${s}ForeArm`, (r) => [dir(r, `${s}ForeArm`, hand), dir(r, `${s}Arm`, `${s}ForeArm`)]);
    const palm = align(hand, (r) => [dir(r, hand, `${hand}Middle1`), across(r)]);
    // Selisih puntir antara siku dan telapak dibagi dua, supaya pergelangan tidak terpilin.
    const axis = dir(ref, `${s}ForeArm`, hand).normalize(), rel = palm.clone().multiply(fore.clone().invert()), twist = 2 * Math.atan2(rel.x * axis.x + rel.y * axis.y + rel.z * axis.z, rel.w), t = Math.atan2(Math.sin(twist), Math.cos(twist));
    out.set(`${s}ForeArm`, new Quaternion().setFromAxisAngle(axis, t * 0.5).multiply(fore));
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
      for (const k of [1, 2]) align(`${hand}${f}${k}`, (r) => [dir(r, `${hand}${f}${k}`, `${hand}${f}${k + 1}`), across(r)]);
      out.set(`${hand}${f}3`, out.get(`${hand}${f}2`)!.clone());
    }
    for (const k of [1, 2]) align(`${hand}Thumb${k}`, (r) => [dir(r, `${hand}Thumb${k}`, `${hand}Thumb${k + 1}`), dir(r, hand, `${hand}Index1`)]);
    out.set(`${hand}Thumb3`, out.get(`${hand}Thumb2`)!.clone());
    const ahead = (r: Rig) => dir(r, `${s}Foot`, `${s}ToeBase`).setY(0);
    align(`${s}UpLeg`, (r) => [dir(r, `${s}UpLeg`, `${s}Leg`), ahead(r)]);
    align(`${s}Leg`, (r) => [dir(r, `${s}Leg`, `${s}Foot`), ahead(r)]);
    align(`${s}Foot`, (r) => [new Vector3(0, 1, 0), ahead(r)]);
    out.set(`${s}ToeBase`, out.get(`${s}Foot`)!.clone());
  }
  return out;
}

/** Rangka game dengan panjang tulang orang ini, dan matriks ikat yang membawa kulit pose A langsung ke tulang game. */
export function fit(src: Rig, ref: Rig, eyes: Record<string, Vector3>): { rig: Rig; bind: Map<string, Matrix4>; turn: Map<string, Quaternion> } {
  const turn = repose(src, ref), rig: Rig = new Map(), bind = new Map<string, Matrix4>(), posed = new Map<string, Vector3>();
  const place = (n: string): Vector3 => {
    let p = posed.get(n);
    if (!p) { const b = src.get(n)!; p = b.parent ? b.p.clone().sub(src.get(b.parent)!.p).applyQuaternion(turn.get(b.parent)!).add(place(b.parent)) : b.p.clone(); posed.set(n, p); }
    return p;
  };
  for (const [n, r] of ref) {
    const from = eyes[n] ?? src.get(n)!.p, p = eyes[n] ? from.clone().sub(src.get('Head')!.p).applyQuaternion(turn.get('Head')!).add(place('Head')) : place(n), q = r.q.clone(), t = turn.get(n)!;
    rig.set(n, { name: n, parent: r.parent, p: p.clone(), q });
    // dunia_diam^-1 * (geser ke p) * putar * (geser dari titik sumber)
    bind.set(n, new Matrix4().compose(p, q, new Vector3(1, 1, 1)).invert().multiply(new Matrix4().makeTranslation(p)).multiply(new Matrix4().makeRotationFromQuaternion(t)).multiply(new Matrix4().makeTranslation(from.clone().negate())));
  }
  return { rig, bind, turn };
}
