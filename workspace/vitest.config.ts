import { defineProject } from 'vitest/config';

export default defineProject({
  test: { testTimeout: 25000, hookTimeout: 25000, name: 'workspace', environment: 'node' },
});
