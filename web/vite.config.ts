import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const core = process.env.JARVOS_CORE_URL ?? 'http://localhost:8040';

export default defineConfig({
  plugins: [react()],
  build: {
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
  server: {
    proxy: {
      '/sync': { target: core, ws: true },
    },
  },
});
