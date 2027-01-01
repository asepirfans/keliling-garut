/**
 * Aturan tarung domba, tanpa gambar dan tanpa suara supaya bisa diuji dan diadu otomatis.
 * Dua domba selalu saling menghadap; yang mengendalikannya (pemain atau otak lawan) hanya memberi `Niat`.
 */
export type Gerak = 'sundul' | 'sabet' | 'isi' | 'seruduk' | 'kelit' | 'ngamuk';
export interface Niat { maju: number; samping: number; sundul?: boolean; sabet?: boolean; /** Tombol seruduk ditahan. */ isi?: boolean; tahan?: boolean; kelit?: boolean; ngamuk?: boolean }
export interface Petarung {
  x: number; z: number; yaw: number; vx: number; vz: number;
  nyawa: number; penuh: number; napas: number; amarah: number;
  /** Sisa kekuatan tanduk kiri dan kanan, 0-1; nol = patah. */
  tanduk: [number, number];
  kuat: number; gesit: number;
  aksi: { id: Gerak; t: number; kena: boolean; isi: number; dx: number; dz: number; kali: number } | null;
  /** Detik sejak mulai bertahan; -1 kalau tidak. */
  tahan: number; pusing: number; kebal: number;
  /** Gerakan yang baru kena, untuk jurus gabungan. */
  rangkai: string[]; sisa: number;
  hitung: { kena: number; jurus: number; kelid: number };
}
export type Kejadian =
  | { id: 'mulai'; oleh: 0 | 1; gerak: Gerak }
  | { id: 'kena'; oleh: 0 | 1; gerak: Gerak; luka: number; x: number; z: number; dx: number; dz: number; jurus: string | null; tahan: boolean }
  | { id: 'kelid'; oleh: 0 | 1; x: number; z: number }
  | { id: 'beradu'; menang: 0 | 1 | -1; x: number; z: number; keras: number }
  | { id: 'patah'; siapa: 0 | 1; sisi: 0 | 1 }
  | { id: 'pagar'; siapa: 0 | 1; x: number; z: number }
  | { id: 'luput'; oleh: 0 | 1 }
  | { id: 'roboh'; siapa: 0 | 1 };

/** Jurus gabungan: urutan yang harus masuk, nama, dan pengali lukanya. */
export const JURUS: { urut: string; nama: string; kali: number; cara: string }[] = [
  { urut: 'sundul sundul sabet', nama: 'Cikuray Rungkad', kali: 1.8, cara: 'Sundul, sundul, sabet' },
  { urut: 'sundul sabet seruduk', nama: 'Papandayan Bitu', kali: 1.7, cara: 'Sundul, sabet, seruduk' },
  { urut: 'kelid sabet', nama: 'Tanduk Malik', kali: 1.9, cara: 'Tahan pas kena, lalu sabet' },
  { urut: 'kelit seruduk', nama: 'Belut Bagendit', kali: 1.6, cara: 'Kelit, lalu seruduk' },
];
/** Ruang gerak badan domba di dalam pagar (m). */
export const LAPANG = 4.75;
const TEMPEL = 1.42;
const DATA: Record<'sundul' | 'sabet', { lama: number; kena: number; jauh: number; luka: number; napas: number; dorong: number; pusing: number }> = {
  sundul: { lama: 0.46, kena: 0.17, jauh: 1.85, luka: 2.9, napas: 0.07, dorong: 1.6, pusing: 0.16 }, sabet: { lama: 0.74, kena: 0.32, jauh: 1.95, luka: 4.9, napas: 0.13, dorong: 2.4, pusing: 0.34 },
};
const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);
const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export function petarung(x: number, z: number, yaw: number, q: { nyawa?: number; kuat?: number; gesit?: number; tanduk?: [number, number] } = {}): Petarung {
  const penuh = q.nyawa ?? 100;
  return { x, z, yaw, vx: 0, vz: 0, nyawa: penuh, penuh, napas: 1, amarah: 0, tanduk: [...(q.tanduk ?? [1, 1])], kuat: q.kuat ?? 1, gesit: q.gesit ?? 1, aksi: null, tahan: -1, pusing: 0, kebal: 0, rangkai: [], sisa: 0, hitung: { kena: 0, jurus: 0, kelid: 0 } };
}

export class Tarung {
  readonly a: [Petarung, Petarung];
  readonly peristiwa: Kejadian[] = [];
  waktu = 0;
  /** Pemenang; null selama masih bertarung. */
  menang: 0 | 1 | null = null;
  private readonly acak: () => number;
  constructor(satu: Petarung, dua: Petarung, acak: () => number = Math.random) { this.a = [satu, dua]; this.acak = acak; }
  get jarak(): number { const [p, q] = this.a; return Math.hypot(p.x - q.x, p.z - q.z); }

  langkah(dt: number, niat: [Niat, Niat]): void {
    if (this.menang !== null) { for (const p of this.a) { p.vx *= 1 - dt * 5; p.vz *= 1 - dt * 5; this.geser(p, dt, false); } return; }
    this.waktu += dt;
    for (const i of [0, 1] as const) this.jalan(i, niat[i], dt);
    this.pisah();
    for (const i of [0, 1] as const) this.pukul(i);
    if (this.waktu > 120) { const [p, q] = this.a; this.menang = p.nyawa / p.penuh >= q.nyawa / q.penuh ? 0 : 1; }
  }

  private mulai(i: 0 | 1, id: Gerak, napas: number, isi = 0, dx = 0, dz = 0): void {
    const p = this.a[i]; p.napas = Math.max(p.napas - napas, 0); p.tahan = -1;
    p.aksi = { id, t: 0, kena: false, isi, dx, dz, kali: 1 }; this.peristiwa.push({ id: 'mulai', oleh: i, gerak: id });
  }
  private jalan(i: 0 | 1, n: Niat, dt: number): void {
    const p = this.a[i], o = this.a[1 - i], ke = Math.atan2(o.x - p.x, o.z - p.z), g = p.aksi;
    p.pusing = Math.max(p.pusing - dt, 0); p.kebal = Math.max(p.kebal - dt, 0); p.sisa -= dt; if (p.sisa < 0) p.rangkai.length = 0;
    const lari = g && (g.id === 'seruduk' || g.id === 'ngamuk');
    if (!lari) p.yaw += clamp(angle(ke - p.yaw), -5.5 * dt, 5.5 * dt);
    const s = Math.sin(p.yaw), c = Math.cos(p.yaw); let wx = 0, wz = 0, laju = 14;
    if (p.pusing > 0) { p.aksi = null; p.tahan = -1; laju = 4.5; }
    else if (!g) {
      p.napas = Math.min(p.napas + dt * (n.tahan ? 0.05 : Math.abs(n.maju) + Math.abs(n.samping) > 0.2 ? 0.16 : 0.27), 1);
      const k = (p.napas < 0.12 ? 0.62 : 1) * p.gesit * (n.tahan ? 0.42 : 1), maju = n.maju * (n.maju > 0 ? 2.1 : 1.55) * k, samping = n.samping * 1.75 * k;
      wx = s * maju + c * samping; wz = c * maju - s * samping;
      if (n.ngamuk && p.amarah >= 1) { p.amarah = 0; p.kebal = 0.5; this.mulai(i, 'ngamuk', 0, 1, Math.sin(ke), Math.cos(ke)); }
      else if (n.kelit && p.napas > 0.1) { const arah = Math.abs(n.samping) > 0.15 ? Math.sign(n.samping) : this.acak() < 0.5 ? 1 : -1, mundur = n.maju < -0.5 && Math.abs(n.samping) < 0.3; this.mulai(i, 'kelit', 0.12, 0, mundur ? -s : c * arah, mundur ? -c : -s * arah); p.kebal = 0.3; this.ingat(p, 'kelit', 1.3); }
      else if (n.sabet && p.napas > 0.08) this.mulai(i, 'sabet', DATA.sabet.napas);
      else if (n.sundul && p.napas > 0.04) this.mulai(i, 'sundul', DATA.sundul.napas);
      else if (n.isi && p.napas > 0.1) this.mulai(i, 'isi', 0);
      else if (n.tahan) p.tahan = p.tahan < 0 ? 0 : p.tahan + dt; else p.tahan = -1;
    } else {
      g.t += dt;
      if (g.id === 'isi') {
        // Ancang-ancang sambil mundur, seperti domba sungguhan sebelum beradu.
        g.isi = Math.min(g.isi + dt / 0.95, 1); wx = -s * 1.35; wz = -c * 1.35;
        if (!n.isi && g.t > 0.16) { const isi = g.isi; this.mulai(i, 'seruduk', 0.14 + isi * 0.12, isi, Math.sin(ke), Math.cos(ke)); }
        else if (n.kelit) { p.aksi = null; }
      } else if (g.id === 'seruduk' || g.id === 'ngamuk') {
        const v = (g.id === 'ngamuk' ? 7.6 : 5.1 + g.isi * 1.9) * p.gesit, lama = g.id === 'ngamuk' ? 1.25 : 0.5 + g.isi * 0.6; laju = 16;
        // Sedikit membelok mengikuti lawan, tapi masih bisa dikelit.
        const a = Math.atan2(g.dx, g.dz), b = a + clamp(angle(ke - a), -(g.id === 'ngamuk' ? 1.7 : 0.7) * dt, (g.id === 'ngamuk' ? 1.7 : 0.7) * dt); if (!g.kena) { g.dx = Math.sin(b); g.dz = Math.cos(b); }
        p.yaw = Math.atan2(g.dx, g.dz);
        if (g.t < lama && !g.kena) { wx = g.dx * v; wz = g.dz * v; } else if (g.t > lama + 0.28 || g.kena && g.t > lama) { if (!g.kena) this.peristiwa.push({ id: 'luput', oleh: i }); p.aksi = null; }
      } else if (g.id === 'kelit') { wx = g.dx * 5.4; wz = g.dz * 5.4; laju = 22; if (g.t > 0.3) p.aksi = null; }
      else { const d = DATA[g.id], k = g.t < d.kena + 0.06 ? 2.5 : 0; wx = s * k; wz = c * k; if (g.t > d.lama) p.aksi = null; }
    }
    const e = 1 - Math.exp(-laju * dt); p.vx += (wx - p.vx) * e; p.vz += (wz - p.vz) * e;
    this.geser(p, dt, true);
  }
  private geser(p: Petarung, dt: number, tarung: boolean): void {
    p.x += p.vx * dt; p.z += p.vz * dt;
    const r = Math.hypot(p.x, p.z); if (r <= LAPANG) return;
    const nx = p.x / r, nz = p.z / r, v = p.vx * nx + p.vz * nz; p.x = nx * LAPANG; p.z = nz * LAPANG;
    if (v > 0) { p.vx -= nx * v * 1.25; p.vz -= nz * v * 1.25; }
    if (tarung && v > 4.1 && p.aksi && (p.aksi.id === 'seruduk' || p.aksi.id === 'ngamuk') && !p.aksi.kena) {
      const i = this.a.indexOf(p) as 0 | 1; p.aksi = null; p.pusing = 1.15; p.nyawa = Math.max(p.nyawa - 3, 1); this.peristiwa.push({ id: 'pagar', siapa: i, x: p.x, z: p.z }); this.retak(i, 0.07);
    }
  }
  /** Badan tidak saling tembus. */
  private pisah(): void {
    const [p, q] = this.a, dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1e-3; if (d >= TEMPEL) return;
    const k = (TEMPEL - d) / 2 / d; p.x -= dx * k; p.z -= dz * k; q.x += dx * k; q.z += dz * k;
  }
  private ingat(p: Petarung, apa: string, sisa = 1.5): void { p.rangkai.push(apa); if (p.rangkai.length > 3) p.rangkai.shift(); p.sisa = sisa; }
  /** Jurus yang selesai dengan gerakan ini. */
  private jurus(p: Petarung, apa: string): (typeof JURUS)[number] | null { const s = [...p.rangkai, apa].join(' '); return JURUS.find((q) => s.endsWith(q.urut)) ?? null; }
  /** Langkah berikutnya untuk menuntaskan jurus yang sedang dirangkai. */
  saran(i: 0 | 1): string | null { const r = this.a[i].rangkai; if (!r.length) return null; for (const q of JURUS) { const u = q.urut.split(' '); for (let n = Math.min(u.length - 1, r.length); n > 0; n--) if ((n > 1 || u.length === 2) && r.slice(-n).join(' ') === u.slice(0, n).join(' ')) return u[n]; } return null; }
  private retak(i: 0 | 1, n: number): void {
    const p = this.a[i], sisi: 0 | 1 = p.tanduk[0] > 0 && (p.tanduk[1] <= 0 || this.acak() < 0.5) ? 0 : 1; if (p.tanduk[sisi] <= 0) return;
    p.tanduk[sisi] = Math.max(p.tanduk[sisi] - n, 0);
    if (p.tanduk[sisi] <= 0) { p.nyawa = Math.max(p.nyawa - 5, 1); this.peristiwa.push({ id: 'patah', siapa: i, sisi }); }
  }
  /** Tanduk patah melemahkan pukulan. */
  private tenaga(p: Petarung): number { return p.kuat * (1 - p.tanduk.filter((t) => t <= 0).length * 0.16) * (0.72 + p.napas * 0.28); }

  private pukul(i: 0 | 1): void {
    const j = (1 - i) as 0 | 1, p = this.a[i], o = this.a[j], g = p.aksi; if (!g || g.kena || g.id === 'isi' || g.id === 'kelit' || this.menang !== null) return;
    const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz) || 1, nx = dx / d, nz = dz / d, lari = g.id === 'seruduk' || g.id === 'ngamuk', depan = Math.sin(p.yaw) * nx + Math.cos(p.yaw) * nz;
    if (lari ? d > TEMPEL + 0.14 || depan < 0.72 || g.t < 0.08 : g.t < DATA[g.id as 'sundul'].kena || d > DATA[g.id as 'sundul'].jauh || depan < 0.6) { if (!lari && g.t > DATA[g.id as 'sundul'].kena + 0.1) { g.kena = true; this.peristiwa.push({ id: 'luput', oleh: i }); } return; }
    const x = (p.x + o.x) / 2, z = (p.z + o.z) / 2, h = o.aksi;
    // Dua-duanya menyeruduk: tanduk ketemu tanduk, yang lebih bertenaga menang.
    if (lari && h && !h.kena && (h.id === 'seruduk' || h.id === 'ngamuk') && Math.sin(o.yaw) * nx + Math.cos(o.yaw) * nz < -0.6) {
      const a = (0.5 + g.isi * 0.6 + (g.id === 'ngamuk' ? 0.7 : 0)) * this.tenaga(p), b = (0.5 + h.isi * 0.6 + (h.id === 'ngamuk' ? 0.7 : 0)) * this.tenaga(o), seri = Math.abs(a - b) < 0.07, w: 0 | 1 = a > b ? i : j, l = (1 - w) as 0 | 1, L = this.a[l], W = this.a[w];
      g.kena = h.kena = true; this.peristiwa.push({ id: 'beradu', menang: seri ? -1 : w, x, z, keras: (a + b) / 2 });
      this.retak(i, 0.16); this.retak(j, 0.16); W.amarah = Math.min(W.amarah + 0.2, 1); L.amarah = Math.min(L.amarah + 0.14, 1);
      for (const q of [L, W]) { const k = (q === p ? -1 : 1) * (seri ? 2.6 : q === L ? 4.4 : 1.2); q.vx = nx * k; q.vz = nz * k; q.aksi = null; }
      if (!seri) { L.pusing = 0.75; W.hitung.kena++; this.luka(l, 5 + Math.abs(a - b) * 11); } else { L.pusing = W.pusing = 0.4; this.luka(i, 2); this.luka(j, 2); }
      return;
    }
    if (o.kebal > 0) { if (!lari) g.kena = true; return; }
    g.kena = true;
    const hadap = Math.sin(o.yaw) * nx + Math.cos(o.yaw) * nz < -0.35, tahan = o.tahan >= 0 && hadap && g.id !== 'ngamuk';
    if (tahan && o.tahan < 0.24) { // pas sekali: serangannya dipantulkan
      p.aksi = null; p.pusing = lari ? 1.15 : 0.8; p.vx = -nx * 2.6; p.vz = -nz * 2.6; o.hitung.kelid++; o.amarah = Math.min(o.amarah + 0.24, 1); o.napas = Math.min(o.napas + 0.15, 1); this.ingat(o, 'kelid', 1.25); this.retak(i, 0.1);
      this.peristiwa.push({ id: 'kelid', oleh: j, x, z }); return;
    }
    const q = this.jurus(p, g.id), dasar = g.id === 'ngamuk' ? 24 : g.id === 'seruduk' ? 5.5 + g.isi * 10.5 : DATA[g.id as 'sundul'].luka, samping = hadap ? 1 : 1.25;
    let n = dasar * this.tenaga(p) * (q?.kali ?? 1) * samping * (0.92 + this.acak() * 0.16);
    if (tahan) { n *= 0.22; o.napas = Math.max(o.napas - (lari ? 0.34 : 0.13), 0); if (lari) this.retak(j, 0.16 + g.isi * 0.12); if (o.napas <= 0.02) { o.pusing = 0.9; o.tahan = -1; } }
    else {
      const d0 = lari ? { dorong: 3.4 + g.isi * 2.2, pusing: 0.5 + g.isi * 0.35 } : DATA[g.id as 'sundul'], k = q || g.id === 'ngamuk' ? 1.5 : 1;
      o.pusing = Math.max(o.pusing, d0.pusing * k); o.vx = nx * d0.dorong * k; o.vz = nz * d0.dorong * k; o.aksi = null;
      if (lari || g.id === 'sabet') this.retak(j, (g.id === 'sabet' ? 0.11 : 0.12 + g.isi * 0.1) * k * Math.min(p.kuat, 1.2));
      p.hitung.kena++; if (q) { p.hitung.jurus++; p.rangkai.length = 0; p.amarah = Math.min(p.amarah + 0.15, 1); } else this.ingat(p, g.id);
    }
    p.amarah = Math.min(p.amarah + n * 0.011, 1); o.amarah = Math.min(o.amarah + n * 0.014, 1);
    this.peristiwa.push({ id: 'kena', oleh: i, gerak: g.id, luka: n, x, z, dx: nx, dz: nz, jurus: tahan ? null : q?.nama ?? null, tahan });
    this.luka(j, n);
  }
  private luka(i: 0 | 1, n: number): void {
    const p = this.a[i]; p.nyawa = Math.max(p.nyawa - n, 0); if (p.nyawa > 0 || this.menang !== null) return;
    this.menang = (1 - i) as 0 | 1; p.aksi = null; p.pusing = 9; this.peristiwa.push({ id: 'roboh', siapa: i });
  }
}

/** Watak lawan: seberapa cepat bereaksi, seberapa sering menahan, berkelit, menyeruduk, dan merangkai pukulan. */
export interface Watak { sigap: number; tahan: number; kelit: number; seruduk: number; rangkai: number; jeda: number }
/** Otak lawan: mengatur jarak, memberi aba-aba sebelum menyeruduk, dan menjawab serangan. */
export class Otak {
  private readonly w: Watak;
  private readonly acak: () => number;
  private pikir = 0.8;
  private mau: 'dekat' | 'putar' | 'mundur' | 'seruduk' | 'pukul' | 'tahan' = 'putar';
  private sisi = 1;
  private isi = 0;
  private antre: ('sundul' | 'sabet')[] = [];
  private lihat = -1;
  private jawab: 'tahan' | 'kelit' | null = null;
  constructor(w: Watak, acak: () => number = Math.random) { this.w = w; this.acak = acak; }
  pilih(t: Tarung, i: 0 | 1, dt: number): Niat {
    const p = t.a[i], o = t.a[1 - i], d = t.jarak, w = this.w, n: Niat = { maju: 0, samping: 0 }, r = this.acak;
    this.pikir -= dt;
    // Membaca serangan: sekali tiap gerakan, dengan jeda reaksi.
    const g = o.aksi;
    if (g && g.id !== 'kelit' && g.id !== 'isi') { if (this.lihat < 0) { this.lihat = 0; const k = r(); this.jawab = k < w.tahan ? 'tahan' : k < w.tahan + w.kelit ? 'kelit' : null; } else this.lihat += dt; } else { this.lihat = -1; this.jawab = null; }
    if (this.jawab && this.lihat > w.sigap && d < (g!.id === 'sundul' || g!.id === 'sabet' ? 2.3 : 4) && !p.aksi) { if (this.jawab === 'tahan') { n.tahan = true; return n; } this.jawab = null; n.kelit = true; n.samping = r() < 0.5 ? 1 : -1; return n; }
    if (p.amarah >= 1 && d > 1.6 && d < 3.6 && !p.aksi && o.kebal <= 0 && r() < dt * 2.2) { n.ngamuk = true; return n; }
    if (p.aksi?.id === 'isi') { n.isi = p.aksi.isi < this.isi; return n; }
    if (this.pikir <= 0) {
      const k = r(); this.sisi = r() < 0.5 ? 1 : -1; this.antre.length = 0;
      if (p.napas < 0.22) { this.mau = r() < 0.5 ? 'mundur' : 'tahan'; this.pikir = 0.5 + r() * 0.5; }
      else if (o.pusing > 0.3 && d < 2.6) { this.mau = 'pukul'; this.pikir = 0.9; }
      else if (k < w.seruduk && d > 1.9) { this.mau = 'seruduk'; this.isi = 0.35 + r() * 0.6; this.pikir = 1.8; }
      else if (k < w.seruduk + 0.42) { this.mau = 'pukul'; this.pikir = 1.1 + r() * 0.5; }
      else if (k < w.seruduk + 0.62) { this.mau = 'mundur'; this.pikir = 0.5 + r() * 0.6; }
      else { this.mau = 'putar'; this.pikir = w.jeda * (0.5 + r() * 0.8); }
      if (this.mau === 'pukul') { const q = r(); this.antre = q < w.rangkai ? ['sundul', 'sundul', 'sabet'] : q < 0.6 ? ['sundul'] : q < 0.8 ? ['sabet'] : ['sundul', 'sundul']; }
    }
    if (this.mau === 'seruduk') { n.isi = true; this.mau = 'putar'; this.pikir = 1.5 + w.jeda; }
    else if (this.mau === 'pukul') { if (d > 1.72) n.maju = 1; else if (!p.aksi && this.antre.length) { const q = this.antre.shift()!; n[q] = true; if (!this.antre.length) this.pikir = Math.min(this.pikir, w.jeda * (0.4 + r() * 0.7)); } }
    else if (this.mau === 'mundur') { n.maju = -1; n.samping = this.sisi * 0.5; }
    else if (this.mau === 'tahan') n.tahan = true;
    else { n.samping = this.sisi; n.maju = d > 3.2 ? 0.8 : d < 1.9 ? -0.5 : 0; }
    return n;
  }
}
/** Lima lawan, dari yang masih belajar sampai juara. */
export const WATAK: (Watak & { nyawa: number; kuat: number; gesit: number; ciri: string })[] = [
  { sigap: 0.34, tahan: 0.08, kelit: 0.02, seruduk: 0.2, rangkai: 0.05, jeda: 1.5, nyawa: 72, kuat: 0.66, gesit: 0.86, ciri: 'Masih belajar, suka bengong' },
  { sigap: 0.26, tahan: 0.18, kelit: 0.05, seruduk: 0.36, rangkai: 0.15, jeda: 1.1, nyawa: 92, kuat: 0.8, gesit: 0.93, ciri: 'Tukang seruduk' },
  { sigap: 0.2, tahan: 0.3, kelit: 0.06, seruduk: 0.26, rangkai: 0.4, jeda: 0.85, nyawa: 106, kuat: 0.92, gesit: 0.96, ciri: 'Jago sabet tanduk' },
  { sigap: 0.15, tahan: 0.46, kelit: 0.1, seruduk: 0.28, rangkai: 0.45, jeda: 0.65, nyawa: 120, kuat: 1.0, gesit: 1.0, ciri: 'Susah ditembus' },
  { sigap: 0.12, tahan: 0.38, kelit: 0.17, seruduk: 0.36, rangkai: 0.55, jeda: 0.5, nyawa: 124, kuat: 1.02, gesit: 1.03, ciri: 'Juara bertahan, semua bisa' },
];
