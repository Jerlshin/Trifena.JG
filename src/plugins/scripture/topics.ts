import type { Item } from '@core/data/item';
import { byCanon, type Verse } from './engine';

/** Topics are the tags of a verse, and the study chain of older apps. */
export const topicsOf = ({ chain, tags }: Verse) => [
  ...new Set([...(chain?.trim() ? [chain.trim()] : []), ...tags]),
];
export const allTopics = (verses: readonly Item<Verse>[]) =>
  [...new Set(verses.flatMap((v) => topicsOf(v.payload)))].sort((a, b) => a.localeCompare(b));

/** The verses of a topic in the order somebody gave them. What was never moved goes last. */
export function inTopic(verses: readonly Item<Verse>[], topic: string) {
  const at = (v: Item<Verse>) => v.payload.places?.[topic] ?? Number.POSITIVE_INFINITY;
  return verses
    .filter((v) => topicsOf(v.payload).includes(topic))
    .sort((a, b) => (at(a) === at(b) ? 0 : at(a) - at(b)) || byCanon(a, b));
}
const step = 1024;
/**
 * New places after one verse was moved. Usually only that one changes. The first time, or when two
 * neighbours have become too close, every verse of the topic gets a place.
 */
export function placesAfter(
  order: readonly Item<Verse>[],
  topic: string,
  from: number,
  to: number,
) {
  const next = [...order];
  const [moved] = next.splice(from, 1);
  if (!moved) return new Map<string, number>();
  next.splice(to, 0, moved);
  const at = (i: number) => next[i]?.payload.places?.[topic];
  const [before, after] = [at(to - 1), at(to + 1)];
  const others = next.filter((v) => v !== moved);
  if (others.every((v) => v.payload.places?.[topic] !== undefined)) {
    const low = before ?? (after ?? step) - step;
    const high = after ?? low + 2 * step;
    const middle = to === 0 ? high - step : (low + high) / 2;
    if ((to === 0 || middle > low) && middle < high) return new Map([[moved.id, middle]]);
  }
  return new Map(next.map((v, i) => [v.id, (i + 1) * step]));
}
/** Search looks at everything written about a verse. */
export function searchable(v: Verse) {
  return [
    v.title,
    v.text,
    v.body,
    v.translation,
    ...topicsOf(v),
    ...v.codes,
    ...Object.values(v.why ?? {}),
    ...(v.reflections ?? []).map((r) => r.text),
  ]
    .join(' ')
    .toLocaleLowerCase();
}
