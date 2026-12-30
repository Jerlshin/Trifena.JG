import { type Change, change, type Documents, RevisionConflict, revise } from './documents';
import { type Item, makeItem } from './items';

export type Text = { title: string; body: string; conflictOf?: string };
/** Lets a module keep a small index in step with its text, whichever page saves the draft. */
type Companion = (path: string, item: Item<Text>) => Change[];
export const companions = new Map<string, () => Promise<Companion>>();
async function changesFor<T extends Text>(path: string, item: Item<T>, guard?: number) {
  const plugin = path.split('/')[3] ?? '';
  const companion = await companions.get(plugin)?.();
  return [change(path, item, guard), ...(companion?.(path, item) ?? [])];
}
export async function saveRevision<T extends Text>(
  repo: Documents,
  path: string,
  uid: string,
  draft: Item<T>,
) {
  const next = revise(draft, {});
  try {
    await repo.write(await changesFor(path, next, draft.revision));
    return next;
  } catch (error) {
    if (!(error instanceof RevisionConflict)) throw error;
    const copy = makeItem(
      uid,
      { ...draft.payload, title: `${draft.payload.title} · Conflict copy`, conflictOf: draft.id },
      draft.shared,
      draft.cap,
    );
    await repo.write([change(path, copy)]);
    return copy;
  }
}

/**
 * Drafts live in localStorage because a phone can end an installed app without warning. Each tab
 * keeps its own copy, so two tabs editing one note never overwrite each other. A tab holds a named
 * lock while it is open. Drafts whose tab is gone are adopted by the next one that opens.
 */
const prefix = 'trifena.draft.';
const lockName = (id: string) => `trifena.tab.${id}`;
let tab = '';
function remember(id: string) {
  tab = id;
  sessionStorage.setItem('trifena.tab', id);
}
function tabId() {
  if (!tab) remember(sessionStorage.getItem('trifena.tab') ?? crypto.randomUUID());
  return tab;
}
function hold(id: string) {
  return new Promise<boolean>((resolve) => {
    void navigator.locks.request(lockName(id), { ifAvailable: true }, (lock) => {
      resolve(!!lock);
      return lock ? new Promise<void>(() => {}) : undefined;
    });
  });
}
let claim: Promise<void> | undefined;
/** A duplicated tab inherits session storage, so it must pick a fresh identity before writing. */
export function claimTab() {
  claim ??= (async () => {
    if (!navigator.locks) return;
    while (!(await hold(tabId()))) remember(crypto.randomUUID());
  })();
  return claim;
}
export function draftKey(uid: string, path: string, id: string) {
  return `${prefix + uid}.${tabId()}.${path}/${id}`;
}
function parse(key: string, uid: string) {
  const rest = key.slice(`${prefix + uid}.`.length);
  const dot = rest.indexOf('.');
  const slash = rest.lastIndexOf('/');
  return { owner: rest.slice(0, dot), path: rest.slice(dot + 1, slash), id: rest.slice(slash + 1) };
}
function stored(uid: string) {
  return Object.keys(localStorage).filter((k) => k.startsWith(`${prefix + uid}.`));
}
/** Returns false when the device has no room left, so the interface can say so. */
export function keepDraft<T extends Text>(key: string, draft: Item<T>) {
  try {
    localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}
export function recover<T extends Text>(key: string): Item<T> | undefined {
  const raw = localStorage.getItem(key);
  return raw ? JSON.parse(raw) : undefined;
}
export async function adoptDrafts(uid: string) {
  await claimTab();
  // Versions before 1.0 kept drafts in session storage.
  for (const key of Object.keys(sessionStorage).filter((k) => k.startsWith(`${prefix + uid}.`))) {
    const rest = key.slice(`${prefix + uid}.`.length);
    localStorage.setItem(`${prefix + uid}.${tabId()}.${rest}`, sessionStorage.getItem(key) ?? '');
    sessionStorage.removeItem(key);
  }
  const locks = (await navigator.locks?.query())?.held ?? [];
  const open = new Set(locks.map((l) => l.name));
  for (const key of stored(uid)) {
    const { owner, path, id } = parse(key, uid);
    if (owner === tabId() || open.has(lockName(owner))) continue;
    const own = draftKey(uid, path, id);
    if (localStorage.getItem(own)) continue;
    localStorage.setItem(own, localStorage.getItem(key) ?? '');
    localStorage.removeItem(key);
  }
}
/** Drafts this tab is responsible for. */
export function pendingDrafts(uid: string) {
  return stored(uid).filter((k) => parse(k, uid).owner === tabId());
}
const inflight = new Map<string, Promise<Item<Text>>>();
export async function flushDraft<T extends Text>(
  repo: Documents,
  key: string,
  uid: string,
): Promise<Item<T> | undefined> {
  const current = inflight.get(key);
  if (current) {
    await current;
    return flushDraft(repo, key, uid);
  }
  if (!key.startsWith(`${prefix + uid}.`) || !navigator.onLine) return;
  const draft = recover<T>(key);
  if (!draft) return;
  const job = saveRevision(repo, parse(key, uid).path, uid, draft);
  inflight.set(key, job);
  try {
    const saved = await job;
    const newer = recover<T>(key);
    if (newer && JSON.stringify(newer) !== JSON.stringify(draft)) {
      keepDraft(key, {
        ...newer,
        id: saved.id,
        revision: saved.revision,
        author: saved.author,
        createdAt: saved.createdAt,
      });
    } else localStorage.removeItem(key);
    return saved;
  } finally {
    inflight.delete(key);
  }
}

/** Saves everything still waiting. Signing out clears local data, so nothing may be left behind. */
export async function syncDrafts(repo: Documents, uid: string, everyTab = false) {
  await adoptDrafts(uid);
  for (const key of pendingDrafts(uid)) await flushDraft(repo, key, uid);
  if (pendingDrafts(uid).length) throw Error('Reconnect to finish saving your drafts first.');
  if (everyTab && stored(uid).length)
    throw Error('Another tab still has an unsaved draft. Finish it there first.');
}
