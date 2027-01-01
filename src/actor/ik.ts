import { Quaternion, Vector3, type Bone, type Object3D } from 'three/webgpu';

const A = new Vector3(), B = new Vector3(), C = new Vector3(), T = new Vector3(), ab = new Vector3(), ac = new Vector3(), at = new Vector3(), axis = new Vector3(), axis2 = new Vector3();
const q = new Quaternion(), world = new Quaternion(), parent = new Quaternion();
const clampAcos = (v: number): number => Math.acos(Math.min(Math.max(v, -1), 1));

/** Putar tulang di ruang dunia, lalu simpan sebagai rotasi lokal. */
export function rotateWorld(bone: Object3D, r: Quaternion): void {
  bone.getWorldQuaternion(world);
  bone.parent!.getWorldQuaternion(parent).invert();
  bone.quaternion.copy(parent.multiply(r).multiply(world));
  bone.updateMatrixWorld(true);
}

/** IK dua ruas (paha-betis atau lengan). `pole`: arah tekukan bila anggota badan nyaris lurus. */
export function solveLimb(upper: Bone, lower: Bone, end: Bone, target: Vector3, pole: Vector3, weight = 1, soft = 0): void {
  upper.getWorldPosition(A);
  lower.getWorldPosition(B);
  end.getWorldPosition(C);
  T.copy(C).lerp(target, weight);
  const lab = A.distanceTo(B), lbc = B.distanceTo(C);
  // Mendekati lurus, sisa jaraknya diperas pelan-pelan: tanpa ini lutut menyentak tepat sebelum kaki lurus penuh.
  const full = lab + lbc, ease = full * soft, wish = A.distanceTo(T), over = wish - (full - ease), long = soft && over > 0 ? full - ease * Math.exp(-over / ease) : wish;
  const lat = Math.min(Math.max(long, Math.abs(lab - lbc) + 0.01), lab + lbc - 0.002);
  ac.copy(C).sub(A).normalize();
  ab.copy(B).sub(A).normalize();
  at.copy(T).sub(A).normalize();
  axis.crossVectors(ac, ab);
  if (soft) { const bent = Math.min(axis.length() / 0.2, 1); if (bent < 1) axis.normalize().multiplyScalar(bent).addScaledVector(axis2.crossVectors(ac, pole).normalize(), 1 - bent); } else if (axis.lengthSq() < 1e-4) axis.crossVectors(ac, pole);
  axis.normalize();
  const a0 = clampAcos(ac.dot(ab)), a1 = clampAcos((lab * lab + lat * lat - lbc * lbc) / (2 * lab * lat));
  const b0 = clampAcos(ab.copy(A).sub(B).normalize().dot(ac.copy(C).sub(B).normalize())), b1 = clampAcos((lab * lab + lbc * lbc - lat * lat) / (2 * lab * lbc));
  rotateWorld(lower, q.setFromAxisAngle(axis, b1 - b0));
  rotateWorld(upper, q.setFromAxisAngle(axis, a1 - a0));
  end.getWorldPosition(C);
  ac.copy(C).sub(A).normalize();
  axis2.crossVectors(ac, at);
  if (axis2.lengthSq() > 1e-10) rotateWorld(upper, q.setFromAxisAngle(axis2.normalize(), clampAcos(ac.dot(at))));
}

/** Setelah anggota badan di posisi, putar lutut/siku ke arah `pole` tanpa memindahkan ujungnya. */
export function aimPole(upper: Bone, lower: Bone, end: Bone, pole: Vector3): void {
  upper.getWorldPosition(A);
  lower.getWorldPosition(B);
  end.getWorldPosition(C);
  ac.copy(C).sub(A).normalize();
  ab.copy(B).sub(A).addScaledVector(ac, -ab.copy(B).sub(A).dot(ac));
  at.copy(pole).addScaledVector(ac, -pole.dot(ac));
  if (ab.lengthSq() < 1e-6 || at.lengthSq() < 1e-6) return;
  rotateWorld(upper, q.setFromUnitVectors(ab.normalize(), at.normalize()));
}
