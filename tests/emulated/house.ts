import { expect, type Page } from '@playwright/test';
import { rates } from '../life';

export const project = 'demo-trifena';
const store = 'http://127.0.0.1:8180/v1';
const accounts = 'http://127.0.0.1:9199/identitytoolkit.googleapis.com/v1';
const root = `projects/${project}/databases/(default)/documents`;
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' };
export type Row = [path: string, data: unknown];

async function ask(url: string, body: unknown) {
  const res = await fetch(url, { method: 'POST', headers: owner, body: JSON.stringify(body) });
  if (!res.ok) throw Error(`${url}: ${await res.text()}`);
  return res.json();
}
function value(v: unknown): object {
  if (v === null) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number')
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } };
  if (typeof v === 'object') return { mapValue: { fields: fields(v as object) } };
  return { stringValue: String(v) };
}
const fields = (o: object) =>
  Object.fromEntries(
    Object.entries(o).flatMap(([k, v]) => (v === undefined ? [] : [[k, value(v)]])),
  );
const stamped = /\/(modules\/[^/]+\/(items|logs)|ledgerMonths)\/[^/]+$/;
/**
 * Stores rows as the server keeps them, past the rules. The rules are asked once the app runs. Each
 * record is stamped when it was last changed, as it would be after years of use.
 */
export async function seed(rows: Row[]) {
  const latest = Date.now() - 3_600_000;
  const time = (data: unknown) => {
    const at = Date.parse((data as { updatedAt?: string }).updatedAt ?? '') || latest;
    return { syncedAt: { timestampValue: new Date(Math.min(at, latest)).toISOString() } };
  };
  for (let i = 0; i < rows.length; i += 400)
    await ask(`${store}/${root}:commit`, {
      writes: rows.slice(i, i + 400).map(([path, data]) => ({
        update: {
          name: `${root}/${path}`,
          fields: { ...fields(data as object), ...(stamped.test(path) ? time(data) : {}) },
        },
      })),
    });
}
/**
 * Signs someone in the way a returning visitor is: Firebase finds its own note of them. The popup
 * belongs to Google and is not part of this app.
 */
export async function enter(page: Page, uid: string) {
  const email = `${uid}@example.com`;
  await ask(`${accounts}/projects/${project}/accounts`, {
    ...{ localId: uid, email, emailVerified: true, displayName: uid },
  }).catch((e) => {
    if (!/DUPLICATE|EXISTS/.test(String(e))) throw e;
  });
  const token = (await ask(`${accounts}/accounts:signInWithCustomToken?key=demo-key`, {
    token: JSON.stringify({ uid }),
    returnSecureToken: true,
  })) as { idToken: string; refreshToken: string };
  // An emulator that has just started takes seconds to read the rules. The app would give up waiting
  // and offer to try again, which is right and not what is tested here.
  await fetch(`${store}/${root}/users/${uid}`, {
    headers: { Authorization: `Bearer ${token.idToken}` },
  });
  const user = {
    ...{ uid, email, emailVerified: true, displayName: uid, isAnonymous: false, providerData: [] },
    stsTokenManager: {
      accessToken: token.idToken,
      refreshToken: token.refreshToken,
      expirationTime: Date.now() + 3_600_000,
    },
    ...{ createdAt: '1', lastLoginAt: '1', apiKey: 'demo-key', appName: '[DEFAULT]' },
  };
  await page.addInitScript(
    ({ user, table }) => {
      const slot = 'firebase:authUser:demo-key:[DEFAULT]';
      // Only on the first page. Later ones find what Firebase itself has kept.
      if (localStorage.getItem('emulated.entered')) return;
      localStorage.setItem('emulated.entered', '1');
      localStorage.setItem(slot, JSON.stringify(user));
      localStorage.setItem('trifena.fx', JSON.stringify(table));
    },
    { user, table: rates },
  );
  // Nothing in this suite may leave the computer.
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => route.abort(),
  );
}
/** The identifiers in one collection, past the rules. */
export async function idsIn(path: string) {
  const res = await fetch(`${store}/${root}/${path}`, { headers: owner });
  const { documents = [] } = (await res.json()) as { documents?: { name: string }[] };
  return documents.map((d) => d.name.split('/').at(-1) ?? '');
}
/** What the server answers when someone asks for one document themselves, past the app. */
export async function askAs(uid: string, path: string) {
  const { idToken } = (await ask(`${accounts}/accounts:signInWithCustomToken?key=demo-key`, {
    token: JSON.stringify({ uid }),
    returnSecureToken: true,
  })) as { idToken: string };
  const res = await fetch(`${store}/${root}/${path}`, {
    headers: { Authorization: `Bearer ${idToken}` },
  });
  return res.status;
}
/** What went over the wire since the last look, as Firestore bills it, and what it refused. */
export interface Wire {
  reads: number;
  writes: number;
  bytes: number;
  refused: string[];
  /** Reads for each collection, by the end of its name. */
  by: Record<string, number>;
}
/**
 * Listens between the app and Firestore. The app keeps quiet about most refusals and carries on, so
 * asking the app would prove nothing. Call it before the first page is opened.
 */
export async function wire(page: Page) {
  const broken: string[] = [];
  page.on('pageerror', (e) => broken.push(e.message));
  page.on('console', (m) => {
    // Without a connection Firestore's library asks Google for this picture, only to write a line in its
    // own log. Our policy refuses, which is what we want: nobody's outage is told to anyone.
    if (/google\.com\/images\/cleardot\.gif/.test(m.text())) return;
    if (/Security Policy|Uncaught/i.test(m.text())) broken.push(m.text());
  });
  let writes = 0;
  /** Every batch of changes that left the app, as it left. */
  const sent: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'POST' || !r.url().includes(':8180')) return;
    for (const [name, text] of new URLSearchParams(r.postData() ?? '')) {
      if (!name.endsWith('___data__')) continue;
      const batch = (JSON.parse(text) as { writes?: unknown[] }).writes ?? [];
      writes += batch.length;
      if (batch.length) sent.push(JSON.stringify(batch));
    }
  });
  await page.addInitScript(() => {
    const heard = {
      reads: 0,
      writes: 0,
      bytes: 0,
      refused: [] as string[],
      by: {} as Record<string, number>,
    };
    Object.assign(window, { wire: heard });
    const parse = JSON.parse;
    const full = new Set<number>();
    JSON.parse = (text: string, reviver?: Parameters<typeof JSON.parse>[1]) => {
      const out = parse(text, reviver);
      if (typeof text !== 'string' || !/targetChange|documentChange|"error"|PERMISSION/.test(text))
        return out;
      heard.bytes += text.length;
      if (/PERMISSION_DENIED|"code":\s*(7|403)\b/.test(text))
        heard.refused.push(text.slice(0, 900));
      const look = (v: unknown) => {
        if (!v || typeof v !== 'object') return;
        if (Array.isArray(v)) return v.forEach(look);
        const { documentChange, targetChange } = v as {
          documentChange?: { targetIds?: number[]; document?: { name: string } };
          targetChange?: { targetChangeType?: string; targetIds?: number[] };
        };
        if (documentChange) {
          heard.reads++;
          const part = documentChange.document?.name.split('/').slice(6, -1).join('/') ?? '';
          heard.by[part] = (heard.by[part] ?? 0) + 1;
          for (const id of documentChange.targetIds ?? []) full.add(id);
        }
        // A question without an answer costs one read as well.
        if (targetChange?.targetChangeType === 'CURRENT')
          for (const id of targetChange.targetIds ?? []) if (!full.has(id)) heard.reads++;
      };
      look(out);
      return out;
    };
  });
  let before = 0;
  return {
    async look(): Promise<Wire> {
      const now = await page.evaluate(() => (window as unknown as { wire: Wire }).wire);
      const made = writes - before;
      before = writes;
      // A page can close between a change and its answer. Firestore then sends the change again, and
      // the rules refuse the repeat, as they should. Any other refusal is a mistake of ours.
      const repeats = sent.length - new Set(sent).size;
      const refused = now.refused.slice(repeats);
      if (refused.length) refused.push(`last sent: ${sent.at(-1)?.slice(0, 1500)}`);
      return { ...now, writes: made, refused: [...broken, ...refused] };
    },
  };
}
/** Waits until the app has asked something and nothing more has come for a moment. */
export async function quiet(page: Page, moment = 700) {
  await page.waitForFunction(
    (moment) => {
      const w = window as unknown as { wire: Wire; last?: [reads: number, at: number] };
      const now = performance.now();
      if (!w.last || w.last[0] !== w.wire.reads) w.last = [w.wire.reads, now];
      return w.wire.reads > 0 && now - w.last[1] >= moment;
    },
    moment,
    { polling: 100, timeout: 20_000 },
  );
}
/** Module settings as old as the records, so an account made a minute ago looks like one in use. */
export async function age(uid: string, ids: string[]) {
  const updatedAt = new Date(Date.now() - 30 * 86_400_000).toISOString();
  await ask(`${store}/${root}:commit`, {
    writes: ids.map((id) => ({
      update: { name: `${root}/users/${uid}/moduleConfigs/${id}`, fields: fields({ updatedAt }) },
      updateMask: { fieldPaths: ['updatedAt'] },
      currentDocument: { exists: true },
    })),
  });
}
export async function onboard(page: Page) {
  const button = (name: RegExp | string) =>
    page.getByRole('button', { name, exact: typeof name === 'string' });
  await page.goto('/');
  await button('Morning').click();
  await button(/Choose modules/).click();
  await button(/Review & launch/).click();
  await button(/Open my dashboard/).click();
  await expect(page.getByRole('heading', { name: /Welcome back/ })).toBeVisible();
  await page.goto('/plugins');
  const off = page.getByRole('switch', { checked: false });
  await expect(page.getByRole('switch').first()).toBeVisible();
  for (let left = await off.count(); left > 0; left--) {
    await off.first().click();
    await expect(off).toHaveCount(left - 1);
  }
  // Whatever is measured next must not count what is still on its way from here.
  await expect(page.locator('[data-sync="Synced"]').first()).toBeAttached({ timeout: 20_000 });
}
