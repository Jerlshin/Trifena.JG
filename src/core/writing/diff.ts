import { fence } from './markdown';

/** A line of text, or a whole code block, with the empty lines that follow it. */
export interface Paragraph {
  text: string;
  blank: number;
}
export type Row =
  { same: true; paragraphs: Paragraph[] } | { same: false; left: Paragraph[]; right: Paragraph[] };
export type Choice = 'left' | 'right' | 'both';
/** Beyond this many comparisons the middle is shown as one difference. */
const most = 4_000_000;

export function paragraphs(body: string): Paragraph[] {
  const lines = body.split('\n');
  const out: Paragraph[] = [];
  for (let i = 0; i < lines.length; i++) {
    let text = lines[i] ?? '';
    const last = out.at(-1);
    if (!text.trim() && last) {
      last.blank++;
      continue;
    }
    const end = fence(text) ? lines.findIndex((l, j) => j > i && fence(l)) : -1;
    if (end > i) {
      text = lines.slice(i, end + 1).join('\n');
      i = end;
    }
    out.push({ text, blank: 0 });
  }
  return out;
}
export const join = (parts: Paragraph[]) =>
  parts.map((p, i) => p.text + '\n'.repeat(p.blank + (i < parts.length - 1 ? 1 : 0))).join('');

/** The longest run of things both sides have in the same order, as pairs of positions. */
function common<T>(a: T[], b: T[], key: (value: T) => string): [number, number][] {
  const [left, right] = [a.map(key), b.map(key)];
  const pairs: [number, number][] = [];
  let from = 0;
  while (from < left.length && from < right.length && left[from] === right[from])
    pairs.push([from, from++]);
  let [endA, endB] = [left.length, right.length];
  const tail: [number, number][] = [];
  while (endA > from && endB > from && left[endA - 1] === right[endB - 1])
    tail.unshift([--endA, --endB]);
  const [rows, width] = [endA - from, endB - from + 1];
  if (rows * width <= most) {
    const best = new Uint16Array((rows + 1) * width);
    const at = (i: number, j: number) => best[(i - from) * width + j - from] ?? 0;
    for (let i = endA - 1; i >= from; i--)
      for (let j = endB - 1; j >= from; j--)
        best[(i - from) * width + j - from] =
          left[i] === right[j] ? at(i + 1, j + 1) + 1 : Math.max(at(i + 1, j), at(i, j + 1));
    for (let i = from, j = from; i < endA && j < endB; )
      if (left[i] === right[j]) pairs.push([i++, j++]);
      else if (at(i + 1, j) >= at(i, j + 1)) i++;
      else j++;
  }
  return [...pairs, ...tail];
}

/** Two texts as one list of rows: what they share, and each place where they differ. */
export function compare(left: string, right: string): Row[] {
  const [a, b] = [paragraphs(left), paragraphs(right)];
  const rows: Row[] = [];
  let [i, j] = [0, 0];
  const differ = (toA: number, toB: number) => {
    if (toA > i || toB > j)
      rows.push({ same: false, left: a.slice(i, toA), right: b.slice(j, toB) });
  };
  for (const [x, y] of common(a, b, (p) => p.text.trimEnd())) {
    differ(x, y);
    const shared = a[x] as Paragraph;
    const last = rows.at(-1);
    if (last?.same) last.paragraphs.push(shared);
    else rows.push({ same: true, paragraphs: [shared] });
    [i, j] = [x + 1, y + 1];
  }
  differ(a.length, b.length);
  return rows;
}
/** One text from the choices made. A difference nobody decided keeps both, so nothing is lost. */
export const merge = (rows: Row[], choices: Partial<Record<number, Choice>>) =>
  join(
    rows.flatMap((row, i) => {
      if (row.same) return row.paragraphs;
      const choice = choices[i] ?? 'both';
      return [...(choice === 'right' ? [] : row.left), ...(choice === 'left' ? [] : row.right)];
    }),
  );

export interface Piece {
  text: string;
  changed: boolean;
}
/** Which words differ, once the two sides are alike enough for that to help. */
export function words(left: string, right: string): [Piece[], Piece[]] {
  const cut = (text: string) => text.match(/\s+|[\p{L}\p{N}_]+|[^\s\p{L}\p{N}_]/gu) ?? [];
  const [a, b] = [cut(left), cut(right)];
  const pairs = common(a, b, (w) => w);
  const alike = pairs.reduce((sum, [i]) => sum + (a[i]?.trim().length ?? 0), 0);
  const size = Math.max(left.length, right.length);
  const side = (all: string[], kept: Set<number>): Piece[] => {
    const out: Piece[] = [];
    const add = (text: string, changed: boolean) => {
      const last = out.at(-1);
      if (last?.changed === changed) last.text += text;
      else if (text) out.push({ text, changed });
    };
    for (let i = 0; i < all.length; i++) {
      let end = i;
      while (end < all.length && !kept.has(end)) end++;
      // Spaces and line ends around changed words are not worth a mark.
      const [, before = '', words = '', behind = ''] =
        /^(\s*)(.*?)(\s*)$/s.exec(all.slice(i, end).join('')) ?? [];
      add(before, false);
      add(words, true);
      add(behind, false);
      add(all[end] ?? '', false);
      i = end;
    }
    return out;
  };
  if (alike < size * 0.3)
    return [[{ text: left, changed: false }], [{ text: right, changed: false }]];
  return [side(a, new Set(pairs.map(([i]) => i))), side(b, new Set(pairs.map(([, j]) => j)))];
}
