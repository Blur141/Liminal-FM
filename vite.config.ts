import { defineConfig } from 'vite';

export default defineConfig({
  base: process.env.BASE ?? '/',
  build: { outDir: process.env.OUT ?? 'dist/client', emptyOutDir: true, target: 'es2022', chunkSizeWarningLimit: 900 },
  server: { proxy: { '/ws': { target: 'ws://localhost:3001', ws: true }, '/api': 'http://localhost:3001' } },
});
