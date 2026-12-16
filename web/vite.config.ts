import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const core = process.env.JARVOS_CORE_URL ?? 'http://localhost:8040';

export default defineConfig({
  plugins: [react()],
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
    },
  },
});
