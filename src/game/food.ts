/** Jajanan khas Garut. Harga dibulatkan dari kisaran yang ditemukan di artikel kuliner 2024-2026. */
export interface Dish { id: string; name: string; price: number; food: number; drink: number; note: string; sunda: string }
export const DISHES: Dish[] = [
  { id: 'burayot', name: 'Burayot', price: 10000, food: 0.3, drink: 0, note: 'Kue gula aren yang digoreng menggantung sampai melar.', sunda: 'Burayotna masih haneut kénéh, A!' },
  { id: 'basoaci', name: 'Baso aci', price: 15000, food: 0.42, drink: 0.08, note: 'Baso dari tepung aci dengan kuah gurih pedas.', sunda: 'Baso aci, badé lada henteu, A?' },
  { id: 'goyobod', name: 'Es goyobod', price: 12000, food: 0.12, drink: 0.55, note: 'Es santan dengan potongan goyobod kenyal, alpukat, dan kelapa.', sunda: 'Es goyobod, seger pisan!' },
  { id: 'sate', name: 'Sate domba', price: 30000, food: 0.7, drink: 0, note: 'Daging domba, salah satu makanan khas yang ditetapkan pemerintah daerah.', sunda: 'Saté domba, asli Garut, A!' },
  { id: 'liwet', name: 'Nasi liwet', price: 22000, food: 0.75, drink: 0.02, note: 'Nasi gurih yang ditanak di kastrol, dimakan ramai-ramai.', sunda: 'Sangu liwet, mangga dituang.' },
  { id: 'dorokdok', name: 'Dorokdok', price: 8000, food: 0.15, drink: 0, note: 'Kerupuk kulit renyah, kerabat industri kulit Sukaregang.', sunda: 'Dorokdok, kriuk-kriuk!' },
  { id: 'cuanki', name: 'Cuanki', price: 12000, food: 0.38, drink: 0.15, note: 'Baso, tahu, dan siomay berkuah yang biasa dipikul keliling.', sunda: 'Cuanki haneut, cocog keur hawa tiis.' },
  { id: 'dodol', name: 'Dodol', price: 10000, food: 0.3, drink: 0, note: 'Oleh-oleh paling terkenal dari Garut, dari ketan, gula aren, dan santan.', sunda: 'Dodolna legit, A!' },
];
/** Gerobak dan warung tenda ke-i selalu menjual menu yang sama. Dodol hanya di lapak Teh Euis. */
export const dishAt = (i: number): Dish => DISHES[(i * 3) % (DISHES.length - 1)];
/** Bentuk gerobak menurut dagangannya: 0 kayu, 1 bakso, 2 gorengan. */
export const cartForm = (i: number): number => ({ basoaci: 1, cuanki: 1, burayot: 2, dorokdok: 2 } as Record<string, number>)[dishAt(i).id] ?? 0;
/** Bentuk warung tenda: 0 terpal biru, 1 terpal kuning. */
export const tentForm = (i: number): number => (i % 3 === 2 ? 1 : 0);
