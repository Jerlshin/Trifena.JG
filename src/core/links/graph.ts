import type { SearchableItem } from '@core/plugins/types';
import type { Reference } from './types';

export type { Reference } from './types';
export function references(source: string, index: SearchableItem[], prior: Reference[] = []) {
  const refs = new Map<string, Reference>();
  for (const match of source.matchAll(/\[\[([^\]\n]+)\]\]/g)) {
    const label = match[1]?.trim();
    const stored = prior.find((l) => l.label === label);
    const target = index.find((i) => i.title === label);
    if (stored) refs.set(stored.targetId, stored);
    else if (target)
      refs.set(target.id, {
        targetPlugin: target.pluginId,
        targetId: target.id,
        label: target.title,
      });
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
