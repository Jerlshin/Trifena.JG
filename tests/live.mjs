/** Read-only production gate. Run against the dist/client tree just published by deploy:firebase. */
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import AxeBuilder from '@axe-core/playwright';
import { chromium } from '@playwright/test';

const site = 'https://trifena-life.web.app';
const local = (path) => readFileSync(`dist/client${path}`);
const html = local('/index.html');
const headers = JSON.parse(readFileSync('firebase.json', 'utf8')).hosting.headers.find(
  (h) => h.source === '**',
).headers;
const scripts = [...html.toString().matchAll(/(?:href|src)="(\/assets\/[^"]+\.(?:css|js))"/g)].map(
  (m) => m[1],
);
const icons = JSON.parse(local('/manifest.webmanifest')).icons.map((icon) => icon.src);
const files = [
  '/manifest.webmanifest',
  '/registerSW.js',
  '/sw.js',
  '/releases.json',
  ...icons,
  ...scripts,
  ...['/art', '/art/natural', '/art/painting'].flatMap((style) => [
    ...['letter', 'river', 'coast'].flatMap((world) =>
      ['morning', 'golden', 'evening', 'night'].flatMap((hour) =>
        ['', '-phone', '-bank', '-path'].map((shape) => `${style}/${world}-${hour}${shape}.webp`),
      ),
    ),
    ...['proofs', 'pair', 'book'].map((name) => `${style}/${name}.webp`),
  ]),
  '/art/natural/bough.webp',
  '/art/margin-wisteria.svg',
  '/art/margin-reeds.svg',
  '/art/margin-surf.svg',
  '/art/mist.webp',
  '/art/ripples.svg',
  '/art/scales.svg',
  '/art/prints.svg',
  '/art/stream.svg',
  '/art/tail-vine.svg',
  '/art/tail-birds.svg',
  '/art/tail-water.svg',
  '/fonts/dm-sans.woff2',
  '/fonts/fraunces.woff2',
  '/fonts/fraunces-i.woff2',
];
const routes = [
  '/',
  '/river',
  '/forge',
  '/rituals',
  '/connections',
  '/plugins',
  '/settings',
  '/settings/backup',
  '/settings/trash',
  ...'habits tasks notes money scripture goals journal analytics rhythm body people travel home library decisions hearth'
    .split(' ')
    .map((id) => `/p/${id}`),
];

async function get(url, status) {
  const { stdout } = await promisify(execFile)(
    'curl',
    ['--http2', '--silent', '--show-error', '--max-time', '30', '--retry', '2', '--include', url],
    { encoding: 'buffer', maxBuffer: 4 * 1024 * 1024 },
  );
  const split = stdout.indexOf('\r\n\r\n');
  const [line, ...fields] = stdout.subarray(0, split).toString().split('\r\n');
  assert.equal(line.trim(), `HTTP/2 ${status}`, `${url} returned ${line}`);
  const response = new Map(
    fields.map((h) => [
      h.slice(0, h.indexOf(':')).toLowerCase(),
      h.slice(h.indexOf(':') + 1).trim(),
    ]),
  );
  return { response, body: stdout.subarray(split + 4) };
}

async function hosting(path) {
  const { response, body } = await get(site + path, 200);
  for (const { key, value } of headers) {
    if (key === 'Cache-Control') continue;
    assert.equal(response.get(key.toLowerCase()), value, `${path} ${key}`);
  }
  if (path.startsWith('/assets/')) assert.match(response.get('cache-control'), /immutable/);
  if (routes.includes(path) || ['/sw.js', '/manifest.webmanifest', '/registerSW.js'].includes(path))
    assert.match(response.get('cache-control'), /no-cache/);
  assert(
    body.equals(routes.includes(path) ? html : local(path)),
    `${path} differs from local release`,
  );
}
const paths = [...new Set([...routes, ...files])];
for (let i = 0; i < paths.length; i += 5) await Promise.all(paths.slice(i, i + 5).map(hosting));
console.log(
  'HTTP/2 200 with exact bytes and security headers',
  routes.length,
  'routes,',
  paths.length - routes.length,
  'assets',
);
await get(`${site}/assets/nonexistent-verify-check.js`, 404);
console.log('Missing chunk returned HTTP/2 404');
for (const path of ['users/probe', 'circles/probe', 'invites/probe', 'users']) {
  const { body } = await get(
    'https://firestore.googleapis.com/v1/projects/trifena-life/databases/(default)/documents/' +
      path,
    403,
  );
  assert.equal(JSON.parse(body).error.status, 'PERMISSION_DENIED');
}
console.log('Four unauthenticated Firestore requests returned 403 PERMISSION_DENIED');

const browser = await chromium.launch();
try {
  for (const [width, height, colorScheme] of [
    [1440, 900, 'light'],
    [390, 844, 'dark'],
  ]) {
    const phone = width < 768;
    const context = await browser.newContext({
      viewport: { width, height },
      isMobile: phone,
      hasTouch: phone,
      colorScheme,
    });
    const page = await context.newPage();
    const errors = {
      consoleErrors: 0,
      warnings: 0,
      pageErrors: 0,
      networkFailures: 0,
      csp: 0,
      axe: 0,
      overflow: 0,
    };
    page.on('console', (m) => {
      if (m.type() === 'error') errors.consoleErrors++;
      if (m.type() === 'warning') errors.warnings++;
    });
    page.on('pageerror', () => errors.pageErrors++);
    page.on('requestfailed', () => errors.networkFailures++);
    await page.addInitScript(() => {
      window.violations = 0;
      document.addEventListener('securitypolicyviolation', () => window.violations++);
    });
    await page.goto(site, { waitUntil: 'load' });
    const entries = page.getByRole('button', { name: 'Continue with Google', exact: true });
    await entries.first().waitFor();
    assert.equal(await entries.count(), 2);
    await page.locator('#together').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const boot = await page.evaluate(() => Math.round(performance.now()));
    const check = async () => {
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
        .analyze();
      errors.axe += axe.violations.length;
      errors.overflow += await page.evaluate(() =>
        Number(document.documentElement.scrollWidth > innerWidth),
      );
    };
    await check();
    for (const name of ['Coast', 'Evening', 'Artistic'])
      await page.getByRole('button', { name, exact: true }).click();
    await page.waitForFunction(
      () =>
        document.documentElement.dataset.world === 'coast' &&
        document.documentElement.dataset.art === 'artistic' &&
        document.documentElement.dataset.light === 'evening',
    );
    await page.waitForLoadState('networkidle');
    await check();
    errors.csp = await page.evaluate(() => window.violations);
    console.log('Chromium', width, height, 'ready incl. fonts (ms)', boot, JSON.stringify(errors));
    assert(
      Object.values(errors).every((n) => n === 0),
      'Live Chromium checks failed',
    );
    await context.close();
  }
} finally {
  await browser.close();
}
