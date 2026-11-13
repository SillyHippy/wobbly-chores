import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  build: {
    outDir: 'dist',
    // Never inline assets as data: URIs (fonts stay real files), so font-src can be 'self' only.
    assetsInlineLimit: 0,
    emptyOutDir: true
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3188'
    }
  }
});
