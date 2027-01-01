import { BufferAttribute, BufferGeometry, BoxGeometry, CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';

const COLORS = [0x1d2330, 0x7d1f26, 0x24523f, 0x2c4c86, 0xc7a13a];
let canopy: BufferGeometry | null = null, shaft: CylinderGeometry, grip: CylinderGeometry, slab: BoxGeometry;
const cloth: MeshStandardNodeMaterial[] = [];
let metal: MeshStandardNodeMaterial, dark: MeshStandardNodeMaterial;
export const UMBRELLA = { radius: 0.56, top: 0.78 };

function prepare(): void {
  if (canopy) return;
  // Kain delapan bilah: cekung di antara rusuk, tepinya melengkung ke dalam.
  const seg = 32, rows = 7, pos: number[] = [0, UMBRELLA.top, 0], idx: number[] = [];
  for (let r = 1; r <= rows; r++) for (let s = 0; s < seg; s++) {
    const t = r / rows, a = (s / seg) * Math.PI * 2, rib = Math.abs(Math.cos(a * 4)), w = UMBRELLA.radius * t * (1 - (1 - rib) * 0.09 * t);
    pos.push(Math.sin(a) * w, UMBRELLA.top - 0.235 * t ** 1.9 - (1 - rib) * 0.018 * t, Math.cos(a) * w);
  }
  for (let s = 0; s < seg; s++) idx.push(0, 1 + s, 1 + ((s + 1) % seg));
  for (let r = 0; r < rows - 1; r++) for (let s = 0; s < seg; s++) { const a = 1 + r * seg + s, b = 1 + r * seg + ((s + 1) % seg); idx.push(a, a + seg, b, b, a + seg, b + seg); }
  canopy = new BufferGeometry();
  canopy.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  canopy.setIndex(idx);
  canopy.computeVertexNormals();
  shaft = new CylinderGeometry(0.005, 0.005, 0.86, 6);
  shaft.translate(0, 0.39, 0);
  grip = new CylinderGeometry(0.014, 0.012, 0.13, 8);
  slab = new BoxGeometry(0.072, 0.148, 0.009);
  for (const c of COLORS) cloth.push(new MeshStandardNodeMaterial({ color: c, roughness: 0.42, side: DoubleSide }));
  metal = new MeshStandardNodeMaterial({ color: 0x9a9da1, roughness: 0.35, metalness: 0.8 });
  dark = new MeshStandardNodeMaterial({ color: 0x15161a, roughness: 0.25 });
}

export function umbrella(n = Math.floor(Math.random() * COLORS.length)): Group {
  prepare();
  const g = new Group(), top = new Mesh(canopy!, cloth[n % COLORS.length]);
  top.castShadow = true;
  g.add(top, new Mesh(shaft, metal), new Mesh(grip, dark));
  return g;
}
export function phone(): Group {
  prepare();
  const g = new Group(), m = new Mesh(slab, dark);
  m.position.set(0, 0.03, 0.02);
  m.rotation.x = -0.75;
  g.add(m);
  return g;
}

let bag: BufferGeometry[] | null = null;
const plastic: MeshStandardNodeMaterial[] = [];
/** Kantong kresek berisi dodol: badan mengerut, dua telinga pegangan, isinya menonjol. Titik nol = pegangan di tangan. */
export function kresek(n = Math.floor(Math.random() * 3)): Group {
  if (!bag) {
    const sheet = (wall: (u: number, v: number) => [number, number, number], nu: number, nv: number, closed: boolean): BufferGeometry => {
      const pos: number[] = [], idx: number[] = [], w = closed ? nu : nu + 1;
      for (let j = 0; j <= nv; j++) for (let i = 0; i < w; i++) pos.push(...wall(i / nu, j / nv));
      for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * w + i, b = j * w + ((i + 1) % w), c = a + w, d = b + w; idx.push(a, c, b, b, c, d); }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); g.setIndex(idx); g.computeVertexNormals();
      return g;
    };
    const crease = (a: number, v: number) => Math.sin(a * 5 + v * 9) * 0.006 + Math.sin(a * 9 - v * 14) * 0.004 + Math.sin(a * 17 + v * 5) * 0.0025;
    const body = sheet((u, v) => {
      const a = u * Math.PI * 2, top = 1 - v, fill = Math.sin(Math.min(v * 1.25, 1) * Math.PI * 0.5), shut = v > 0.93 ? 1 - ((v - 0.93) / 0.07) ** 2 * 0.95 : 1;
      const rx = (0.055 + fill * 0.062) * shut + crease(a, v), rz = (0.018 + fill * 0.052) * shut + crease(a + 2, v) * 0.8;
      return [Math.cos(a) * rx, -0.115 - v * 0.235 - (top < 0.05 ? 0 : 0) - Math.cos(a) ** 2 * (1 - v) * -0.018, Math.sin(a) * rz];
    }, 28, 14, true);
    const ear = (s: number) => sheet((u, v) => { const t = v * Math.PI, w = 0.012 + Math.abs(Math.cos(t)) * 0.012; return [Math.cos(t) * 0.05 + (u - 0.5) * w * 0.4, -0.115 + Math.sin(t) * 0.118 - 0.004, s * (0.018 * Math.abs(Math.cos(t)) + 0.004) + (u - 0.5) * w]; }, 3, 12, false);
    bag = [body, ear(1), ear(-1)];
    for (const [c, o] of [[0xc9242b, 0.95], [0x16181b, 0.97], [0xe9ecef, 0.9]] as const) plastic.push(new MeshStandardNodeMaterial({ color: c, roughness: 0.32, side: DoubleSide, transparent: false, opacity: o }));
  }
  const g = new Group();
  for (const b of bag) { const m = new Mesh(b, plastic[n % 3]); m.castShadow = true; g.add(m); }
  return g;
}
