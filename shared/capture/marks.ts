import { cut, type Found, hits, withoutLinks } from './text.js';

export type Priority = 'high' | 'normal' | 'low';

function marked(source: string, pattern: RegExp): Found<string>[] {
  return [...hits(withoutLinks(source), pattern)].map((hit) =>
    cut(source, hit.index, hit.index + hit[0].length, hit[1] ?? ''),
  );
}

/** Every #tag, in small letters. "#12" is a number and stays text. */
export const findTags = (source: string): Found<string>[] =>
  marked(source, /#((?=[\p{N}_/-]*\p{L})[\p{L}\p{N}_/-]*[\p{L}\p{N}])/u).map((found) => ({
    ...found,
    value: found.value.toLowerCase(),
  }));

/** The first ~area, in small letters. "~5 min" is an estimate and stays text. */
export function findArea(source: string): Found<string> | null {
  const [found] = marked(source, /~([a-z][a-z0-9_-]*)/i);
  return found ? { ...found, value: found.value.toLowerCase() } : null;
}

/** Everyone named with @, as typed. */
export const findPeople = (source: string): Found<string>[] =>
  marked(source, /@(\p{L}(?:[\p{L}\p{N}_-]*[\p{L}\p{N}])?)/u);

/** Every [[Title]], without its brackets. */
export const findLinks = (source: string): Found<string>[] =>
  [...source.matchAll(/\[\[([^\]\n]+)\]\]/g)].flatMap((hit) => {
    const title = hit[1]?.trim();
    return title ? [cut(source, hit.index, hit.index + hit[0].length, title)] : [];
  });

const priorities = new Map<string, Priority>([
  ['high', 'high'],
  ['urgent', 'high'],
  ['1', 'high'],
  ['normal', 'normal'],
  ['2', 'normal'],
  ['low', 'low'],
  ['3', 'low'],
]);
/** !high, !normal or !low. !urgent means high, and 1 to 3 go from high to low. */
export function findPriority(source: string): Found<Priority> | null {
  for (const found of marked(source, /!([a-z]+|\d)/i)) {
    const value = priorities.get(found.value.toLowerCase());
    if (value) return { ...found, value };
  }
  return null;
}
