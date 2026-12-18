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
            // three.js lädt erst mit dem ersten 3D-Wesen
            { name: 'three', test: /node_modules[\\/]three[\\/]/ },
            // xterm.js lädt erst mit dem ersten Terminal
            { name: 'xterm', test: /node_modules[\\/]@xterm[\\/]/ },
            // Leaflet lädt erst mit der ersten Karte
            { name: 'leaflet', test: /node_modules[\\/]leaflet[\\/]/ },
            { name: 'vendor', test: /node_modules[\\/]/ },
          ],
        },
      },
    },
  },
  server: {
    proxy: {
      '/sync': { target: core, ws: true },
      '/auth': { target: core },
      '/terminal': { target: core, ws: true },
      '/speech': { target: core },
      '/device': { target: core },
    },
  },
});
