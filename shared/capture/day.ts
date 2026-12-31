import {
  addDaysLocalDate as add,
  addMonthsLocalDate as addMonths,
  diffDaysLocalDate as diff,
  getWeekStartLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '../dates/localDate.js';
import { weekdayOf } from '../repeat.js';
import {
  atEnd,
  atStart,
  cut,
  earliest,
  type Found,
  hits,
  monthNumber,
  monthWord,
  numberWord,
  plain,
  toNumber,
  weekdayIndex,
  weekdayWord,
} from './text.js';

export interface DayOptions {
  /** Decides which Friday "next fri" is. */
  weekStart?: 'monday' | 'sunday';
  /** For things that have happened: "fri" and "12 May" are then the last ones, not the next. */
  past?: boolean;
}

const nth = String.raw`(\d{1,2})(?:st|nd|rd|th|\.)?`;
const year = String.raw`(?:,?\s+((?:19|20|21)\d{2})(?![:.]?\d))?`;
const lead = String.raw`(?:${weekdayWord}[.,]?\s+)?`;
const to = String.raw`(?:\s*[-–—]\s*|\s+(?:to|until|till|through)\s+)`;
// "may" is also a verb.
const month = String.raw`(${monthWord})(?!\s+(?:be|not|have|need|also|want)\b)`;
const dayMonth = String.raw`${nth}\s*(?:of\s+)?${month}`;
const monthDay = String.raw`(${monthWord})\.?\s+${nth}`;
const iso = String.raw`(\d{4}-\d{2}-\d{2})`;
const fixed = (pattern: string) => new RegExp(pattern, 'i');

const isoDay = fixed(iso);
const dayFirst = fixed(`${lead}${dayMonth}${year}`);
const monthFirst = fixed(`${lead}${monthDay}${year}(?!\\s*(?:km|kg|min|minutes|h|%|€)(?![a-z]))`);
const word =
  /(?:the\s+)?(?:day\s+after\s+tomorrow|day\s+before\s+yesterday)|today|tonight|tomorrow|yesterday/i;
const ahead = fixed(String.raw`in\s+(${numberWord})\s*(days?|d|weeks?|w|months?|years?)`);
const ago = fixed(String.raw`(${numberWord})\s+(days?|weeks?|months?|years?)\s+ago`);
const weekend = /(this|next)\s+weekend/i;
const weekday = fixed(
  String.raw`(?:(on|next|every|by|from|until|till|til|this|last)\s+)?(${weekdayWord})`,
);

const built = (y: number, m: number, d: number): LocalDateString | null => {
  const day = `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  return isValidLocalDate(day) ? day : null;
};
/** A day and month in the nearest year that has them. 29 February may be some years away. */
function nearest(m: number, d: number, today: LocalDateString, past = false) {
  const now = Number(today.slice(0, 4));
  for (let i = 0; i <= 8; i++) {
    const day = built(past ? now - i : now + i, m, d);
    if (day && (past ? day <= today : day >= today)) return day;
  }
  return null;
}
function moved(today: LocalDateString, by: number, unit: string) {
  if (/^[my]/i.test(unit)) return addMonths(today, /^y/i.test(unit) ? by * 12 : by);
  return add(today, /^w/i.test(unit) ? by * 7 : by);
}

/** Everyday words that begin like a weekday: "sun cream", "sat down". */
const sunny =
  /^\s+(?:cream|screen|block|lotion|oil|hat|glasses|dress|shade|light|rise|set|tan|burn|dried|bed|salutations?|protection)\b/i;
const seated = /^\s+(?:down|with|in|on|by|for|through|outside|alone|still|there|together)\b/i;
const everyday = /(?:^|\s)(?:the|some|more|no|a|of|in|i|we|he|she|they|it|who|cat)\s+$/i;
const inList = new RegExp(String.raw`${weekdayWord}s?\s*(?:,|and|&|/|or|\+)\s*$`, 'i');
const listGoesOn = new RegExp(String.raw`^\s*(?:,|and|&|/|or|\+)\s*${weekdayWord}(?![a-z])`, 'i');

function findWeekday(source: string, text: string, today: LocalDateString, options: DayOptions) {
  for (const hit of hits(text, weekday)) {
    const [all, first = '', name = ''] = hit;
    const end = hit.index + all.length;
    const nameAt = end - name.length;
    const how = first.toLowerCase();
    const before = text.slice(0, nameAt);
    const after = text.slice(end);
    // Several days are a repeat or a list, and one of them would be the wrong answer.
    if (inList.test(before) || listGoesOn.test(after)) continue;
    if (/^sun$/i.test(name) && sunny.test(after)) continue;
    const led = /^(?:on|next|every|by|from|until|till|til)$/.test(how);
    if (!led) {
      if (/^sat$/i.test(name) && seated.test(after)) continue;
      if (/^(?:sun|sat|wed|mon)$/i.test(name) && !how && everyday.test(before)) continue;
      const heading = /^:(?!\d)/.test(after);
      if (!heading && !atStart(text, hit.index) && !atEnd(text, end)) continue;
    }
    const target = weekdayIndex(name);
    const now = weekdayOf(today);
    let day: LocalDateString;
    if (how === 'next') {
      const sunday = options.weekStart === 'sunday';
      const week = add(getWeekStartLocalDate(today, options.weekStart), 7);
      day = add(week, sunday ? (target + 1) % 7 : target);
    } else if (how === 'last' || options.past) day = add(today, -((now - target + 7) % 7 || 7));
    else if (how === 'this') day = add(today, (target - now + 7) % 7);
    else day = add(today, (target - now + 7) % 7 || 7);
    const start = /^(?:next|last|this)$/.test(how) ? hit.index : nameAt;
    return cut(source, start, end, day);
  }
  return null;
}

/**
 * The first day the text names.
 *
 * A weekday counts only at the start or end of the text, before a colon, or after on, next, every,
 * by, from and until. Times, tags and the like do not hide the end. A bare weekday is never today:
 * "fri" typed on a Friday is a week away. "next fri" is the Friday of the coming calendar week.
 * Without a year a date is the next one, or with `past` the last one.
 */
export function findDay(
  source: string,
  today: LocalDateString,
  options: DayOptions = {},
): Found<LocalDateString> | null {
  const text = plain(source);
  const first = (pattern: RegExp, read: (hit: RegExpExecArray) => LocalDateString | null) => {
    for (const hit of hits(text, pattern)) {
      const day = read(hit);
      if (day?.length === 10) return cut(source, hit.index, hit.index + hit[0].length, day);
    }
    return null;
  };
  const dated = (d = '', m = '', y?: string) =>
    y
      ? built(Number(y), monthNumber(m), Number(d))
      : nearest(monthNumber(m), Number(d), today, options.past);
  return earliest([
    first(isoDay, ([, day = '']) => (isValidLocalDate(day) ? day : null)),
    first(dayFirst, ([, d, m, y]) => dated(d, m, y)),
    first(monthFirst, ([, m, d, y]) => dated(d, m, y)),
    first(word, ([found]) => {
      const name = found.toLowerCase();
      if (name.includes('after')) return add(today, 2);
      if (name.includes('before')) return add(today, -2);
      return add(today, name === 'tomorrow' ? 1 : name === 'yesterday' ? -1 : 0);
    }),
    first(ahead, ([, n = '', unit = '']) => moved(today, toNumber(n), unit)),
    first(ago, ([, n = '', unit = '']) => moved(today, -toNumber(n), unit)),
    first(weekend, ([, which = '']) => {
      const saturday = add(today, 5 - weekdayOf(today));
      if (/next/i.test(which)) return add(saturday, 7);
      return saturday < today ? today : saturday;
    }),
    findWeekday(source, text, today, options),
  ]);
}

const isoRange = fixed(`${iso}${to}${iso}`);
const oneMonth = fixed(`${nth}${to}${dayMonth}${year}`);
const twoMonths = fixed(`${dayMonth}${year}${to}${dayMonth}${year}`);
const oneMonthFirst = fixed(`${monthDay}${to}${nth}${year}`);
const twoMonthsFirst = fixed(`${monthDay}${year}${to}${monthDay}${year}`);

/**
 * A stretch of days: "12-18 May", "28 Apr - 3 May", "2027-05-12 to 2027-05-18". Without a year it is
 * the next one that has not ended yet, so a trip that is already under way is found too.
 */
export function findDays(
  source: string,
  today: LocalDateString,
): Found<{ from: LocalDateString; to: LocalDateString }> | null {
  const text = plain(source);
  type Part = [day?: string, month?: string, year?: string];
  const first = (pattern: RegExp, read: (hit: RegExpExecArray) => [Part, Part]) => {
    for (const hit of hits(text, pattern)) {
      const [[d1, m1 = '', y1], [d2, m2 = '', y2]] = read(hit);
      const a = [monthNumber(m1), Number(d1)] as const;
      const b = [monthNumber(m2), Number(d2)] as const;
      if (m1 === m2 && !y1 && a[1] > b[1]) continue;
      let from = y1 ? built(Number(y1), ...a) : null;
      const end = y2 ? built(Number(y2), ...b) : nearest(...b, from ?? today);
      if (!y1 && end) from = nearest(...a, end, true);
      if (from && end && from <= end)
        return cut(source, hit.index, hit.index + hit[0].length, { from, to: end });
    }
    return null;
  };
  const plainRange = () => {
    for (const hit of hits(text, isoRange)) {
      const [all, from = '', end = ''] = hit;
      if (isValidLocalDate(from) && isValidLocalDate(end) && diff(from, end) >= 0)
        return cut(source, hit.index, hit.index + all.length, { from, to: end });
    }
    return null;
  };
  return earliest([
    plainRange(),
    first(oneMonth, ([, d1, d2, m, y]) => [
      [d1, m, y],
      [d2, m, y],
    ]),
    first(twoMonths, ([, d1, m1, y1, d2, m2, y2]) => [
      [d1, m1, y1],
      [d2, m2, y2],
    ]),
    first(oneMonthFirst, ([, m, d1, d2, y]) => [
      [d1, m, y],
      [d2, m, y],
    ]),
    first(twoMonthsFirst, ([, m1, d1, y1, m2, d2, y2]) => [
      [d1, m1, y1],
      [d2, m2, y2],
    ]),
  ]);
}
