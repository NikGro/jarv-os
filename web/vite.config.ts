import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const core = process.env.JARVOS_CORE_URL ?? 'http://localhost:8040';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    // Der Renderer von three.js ist allein schon so groß; er wird nachgeladen.
    chunkSizeWarningLimit: 700,
    rolldownOptions: {
      output: {
        // Bibliotheken ändern sich selten und bleiben so im Browser-Cache, wenn nur die App wechselt.
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
  // Das Wesen zeichnet ein eigener Thread (`src/creature/three/painter.ts`).
  worker: {
    format: 'es',
    rolldownOptions: {
      output: {
        codeSplitting: { groups: [{ name: 'three', test: /node_modules[\\/]three[\\/]/ }] },
      },
    },
  },
  server: {
    proxy: {
      '/sync': { target: core, ws: true },
      '/connect': { target: core },
      '/auth': { target: core },
      '/speech': { target: core },
      '/files': { target: core },
      '/news': { target: core },
      '/device': { target: core },
    },
  },
});
