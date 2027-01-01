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
const files = readdirSync(`${root}/assets`)
  .filter((f) => f.endsWith('.js'))
  .map((f) => `assets/${f}`);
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
    // The worker knows these names, and `isRoom` keeps them out of what it fetches ahead of time.
    assert(!initial.has(file), `Disabled code in shell: ${file}`);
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
/** What a file is renamed with: everything it mentions, and everything those mention. */
const mentions = new Map(
  files.map((file) => [
    file,
    [
      ...readFileSync(`${root}/${file}`, 'utf8').matchAll(
        /(?:\.\/|assets\/)([\w.-]+-[\w-]{8}\.js)/g,
      ),
    ].map((m) => `assets/${m[1]}`),
  ]),
);
function renamedWith(file) {
  const seen = new Set([file]);
  for (const f of seen) for (const next of mentions.get(f) ?? []) seen.add(next);
  return seen;
}
// A release that changes one page must leave the others on people's devices. See `vite.parts.ts`.
const entry = files.find((f) => initial.has(f) && /\/index-/.test(f));
const workspace = mentions.get(entry)?.find((f) => f.startsWith('assets/Workspace-'));
assert(workspace, 'The entry no longer names the workspace');
const lists = [entry, workspace];
const tied = files.filter(
  (f) => f.startsWith('assets/plugin-') && lists.some((list) => renamedWith(f).has(list)),
);
assert.deepEqual(tied, [], 'Pages that are renamed with every release');
assert(eager < 160000, `Eager shell (${eager} B) exceeds 160 KB gzip budget`);
console.log('gzip bytes', JSON.stringify({ eager, ...groups }));
