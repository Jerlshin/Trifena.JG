import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';

/**
 * A release replaces every hashed file. A tab opened before it may still ask for the old ones, so
 * the files of the last few releases travel along. They are never part of the offline precache.
 */
const site = process.env.TRIFENA_SITE ?? 'https://trifena-life.web.app';
const out = process.env.TRIFENA_DIST ?? 'dist/client';
const keep = 3;
const oldest = Date.now() - 45 * 86_400_000;
const hashed = /^[\w.-]+-[\w-]{8}\.(?:js|css)$/;
const mentioned = /(?:assets\/|\.\/)([\w.-]+-[\w-]{8}\.(?:js|css))/g;

/** A release asks for hundreds of files, so one dropped connection is tried again before it stops. */
async function get(path, tries = 4) {
  try {
    const response = await fetch(`${site}${path}`, { signal: AbortSignal.timeout(15_000) });
    const type = response.headers.get('content-type') ?? '';
    return { found: response.ok, type, text: response.ok ? await response.text() : '' };
  } catch (error) {
    if (tries <= 1) throw error;
    await new Promise((done) => setTimeout(done, 2_000 / tries));
    return get(path, tries - 1);
  }
}
const isCode = (r) => r.found && /javascript|css/.test(r.type);
const files = new Map();
async function code(name) {
  if (!files.has(name))
    files.set(
      name,
      get(`/assets/${name}`).then((r) => (isCode(r) ? r.text : null)),
    );
  return files.get(name);
}
/** Follows every name mentioned from the live page on. Only needed while no list is published. */
async function crawl() {
  const seen = new Set();
  let next = (await Promise.all([get('/index.html'), get('/sw.js')])).map((r) => r.text);
  while (next.length) {
    const names = next.flatMap((text) => [...text.matchAll(mentioned)].map((m) => m[1]));
    const fresh = [...new Set(names)].filter((name) => !seen.has(name));
    for (const name of fresh) seen.add(name);
    next = (await Promise.all(fresh.map(code))).filter((text) => text !== null);
  }
  return [...seen];
}

mkdirSync(`${out}/assets`, { recursive: true });
const own = readdirSync(`${out}/assets`).filter((name) => hashed.test(name));
assert(own.length, 'Build the client first.');
const list = await get('/releases.json');
const published = list.found && list.type.includes('json') ? JSON.parse(list.text) : null;
const earlier = published ?? [{ at: Date.now(), files: await crawl() }];
const kept = earlier
  .filter((r) => r.at > oldest && r.files.every((name) => hashed.test(name)))
  // Building the same release twice must not push an older one out.
  .filter((r) => r.files.some((name) => !own.includes(name)))
  .slice(0, keep);
let carried = 0;
let gone = 0;
for (const name of new Set(kept.flatMap((r) => r.files))) {
  if (existsSync(`${out}/assets/${name}`)) continue;
  const text = await code(name);
  if (text === null) gone++;
  else {
    writeFileSync(`${out}/assets/${name}`, text);
    carried++;
  }
}
writeFileSync(
  `${out}/releases.json`,
  JSON.stringify([{ at: Date.now(), files: own }, ...kept].slice(0, keep + 1)),
);
console.log(`Carried ${carried} files from ${kept.length} earlier releases. ${gone} were gone.`);
