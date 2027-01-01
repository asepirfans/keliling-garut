import { readFileSync } from 'node:fs';
import { BufferAttribute, BufferGeometry } from 'three/webgpu';
import { expect, it } from 'vitest';
import { FACE, Raut, SIDED, splitFace } from '../src/actor/raut.ts';
import { LENS, hand } from '../src/game/sinema.ts';

const face = (): BufferGeometry => {
  const g = new BufferGeometry(), xs = [-0.05, -0.03, 0, 0.03, 0.05], n = xs.length;
  g.setAttribute('position', new BufferAttribute(new Float32Array(xs.flatMap((x) => [x, 1.6, 0.1])), 3));
  g.morphAttributes.position = FACE.map(() => new BufferAttribute(new Float32Array(Array.from({ length: n }, () => [0, 0.01, 0]).flat()), 3));
  return g;
};
it('bentuk wajah dipisah kiri dan kanan tanpa mengubah jumlahnya', () => {
  const g = face(); splitFace(g); const m = g.morphAttributes.position!;
  expect(m).toHaveLength(FACE.length + SIDED.length);
  SIDED.forEach((n, k) => { const l = m[FACE.indexOf(n)], r = m[FACE.length + k]; for (let i = 0; i < l.count; i++) expect(l.getY(i) + r.getY(i)).toBeCloseTo(0.01, 6); expect(l.getY(4)).toBeGreaterThan(0.009); expect(r.getY(0)).toBeGreaterThan(0.009); });
  splitFace(g); expect(g.morphAttributes.position).toHaveLength(FACE.length + SIDED.length);
});
it('raut hidup: berkedip, tidak kembar kiri-kanan, dan tetap di batas 0-1', () => {
  const r = new Raut(), out = new Array<number>(FACE.length + SIDED.length).fill(0); r.want = 'happy'; let shut = 0, gap = 0, was = 0, jump = 0;
  for (let i = 0; i < 60 * 60; i++) { r.update(1 / 60, out, null, false, 0, false); shut = Math.max(shut, out[0]); gap = Math.max(gap, Math.abs(out[2] - out[FACE.length])); if (i) jump = Math.max(jump, Math.abs(out[0] - was)); was = out[0]; for (const v of out) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); } }
  expect(shut).toBeGreaterThan(0.95); expect(gap).toBeGreaterThan(0.03); expect(jump).toBeLessThan(0.5);
});
it('lensa 85 mm di layar lebar, melebar secukupnya di HP tegak, dan getar tangan kecil', () => {
  expect(LENS(16 / 9)).toBeCloseTo(16.1, 1); expect(LENS(0.46)).toBeGreaterThan(25); expect(LENS(0.46)).toBeLessThan(34);
  for (let t = 0; t < 60; t += 0.1) for (let k = 0; k < 7; k++) expect(Math.abs(hand(t, k))).toBeLessThanOrEqual(1);
});
it('warga jauh utuh di semua pose', () => {
  const N = 31, ROWS = 18, V = 704, q = readFileSync('public/models/jauh.bin'), p = new Int16Array(q.buffer, q.byteOffset, N * ROWS * V * 3);
  for (let i = 0; i < N; i++) for (let r = 0; r < ROWS; r++) { let top = 0; for (let v = 0; v < V; v++) top = Math.max(top, (p[((i * ROWS + r) * V + v) * 3 + 1] / 32767) * 1.3 + 1); expect(top, `orang ${i} pose ${r}`).toBeGreaterThan(0.95); }
});
