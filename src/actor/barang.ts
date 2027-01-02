import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CapsuleGeometry, Color, CylinderGeometry, DoubleSide, Group, LatheGeometry, Mesh, MeshBasicNodeMaterial, MeshStandardNodeMaterial, SphereGeometry, TorusGeometry, Vector2 } from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, float, fract, mix, modelWorldMatrix, positionGeometry, sin, smoothstep, time, uv, vec3, vec4 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Benda kecil yang dipegang atau diletakkan orang saat berkegiatan. Satu benda = satu geometri berwarna, satu panggilan gambar. */
type G = BufferGeometry;
const tint = (g: G, c: number): G => {
  const o = g.index ? g.toNonIndexed() : g, n = o.getAttribute('position').count, k = new Color(c), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) k.toArray(a, i * 3);
  o.setAttribute('color', new BufferAttribute(a, 3)); o.deleteAttribute('uv');
  return o;
};
const lathe = (p: [number, number][], c: number, n = 20): G => tint(new LatheGeometry(p.map(([x, y]) => new Vector2(x, y)), n), c);
const ball = (x: number, y: number, z: number, r: number, c: number, sy = 1, sx = 1, sz = 1): G => tint(new SphereGeometry(r, 14, 9).scale(sx, sy, sz).translate(x, y, z), c);
const grain = (x: number, y: number, z: number, r: number, c: number): G => tint(new SphereGeometry(r, 5, 4).scale(1, 0.65, 1.6).rotateY(x * 900).translate(x, y, z), c);
const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: number, turn = 0): G => tint(new BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z), c);
/** Batang sepanjang +Z dari z0 ke z1. */
const rod = (r: number, z0: number, z1: number, c: number, y = 0, x = 0, r1 = r): G => tint(new CylinderGeometry(r1, r, z1 - z0, 8).rotateX(Math.PI / 2).translate(x, y, (z0 + z1) / 2), c);
const spread = (n: number, f: (i: number, a: number, r: number) => G): G[] => Array.from({ length: n }, (_, i) => f(i, i * 2.4, Math.sqrt((i + 0.5) / n)));
const RICE = 0xf6f1e4, STEEL = 0xb9bec3, LEAF = 0x4f8a3a, CHILI = 0xc7301f, BROTH = 0xb0622a, CHINA = 0xf4f3ee;
/** Nasi di piring dengan telur, sambal, dan lalap. */
const rice = (base: number, a1: number, a2: number): G[] => [ball(0.012, 0.012, 0, 0.056, base, 0.72), ...spread(110, (i, a, r) => grain(0.012 + Math.sin(a) * r * 0.056, 0.012 + Math.sqrt(1 - r * r) * 0.041, Math.cos(a) * r * 0.056, 0.0036, [base, a1, base, a2][i % 4])), ball(-0.05, 0.022, 0.03, 0.028, 0xfdfaf0, 0.32), ball(-0.05, 0.029, 0.03, 0.012, 0xf0a22a, 0.55), ball(-0.05, 0.016, -0.04, 0.017, CHILI, 0.5), ...spread(7, (_, a, r) => ball(0.05 + Math.sin(a) * r * 0.022, 0.018, -0.056 + Math.cos(a) * r * 0.014, 0.012, LEAF, 0.3, 1.5, 0.8))];
const bowl = (r: number, h: number, c: number, rim: number): G[] => [lathe([[0.001, 0], [r * 0.5, 0], [r * 0.52, h * 0.1], [r * 0.86, h * 0.55], [r, h], [r * 0.95, h], [r * 0.8, h * 0.56], [r * 0.45, h * 0.16], [0.001, h * 0.14]], c), tint(new TorusGeometry(r * 0.985, r * 0.03, 6, 22).rotateX(Math.PI / 2).translate(0, h, 0), rim)];

const PARTS = {
  piring: () => [lathe([[0.001, 0], [0.065, 0], [0.075, 0.006], [0.118, 0.02], [0.121, 0.024], [0.112, 0.022], [0.07, 0.01], [0.001, 0.008]], 0xcfe0ea, 26), tint(new TorusGeometry(0.112, 0.0016, 4, 26).rotateX(Math.PI / 2).translate(0, 0.0235, 0), 0x3a6aa8)],
  /** Isi piring: nasi, telur, sambal, lalap. Menyusut saat dimakan. */
  nasi: () => rice(RICE, 0xe7dfc8, 0xfffdf4),
  nasigoreng: () => rice(0xcf9450, 0xb97a38, 0xe0b06a),
  mangkuk: () => bowl(0.078, 0.062, CHINA, 0xc7362b),
  mangkukbiru: () => bowl(0.078, 0.062, 0xe9f0f4, 0x2f66a8),
  /** Baso aci dan cuanki berkuah. */
  kuah: () => [lathe([[0.001, 0.049], [0.07, 0.049]], BROTH, 22), ball(0.024, 0.053, 0.014, 0.017, 0xd9cdb4, 0.8), ball(-0.022, 0.052, 0.024, 0.016, 0xcbbd9f, 0.8), ball(-0.012, 0.052, -0.028, 0.017, 0xe0d5bd, 0.8), box(0.032, 0.054, -0.026, 0.022, 0.012, 0.022, 0xd9a24e, 0.5), ...spread(9, (i, a, r) => ball(Math.sin(a) * r * 0.055, 0.0515, Math.cos(a) * r * 0.055, 0.0045, i % 3 ? LEAF : CHILI, 0.4)), box(-0.045, 0.056, -0.008, 0.03, 0.004, 0.026, 0xe6c06a, 0.9)],
  mi: () => [lathe([[0.001, 0.046], [0.069, 0.046]], 0xc98a3a, 22), ...spread(13, (i, a, r) => tint(new TorusGeometry(0.016 + (i % 4) * 0.006, 0.0028, 4, 12, 4.6).rotateX(Math.PI / 2 + Math.sin(i) * 0.35).rotateY(a).translate(Math.sin(a) * r * 0.036, 0.05 + (i % 3) * 0.004, Math.cos(a) * r * 0.036), 0xf0cd6c)), ball(0.02, 0.056, 0.02, 0.022, 0xfaf6ea, 0.4), ball(0.02, 0.063, 0.02, 0.01, 0xf0a22a, 0.6), ...spread(5, (_, a, r) => ball(Math.sin(a) * r * 0.05, 0.056, Math.cos(a) * r * 0.05, 0.007, LEAF, 0.4, 1.5))],
  sendok: () => [rod(0.0035, -0.06, 0.09, STEEL, 0, 0, 0.0028), ball(0, -0.001, 0.112, 0.02, STEEL, 0.3, 0.85, 1.25)],
  suap: () => [ball(0, 0.007, 0.112, 0.015, RICE, 0.6, 0.9, 1.2)],
  suapkuah: () => [ball(0, 0.006, 0.112, 0.013, 0xd9cdb4, 0.8), ball(0, 0.003, 0.112, 0.016, BROTH, 0.2, 0.9, 1.2)],
  gelas: () => [lathe([[0.001, 0.004], [0.028, 0.004], [0.034, 0.1], [0.0315, 0.1], [0.026, 0.01], [0.001, 0.01]], 0xdfeae8, 18)],
  teh: () => [lathe([[0.0258, 0.009], [0.031, 0.08], [0.001, 0.08]], 0xa04a12, 18)],
  cangkir: () => [lathe([[0.001, 0], [0.036, 0], [0.04, 0.08], [0.0375, 0.08], [0.033, 0.006], [0.001, 0.006]], 0x7fae8f, 18), tint(new TorusGeometry(0.0392, 0.0022, 5, 18).rotateX(Math.PI / 2).translate(0, 0.08, 0), 0x24463a), lathe([[0.001, 0.066], [0.036, 0.066]], 0x5a2c10, 16)],
  botol: () => [lathe([[0.001, 0], [0.031, 0], [0.033, 0.01], [0.033, 0.13], [0.03, 0.15], [0.013, 0.18], [0.013, 0.198], [0.001, 0.198]], 0xbfe0ec, 18), lathe([[0.0338, 0.055], [0.0338, 0.105]], 0x2a78c8, 18), lathe([[0.0145, 0.186], [0.0145, 0.204], [0.001, 0.204]], 0x2a78c8, 12)],
  kopi: () => [lathe([[0.001, 0], [0.029, 0], [0.039, 0.115], [0.001, 0.115]], 0xc79a6c, 18), lathe([[0.041, 0.112], [0.041, 0.121], [0.033, 0.132], [0.001, 0.132]], 0xf6f2ea, 18), lathe([[0.034, 0.035], [0.0372, 0.078]], 0x3a2a20, 18), tint(new CylinderGeometry(0.003, 0.003, 0.11, 6).rotateX(0.2).translate(0.01, 0.17, 0.01), 0x2d6a48)],
  goyobod: () => [lathe([[0.001, 0], [0.03, 0], [0.014, 0.012], [0.03, 0.035], [0.052, 0.085], [0.049, 0.085], [0.026, 0.036], [0.001, 0.03]], 0xe6f1f2, 20), ...spread(12, (i, a, r) => ball(Math.sin(a) * r * 0.036, 0.083 + (1 - r) * 0.026, Math.cos(a) * r * 0.036, 0.012, [0xffffff, 0xf7b8c4, 0xf4efe0, 0x9ec77a, 0xc9743a][i % 5], 0.8))],
  /** Sate: daging di tusukan, ujungnya +Z. */
  sate: () => [rod(0.0018, -0.1, 0.125, 0xd9b47a), ...[0.03, 0.056, 0.082, 0.108].map((z, i) => ball(0, 0, z, 0.0125, i % 2 ? 0x6b2f16 : 0x7d3a1a, 0.85, 1, 1.05))],
  satekosong: () => [rod(0.0018, -0.1, 0.125, 0xd9b47a)],
  pincuk: () => [box(0, 0.002, 0, 0.17, 0.004, 0.13, 0x4d8636), box(0, 0.006, 0, 0.15, 0.004, 0.11, 0xb98a5a), ...[-0.045, -0.02, 0.005, 0.03].flatMap((x) => [rod(0.0018, -0.1, 0.1, 0xd9b47a, 0.016, x), ...[-0.02, 0.005, 0.03, 0.055].map((z) => ball(x, 0.017, z, 0.0115, 0x74351a, 0.85))]), ball(0.058, 0.012, 0.02, 0.018, CHILI, 0.4)],
  kerupuk: () => [ball(0, 0, 0.02, 0.027, 0xe3b264, 0.35, 1, 1.25), ...spread(9, (_, a, r) => ball(Math.sin(a) * r * 0.024, 0.006, 0.02 + Math.cos(a) * r * 0.03, 0.006, 0xf0cd8c))],
  burayot: () => [ball(0, -0.004, 0.022, 0.022, 0x8a4a18, 1.15, 1, 1.05), ball(0, 0.016, 0.018, 0.012, 0xa5602a, 0.9)],
  dodol: () => [tint(new CylinderGeometry(0.012, 0.012, 0.062, 8).rotateX(Math.PI / 2).translate(0, 0, 0.022), 0x4a2412), box(0, 0, -0.012, 0.027, 0.026, 0.026, 0xf0d27a)],
  bungkus: () => [box(0, 0.055, 0, 0.1, 0.11, 0.045, 0xd8b98a), box(0, 0.112, 0, 0.104, 0.006, 0.05, 0xc7a372), box(0, 0.06, 0.0232, 0.06, 0.04, 0.001, 0xb3362c)],
  popcorn: () => [lathe([[0.001, 0], [0.04, 0], [0.055, 0.13], [0.001, 0.13]], 0xc8202c, 10), ...spread(22, (i, a, r) => ball(Math.sin(a) * r * 0.045, 0.133 + (1 - r) * 0.025, Math.cos(a) * r * 0.045, 0.011, i % 3 ? 0xfaf0c8 : 0xf0d27a))],
  uang: () => [box(0, 0, 0.045, 0.066, 0.0012, 0.14, 0x4f9a86), box(0.004, 0.0014, 0.047, 0.064, 0.001, 0.14, 0x57a893), box(0, 0.0022, 0.045, 0.03, 0.0006, 0.06, 0xe6efe2)],
  // Dapur
  talenan: () => [box(0, 0.009, 0, 0.32, 0.018, 0.21, 0xc79a62), box(0, 0.0185, 0, 0.3, 0.001, 0.19, 0xd4ab74), rod(0.012, 0, 0.001, 0x5a3a20, 0.01, 0.14)],
  pisau: () => [box(0, 0, -0.045, 0.02, 0.022, 0.1, 0x2a221c), box(0, -0.012, 0.09, 0.0022, 0.042, 0.175, 0xd5dade)],
  bawang: () => [ball(0, 0.022, 0, 0.026, 0x9a3a52, 0.85), ball(0, 0.022, 0.0262, 0.004, 0xe6d8b8), ball(0.055, 0.018, 0.012, 0.02, 0xa8455c, 0.9), rod(0.0055, -0.035, 0.035, CHILI, 0.024, 0.09), rod(0.005, -0.03, 0.03, LEAF, 0.024, 0.106)],
  irisan: () => spread(18, (i, a, r) => tint(new TorusGeometry(0.007 + (i % 3) * 0.002, 0.0018, 4, 9).rotateX(Math.PI / 2 + (i % 4) * 0.15).translate(Math.sin(a) * r * 0.045, 0.022 + (i % 4) * 0.003, Math.cos(a) * r * 0.04), [0xd9a0b4, 0xe9c9d4, CHILI, 0xcf8aa4][i % 4])),
  wajan: () => [lathe([[0.001, 0], [0.06, 0.006], [0.13, 0.04], [0.165, 0.085], [0.161, 0.087], [0.126, 0.045], [0.058, 0.012], [0.001, 0.008]], 0x25282b, 28), rod(0.011, 0.16, 0.34, 0x1b1410, 0.09), rod(0.006, 0.15, 0.17, STEEL, 0.085)],
  panci: () => [lathe([[0.001, 0], [0.105, 0], [0.11, 0.01], [0.11, 0.11], [0.115, 0.113], [0.106, 0.113], [0.105, 0.012], [0.001, 0.01]], STEEL, 26), box(0.13, 0.088, 0, 0.045, 0.012, 0.03, 0x1b1410), box(-0.13, 0.088, 0, 0.045, 0.012, 0.03, 0x1b1410), lathe([[0.001, 0.085], [0.104, 0.085]], 0xc98a3a, 24)],
  spatula: () => [rod(0.008, -0.12, 0.03, 0x1b1410), rod(0.0045, 0.02, 0.2, STEEL), box(0, 0, 0.235, 0.07, 0.003, 0.08, STEEL)],
  /** Nasi goreng dan bumbu di wajan. */
  masakan: () => [lathe([[0.001, 0.046], [0.07, 0.042], [0.108, 0.03]], 0xb9803f, 22), ...spread(230, (i, a, r) => grain(Math.sin(a) * r * 0.104, 0.045 - r * r * 0.012 + (i % 4) * 0.002, Math.cos(a) * r * 0.104, i % 7 && i % 11 && i % 13 ? 0.0043 : 0.0062, i % 13 === 0 ? CHILI : i % 11 === 0 ? LEAF : i % 7 === 0 ? 0xf0c24a : [0xcf9450, 0xb97a38, 0xe0b06a][i % 3]))],
  mienamel: () => spread(26, (i, a, r) => tint(new TorusGeometry(0.02 + (i % 4) * 0.006, 0.003, 4, 12, 4.8).rotateX(Math.PI / 2 + Math.sin(i) * 0.4).rotateY(a).translate(Math.sin(a) * r * 0.06, 0.087 + (i % 3) * 0.004, Math.cos(a) * r * 0.06), 0xf0cd6c)),
  telur: () => [ball(0, 0, 0, 0.022, 0xd9a57a, 1.28)],
  // Mandi
  gayung: () => [...bowl(0.066, 0.085, 0x2f86c9, 0x2670aa), rod(0.011, 0.06, 0.2, 0x2f86c9, 0.075), lathe([[0.001, 0.06], [0.058, 0.06]], 0x9fd3ea, 18)],
  sikat: () => [rod(0.0045, -0.07, 0.08, 0xe04a6a), box(0, 0.008, 0.075, 0.009, 0.012, 0.026, 0xffffff), ball(0, 0.017, 0.075, 0.007, 0xeaf8ff, 0.7, 1, 1.7)],
  handuk: () => [tint(new SphereGeometry(0.122, 18, 10, 0, 6.2832, 0, 1.75).scale(1, 0.92, 1.08).translate(0, -0.1, 0), 0x7fb2cf), ...[-1, 1].map((q) => tint(new CapsuleGeometry(0.05, 0.13, 4, 12).scale(0.42, 1, 1.25).rotateZ(q * 0.1).translate(q * 0.118, -0.17, 0.01), 0x74a8c6))],
  // Santai
  remote: () => [box(0, 0, 0.035, 0.042, 0.017, 0.155, 0x1c1e22), ...Array.from({ length: 12 }, (_, i) => box(-0.012 + (i % 3) * 0.012, 0.0095, 0.0 + Math.floor(i / 3) * 0.018, 0.007, 0.003, 0.008, i === 11 ? 0xd8322c : 0xc9ccd0))],
  // Khas Garut
  /** Pengaduk dodol dari kayu: ujung dayungnya di +Z. */
  dayung: () => [rod(0.017, -0.5, 0.78, 0xa87a48), box(0, 0, 0.86, 0.1, 0.022, 0.26, 0x9a6c3c)],
  mesin: () => [box(0, 0, 0, 0.036, 0.032, 0.13, 0x1c1e22), box(0, 0, 0.075, 0.042, 0.018, 0.03, STEEL), box(0, 0.0165, -0.01, 0.016, 0.003, 0.05, 0xc8202c)],
  sisir: () => [box(0, 0, 0.04, 0.006, 0.012, 0.17, 0x1c1c1e), ...Array.from({ length: 20 }, (_, i) => box(0, -0.014, -0.035 + i * 0.008, 0.004, 0.02, 0.003, 0x1c1c1e))],
  gunting: () => [...[-1, 1].flatMap((s) => [rod(0.0045, 0.01, 0.12, STEEL, 0, s * 0.006, 0.001), tint(new TorusGeometry(0.014, 0.004, 5, 12).rotateX(Math.PI / 2).translate(s * 0.016, 0, -0.03), 0x1c1c1e), rod(0.004, -0.02, 0.02, 0x1c1c1e, 0, s * 0.009)])],
  semprot: () => [lathe([[0.001, -0.12], [0.034, -0.12], [0.036, -0.03], [0.014, 0], [0.001, 0]], 0x4aa3d8, 16), box(0, 0.02, 0.02, 0.026, 0.03, 0.07, 0xf2f2f2), box(0, -0.01, 0.045, 0.01, 0.045, 0.012, 0xf2f2f2)],
  silet: () => [box(0, 0, -0.04, 0.014, 0.02, 0.12, 0x6a3a1c), box(0, 0, 0.06, 0.002, 0.018, 0.09, STEEL)],
  jukut: () => spread(26, (i, a, r) => tint(new CylinderGeometry(0.0012, 0.003, 0.24 + (i % 5) * 0.02, 4).translate(0, 0.1, 0).rotateX(Math.sin(a) * r * 0.5 + 0.9).rotateZ(Math.cos(a) * r * 0.5), i % 3 ? 0x5c9a34 : 0x7fb548)),
  // Pekerjaan warga
  sandal: () => [-1, 1].flatMap((q) => [box(q * 0.075, 0.008, 0, 0.09, 0.018, 0.25, 0x2a66b8, q * 0.12), box(q * 0.075, 0.03, 0.045, 0.085, 0.012, 0.018, 0xf2ead2, q * 0.5)]),
  petasan: () => [tint(new CylinderGeometry(0.018, 0.018, 0.09, 8), 0xc8202c), tint(new CylinderGeometry(0.003, 0.003, 0.05, 4).translate(0, 0.066, 0), 0xe8dcb0)],
  /** Helm terbalik di genggaman, dan gumpalan dodol lempar. */
  helm: () => [lathe([[0.001, -0.3], [0.07, -0.285], [0.12, -0.235], [0.138, -0.165], [0.14, -0.09], [0.126, -0.085], [0.122, -0.16], [0.001, -0.27]], 0xc8202c, 20), box(0, -0.16, 0.132, 0.16, 0.075, 0.02, 0x14181c), rod(0.006, -0.1, 0.1, 0x1b1b1d, -0.03)],
  gumpal: () => [ball(0, 0, 0, 0.05, 0x4a2412, 0.8), ball(0.03, 0.012, 0.01, 0.03, 0x5b2f18), ball(-0.022, -0.01, 0.024, 0.032, 0x3f1d0e)],
  sapu: () => [tint(new CylinderGeometry(0.012, 0.012, 1.15, 8).translate(0, -0.28, 0), 0xc9a25e), ...Array.from({ length: 16 }, (_, i) => tint(new CylinderGeometry(0.003, 0.0045, 0.36, 4).rotateX(Math.sin(i * 2.4) * 0.17).rotateZ(Math.cos(i * 2.4) * 0.26).translate(Math.cos(i * 2.4) * -0.03, -1.0, Math.sin(i * 2.4) * 0.03), 0x8a6a34)), tint(new TorusGeometry(0.02, 0.007, 5, 10).rotateX(Math.PI / 2).translate(0, -0.85, 0), 0xb3362c)],
  hihid: () => [rod(0.007, -0.1, 0.1, 0xb98d4e), box(0, 0, 0.15, 0.2, 0.006, 0.17, 0xd9b978), ...Array.from({ length: 6 }, (_, i) => box(-0.08 + i * 0.032, 0.0035, 0.15, 0.012, 0.002, 0.168, 0xb98d4e))],
  kunci: () => [rod(0.008, -0.05, 0.11, STEEL), tint(new TorusGeometry(0.016, 0.006, 6, 12, 4.8).rotateX(Math.PI / 2).rotateY(0.6).translate(0, 0, 0.125), STEEL)],
  catur: () => Array.from({ length: 64 }, (_, i) => box(-0.14 + (i % 8) * 0.04, 0, -0.14 + Math.floor(i / 8) * 0.04, 0.04, 0.02, 0.04, (i + Math.floor(i / 8)) % 2 ? 0x5a3a20 : 0xe6cf9e)).concat(spread(18, (i, a, r) => lathe([[0.012, 0.01], [0.007, 0.022], [0.009, 0.045 + (i % 3) * 0.01], [0.001, 0.052 + (i % 3) * 0.01]], i % 2 ? 0x1d1a17 : 0xf4efe2, 8).translate(Math.round(Math.sin(a) * r * 3.4) * 0.04 + 0.02, 0, Math.round(Math.cos(a) * r * 3.4) * 0.04 + 0.02))),
  bola: () => [ball(0, 0, 0, 0.11, 0xf4f4f0), ...spread(11, (_, a, r) => ball(Math.sin(a) * r * 0.098, (r - 0.5) * 0.13, Math.cos(a) * r * 0.098, 0.028, 0x23262a, 0.9))],
  /** Lidah api kayu bakar: jingga di luar, kuning di dalam, tingginya tidak rata. */
  apikayu: () => Array.from({ length: 16 }, (_, i) => { const luar = i < 9, a = i * 2.4, r = luar ? 0.022 + ((i * 7) % 5) * 0.007 : 0.008 + (i % 3) * 0.008, t = (luar ? 0.05 : 0.034) + ((i * 5) % 4) * 0.009; return tint(new CylinderGeometry(0, luar ? 0.013 : 0.009, t, 6).rotateZ(Math.sin(i * 3.1) * 0.22).translate(Math.sin(a) * r * 1.3, t / 2, Math.cos(a) * r), luar ? (i % 2 ? 0xff6a14 : 0xf2480c) : 0xffc43a); }),
  api: () => Array.from({ length: 14 }, (_, i) => tint(new CylinderGeometry(0, 0.008, 0.03, 5).translate(Math.sin(i * 0.449) * 0.055, 0.013, Math.cos(i * 0.449) * 0.055), 0x4aa8ff)),
} satisfies Record<string, () => G[]>;
export type Barang = keyof typeof PARTS;

const cache = new Map<Barang, G>();
let dull: MeshStandardNodeMaterial | null = null, shiny: MeshStandardNodeMaterial, clear: MeshStandardNodeMaterial, flame: MeshBasicNodeMaterial;
const SHINY = new Set<Barang>(['gunting', 'silet', 'sendok', 'spatula', 'panci', 'pisau', 'kunci']), CLEAR = new Set<Barang>(['gelas', 'botol']), BIG = new Set<Barang>(['sapu', 'bola', 'talenan', 'wajan', 'panci', 'piring']);

export function barang(name: Barang): Mesh {
  if (!dull) {
    dull = new MeshStandardNodeMaterial({ roughness: 0.55, vertexColors: true });
    shiny = new MeshStandardNodeMaterial({ roughness: 0.28, metalness: 0.75, vertexColors: true, side: DoubleSide });
    clear = new MeshStandardNodeMaterial({ roughness: 0.08, vertexColors: true, transparent: true, opacity: 0.42, side: DoubleSide, depthWrite: false });
    flame = new MeshBasicNodeMaterial({ vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false });
    flame.positionNode = positionGeometry.mul(vec3(1, sin(time.mul(31).add(positionGeometry.x.mul(170))).mul(0.18).add(1), 1));
  }
  let g = cache.get(name);
  if (!g) { g = mergeGeometries(PARTS[name]())!; cache.set(name, g); }
  const m = new Mesh(g, name === 'api' ? flame : SHINY.has(name) ? shiny : CLEAR.has(name) ? clear : dull);
  m.castShadow = BIG.has(name); m.receiveShadow = true;
  return m;
}
export const susun = (...names: Barang[]): Group => { const g = new Group(); for (const n of names) g.add(barang(n)); return g; };

let quads: G | null = null;
const vapour = new Map<string, MeshBasicNodeMaterial>(), veil = (m: MeshBasicNodeMaterial): Mesh => { const q = new Mesh(quads!, m); q.frustumCulled = false; return q; };
/** Uap naik atau percikan air: beberapa bidang kecil menghadap kamera, digerakkan di GPU. */
export function uap(kind: 'uap' | 'air' | 'asap' = 'uap'): Mesh {
  if (!quads) {
    const n = 16, pos: number[] = [], id: number[] = [], st: number[] = [], idx: number[] = [];
    for (let i = 0; i < n; i++) { for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(u, v, 0); st.push((u + 1) / 2, (v + 1) / 2); id.push(i / n); } idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }
    quads = new BufferGeometry();
    quads.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3)); quads.setAttribute('uv', new BufferAttribute(new Float32Array(st), 2)); quads.setAttribute('urut', new BufferAttribute(new Float32Array(id), 1)); quads.setIndex(idx);
  }
  const old = vapour.get(kind);
  if (old) return veil(old);
  const water = kind === 'air', m = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const id = attribute<'float'>('urut', 'float'), age = fract(time.mul(water ? 1.7 : 0.42).add(id)), h = fract(sin(id.mul(91.7)).mul(437.5)), turn = id.mul(39);
  const c = water ? vec3(sin(turn).mul(age).mul(0.16), age.mul(h.mul(0.5).add(0.25)).sub(age.mul(age).mul(1.1)), sin(turn.add(1.57)).mul(age).mul(0.16)) : vec3(sin(turn.add(age.mul(3))).mul(0.035), age.mul(kind === 'asap' ? 0.75 : 0.38), sin(turn.mul(1.7)).mul(0.03));
  const s = water ? float(0.011) : mix(float(0.022), float(kind === 'asap' ? 0.15 : 0.09), age), mv = cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(c, 1));
  m.vertexNode = cameraProjectionMatrix.mul(mv.add(vec4(positionGeometry.xy.mul(s), 0, 0)));
  const d = uv().sub(0.5).length().mul(2);
  m.colorNode = water ? vec3(0.72, 0.88, 0.96) : kind === 'asap' ? vec3(0.62) : vec3(0.95);
  m.opacityNode = smoothstep(1, water ? 0.55 : 0.05, d).mul(water ? float(0.8) : sin(age.mul(3.1416)).mul(kind === 'asap' ? 0.13 : 0.075));
  vapour.set(kind, m);
  return veil(m);
}
