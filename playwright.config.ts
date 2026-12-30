import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: 0,
  // Every test starts its own browser context with its own storage, so they can all run at once.
  fullyParallel: true,
  workers: 6,
  use: {
    actionTimeout: 10_000,
    baseURL: 'http://127.0.0.1:4173',
    trace: 'on-first-retry',
  },
  webServer: {
    command: 'PORT=4173 HOST=127.0.0.1 TRIFENA_FORCE_LOCAL_SANDBOX=true node dist/server/index.mjs',
    url: 'http://127.0.0.1:4173/healthz',
    reuseExistingServer: false,
    timeout: 15_000,
  },
});
