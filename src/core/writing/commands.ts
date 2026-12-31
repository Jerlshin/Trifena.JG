import { columns, fence, itemPattern, readLink, safeHref } from './markdown';

/**
 * Everything the keyboard and the tools do to a text, as plain functions. Each takes the text with
 * its selection and returns the next one. When there is nothing to do it returns the very object it
 * was given, so a caller can leave the key to the browser.
 */
export interface Written {
  text: string;
  start: number;
  end: number;
}
export type Mark = '**' | '*' | '`' | '==' | '~~';
export type LineKind = 'heading' | 'subheading' | 'bullet' | 'number' | 'check' | 'quote';

// ---- Lines ----

/** Which line an offset is on, and how far into it. */
function place(lines: string[], offset: number) {
  let left = offset;
  for (let line = 0; line < lines.length; line++) {
    const { length } = lines[line] ?? '';
    if (left <= length) return { line, column: left };
    left -= length + 1;
  }
  return { line: lines.length - 1, column: lines.at(-1)?.length ?? 0 };
}
function touched(s: Written) {
  const lines = s.text.split('\n');
  const first = place(lines, s.start).line;
  const end = place(lines, s.end);
  // A selection that ends at the start of a line does not mean that line.
  const last = end.line > first && end.column === 0 ? end.line - 1 : end.line;
  return { lines, first, last };
}
/** Swaps the beginnings of lines and keeps the selection on the same words. */
function reprefix(
  s: Written,
  lines: string[],
  change: (line: string, index: number) => { cut: number; put: string } | undefined,
): Written {
  const changes = lines.map(change);
  const next = lines.map((line, i) => {
    const c = changes[i];
    return c ? c.put + line.slice(c.cut) : line;
  });
  if (next.every((line, i) => line === lines[i])) return s;
  const move = (offset: number) => {
    const { line, column } = place(lines, offset);
    const c = changes[line];
    const before = next.slice(0, line).reduce((sum, l) => sum + l.length + 1, 0);
    if (!c) return before + column;
    return (
      before + (column >= c.cut ? column - c.cut + c.put.length : Math.min(column, c.put.length))
    );
  };
  return { text: next.join('\n'), start: move(s.start), end: move(s.end) };
}
/** Inside a code block the marks are only characters. */
export function inCode(text: string, at: number) {
  const before = text.slice(0, at).split('\n').slice(0, -1);
  return before.filter(fence).length % 2 === 1;
}

// ---- Lists ----

function read(line: string | undefined) {
  const m = line === undefined ? null : itemPattern.exec(line);
  if (!m) return;
  const [whole, indent = '', marker = '', number, after = '', gap = ' ', box] = m;
  return {
    length: whole.length,
    indent: indent.length,
    column: columns(indent),
    number: number === undefined ? undefined : Number(number),
    /** The start of the item after this one. */
    next: `${indent}${number === undefined ? marker : `${Number(number) + 1}${after}`}${gap}${box ? '[ ] ' : ''}`,
    /** Where the words begin, which is where a list inside this item starts. */
    inner: columns(indent) + marker.length + 1,
  };
}
const belongs = (line: string | undefined) =>
  line !== undefined && (itemPattern.test(line) || /^(?: {2}|\t)\s*\S/.test(line));

/** The unbroken list around a line. */
function listAround(lines: string[], at: number) {
  let first = at;
  let last = at;
  while (belongs(lines[first - 1])) first--;
  while (belongs(lines[last + 1])) last++;
  return { first, last };
}
/** The number each ordered item of a list should carry when it counts without gaps. */
function counted(lines: string[], first: number, last: number, moved?: Set<number>) {
  const levels: { column: number; next?: number }[] = [];
  const numbers = new Map<number, number>();
  for (let i = first; i <= last; i++) {
    const item = read(lines[i]);
    if (!item) continue;
    while (levels.length > 1 && item.column < (levels.at(-1)?.column ?? 0)) levels.pop();
    let level = levels.at(-1);
    if (!level || item.column >= level.column + 2) {
      level = { column: item.column };
      levels.push(level);
    }
    level.column = Math.min(level.column, item.column);
    if (item.number === undefined) level.next = undefined;
    else {
      const number = level.next ?? (moved?.has(i) ? 1 : item.number);
      numbers.set(i, number);
      level.next = number + 1;
    }
  }
  return numbers;
}
/** Someone who numbers every line 1, or leaves gaps, does so on purpose. */
function countsUp(lines: string[], at: number) {
  const { first, last } = listAround(lines, at);
  return [...counted(lines, first, last)].every(([i, n]) => read(lines[i])?.number === n);
}
function recount(s: Written, at: number, moved?: Set<number>): Written {
  const lines = s.text.split('\n');
  const { first, last } = listAround(lines, at);
  const numbers = counted(lines, first, last, moved);
  return reprefix(s, lines, (line, i) => {
    const digits = /^[ \t]*(\d+)/.exec(line);
    const number = numbers.get(i);
    if (!digits?.[1] || number === undefined) return;
    return { cut: digits[0].length, put: digits[0].slice(0, -digits[1].length) + number };
  });
}
/** The item a line hangs under: the nearest one above that stands further out. */
function parentOf(lines: string[], at: number) {
  const column = read(lines[at])?.column ?? 0;
  for (let i = at - 1; belongs(lines[i]); i--) {
    const item = read(lines[i]);
    if (item && item.column <= column - 2) return { line: i, item };
  }
}

/** Enter: the next item of a list, or the way out when the item is empty. */
export function enter(s: Written): Written {
  const cut: Written = {
    text: s.text.slice(0, s.start) + s.text.slice(s.end),
    start: s.start,
    end: s.start,
  };
  const lines = cut.text.split('\n');
  const { line, column } = place(lines, cut.start);
  const text = lines[line] ?? '';
  const item = read(text);
  if (!item || column < item.length || inCode(cut.text, cut.start)) return s;
  const from = cut.start - column;
  const straight = countsUp(lines, line);
  if (!text.slice(item.length).trim()) {
    const parent = parentOf(lines, line);
    const put = parent?.item.next ?? '';
    const next = {
      text: cut.text.slice(0, from) + put + cut.text.slice(from + text.length),
      start: from + put.length,
      end: from + put.length,
    };
    return straight && parent ? recount(next, line) : next;
  }
  const rest = cut.text.slice(cut.start).replace(/^[ \t]+/, '');
  const at = cut.start + 1 + item.next.length;
  const next = {
    text: `${cut.text.slice(0, cut.start)}\n${item.next}${rest}`,
    start: at,
    end: at,
  };
  return straight ? recount(next, line + 1) : next;
}

/** Moves the touched items and everything that hangs under them by the same distance. */
function shift(s: Written, distance: (lines: string[], first: number) => number): Written {
  if (inCode(s.text, s.start)) return s;
  const { lines, first, last } = touched(s);
  let lead = first;
  while (lead <= last && !read(lines[lead])) lead++;
  if (lead > last) return s;
  const by = distance(lines, lead);
  if (!by) return s;
  const moved = new Set<number>();
  for (let i = lead; i <= last; i++) {
    const item = read(lines[i]);
    if (!item) continue;
    moved.add(i);
    for (let j = i + 1; belongs(lines[j]); j++) {
      const under = read(lines[j]);
      if (under && under.column < item.column + 2) break;
      moved.add(j);
    }
  }
  const straight = countsUp(lines, lead);
  const next = reprefix(s, lines, (line, i) => {
    if (!moved.has(i)) return;
    const indent = /^[ \t]*/.exec(line)?.[0] ?? '';
    return { cut: indent.length, put: ' '.repeat(Math.max(0, columns(indent) + by)) };
  });
  return straight ? recount(next, lead, moved) : next;
}
/** Tab: one level deeper, under the item above. The first item of a list has nothing to go under. */
export const indent = (s: Written) =>
  shift(s, (lines, at) => {
    const column = read(lines[at])?.column ?? 0;
    let child: number | undefined;
    for (let i = at - 1; belongs(lines[i]); i--) {
      const item = read(lines[i]);
      if (!item) continue;
      if (item.column >= column + 2) child = item.column;
      else return item.column > column - 2 ? (child ?? item.inner) - column : 0;
    }
    return 0;
  });
/** Shift-Tab: one level up, next to the item it hung under. */
export const outdent = (s: Written) =>
  shift(s, (lines, at) => {
    const column = read(lines[at])?.column ?? 0;
    return (parentOf(lines, at)?.item.column ?? 0) - column;
  });

const lead =
  /^([ \t]*)(?:(#{1,6}[ \t]+)|(>[ \t]?)|(?:[-*+]|(\d{1,3})[.)])[ \t]+(\[[ xX]\](?:[ \t]+|$))?)?/;
function kindOf(line: string): LineKind | undefined {
  const [, , heading, quote, number, box] = lead.exec(line) ?? [];
  if (heading) return heading.trim().length > 2 ? 'subheading' : 'heading';
  if (quote) return 'quote';
  if (box) return 'check';
  if (number) return 'number';
  return itemPattern.test(line) ? 'bullet' : undefined;
}
/** Makes the touched lines a heading, a list or a quote. When they all are already, it undoes that. */
export function line(s: Written, kind: LineKind): Written {
  const { lines, first, last } = touched(s);
  const mine = (text: string, i: number) =>
    i >= first && i <= last && (first === last || !!text.trim());
  const on = lines.every((text, i) => !mine(text, i) || kindOf(text) === kind);
  const list = kind === 'bullet' || kind === 'number' || kind === 'check';
  const above = read(lines[first - 1]);
  let number = above?.number === undefined ? 1 : above.number + 1;
  return reprefix(s, lines, (text, i) => {
    if (!mine(text, i)) return;
    const [whole = '', space = ''] = lead.exec(text) ?? [];
    if (on) return { cut: whole.length, put: '' };
    const marker = {
      heading: '## ',
      subheading: '### ',
      quote: '> ',
      bullet: '- ',
      check: '- [ ] ',
      number: kind === 'number' ? `${number++}. ` : '',
    }[kind];
    if (kindOf(text) === kind) return;
    return { cut: whole.length, put: (list && itemPattern.test(text) ? space : '') + marker };
  });
}
/** Ticks or clears one checklist line, counted from zero. Any other line stays as it is. */
export function toggleLine(text: string, index: number) {
  const lines = text.split('\n');
  const now = lines[index];
  if (now === undefined) return text;
  lines[index] = now.replace(
    /^([ \t]*(?:[-*+]|\d{1,3}[.)])[ \t]+\[)([ xX])(\])/,
    (_, before, box, after) => before + (box === ' ' ? 'x' : ' ') + after,
  );
  return lines.join('\n');
}
/** Ticks the checklist lines the selection touches. */
export function tick(s: Written): Written {
  const { lines, first, last } = touched(s);
  let { text } = s;
  for (let i = first; i <= last; i++) if (lines[i]) text = toggleLine(text, i);
  return text === s.text ? s : { ...s, text };
}

// ---- Words ----

const stars = (text: string, at: number, step: 1 | -1) => {
  let n = 0;
  while (text[at + n * step] === '*') n++;
  return n;
};
/** Bold and italic share a character. Two stars are bold, one is italic, three are both. */
const has = (count: number, mark: Mark) => (mark === '*' ? count % 2 === 1 : count >= 2);
function outside(text: string, from: number, to: number, mark: Mark) {
  if (mark[0] === '*') return has(Math.min(stars(text, from - 1, -1), stars(text, to, 1)), mark);
  return text.endsWith(mark, from) && text.startsWith(mark, to) && from >= mark.length;
}
/** A selection over several lines cuts through marks. The half inside it is left out again. */
function tighten(text: string, from: number, to: number, mark: Mark) {
  const run = (at: number, step: 1 | -1) => {
    if (mark[0] === '*') return stars(text, at, step);
    return text.startsWith(mark, step > 0 ? at : at - mark.length + 1) ? mark.length : 0;
  };
  const [before, tail] = [run(from - 1, -1), run(to - 1, -1)];
  const [head, behind] = [run(from, 1), run(to, 1)];
  const [open, shut] = [Math.min(before, tail), Math.min(head, behind)];
  if (open && !head && to - open > from) return [from, to - open] as const;
  if (shut && !tail && from + shut < to) return [from + shut, to] as const;
  return [from, to] as const;
}
/** The words between the marks when a piece is wrapped as a whole. */
function inside(piece: string, mark: Mark) {
  if (piece.length <= mark.length * 2) return;
  if (mark[0] === '*') {
    if (!has(Math.min(stars(piece, 0, 1), stars(piece, piece.length - 1, -1)), mark)) return;
  } else if (!piece.startsWith(mark) || !piece.endsWith(mark)) return;
  const words = piece.slice(mark.length, -mark.length);
  return mark !== '*' && words.includes(mark) ? undefined : words;
}
/** Every pair of a mark in one line. The first group is what stands before it. */
const pairs = (mark: Mark) =>
  mark === '*'
    ? /(^|[^*])\*([^\s*](?:[^*]*[^\s*])?)\*(?!\*)/g
    : new RegExp(
        `()${mark.replaceAll('*', '\\*')}(\\S(?:.*?\\S)?)${mark.replaceAll('*', '\\*')}`,
        'g',
      );
/** Takes them out, so a wider one does not end at the first of them. */
const bare = (piece: string, mark: Mark) => piece.replace(pairs(mark), '$1$2');
function places(row: string, mark: Mark) {
  return [...row.matchAll(pairs(mark))].map((m) => {
    const open = m.index + (m[1]?.length ?? 0);
    return { open, shut: m.index + m[0].length - mark.length };
  });
}
/** The pair a piece of a line lies in. */
const around = (row: string, from: number, to: number, mark: Mark) =>
  places(row, mark).find((p) => p.open + mark.length <= from && to <= p.shut);
/** A piece that begins or ends in the middle of marked words takes all of them. */
function widen(row: string, from: number, to: number, mark: Mark) {
  let [first, last] = [from, to];
  for (const { open, shut } of places(row, mark)) {
    const end = shut + mark.length;
    if (open < from && from < end && to > end) first = open;
    if (from < open && open < to && to < end) last = end;
  }
  return [first, last] as const;
}
/** Puts a mark around the selected words, line by line, or takes it away again. */
export function wrap(s: Written, mark: Mark): Written {
  const { text } = s;
  const size = mark.length;
  let { start, end } = s;
  if (start === end) {
    if (outside(text, start, end, mark))
      return {
        text: text.slice(0, start - size) + text.slice(end + size),
        start: start - size,
        end: start - size,
      };
    const letter = (at: number) => /[\p{L}\p{N}]/u.test(text[at] ?? '');
    const row = text.slice(text.lastIndexOf('\n', start - 1) + 1, start);
    // At the end of what was just wrapped, the same key steps out of it.
    const shuts = mark[0] === '*' ? has(stars(text, start, 1), mark) : text.startsWith(mark, start);
    if (shuts && row.split(mark).length % 2 === 0)
      return { text, start: start + size, end: start + size };
    if (!letter(start - 1) || !letter(start))
      return {
        text: text.slice(0, start) + mark + mark + text.slice(start),
        start: start + size,
        end: start + size,
      };
    while (letter(start - 1)) start--;
    while (letter(end)) end++;
    const next = wrap({ text, start, end }, mark);
    const at = s.start + next.start - start;
    return { ...next, start: at, end: at };
  }
  const pieces: { from: number; to: number; open?: number; shut?: number; words?: string }[] = [];
  let at = 0;
  for (const row of text.split('\n')) {
    let from = Math.max(at + (lead.exec(row)?.[0].length ?? 0), start);
    let to = Math.min(at + row.length, end);
    while (from < to && /\s/.test(text[from] ?? '')) from++;
    while (to > from && /\s/.test(text[to - 1] ?? '')) to--;
    if (from < to && !fence(row)) {
      [from, to] = widen(row, from - at, to - at, mark).map((n) => n + at) as [number, number];
      [from, to] = tighten(text, from, to, mark);
      const words = inside(text.slice(from, to), mark);
      const pair = around(row, from - at, to - at, mark);
      if (outside(text, from, to, mark)) pieces.push({ from, to, open: from - size, shut: to });
      else if (words !== undefined) pieces.push({ from, to, words });
      else if (pair) pieces.push({ from, to, open: at + pair.open, shut: at + pair.shut });
      else pieces.push({ from, to });
    }
    at += row.length + 1;
  }
  if (!pieces.length) return s;
  const wrapped = (p: (typeof pieces)[number]) => p.open !== undefined || p.words !== undefined;
  const on = pieces.every(wrapped);
  let next = '';
  let done = 0;
  let first: number | undefined;
  let final = 0;
  for (const p of pieces) {
    const { from, to, open = from, shut = to } = p;
    const piece = text.slice(from, to);
    const add = !on && !wrapped(p) ? mark : '';
    const gone = on && p.open !== undefined ? size : 0;
    if (gone) next += text.slice(done, open) + text.slice(open + gone, from);
    else next += text.slice(done, from) + add;
    first ??= next.length;
    next += on ? (p.words ?? piece) : add ? bare(piece, mark) : piece;
    final = next.length;
    if (gone) next += text.slice(to, shut);
    next += add;
    done = gone ? shut + gone : to;
  }
  return { text: next + text.slice(done), start: first ?? start, end: final };
}

/** The link the selection sits in, if any. */
function linkAround({ text, start, end }: Written) {
  const row = text.lastIndexOf('\n', start - 1) + 1;
  for (let at = text.indexOf('[', row); at >= 0 && at <= start; at = text.indexOf('[', at + 1)) {
    const found = readLink(text, at);
    if (found && end <= found.end) return found;
  }
}
/** Makes a link of the selected words and selects the place for the address. */
export function link(s: Written): Written {
  const { text, start, end } = s;
  const found = linkAround(s);
  if (found) return { text, start: found.shut + 2, end: found.end - 1 };
  const words = text.slice(start, end);
  if (words.includes('\n')) return s;
  const address = safeHref(words.trim());
  const put = `[${address ? '' : words}](${address ?? 'https://'})`;
  const at = start + put.length - 1;
  return {
    text: text.slice(0, start) + put + text.slice(end),
    start: address || !words ? start + 1 : at - 'https://'.length,
    end: address || !words ? start + 1 : at,
  };
}
const paired = (words: string, left: string, right: string) => {
  let depth = 0;
  for (const char of words) {
    if (char === left) depth++;
    if (char === right && --depth < 0) return false;
  }
  return !depth;
};
/** An address pasted over words turns them into a link. Anything else is pasted as usual. */
export function paste(s: Written, clip: string): Written {
  const { text, start, end } = s;
  const words = text.slice(start, end);
  const address = safeHref(clip.trim());
  if (
    !address ||
    !words.trim() ||
    /\n|\[\[/.test(words) ||
    safeHref(words.trim()) ||
    !paired(words, '[', ']') ||
    linkAround(s) ||
    inCode(text, start)
  )
    return s;
  const url = paired(address, '(', ')')
    ? address
    : address.replaceAll('(', '%28').replaceAll(')', '%29');
  const put = `[${words.trim()}](${url})`;
  const from = start + words.length - words.trimStart().length;
  const to = end - words.length + words.trimEnd().length;
  return {
    text: text.slice(0, from) + put + text.slice(to),
    start: from + put.length,
    end: from + put.length,
  };
}
/** Puts text at the cursor or over the selection. `caret` is where the cursor stands inside it. */
export function insert(s: Written, put: string, caret = put.length): Written {
  const at = s.start + caret;
  return { text: s.text.slice(0, s.start) + put + s.text.slice(s.end), start: at, end: at };
}
/** The same for something that needs lines of its own, such as a table. */
export function insertBlock(s: Written, put: string, caret = put.length): Written {
  const before = s.text.slice(s.text.lastIndexOf('\n', s.start - 1) + 1, s.start);
  const top = before.trim() ? '\n' : '';
  const after = s.text.slice(s.end);
  const rest = after && !after.startsWith('\n') ? '\n' : '';
  return insert(s, top + put + rest, top.length + caret);
}
/** Finishes a `[[` that was begun at `from`. */
export function complete(s: Written, from: number, label: string): Written {
  const end = s.text.startsWith(']]', s.end) ? s.end + 2 : s.end;
  return insert({ ...s, start: from, end }, `[[${label}]]`);
}
