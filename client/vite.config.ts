import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [preact()],
  resolve: {
    alias: [
      // `three`'s package entry is one prebundled module, so named imports still
      // ship almost the whole library. The source entry tree-shakes per file.
      { find: /^three$/, replacement: fileURLToPath(new URL('./node_modules/three/src/Three.js', import.meta.url)) },
    ],
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('three/src/renderers/shaders')) return 'three-shaders';
          if (id.includes('three/src/renderers')) return 'three-webgl';
        },
      },
    },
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
