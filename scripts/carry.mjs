import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';

/**
 * A release replaces hashed files. A tab or an installed app opened before it may still ask for the
 * old ones, days later, so the files of earlier releases travel along. They are never part of the
 * offline precache. Counting releases is not enough: on a busy day three of them last five hours.
 */
const site = process.env.TRIFENA_SITE ?? 'https://trifena-life.web.app';
const out = process.env.TRIFENA_DIST ?? 'dist/client';
/** Downloads are kept here. A hashed name always means the same bytes. */
const store = process.env.TRIFENA_CARRIED ?? '.firebase/carried';
const oldest = Date.now() - 45 * 86_400_000;
/** All of it together. The free plan holds 10 GB, and the newest releases matter most. */
const room = 150 * 1024 * 1024;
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
  const fetched = async () => {
    if (existsSync(`${store}/${name}`)) return readFileSync(`${store}/${name}`, 'utf8');
    const answer = await get(`/assets/${name}`);
    if (!isCode(answer)) return null;
    writeFileSync(`${store}/${name}`, answer.text);
    return answer.text;
  };
  if (!files.has(name)) files.set(name, fetched());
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
mkdirSync(store, { recursive: true });
const own = readdirSync(`${out}/assets`).filter((name) => hashed.test(name));
assert(own.length, 'Build the client first.');
const list = await get('/releases.json');
const published = list.found && list.type.includes('json') ? JSON.parse(list.text) : null;
const earlier = published ?? [{ at: Date.now(), files: await crawl() }];
/** Each release names only what no newer one has. Building one twice therefore adds nothing. */
const named = new Set(own);
const kept = [];
let carried = 0;
let gone = 0;
let weight = 0;
for (const { at, files: all } of earlier.sort((a, b) => b.at - a.at)) {
  if (at < oldest || weight > room) break;
  if (!all.every((name) => hashed.test(name))) continue;
  const fresh = all.filter((name) => !named.has(name));
  for (const name of fresh) named.add(name);
  const there = [];
  for (let i = 0; i < fresh.length; i += 24)
    await Promise.all(
      fresh.slice(i, i + 24).map(async (name) => {
        const text = await code(name);
        if (text === null) return gone++;
        writeFileSync(`${out}/assets/${name}`, text);
        weight += text.length;
        there.push(name);
        return carried++;
      }),
    );
  if (there.length) kept.push({ at, files: there.sort() });
}
writeFileSync(`${out}/releases.json`, JSON.stringify([{ at: Date.now(), files: own }, ...kept]));
console.log(
  `Carried ${carried} files (${Math.round(weight / 1e6)} MB) from ${kept.length} earlier releases. ${gone} were gone.`,
);
