import { Bone, Vector3 } from 'three/webgpu';
import { expect, test } from 'vitest';
import { solveLimb } from '../src/actor/ik.ts';

test('ujung anggota badan sampai tepat di sasaran, saat menekuk maupun meluruskan', () => {
  for (const [x, y, z] of [[0, -0.55, 0.2], [0.1, -0.8, 0.1], [0, -0.35, 0.35], [-0.2, -0.6, -0.15], [0.05, -0.88, 0]]) {
    const root = new Bone(), hip = new Bone(), knee = new Bone(), foot = new Bone();
    root.add(hip); hip.add(knee); knee.add(foot);
    knee.position.set(0, -0.45, 0.06); foot.position.set(0, -0.45, -0.06);
    root.updateMatrixWorld(true);
    const goal = new Vector3(x, y, z);
    solveLimb(hip, knee, foot, goal, new Vector3(0, 0, 1));
    expect(foot.getWorldPosition(new Vector3()).distanceTo(goal), `${x},${y},${z}`).toBeLessThan(0.002);
  }
});
