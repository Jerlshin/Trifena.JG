import type { SearchableItem } from '@core/plugins/types';
import { entityUri, type LinkRelation, type Reference } from './types';

export { entityUri, type LinkRelation, parseEntityUri, type Reference } from './types';

const wiki = /\[\[([^\]\n]+)\]\]/g;
const norm = (title: string) => title.trim().toLowerCase();
/** `[[Title|other words]]` points at the title and shows the words. */
const titleIn = (label: string) => label.split('|')[0]?.trim() ?? '';
/** A title as it can stand between the brackets. The stored address still finds the record. */
export const linkable = (title: string) => title.replace(/[[\]|\s]+/g, ' ').trim();

function extractSnippet(source: string, index: number, length: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(source.length, index + length + 50);
  const raw = source.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${raw}${end < source.length ? '…' : ''}`.slice(0, 120);
}

const byTitle = new WeakMap<SearchableItem[], Map<string, SearchableItem[]>>();
/** Every record with exactly this title. Looking through thousands again per keystroke would show. */
function titled(index: SearchableItem[], title: string) {
  let known = byTitle.get(index);
  if (!known) {
    known = new Map();
    for (const item of index) {
      const key = norm(linkable(item.title));
      const others = known.get(key);
      if (others) others.push(item);
      else known.set(key, [item]);
    }
    byTitle.set(index, known);
  }
  return known.get(norm(linkable(title))) ?? [];
}
const points = (link: Reference, item: SearchableItem) =>
  link.targetPlugin === item.pluginId && link.targetId === item.id;
/** Among records with one title, the one this text already links to comes first. */
function exact(title: string, links: Reference[], index: SearchableItem[]) {
  const found = titled(index, title);
  return found.find((item) => links.some((l) => points(l, item))) ?? found[0];
}
const storedAs = (title: string, links: Reference[]) =>
  links.filter((l) => norm(l.label) === norm(title));

/**
 * The record behind a `[[link]]`: the stored address first, so a renamed record is still found, then
 * a record with exactly this title. A title that only begins the same way is another record.
 */
export function resolve(label: string, links: Reference[] | undefined, index: SearchableItem[]) {
  const title = titleIn(label);
  for (const link of storedAs(title, links ?? [])) {
    const target = index.find((item) => points(link, item));
    if (target) return target;
  }
  return title ? exact(title, links ?? [], index) : undefined;
}

/**
 * Where a `[[link]]` leads, also while its record is not loaded or its module is switched off. Only a
 * title without any address is free for a new record.
 */
export function addressOf(
  label: string,
  links: Reference[] | undefined,
  index: SearchableItem[],
): Pick<SearchableItem, 'id' | 'pluginId'> | undefined {
  const found = resolve(label, links, index);
  if (found) return found;
  const stored = storedAs(titleIn(label), links ?? [])[0];
  return stored && { id: stored.targetId, pluginId: stored.targetPlugin };
}

/** The address of a record, stored next to the words that mention it. */
export function reference(
  target: SearchableItem,
  label = linkable(target.title),
  spaceRoot?: string,
  relation: LinkRelation = 'references',
): Reference {
  const ref: Reference = { targetPlugin: target.pluginId, targetId: target.id, label };
  if (!spaceRoot) return ref;
  const uri = entityUri(spaceRoot, target.pluginId, target.entityType, target.id);
  return { ...ref, uri, relation };
}
/** Says which record a title means, when someone picked it from a list or has just made it. */
export function linked(
  links: Reference[],
  target: SearchableItem,
  label?: string,
  spaceRoot?: string,
) {
  const next = reference(target, label, spaceRoot);
  return [...links.filter((l) => norm(l.label) !== norm(next.label)), next];
}

/**
 * Collects the `[[links]]` of a text. An address stored earlier stays, even while its module is
 * switched off or its record has another name by now. A new one needs exactly the title.
 */
export function references(
  source: string,
  index: SearchableItem[],
  prior: Reference[] = [],
  spaceRoot?: string,
  relation?: LinkRelation,
) {
  const refs = new Map<string, Reference>();
  for (const match of source.matchAll(wiki)) {
    const label = titleIn(match[1] ?? '');
    if (!label) continue;
    const stored = storedAs(label, prior)[0];
    const target = stored ? undefined : exact(label, prior, index);
    const ref = stored ?? (target && reference(target, undefined, spaceRoot, relation));
    if (!ref) continue;
    // After a rename two titles can mean one record. Both have to be found again.
    refs.set(
      `${ref.targetPlugin}:${ref.targetId}:${norm(ref.label)}`,
      spaceRoot ? { ...ref, snippet: extractSnippet(source, match.index, match[0].length) } : ref,
    );
  }
  return [...refs.values()];
}

/** The text after a record it mentions got another name. Own words after a bar stay. */
export function renamed(body: string, oldTitle: string, newTitle: string) {
  const [was, now] = [norm(linkable(oldTitle)), linkable(newTitle)];
  if (!was || !now) return body;
  return body.replace(wiki, (whole, label: string) => {
    if (norm(titleIn(label)) !== was) return whole;
    const bar = label.indexOf('|');
    return `[[${now}${bar < 0 ? '' : label.slice(bar)}]]`;
  });
}

/** The records that link to this one. */
export function mentions(index: SearchableItem[], id: string, pluginId?: string) {
  return index.filter(
    (other) =>
      !(other.id === id && (!pluginId || other.pluginId === pluginId)) &&
      other.links?.some((l) => l.targetId === id && (!pluginId || l.targetPlugin === pluginId)),
  );
}

export function related(item: SearchableItem, index: SearchableItem[]) {
  return index.filter(
    (other) =>
      other.id !== item.id &&
      (item.links?.some((l) => points(l, other)) || other.links?.some((l) => points(l, item))),
  );
}
