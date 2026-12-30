import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: 0,
  // Every test starts its own browser context with its own storage, so they can all run at once.
  fullyParallel: true,
  workers: 6,
  projects: [
    { name: 'app', testIgnore: /speed\.spec/ },
    // Timings mean nothing next to five other browsers. `npm run test:e2e` runs these by themselves.
    { name: 'speed', testMatch: /speed\.spec/, fullyParallel: false },
  ],
  snapshotPathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}-{platform}{ext}',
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
