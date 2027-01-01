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
  'art/proofs.webp',
  'art/natural/proofs.webp',
  'art/painting/proofs.webp',
  'art/prints.svg',
  'fonts/dm-sans.woff2',
  'fonts/fraunces.woff2',
  'fonts/fraunces-i.woff2',
]) {
  assert(worker.includes(file), `Missing offline asset ${file}`);
}
for (const illustration of ['book', 'pair', 'bough']) {
  assert(!worker.includes(`${illustration}.webp`), `Welcome-only art in precache: ${illustration}`);
}
// Three styles, three places, four hours, two shapes and a closing scene. A device asks for the ones it shows and no others.
for (const style of ['', 'natural/', 'painting/'])
  for (const world of ['letter', 'river', 'coast'])
    for (const hour of ['morning', 'golden', 'evening', 'night'])
      for (const [shape, limit] of [
        ['', 300_000],
        ['-phone', 200_000],
        ['-bank', 180_000],
        ['-path', 180_000],
      ]) {
        const file = `art/${style}${world}-${hour}${shape}.webp`;
        assert(!worker.includes(file), `Optional print in precache: ${file}`);
        const size = readFileSync(`${root}/${file}`).length;
        assert(size < limit, `${file} weighs ${size} B, more than ${limit}`);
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
