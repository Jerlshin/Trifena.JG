import type { SearchableItem } from '@core/plugins/types';
import { entityUri, type LinkRelation, type Reference } from './types';

export { entityUri, type LinkRelation, parseEntityUri, type Reference } from './types';

function extractSnippet(source: string, index: number, length: number): string {
  const start = Math.max(0, index - 40);
  const end = Math.min(source.length, index + length + 50);
  const raw = source.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${raw}${end < source.length ? '…' : ''}`.slice(0, 120);
}

/**
 * Extracts `[[wikilinks]]` using case-insensitive + trimmed title resolution, preserving prior
 * links even if the target module is currently disabled or outside the active page.
 */
export function references(
  source: string,
  index: SearchableItem[],
  prior: Reference[] = [],
  spaceRoot?: string,
  relation?: LinkRelation,
) {
  const refs = new Map<string, Reference>();
  for (const match of source.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    const label = match[1]?.trim();
    if (!label) continue;
    const norm = label.toLowerCase();
    const stored = prior.find((l) => l.label.trim().toLowerCase() === norm);
    const target =
      index.find((i) => i.title.trim().toLowerCase() === norm) ??
      index.find((i) => i.title.trim().toLowerCase().startsWith(norm));
    if (stored) {
      refs.set(
        stored.targetId,
        spaceRoot
          ? { ...stored, snippet: extractSnippet(source, match.index ?? 0, match[0].length) }
          : stored,
      );
    } else if (target) {
      const ref: Reference = {
        targetPlugin: target.pluginId,
        targetId: target.id,
        label: target.title,
      };
      if (spaceRoot) {
        ref.uri = entityUri(spaceRoot, target.pluginId, target.entityType, target.id);
        ref.relation = relation ?? 'references';
        ref.snippet = extractSnippet(source, match.index ?? 0, match[0].length);
      }
      refs.set(target.id, ref);
    }
  }
  return [...refs.values()];
}

export function related(item: SearchableItem, index: SearchableItem[]) {
  return index.filter(
    (other) =>
      other.id !== item.id &&
      (item.links?.some((l) => l.targetPlugin === other.pluginId && l.targetId === other.id) ||
        other.links?.some((l) => l.targetPlugin === item.pluginId && l.targetId === item.id)),
  );
}
