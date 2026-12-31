import type { SearchableItem } from '@core/plugins/types';
import { inCode, insertBlock, line, type Written, wrap } from './commands';

/** What someone is in the middle of typing: a block after `/`, or a record after `[[`. */
export interface Trigger {
  kind: 'block' | 'link';
  from: number;
  query: string;
}
export function triggerAt(text: string, at: number): Trigger | undefined {
  const row = text.slice(Math.max(text.lastIndexOf('\n', at - 1) + 1, at - 120), at);
  const link = /\[\[([^[\]|]{0,100})$/.exec(row);
  const block = link ? null : /(?:^|\s)\/([\p{L}\p{N} ]{0,24})$/u.exec(row);
  const query = (link ?? block)?.[1];
  if (query === undefined || (block && /^ | {2}/.test(query)) || inCode(text, at)) return;
  return link
    ? { kind: 'link', from: at - query.length - 2, query }
    : { kind: 'block', from: at - query.length - 1, query };
}

/** Something the `/` menu can put on the page. */
export interface Piece {
  id: string;
  label: string;
  /** Other words people look for it by. */
  words?: string;
  run: (s: Written) => Written;
}
const table = '| Name | Notes |\n| --- | --- |\n|  |  |';
export const pieces: Piece[] = [
  { id: 'heading', label: 'Heading', words: 'title section', run: (s) => line(s, 'heading') },
  {
    id: 'subheading',
    label: 'Small heading',
    words: 'subheading',
    run: (s) => line(s, 'subheading'),
  },
  { id: 'check', label: 'Checklist', words: 'todo task box', run: (s) => line(s, 'check') },
  { id: 'bullet', label: 'Bullet list', words: 'points', run: (s) => line(s, 'bullet') },
  { id: 'number', label: 'Numbered list', words: 'ordered steps', run: (s) => line(s, 'number') },
  { id: 'quote', label: 'Quote', words: 'callout', run: (s) => line(s, 'quote') },
  { id: 'table', label: 'Table', words: 'grid columns', run: (s) => insertBlock(s, table, 2) },
  { id: 'mark', label: 'Highlight', words: 'marker', run: (s) => wrap(s, '==') },
  { id: 'code', label: 'Code', words: 'pre', run: (s) => insertBlock(s, '```\n\n```', 4) },
  { id: 'rule', label: 'Divider', words: 'line rule', run: (s) => insertBlock(s, '---\n') },
];
export function findPieces(all: Piece[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return all;
  const score = (p: Piece) => {
    const label = p.label.toLowerCase();
    if (label.startsWith(q)) return 0;
    return `${label} ${p.words ?? ''}`.split(' ').some((w) => w.startsWith(q)) ? 1 : 2;
  };
  return all
    .map((p) => ({ p, s: score(p) }))
    .filter(({ s }) => s < 2)
    .sort((a, b) => a.s - b.s)
    .map(({ p }) => p);
}

/** Records whose title holds the words typed, best first: exact, beginning, a word in it, inside. */
export function findRecords(index: SearchableItem[], query: string, self?: string, most = 8) {
  const q = query.trim().toLowerCase();
  const found: { item: SearchableItem; score: number }[] = [];
  for (const item of index) {
    if (item.id === self) continue;
    const title = item.title.trim().toLowerCase();
    const at = title.indexOf(q);
    if (!title || at < 0) continue;
    const score = title === q ? 0 : at === 0 ? 1 : /[\s\p{P}]/u.test(title[at - 1] ?? '') ? 2 : 3;
    found.push({ item, score });
  }
  return found
    .sort((a, b) => a.score - b.score || b.item.updatedAt.localeCompare(a.item.updatedAt))
    .slice(0, most)
    .map(({ item }) => item);
}
