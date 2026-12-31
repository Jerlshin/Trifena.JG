/** A piece of the text that a reader understood, and where it stands. */
export interface Found<T> {
  value: T;
  start: number;
  end: number;
  text: string;
}

/** Runs a matcher. Any error means "no match", so odd text can never stop the field from working. */
export function guard<T>(run: () => T): T | null {
  try {
    return run();
  } catch {
    return null;
  }
}

export const cut = <T>(text: string, start: number, end: number, value: T): Found<T> => ({
  value,
  start,
  end,
  text: text.slice(start, end),
});

export const weekdayWord =
  '(?:mon(?:day)?|tue(?:s(?:day)?)?|wed(?:s|nesday)?|thu(?:r(?:s(?:day)?)?)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)';
export const monthWord =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
/** 0 = Monday, or -1. */
export const weekdayIndex = (word: string) =>
  ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].indexOf(word.slice(0, 3).toLowerCase());
/** 1 = January, or 0. */
export const monthNumber = (word: string) =>
  ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(
    word.slice(0, 3).toLowerCase(),
  ) + 1;
const numbers = new Map(
  ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'].map((w, i) => [
    w,
    i + 1,
  ]),
);
export const numberWord = `(?:\\d{1,3}|an?|${[...numbers.keys()].join('|')})`;
export const toNumber = (word: string) =>
  /^\d/.test(word) ? Number(word) : (numbers.get(word.toLowerCase()) ?? 1);

/** Stands in for text that has a meaning of its own, one for one, so positions stay true. */
const hidden = '\uFFFC';
const hide = (text: string, pattern: RegExp) =>
  text.replace(
    pattern,
    (all: string, before: string) => before + hidden.repeat(all.length - before.length),
  );
/** Hides links and addresses, where "[[12 May]]" is a title and not a date. */
export const withoutLinks = (text: string) =>
  hide(text, /()(?:\[\[[^\]\n]*\]\]|\b(?:https?:\/\/|www\.)\S+|[^\s@]{1,64}@[^\s@]+\.[^\s@]+)/gi);
/** Hides #tags, @people, ~areas and !priorities too. */
export const plain = (text: string) =>
  hide(
    withoutLinks(text),
    /(^|[\s(,;])(?:#[\p{L}\p{N}_/-]+|[@~]\p{L}[\p{L}\p{N}_-]*|![\p{L}\p{N}]+)/gu,
  );

const letter = /[\p{L}\p{N}_]/u;
/**
 * True when a piece is not part of a longer word or number: "sun" in "sunday" or "sun-dried", "18"
 * in "12-18" and "14:00" in "14:00-15:30" are not. `after` names marks that may follow.
 */
function alone(text: string, start: number, end: number, after = ''): boolean {
  const at = (i: number) => text[i] ?? ' ';
  const digit = (i: number) => /\d/.test(at(i));
  const word = (i: number) => letter.test(at(i));
  if (word(start - 1) || (word(end) && word(end - 1))) return false;
  if (digit(start)) {
    if (/\p{Sc}/u.test(at(start - 1))) return false;
    if (/[.,:'’/–-]/.test(at(start - 1)) && digit(start - 2)) return false;
  } else if (/['’/-]/.test(at(start - 1)) && word(start - 2)) return false;
  if (after.includes(at(end))) return true;
  if (digit(end - 1))
    return !/\p{Sc}/u.test(at(end)) && !(/[.,:'’/–-]/.test(at(end)) && digit(end + 1));
  return !(/['’/–-]/.test(at(end)) && word(end + 1));
}

/** Every place where a pattern stands alone. */
export function* hits(text: string, pattern: RegExp, after?: string): Generator<RegExpExecArray> {
  const scan = new RegExp(pattern.source, `${pattern.flags.replace('g', '')}g`);
  for (let hit = scan.exec(text); hit; hit = scan.exec(text)) {
    if (hit[0] && alone(text, hit.index, hit.index + hit[0].length, after)) yield hit;
    else scan.lastIndex = hit.index + 1;
  }
}

/** The first piece in the text. Of two that start together, the longer one. */
export function earliest<F extends Found<unknown>>(found: (F | null | undefined)[]): F | null {
  return found.reduce<F | null>((best, next) => {
    if (!next) return best;
    if (!best || next.start < best.start) return next;
    return next.start === best.start && next.end > best.end ? next : best;
  }, null);
}

/** Times, lengths, amounts, tags and small words that may stand beside a day at the edge. */
const passing = new RegExp(
  [
    `${hidden}+`,
    String.raw`\d{1,2}[:.]\d{2}(?:\s?[ap]m\b)?`,
    String.raw`\p{Sc}\s?\d+(?:[.,]\d+)?`,
    String.raw`\d+(?:[.,]\d+)?\s?(?:\p{Sc}|(?:am|pm|h|hrs?|hours?|m|mins?|minutes?|km|eur|usd|gbp|inr|chf)\b)(?:\d{1,2}\b)?`,
    String.raw`\b(?:at|for|from|to|until|till|by|um|uhr|noon|midnight|daily|weekly|monthly|yearly)\b`,
    String.raw`\bevery\s+(?:\d+\s+)?(?:day|week|month|year)s?\b`,
    String.raw`[\s,;.!?()–-]+`,
  ].join('|'),
  'giu',
);
const empty = (rest: string) => rest.length < 200 && rest.replace(passing, '') === '';
export const atStart = (text: string, start: number) => empty(text.slice(0, start));
export const atEnd = (text: string, end: number) => empty(text.slice(end));

const measure = new RegExp(
  String.raw`^\s*(?:[%°\p{Sc}×]|(?:st|nd|rd|th|x|am|pm|uhr|h|hrs?|hours?|m|mins?|minutes?|sec|seconds?|days?|nights?|weeks?|months?|years?|times|people|persons|pages|km|kilomet(?:er|re)s?|met(?:er|re)s?|cm|mm|miles?|kg|g|mg|lbs?|oz|l|ml|cl|dl|${monthWord})(?![\p{L}\p{N}'’]))`,
  'iu',
);
/** What follows says that a number counts something: "15 minutes", "3 km", "12 May". */
export const measured = (rest: string) => measure.test(rest);

/** Numbers that are nothing but a number. */
export function* numbersIn(text: string): Generator<RegExpExecArray> {
  for (const hit of hits(text, /\d+(?:[.,'’\u00a0\u202f]\d+)*/))
    if (!measured(text.slice(hit.index + hit[0].length))) yield hit;
}

/**
 * Reads 1,5 or 1.5 or 1.250,00 into whole thousandths, without floating point. One mark before three
 * digits is a decimal mark or groups thousands, depending on what is counted.
 */
export function thousandths(raw: string, grouping: boolean): number | null {
  const text = raw.replace(/['’\s]/g, '');
  const mark = text[Math.max(text.lastIndexOf('.'), text.lastIndexOf(','))];
  const parts = mark ? text.split(mark) : [text];
  let whole = text;
  let rest = '';
  if (mark && (parts.length > 2 || (grouping && parts[1]?.length === 3))) {
    if (parts.slice(1).some((part) => part.length !== 3)) return null;
    whole = parts.join('');
  } else if (mark) [whole = '', rest = ''] = parts;
  whole = whole.replace(/[.,]/g, '');
  if (!/^\d+$/.test(whole) || rest.length > 3) return null;
  const value = Number(whole + rest.padEnd(3, '0'));
  return Number.isSafeInteger(value) ? value : null;
}

const connector = 'and|at|by|for|from|in|on|to|until|till|um';
const between = new RegExp(String.raw`^[\s,;–-]*(?:(?:${connector})[\s,;–-]*)*$`, 'i');
const named = new RegExp(
  `^(?:${weekdayWord}|${monthWord}|\\d{4}-\\d{2}|\\d{1,2}\\D{0,3}[\\s–-].*[a-z])`,
  'i',
);
/** The words that lead into a piece, which mean nothing without it. */
function leadIn(piece: string): RegExp {
  let words = 'by|for|from|since|starting|until|till|til';
  if (/^(?:\d{1,2}[:.]\d{2}|\d{1,2}\s?[ap]\.?m|noon|midday|midnight)/i.test(piece))
    words = 'around|at|by|for|from|until|till|til|um';
  else if (/^[#@~![]/.test(piece)) return /(?!)/;
  else if (/^\d+(?:[.,]\d+)?\s*(?:h|m|hours?|hrs?|mins?|minutes?|k?g|km|l|ml)\b/i.test(piece))
    words = 'for';
  else if (named.test(piece)) words += '|on';
  else if (/^[^\p{L}]/u.test(piece)) words = 'for';
  return new RegExp(String.raw`(?:^|\s)(?:${words})\s+(?:the\s+)?$`, 'i');
}

/**
 * The text without the pieces that were understood. Words that only led into them go too, so "call
 * bank on fri at 10:00" becomes "call bank". Everything else stays as it was typed.
 */
export function without(text: string, ...found: (Found<unknown> | null | undefined)[]): string {
  const pieces = found
    .filter((piece) => piece != null)
    .map(({ start, end }) => ({ start, end }))
    .sort((a, b) => a.start - b.start);
  if (!pieces.length) return tidy(text);
  let kept = '';
  let at = 0;
  let last = '';
  for (const { start, end } of pieces) {
    if (end <= at) continue;
    const gap = text.slice(at, Math.max(at, start));
    last = text.slice(start, end);
    if (at === 0 || !between.test(gap)) kept += gap.replace(leadIn(last), ' ');
    else kept += ' ';
    at = end;
    // "dinner fri: lasagne" keeps its colon close, "(fri)" leaves no brackets.
    if (/^[,.;:!?)]/.test(text.slice(at))) kept = kept.trimEnd();
  }
  const rest = text.slice(at);
  if (!rest.trim()) {
    // Nothing follows, so a last "with" or "at" has lost its object.
    kept = kept.trimEnd();
    if (/^[#@~![]/.test(last)) kept = kept.replace(/\s(?:about|at|by|for|from|on|to|with)$/i, '');
  }
  const whole = kept.trim()
    ? kept + rest
    : rest.replace(/^\s*(?:for|of|on)\s+/i, (word) => (/^[\d\p{Sc}]/u.test(last) ? '' : word));
  return tidy(whole.replace(/\(\s*\)/g, ' ')).replace(/^[,;:.–-]+\s*|\s*[,;:–-]+$/g, '');
}
const tidy = (text: string) =>
  text
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim();
