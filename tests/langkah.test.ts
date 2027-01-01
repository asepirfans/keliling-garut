import { Bone, Group, Vector3 } from 'three/webgpu';
import { expect, it } from 'vitest';
import { solveLimb } from '../src/actor/ik.ts';
import { Perhatian, notice, tick, worth } from '../src/actor/perhatian.ts';

const leg = () => { const root = new Group(), a = new Bone(), b = new Bone(), c = new Bone(); a.position.set(0, 1, 0); b.position.set(0, -0.45, 0.01); c.position.set(0, -0.45, -0.01); root.add(a); a.add(b); b.add(c); root.updateMatrixWorld(true); return { a, b, c }; };
it('lutut melurus halus: jarak kaki bertambah rata, sudut lutut tidak melompat', () => {
  const run = (soft: number) => { let was = NaN, step = 0, top = 0; for (let y = 0.2; y > 0.08; y -= 0.002) { const { a, b, c } = leg(); solveLimb(a, b, c, new Vector3(0, y, 0), new Vector3(0, 0, 1), 1, soft); const A = a.getWorldPosition(new Vector3()), B = b.getWorldPosition(new Vector3()), C = c.getWorldPosition(new Vector3()), k = B.clone().sub(A).angleTo(C.clone().sub(B)); if (!Number.isNaN(was)) { const d = k - was; top = Math.max(top, Math.abs(d - step)); step = d; } was = k; } return top; };
  expect(run(0.022)).toBeLessThan(run(0) * 0.6);
});
it('IK tetap sampai ke sasaran yang wajar', () => { const { a, b, c } = leg(); solveLimb(a, b, c, new Vector3(0.05, 0.25, 0.15), new Vector3(0, 0, 1), 1, 0.022); expect(c.getWorldPosition(new Vector3()).distanceTo(new Vector3(0.05, 0.25, 0.15))).toBeLessThan(0.004); });
it('perhatian: yang di belakang dan terlalu jauh diabaikan, keributan memotong lirikan biasa', () => {
  const h = { x: 0, y: 1, z: 5, power: 2, reach: 10 };
  expect(worth(h, 0, 0, 0)).toBeGreaterThan(0.5); expect(worth(h, 0, 0, Math.PI)).toBe(0); expect(worth({ ...h, z: 30 }, 0, 0, 0)).toBe(0);
  const p = new Perhatian(), out = new Vector3(); let looked = 0, idle = 0;
  for (let i = 0; i < 60 * 40; i++) { tick(1 / 60); if (p.update(1 / 60, 0, 0, 0, () => [h], out)) looked++; else idle++; }
  expect(looked).toBeGreaterThan(200); expect(idle).toBeGreaterThan(200);
  notice(3, 1, 3, 5, 2, 20); tick(1 / 60); const at = p.update(1 / 60, 0, 0, 0, () => [h], out); expect(at?.x).toBe(3);
});
