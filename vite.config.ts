import { kemas } from './tools/kemas.ts';
import { defineConfig } from 'vitest/config';

/** Rapier menanam mesinnya di dalam kode sebagai teks (4 MB). Di hasil build ia jadi berkas sendiri: lebih kecil, dan terunduh bersamaan dengan yang lain. */
const rapier = { name: 'rapier-terpisah', apply: 'build' as const, transform(code: string, id: string) {
  if (!/rapier3d-compat\/dist\/rapier\.mjs$/.test(id)) return null;
  const out = code.replace(/\w+\.toByteArray\("AGFzbQ[^"]*"\)\.buffer/, 'fetch(mesinRapier)');
  if (out === code) throw new Error('Rapier berubah bentuk: mesinnya tidak ditemukan');
  return { code: `import mesinRapier from './rapier_wasm3d_bg.wasm?url';\n${out}`, map: null };
} };

export default defineConfig({
  base: './', // hasil build bisa ditaruh di subfolder mana pun
  build: { target: 'es2023', chunkSizeWarningLimit: 1500 },
  plugins: [rapier, { name: 'kemas', apply: 'build' as const, closeBundle() { kemas('dist'); } }],
  test: { include: ['tests/**/*.test.ts'] },
});
