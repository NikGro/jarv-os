import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: ['packages/*', 'core', 'web', 'workspace', 'relay', 'apps/mobile'],
  },
});
