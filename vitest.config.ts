import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '#core/testing': fileURLToPath(new URL('./src/core/testing/index.ts', import.meta.url)),
      '#core': fileURLToPath(new URL('./src/core/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    environment: 'node',
  },
});
