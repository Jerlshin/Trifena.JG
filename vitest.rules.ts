import { defineConfig } from 'vitest/config';
import config from './vitest.config';
export default defineConfig({
  ...config,
  test: {
    environment: 'node',
    include: ['tests/rules/*.test.ts'],
    testTimeout: 15000,
    hookTimeout: 30000,
    fileParallelism: false,
  },
});
