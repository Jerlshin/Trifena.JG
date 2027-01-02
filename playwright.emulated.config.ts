import { defineConfig } from '@playwright/test';

/**
 * The real app with the real adapter, sign-in and security rules, on emulators. Everything else runs
 * in a sandbox that never asks the rules. The project's name begins with `demo-`, which no Firebase
 * service outside this computer answers to. Run it with `npm run test:emulated`.
 */
const port = Number(process.env.E2E_PORT ?? 4300);
export default defineConfig({
  testDir: './tests/emulated',
  timeout: 150_000,
  retries: 0,
  fullyParallel: true,
  // Two, whatever the browser suite is given. With four beside the emulators a list does not arrive
  // before the next page opens, is asked for again, and the reads that are counted here mean nothing.
  workers: Number(process.env.EMULATED_WORKERS ?? 2),
  use: { actionTimeout: 20_000, baseURL: `http://127.0.0.1:${port}` },
  webServer: {
    // The server serves `dist/client` of the folder it starts in, so the release build stays as it is.
    command: 'node ../../dist/server/index.mjs',
    cwd: '.firebase/emulated',
    env: { PORT: String(port), HOST: '127.0.0.1' },
    url: `http://127.0.0.1:${port}/healthz`,
    reuseExistingServer: false,
    timeout: 15_000,
  },
});
