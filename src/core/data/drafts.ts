import { type Change, change, type Documents, RevisionConflict, rebase, revise } from './documents';
import { type Item, makeItem } from './items';
import { claimTab, openTabs, tabId } from './tab';

export type Text = { title: string; body: string; conflictOf?: string };
/** Lets a module keep a small index in step with its text, whichever page saves the draft. */
type Companion = (path: string, item: Item<Text>) => Change[];
export const companions = new Map<string, () => Promise<Companion>>();
/**
 * Joins two versions of one text that did not know of each other. Undefined when they say different
 * things in the same place, which only a person can decide. Both are kept then.
 */
type Reconcile = (mine: Text, theirs: Text) => Text | undefined;
export const reconcilers = new Map<string, () => Promise<Reconcile>>();
const pluginOf = (path: string) => path.split('/')[3] ?? '';
async function changesFor<T extends Text>(path: string, item: Item<T>, guard?: number) {
  const companion = await companions.get(pluginOf(path))?.();
  return [change(path, item, guard), ...(companion?.(path, item) ?? [])];
}
async function joined<T extends Text>(repo: Documents, path: string, draft: Item<T>) {
  const reconcile = await reconcilers.get(pluginOf(path))?.();
  if (!reconcile) return;
  for (let attempt = 0; attempt < 3; attempt++) {
    const newest = await repo.read<Item<T>>(`${path}/${draft.id}`, 0);
    const payload =
      newest && !newest.deletedAt ? reconcile(draft.payload, newest.payload) : undefined;
    if (!newest || !payload) return;
    const next = revise(newest, { payload: payload as T });
    try {
      await repo.write(await changesFor(path, next, newest.revision));
      return next;
    } catch (error) {
      if (!(error instanceof RevisionConflict)) throw error;
    }
  }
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
    const one = await joined(repo, path, draft);
    if (one) return one;
    const copy = makeItem(
      uid,
      { ...draft.payload, title: `${draft.payload.title} · Conflict copy`, conflictOf: draft.id },
      draft.shared,
      draft.cap,
    );
    await repo.write(await changesFor(path, copy));
    return copy;
  }
}

/**
 * Drafts live in localStorage because a phone can end an installed app without warning. Each tab
 * keeps its own copy, so two tabs editing one note never overwrite each other. A tab holds a named
 * lock while it is open. Drafts whose tab is gone are adopted by the next one that opens.
 */
const prefix = 'trifena.draft.';
/**
 * Drafts the device had no room for. They live as long as this page does, and every path that saves,
 * recovers or counts drafts sees them, so a full device costs the safety net and not the words.
 */
const held = new Map<string, string>();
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
  return [...new Set([...Object.keys(localStorage), ...held.keys()])].filter((k) =>
    k.startsWith(`${prefix + uid}.`),
  );
}
/** Returns false when the device has no room left, so the interface can say so. */
export function keepDraft<T extends Text>(key: string, draft: Item<T>) {
  const raw = JSON.stringify(draft);
  try {
    localStorage.setItem(key, raw);
    held.delete(key);
    return true;
  } catch {
    held.set(key, raw);
    return false;
  }
}
/** True while the newest words of a draft are only on the open page. */
export const onlyHere = (key: string) => held.has(key);
export function recover<T extends Text>(key: string): Item<T> | undefined {
  const raw = held.get(key) ?? localStorage.getItem(key);
  try {
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    // Half a draft cannot be saved. The record itself is untouched, so the page opens with that.
    return;
  }
}
function settle(key: string) {
  held.delete(key);
  localStorage.removeItem(key);
}
export async function adoptDrafts(uid: string) {
  await claimTab();
  // Versions before 1.0 kept drafts in session storage.
  for (const key of Object.keys(sessionStorage).filter((k) => k.startsWith(`${prefix + uid}.`))) {
    const rest = key.slice(`${prefix + uid}.`.length);
    localStorage.setItem(`${prefix + uid}.${tabId()}.${rest}`, sessionStorage.getItem(key) ?? '');
    sessionStorage.removeItem(key);
  }
  const open = await openTabs();
  for (const key of stored(uid)) {
    const { owner, path, id } = parse(key, uid);
    if (owner === tabId() || open.has(owner)) continue;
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
      // What another device added is in the saved page and not in these newer words.
      const other = saved.id === draft.id && saved.revision !== draft.revision + 1;
      keepDraft(key, {
        ...(other ? rebase(draft, newer, saved as Item<T>).next : newer),
        id: saved.id,
        revision: saved.revision,
        author: saved.author,
        createdAt: saved.createdAt,
      });
    } else settle(key);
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
