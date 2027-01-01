interface Simpul { x: number; z: number; edges: { to: number; length: number }[] }
const KOTAK = 8;
/**
 * Gang dan jalan buntu: dari tiap ujung jalan ditelusuri mundur sampai simpang pertama (paling jauh `panjang` meter), lalu ditandai.
 * Warga tidak memilihnya sebagai tujuan; yang telanjur ada di dalamnya berbalik keluar.
 */
export function jalanBuntu(nodes: readonly Simpul[], panjang = 140): (x: number, z: number) => boolean {
  const tanda = new Set<string>(), cap = (x: number, z: number) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) tanda.add(`${Math.floor(x / KOTAK) + i},${Math.floor(z / KOTAK) + j}`); };
  const cabang = (i: number) => new Set(nodes[i].edges.map((e) => e.to)).size;
  nodes.forEach((n, s) => {
    if (cabang(s) !== 1) return;
    for (let lama = -1, kini = s, jauh = 0; jauh < panjang;) {
      const e = nodes[kini].edges.find((q) => q.to !== lama); if (!e) break;
      const a = nodes[kini], b = nodes[e.to], simpang = cabang(e.to) > 2, sampai = simpang ? e.length - 24 : e.length; // mulut gangnya masih bagian jalan besar
      for (let t = 0; t <= Math.max(sampai, 0); t += KOTAK / 2) cap(a.x + ((b.x - a.x) * t) / e.length, a.z + ((b.z - a.z) * t) / e.length);
      if (simpang || cabang(e.to) < 2) break;
      jauh += e.length; lama = kini; kini = e.to;
    }
    cap(n.x, n.z);
  });
  return (x, z) => tanda.has(`${Math.floor(x / KOTAK)},${Math.floor(z / KOTAK)}`);
}
