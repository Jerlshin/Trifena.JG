/**
 * The small Markdown that Trifena writes and draws. It reads text into plain data, so what a line
 * means is decided once, for the page, the outline and the typing commands. Nothing here makes HTML.
 */
export type Inline =
  | string
  | { kind: 'strong' | 'em' | 'mark' | 'del'; parts: Inline[] }
  | { kind: 'code'; text: string }
  | { kind: 'link'; href: string; parts: Inline[] }
  | { kind: 'wiki'; title: string; words: string };

export interface Entry {
  /** Where it stands in the source, counted from zero. */
  line: number;
  text: string;
  /** Present on checklist lines only. */
  done?: boolean;
  number?: number;
  lists: List[];
}
export interface List {
  ordered: boolean;
  entries: Entry[];
}
export type Align = 'left' | 'center' | 'right';
export type Block = { line: number } & (
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'text' | 'quote' | 'code'; text: string }
  | { kind: 'rule' }
  | { kind: 'list'; list: List }
  | { kind: 'table'; head: string[]; align: Align[]; rows: string[][] }
);
export interface Heading {
  level: 1 | 2 | 3;
  text: string;
  line: number;
}

/** Indent, marker, number, what follows the number, the gap, and the box of a checklist line. */
export const itemPattern = /^([ \t]*)([-*+]|(\d{1,3})([.)]))([ \t]+)(\[[ xX]\](?:[ \t]+|$))?/;
export const fence = (line: string) => line.trimStart().startsWith('```');
export const columns = (indent: string) => indent.replaceAll('\t', '    ').length;

// ---- Inside a line ----

/** Only addresses that open a page over https or write a mail. Everything else stays words. */
export function safeHref(raw: string): string | undefined {
  if (!/^(?:https:\/\/|mailto:)[^\s<>"]+$/i.test(raw)) return;
  try {
    const url = new URL(raw);
    if (url.protocol === 'mailto:') return url.pathname.includes('@') ? raw : undefined;
    // "https://bank.example@elsewhere.example" opens elsewhere.example. No honest link needs that.
    return url.protocol === 'https:' && url.hostname && !url.username ? raw : undefined;
  } catch {
    return;
  }
}
/** `Title|other words` as written between the double brackets. */
export function splitWiki(raw: string) {
  const at = raw.indexOf('|');
  const title = (at < 0 ? raw : raw.slice(0, at)).trim();
  return { title, words: (at < 0 ? '' : raw.slice(at + 1).trim()) || title };
}
const kinds = { '**': 'strong', '*': 'em', '==': 'mark', '~~': 'del' } as const;
const word = (char: string | undefined) => !!char && /[\p{L}\p{N}_]/u.test(char);
const solid = (char: string | undefined) => !!char && /\S/.test(char);

function runOf(text: string, at: number) {
  let end = at;
  while (text[end] === '*') end++;
  return end - at;
}
/** The bracket that ends the one at `open`, counting pairs in between. */
function partner(text: string, open: number, left: string, right: string, most: number) {
  let depth = 0;
  for (let i = open; i < text.length && i - open < most; i++) {
    if (text[i] === left) depth++;
    else if (text[i] === right && !--depth) return i;
  }
  return -1;
}
/** `[words](address)` starting at `at`, or nothing. */
export function readLink(text: string, at: number) {
  const shut = partner(text, at, '[', ']', 500);
  if (shut < 0 || text[shut + 1] !== '(') return;
  const end = partner(text, shut + 1, '(', ')', 2000);
  if (end < 0) return;
  return { words: text.slice(at + 1, shut), url: text.slice(shut + 2, end), shut, end: end + 1 };
}
const bareUrl = /https:\/\/[^\s<>"`]{1,2000}/iy;
function readUrl(text: string, at: number) {
  bareUrl.lastIndex = at;
  let url = bareUrl.exec(text)?.[0] ?? '';
  // A full stop after an address ends the sentence. A bracket belongs to it only as a pair.
  for (;;) {
    const last = url.at(-1) ?? '';
    const loose =
      /[.,;:!?'*~…]/.test(last) ||
      (last === ')' && url.split(')').length > url.split('(').length) ||
      (last === ']' && url.split(']').length > url.split('[').length);
    if (!loose) return safeHref(url);
    url = url.slice(0, -1);
  }
}

export function inline(text: string, linked = false): Inline[] {
  const out: Inline[] = [];
  /** Marks that have no end from here on. Remembering them keeps long lines quick. */
  const open = new Set<string>();
  let from = 0;
  let i = 0;
  const add = (part: Inline, end: number) => {
    if (i > from) out.push(text.slice(from, i));
    out.push(part);
    i = end;
    from = end;
  };
  const find = (mark: string, start: number) => {
    if (open.has(mark)) return -1;
    const at = text.indexOf(mark, start);
    if (at < 0) open.add(mark);
    return at;
  };
  /** Where a mark ends: right after a word, never after a space. */
  const close = (mark: keyof typeof kinds, start: number) => {
    if (open.has(mark) || !solid(text[start])) return -1;
    for (let at = text.indexOf(mark, start); at >= 0; ) {
      const stars = mark[0] === '*' ? runOf(text, at) : 0;
      const end = mark === '*' ? at + stars - 1 : stars === 3 ? at + 1 : at;
      if (end > start && solid(text[at - 1]) && (mark !== '*' || stars % 2)) return end;
      at = text.indexOf(mark, at + Math.max(mark.length, stars));
    }
    open.add(mark);
    return -1;
  };
  while (i < text.length) {
    const char = text[i];
    if (char === '`') {
      const end = find('`', i + 1);
      if (end > i + 1) {
        add({ kind: 'code', text: text.slice(i + 1, end) }, end + 1);
        continue;
      }
    } else if (!linked && char === '[' && text[i + 1] === '[') {
      const end = find(']]', i + 2);
      const raw = end < 0 ? '' : text.slice(i + 2, end);
      const { title, words } = splitWiki(raw);
      if (title && !/[\]\n]/.test(raw)) {
        add({ kind: 'wiki', title, words }, end + 2);
        continue;
      }
    }
    if (!linked && (char === '[' || (char === '!' && text[i + 1] === '['))) {
      // A picture from elsewhere is never fetched. Its address is offered as a link instead.
      const found = open.has('](') ? undefined : readLink(text, char === '!' ? i + 1 : i);
      const href = found && safeHref(found.url);
      if (href) {
        const words = found.words.trim();
        add({ kind: 'link', href, parts: words ? inline(words, true) : [href] }, found.end);
        continue;
      }
      if (text.indexOf('](', i) < 0) open.add('](');
    }
    if (!linked && (char === 'h' || char === 'H') && !word(text[i - 1])) {
      const href = readUrl(text, i);
      if (href) {
        add({ kind: 'link', href, parts: [href] }, i + href.length);
        continue;
      }
    }
    const pair = text.slice(i, i + 2);
    const mark = pair in kinds ? (pair as keyof typeof kinds) : char === '*' ? '*' : undefined;
    if (mark) {
      const start = i + mark.length;
      const end = close(mark, start);
      if (end > start) {
        const parts = inline(text.slice(start, end), linked);
        add({ kind: kinds[mark], parts }, end + mark.length);
      } else i = start;
      continue;
    }
    i++;
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}
/** The words of a line without their marks, for titles, labels and handing a line to another room. */
export function plain(text: string): string {
  const flat = (parts: Inline[]): string =>
    parts
      .map((p) =>
        typeof p === 'string'
          ? p
          : p.kind === 'code'
            ? p.text
            : p.kind === 'wiki'
              ? p.words
              : flat(p.parts),
      )
      .join('');
  return flat(inline(text)).trim();
}

// ---- Line by line ----

/** The cells of a table row. A bar inside code or a `[[link|with words]]` does not end a cell. */
function cells(row: string) {
  const text = row.trim();
  const out: string[] = [];
  let cell = '';
  for (let i = text[0] === '|' ? 1 : 0; i < text.length; i++) {
    const skip = text.startsWith('[[', i) ? ']]' : text[i] === '`' ? '`' : '';
    const end = skip ? text.indexOf(skip, i + skip.length) : -1;
    if (end >= 0) {
      cell += text.slice(i, end + skip.length);
      i = end + skip.length - 1;
    } else if (text[i] === '\\' && text[i + 1] === '|') {
      cell += '|';
      i++;
    } else if (text[i] === '|') {
      out.push(cell.trim());
      cell = '';
    } else cell += text[i];
  }
  return cell.trim() ? [...out, cell.trim()] : out;
}
function alignments(line: string | undefined): Align[] | undefined {
  if (!line?.includes('|') || !line.includes('-')) return;
  const found = cells(line);
  if (!found.length || !found.every((c) => /^:?-+:?$/.test(c))) return;
  return found.map((c) => (c.endsWith(':') ? (c.startsWith(':') ? 'center' : 'right') : 'left'));
}

export function parse(body: string): Block[] {
  const lines = body.split(/\r?\n/);
  const blocks: Block[] = [];
  /** The lists that a following line could still continue, outermost first. */
  let open: { column: number; list: List }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i] ?? '';
    const item = itemPattern.exec(text);
    if (item) {
      const column = columns(item[1] ?? '');
      const ordered = item[3] !== undefined;
      while (open.length > 1 && column < (open.at(-1)?.column ?? 0)) open.pop();
      const top = open.at(-1);
      if (top) top.column = Math.min(top.column, column);
      let list = top?.list;
      if (!top || column >= top.column + 2 || top.list.ordered !== ordered) {
        const deeper = top && column >= top.column + 2;
        const parent = deeper ? top.list.entries.at(-1) : open.at(-2)?.list.entries.at(-1);
        const last = parent?.lists.at(-1);
        list = deeper && last?.ordered === ordered ? last : { ordered, entries: [] };
        if (!parent) blocks.push({ kind: 'list', line: i, list });
        else if (list !== last) parent.lists.push(list);
        if (top && !deeper) open.pop();
        open.push({ column, list });
      }
      const box = item[6];
      list?.entries.push({
        line: i,
        text: text.slice(item[0].length),
        ...(box && { done: box[1] !== ' ' }),
        ...(ordered && { number: Number(item[3]) }),
        lists: [],
      });
      continue;
    }
    const last = open.at(-1)?.list.entries.at(-1);
    if (last && !last.lists.length && /^(?: {2}|\t)\s*\S/.test(text) && !fence(text)) {
      last.text += `\n${text.trim()}`;
      continue;
    }
    open = [];
    if (fence(text)) {
      const code: string[] = [];
      const line = i;
      while (++i < lines.length && !fence(lines[i] ?? '')) code.push(lines[i] ?? '');
      if (i < lines.length || code.length)
        blocks.push({ kind: 'code', line, text: code.join('\n') });
      continue;
    }
    const heading = /^(#{1,3}) (.*)$/.exec(text);
    if (heading) {
      const level = heading[1]?.length as Heading['level'];
      blocks.push({ kind: 'heading', line: i, level, text: heading[2] ?? '' });
      continue;
    }
    const align = text.includes('|') ? alignments(lines[i + 1]) : undefined;
    const head = align && cells(text);
    if (head && head.length === align.length) {
      const line = i;
      const rows: string[][] = [];
      for (i++; lines[i + 1]?.includes('|') && !itemPattern.test(lines[i + 1] ?? ''); i++) {
        const row = cells(lines[i + 1] ?? '');
        rows.push(head.map((_, c) => row[c] ?? ''));
      }
      blocks.push({ kind: 'table', line, head, align, rows });
    } else if (/^-{3,}\s*$/.test(text)) blocks.push({ kind: 'rule', line: i });
    else if (text.startsWith('> ')) blocks.push({ kind: 'quote', line: i, text: text.slice(2) });
    else blocks.push({ kind: 'text', line: i, text });
  }
  return blocks;
}

/** The headings of a text, with the line each one stands on. */
export function outline(body: string): Heading[] {
  return parse(body).flatMap((b) =>
    b.kind === 'heading' && b.text.trim()
      ? [{ level: b.level, text: plain(b.text), line: b.line }]
      : [],
  );
}
/** Words, and minutes to read them. Counts scripts that do not put spaces between words too. */
export function measure(body: string) {
  const text = body.trim();
  let words = 0;
  if (typeof Intl.Segmenter === 'function')
    for (const part of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text))
      words += part.isWordLike ? 1 : 0;
  else words = text ? text.split(/\s+/).length : 0;
  return { words, minutes: words ? Math.max(1, Math.round(words / 220)) : 0 };
}
