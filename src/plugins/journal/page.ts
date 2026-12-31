import type { Documents } from '@core/data/documents';
import { draftKey, flushDraft, keepDraft, recover } from '@core/data/drafts';
import type { Item } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { references } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { blankDay, type DayPage, type Entry, wordsOf } from './engine';

/** Gives the new page, or nothing when it cannot take the change. */
export type Edit = (page: DayPage) => DayPage | undefined;
export interface Desk {
  repo: Documents;
  uid: string;
  root: string;
  index: SearchableItem[];
}
export const pathIn = (root: string) => `${root}/modules/journal/items`;

/** Links follow the words of the whole page, wherever on it they stand. */
export const withLinks = <T extends Entry>(page: T, index: SearchableItem[], root: string): T => ({
  ...page,
  links: references(wordsOf(page), index, page.links, root),
});

/** Days that are open for writing right now, the latest last. A line for one is written there. */
const pages = new Map<string, ((edit: Edit) => boolean)[]>();
/** Called by an open page. Returns the way to close it. */
export function opened(path: string, id: string, write: (edit: Edit) => boolean) {
  const key = `${path}/${id}`;
  pages.set(key, [...(pages.get(key) ?? []), write]);
  return () => {
    const rest = (pages.get(key) ?? []).filter((w) => w !== write);
    if (rest.length) pages.set(key, rest);
    else pages.delete(key);
  };
}

/** The newest copy of a day this device knows. Nothing is asked for. */
function known(repo: Documents, path: string, saved?: Item<DayPage> | null) {
  const here = repo instanceof LocalDocuments ? repo.find<Item<DayPage>>(path) : undefined;
  const best = saved && saved.revision > (here?.revision ?? 0) ? saved : here;
  return best?.deletedAt ? undefined : best;
}
/**
 * Changes a day that may be open, or that another device may be writing on. It goes the same way as
 * anything typed there: kept on this device first, then joined with what the server has. So nothing
 * has to be read before. False when the page cannot take the change.
 */
export function changeDay(
  { repo, uid, root, index }: Desk,
  day: Day,
  edit: Edit,
  /** `seen`: a copy just read. `later`: only keep it here, and `sendDay` follows after typing. */
  { seen, later = false }: { seen?: Item<DayPage> | null; later?: boolean } = {},
) {
  const path = pathIn(root);
  const key = draftKey(uid, path, day);
  let saving: Promise<Item<DayPage> | undefined> = Promise.resolve(undefined);
  const run = (change: Edit, saved = seen) => {
    const open = pages.get(`${path}/${day}`)?.at(-1);
    if (open) return open(change);
    const from =
      recover<DayPage>(key) ?? known(repo, `${path}/${day}`, saved) ?? blankDay(uid, day);
    const payload = change(from.payload);
    if (!payload) return false;
    keepDraft(key, { ...from, payload: withLinks(payload, index, root) }, from);
    if (later) return true;
    // Without a connection it waits here like any other draft.
    saving = flushDraft<DayPage>(repo, key, uid).catch(() => undefined);
    return true;
  };
  return {
    done: run(edit),
    /** Settles once the page is with the server, or at once when it has to wait. */
    saved: () => saving,
    back: async (undo: Edit) => run(undo, await saving),
  };
}
/** The same for a change that depends on what is there. An unknown page is looked at once before. */
export async function changeSeen(desk: Desk, day: Day, edit: Edit) {
  const path = `${pathIn(desk.root)}/${day}`;
  const here = pages.has(path) || recover(draftKey(desk.uid, pathIn(desk.root), day));
  const seen =
    here || known(desk.repo, path)
      ? undefined
      : await desk.repo.read<Item<DayPage>>(path).catch(() => null);
  return changeDay(desk, day, edit, { seen });
}
/** Sends what `later` kept. Undefined when nothing was waiting, or while there is no connection. */
export const sendDay = ({ repo, uid, root }: Desk, day: Day) =>
  flushDraft<DayPage>(repo, draftKey(uid, pathIn(root), day), uid).catch(() => undefined);

/** Words the command palette hands to the search of the Journal, whether or not it is open yet. */
let asked = '';
const listeners = new Set<() => void>();
export function askFor(query: string) {
  asked = query;
  for (const l of listeners) l();
}
export const askedFor = () => asked;
export function onAsked(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
