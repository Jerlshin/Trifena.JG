import type { Documents } from '@core/data/documents';
import { draftKey, flushDraft, keepDraft, recover } from '@core/data/drafts';
import type { Item } from '@core/data/item';
import { references } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import { added, longest, type Note } from './engine';

/** Gives the new text, or nothing when this text cannot take the change. */
type Edit = (body: string) => string | undefined;
export interface Shelf {
  repo: Documents;
  uid: string;
  path: string;
  root: string;
  index: SearchableItem[];
}

/** Notes that are open for writing right now. A line for one of them is written on that page. */
const pages = new Map<string, (edit: Edit) => boolean>();
/** Called by an open page. Returns the way to close it. */
export function opened(path: string, id: string, write: (edit: Edit) => boolean) {
  const key = `${path}/${id}`;
  pages.set(key, write);
  return () => {
    if (pages.get(key) === write) pages.delete(key);
  };
}

/**
 * Changes the text of a note that may be open on another device. It takes the same way as anything
 * typed in it: kept on this device first, then compared with the server, and kept as a second copy
 * when both changed.
 */
async function rewrite({ repo, uid, path, root, index }: Shelf, item: Item<Note>, edit: Edit) {
  const page = pages.get(`${path}/${item.id}`);
  if (page) return page(edit);
  const key = draftKey(uid, path, item.id);
  const waiting = recover<Note>(key);
  const keep = (from: Item<Note>) => {
    const body = edit(from.payload.body);
    if (body === undefined || body.length > longest) return false;
    const links = references(body, index, from.payload.links, root);
    keepDraft(key, { ...from, payload: { ...from.payload, body, links } });
    return true;
  };
  const from = waiting ?? item;
  let kept = keep(from);
  if (!waiting && navigator.onLine) {
    // The copy here may be from an earlier visit. A look at the server saves a needless second copy.
    const newest = await repo.read<Item<Note>>(`${path}/${item.id}`).catch(() => null);
    if (newest && newest.revision > from.revision && !newest.deletedAt) kept = keep(newest) || kept;
  }
  if (!kept) return false;
  // Without a connection the line waits here like any other draft.
  void flushDraft(repo, key, uid).catch(() => {});
  return true;
}
/** Adds a line at the end. Undefined when the note is full, otherwise the way back. */
export async function append(shelf: Shelf, item: Item<Note>, line: string) {
  const kept = await rewrite(shelf, item, (body) => {
    const next = added(body, line);
    return next.length > longest ? undefined : next;
  });
  if (!kept) return;
  return () =>
    void rewrite(shelf, item, (body) => {
      const at = body.lastIndexOf(line);
      if (at < 0) return;
      const start = body.lastIndexOf('\n', at) + 1;
      return `${body.slice(0, start)}${body.slice(at + line.length).trimStart()}`.trimEnd();
    });
}
