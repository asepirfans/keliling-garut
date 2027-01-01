/** Uang dari iseng di jalan (gaya bebas, lolos patroli, copet, tumpangan): penuh sampai batas pertama, lalu separuh, lalu habis sampai besok. */
export const JALANAN = { penuh: 10000, habis: 20000 };
/** Bagian yang benar-benar dibayar kalau hari ini sudah dapat `sudah`. */
export function potong(n: number, sudah: number): number {
  const utuh = Math.min(n, Math.max(JALANAN.penuh - sudah, 0)), sisa = Math.min((n - utuh) / 2, Math.max(JALANAN.habis - Math.max(sudah, JALANAN.penuh), 0));
  return Math.floor((utuh + sisa) / 500) * 500;
}
/** Combo di bawah x3 tidak dibayar; yang panjang pun cuma uang jajan. */
export const upahGaya = (combo: number): number => (combo < 3 ? 0 : Math.min((combo - 2) * 500, 3000));
