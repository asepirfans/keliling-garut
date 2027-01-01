import { kemas } from './tools/kemas.ts';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './', // hasil build bisa ditaruh di subfolder mana pun
  build: { target: 'es2023', chunkSizeWarningLimit: 1500 },
  plugins: [{ name: 'kemas', apply: 'build' as const, closeBundle() { kemas('dist'); } }],
  test: { include: ['tests/**/*.test.ts'] },
});
