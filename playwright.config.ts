import { defineConfig } from '@playwright/test';

// Another checkout can run its own suite at the same time on its own port.
const port = Number(process.env.E2E_PORT ?? 4173);
const address = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: 0,
  // Every test starts its own browser context with its own storage, so they can all run at once.
  fullyParallel: true,
  workers: Number(process.env.E2E_WORKERS ?? 6),
  projects: [
    { name: 'app', testIgnore: /speed\.spec/ },
    // The engine of an iPhone takes focus, taps, sheets and releases differently. `npx playwright install webkit`.
    { name: 'phone', testMatch: /(?:phone|release)\.spec/, use: { browserName: 'webkit' } },
    // Timings mean nothing next to five other browsers. `npm run test:e2e` runs these by themselves.
    { name: 'speed', testMatch: /speed\.spec/, fullyParallel: false },
  ],
  snapshotPathTemplate: '{testDir}/{testFilePath}-snapshots/{arg}-{platform}{ext}',
  use: {
    actionTimeout: 10_000,
    baseURL: address,
    trace: 'on-first-retry',
  },
  webServer: {
    command: `PORT=${port} HOST=127.0.0.1 TRIFENA_FORCE_LOCAL_SANDBOX=true node dist/server/index.mjs`,
    url: `${address}/healthz`,
    reuseExistingServer: false,
    timeout: 15_000,
  },
});
