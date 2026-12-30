import { change, type Documents, RevisionConflict, revise } from './documents';
import { type Item, makeItem } from './items';

type Text = { title: string; body: string; conflictOf?: string };
export async function saveRevision<T extends Text>(
  repo: Documents,
  path: string,
  uid: string,
  draft: Item<T>,
) {
  const next = revise(draft, {});
  try {
    await repo.write([change(path, next, draft.revision)]);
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
const prefix = 'trifena.draft.';
const inflight = new Map<string, Promise<Item<Text>>>();
export function draftKey(uid: string, path: string, id: string) {
  return `${prefix + uid}.${path}/${id}`;
}
export function keepDraft<T extends Text>(k: string, draft: Item<T>) {
  sessionStorage.setItem(k, JSON.stringify(draft));
}
export function recover<T extends Text>(key: string): Item<T> | undefined {
  const raw = sessionStorage.getItem(key);
  return raw ? JSON.parse(raw) : undefined;
}
export function pendingDrafts(uid: string) {
  return Object.keys(sessionStorage).filter((k) => k.startsWith(`${prefix + uid}.`));
}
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
  const path = key.slice(`${prefix + uid}.`.length, key.lastIndexOf('/'));
  const job = saveRevision(repo, path, uid, draft);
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
    } else sessionStorage.removeItem(key);
    return saved;
  } finally {
    inflight.delete(key);
  }
}

export async function syncDrafts(repo: Documents, uid: string) {
  for (const key of pendingDrafts(uid)) {
    await flushDraft(repo, key, uid);
  }
  if (pendingDrafts(uid).length) throw Error('Reconnect to finish saving your drafts first.');
}
