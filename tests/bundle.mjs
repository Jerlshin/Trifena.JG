import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const config = JSON.parse(readFileSync('firebase.json', 'utf8'));
assert.equal(JSON.parse(readFileSync('.firebaserc', 'utf8')).projects.default, 'trifena-life');
const root = config.hosting.public;
assert.equal(root, 'dist/client');
const html = readFileSync(`${root}/index.html`, 'utf8');
const worker = readFileSync(`${root}/sw.js`, 'utf8');
assert(!html.includes('fonts.googleapis.com'), 'Type must be self-hosted');
for (const file of [
  'art/day.webp',
  'art/night.webp',
  'art/prints.svg',
  'fonts/dm-sans.woff2',
  'fonts/fraunces.woff2',
  'fonts/fraunces-i.woff2',
]) {
  assert(worker.includes(file), `Missing offline asset ${file}`);
}
for (const file of ['art/coast-day.webp', 'art/coast-night.webp']) {
  assert(!worker.includes(file), `Optional print in precache: ${file}`);
  assert(readFileSync(`${root}/${file}`).length < 210_000, `Print exceeds 210 KB: ${file}`);
}
const initial = new Set(Array.from(html.matchAll(/(?:href|src)="\/([^"]+\.js)"/g), (m) => m[1]));
assert(initial.has('registerSW.js'));
const files = [
  'registerSW.js',
  ...readdirSync(`${root}/assets`)
    .filter((f) => f.endsWith('.js'))
    .map((f) => `assets/${f}`),
];
const groups = {};
let eager = 0;
for (const file of files) {
  const source = readFileSync(`${root}/${file}`);
  assert(
    !/Workbench/i.test(file) && !source.includes('Trifena · Workbench'),
    'Dev workbench shipped',
  );
  const size = gzipSync(source).length;
  const plugin = file.match(/assets\/plugin-(\w+)-/);
  if (plugin) {
    assert(
      !worker.includes(file) && !initial.has(file),
      `Disabled code in shell or precache: ${file}`,
    );
    groups[plugin[1]] = (groups[plugin[1]] ?? 0) + size;
  }
  if (initial.has(file)) eager += size;
  console.log(initial.has(file) ? 'entry' : 'split', file, size);
}
assert(
  files.some((f) => f.startsWith('assets/Workspace-') && worker.includes(f)),
  'The workspace is missing from what is kept for a start without a connection',
);
assert(
  files.some(
    (f) =>
      f.startsWith('assets/index-') &&
      readFileSync(`${root}/${f}`, 'utf8').includes('trifena-life'),
  ),
  'Missing Firebase project',
);
assert(eager < 160000, `Eager shell (${eager} B) exceeds 160 KB gzip budget`);
console.log('gzip bytes', JSON.stringify({ eager, ...groups }));
