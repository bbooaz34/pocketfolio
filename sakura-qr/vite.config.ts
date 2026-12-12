import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// base './' so the built demo runs from any sub-path (GitHub Pages, an artifact, a file server).
export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
    // two pages: Sakura QR (index.html) and the Hebrew, Israeli-tree version (il.html)
    rollupOptions: { input: { main: 'index.html', il: 'il.html' } },
  },
  server: { host: true },
  preview: { host: true },
});
