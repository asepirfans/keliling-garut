/** Tingkat nama baik Asep di mata warga. */
export const TITLES = ['Urang Anyar', 'Budak Pengkolan', 'Kang Asep', 'Akang Wawuh', 'Juragan Ngora', 'Kasohor', 'Sesepuh Garut'];
export const levelOf = (rep: number): number => Math.min(Math.floor(Math.sqrt(Math.max(rep, 0) / 30)), TITLES.length - 1);
export const titleOf = (rep: number): string => TITLES[levelOf(rep)];
