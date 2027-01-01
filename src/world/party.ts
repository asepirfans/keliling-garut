import { BufferGeometry, Color, Group, Mesh, MeshStandardNodeMaterial, PointLight, SphereGeometry, InstancedMesh, Matrix4, LineBasicNodeMaterial, LineSegments, Float32BufferAttribute, type Scene } from 'three/webgpu';
import { Kit } from './landmarks.ts';
import { Mesher } from './buildings.ts';
import { attribute } from 'three/tsl';

/** Warung Asep malam pembukaan: tenda, papan nama, dan untaian lampu bohlam. Mengembalikan fungsi pembongkar. */
export function celebrate(scene: Scene, tent: BufferGeometry, material: MeshStandardNodeMaterial, at: { x: number; z: number }, height: (x: number, z: number) => number): () => void {
  const g = new Group(), y = height(at.x, at.z) + 0.05;
  const shop = new Mesh(tent, material);
  shop.position.set(at.x, y, at.z - 1.2); shop.castShadow = shop.receiveShadow = true;
  g.add(shop);
  const m = new Mesher(), k = new Kit(m, at.x, y, at.z, 0);
  k.box(0, 3.02, 0.36, 3.6, 0.62, 0.08, 'polos', new Color(0x7a1f1a)); k.text('WARUNG ASEP', 0, 3.17, 0.44, 0.34, 0.04, new Color(0xffe2a0), 0.25);
  for (const [x, z] of [[-7, -3], [7, -3], [7, 7.5], [-7, 7.5]]) k.beam([x, 0, z], [x, 4.4, z], 0.09, new Color(0x5b4632));
  const paint = attribute<'vec3'>('paint', 'vec3'), sign = new MeshStandardNodeMaterial({ roughness: 0.6 });
  sign.colorNode = paint; sign.emissiveNode = paint.mul(0.35);
  g.add(new Mesh(m.geometry(), sign));
  // Untaian lampu dari tiang ke tiang
  const P: [number, number, number][] = [], wire: number[] = [], ends = [[-7, -3], [7, -3], [7, 7.5], [-7, 7.5], [-7, -3], [7, 7.5], [7, -3], [-7, 7.5]];
  for (let i = 1; i < ends.length; i++) { let was: number[] | null = null; for (let q = 0; q <= 14; q++) { const t = q / 14, p: [number, number, number] = [at.x + ends[i - 1][0] * (1 - t) + ends[i][0] * t, y + 4.35 - 4 * 0.8 * t * (1 - t), at.z + ends[i - 1][1] * (1 - t) + ends[i][1] * t]; if (was) wire.push(...was, ...p); was = p; if (q % 14) P.push(p); } }
  const glow = new MeshStandardNodeMaterial({ color: 0xffd58a, emissive: 0xffb347, emissiveIntensity: 5 }), bulbs = new InstancedMesh(new SphereGeometry(0.055, 8, 6), glow, P.length);
  P.forEach((p, i) => bulbs.setMatrixAt(i, new Matrix4().makeTranslation(...p)));
  bulbs.frustumCulled = false;
  const line = new BufferGeometry();
  line.setAttribute('position', new Float32BufferAttribute(wire, 3));
  g.add(bulbs, new LineSegments(line, new LineBasicNodeMaterial({ color: 0x17130f })));
  const lights = [[-2.5, 1], [2.5, 4.5]].map(([x, z]) => { const l = new PointLight(0xffc27a, 26, 18, 1.8); l.position.set(at.x + x, y + 3.6, at.z + z); g.add(l); return l; });
  scene.add(g);
  return () => { g.removeFromParent(); for (const l of lights) l.dispose(); line.dispose(); };
}
