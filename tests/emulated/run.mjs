/** Builds the app for the emulators into a folder of its own, then runs the suite between them. */
import { spawnSync } from 'node:child_process';

const project = 'demo-trifena';
// These win over anything in `.env.local`, so no live setting can reach this build.
const env = {
  ...process.env,
  VITE_USE_FIREBASE_EMULATORS: 'true',
  VITE_AUTH_EMULATOR_HOST: 'http://127.0.0.1:9199',
  VITE_FIRESTORE_EMULATOR_HOST: '127.0.0.1:8180',
  VITE_FIREBASE_API_KEY: 'demo-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'demo-trifena.local',
  VITE_FIREBASE_PROJECT_ID: project,
  VITE_FIREBASE_STORAGE_BUCKET: 'demo-trifena.local',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '1',
  VITE_FIREBASE_APP_ID: 'demo-app',
};
const run = (command, args) => {
  const { status } = spawnSync(command, args, { stdio: 'inherit', env });
  if (status) process.exit(status);
};
if (!process.argv.includes('--built'))
  run('npx', ['vite', 'build', '--outDir', '.firebase/emulated/dist/client', '--logLevel', 'warn']);
const rest = process.argv.slice(2).filter((a) => a !== '--built');
const quoted = rest.map((a) => `'${a.replaceAll("'", "'\\''")}'`).join(' ');
run('npx', [
  ...['--yes', 'firebase-tools@16.0.1', 'emulators:exec', '--config', 'firebase.emulated.json'],
  ...['--project', project, '--only', 'auth,firestore'],
  `npx playwright test --config playwright.emulated.config.ts ${quoted}`,
]);
