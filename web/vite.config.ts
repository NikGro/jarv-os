import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const core = process.env.JARVOS_CORE_URL ?? 'http://localhost:8040';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/sync': { target: core, ws: true },
    },
  },
});
