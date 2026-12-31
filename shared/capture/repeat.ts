import type { LocalDateString } from '../dates/localDate.js';
import { firstOf, type Repeat } from '../repeat.js';
import { findDay } from './day.js';
import {
  atEnd,
  atStart,
  cut,
  earliest,
  type Found,
  hits,
  monthWord,
  plain,
  weekdayIndex,
  weekdayWord,
} from './text.js';

export interface RepeatFound extends Found<Repeat> {
  /** The first day the rule names, today included. Use it when the text names no day itself. */
  first: LocalDateString;
  /** The day of the month in "monthly on the 31st", to be kept with the task. */
  anchor?: number;
}

type Rule = { rule: Repeat; anchor?: number };

const counts = new Map([
  ['other', 2],
  ['second', 2],
  ['two', 2],
  ['third', 3],
  ['three', 3],
  ['four', 4],
  ['five', 5],
  ['six', 6],
]);
const count = String.raw`(\d{1,3}|${[...counts.keys()].join('|')})`;
const toCount = (text?: string) => (text ? (counts.get(text.toLowerCase()) ?? Number(text)) : 1);
const units = new Map<string, Repeat['unit']>([
  ['d', 'day'],
  ['w', 'week'],
  ['m', 'month'],
  ['y', 'year'],
]);
const toUnit = (text = '') => units.get(text.charAt(0).toLowerCase()) ?? 'day';

type Week = NonNullable<Repeat['nth']>['week'];
const places = new Map<string, Week>([
  ['first', 1],
  ['1st', 1],
  ['second', 2],
  ['2nd', 2],
  ['third', 3],
  ['3rd', 3],
  ['fourth', 4],
  ['4th', 4],
  ['fifth', 5],
  ['5th', 5],
  ['last', -1],
]);
const order = `(${[...places.keys()].join('|')})`;
const toWeek = (text = ''): Week => places.get(text.toLowerCase()) ?? 1;

const wd = `${weekdayWord}s?(?![\\p{L}\\p{N}])`;
const list = String.raw`(${wd}(?:\s*(?:,\s*and|,|and|&|\+|/)\s*${wd})*)`;
const toDays = (text = '') => {
  const words = text.match(new RegExp(weekdayWord, 'gi')) ?? [];
  return [...new Set(words.map(weekdayIndex))].sort((a, b) => a - b);
};
const pattern = (source: string) => new RegExp(source, 'iu');

const afterDone = pattern(
  String.raw`(?:every\s+)?${count}\s*(days?|weeks?|months?|years?)\s+after(?:\s+(?:i\s+)?(done|doing|finish\p{L}*|complet\p{L}*|it\s+is\s+done|it['’]s\s+done|last\s+time)(?:\s+it)?)?`,
);
const inMonth = pattern(
  String.raw`(every\s+)?(?:the\s+)?${order}\s+(${weekdayWord}|day)\s+(?:of|in)\s+(the|each|every)\s+month`,
);
const monthly = pattern(
  String.raw`(?:(?:every|each)\s+(?:${count}\s+)?months?|(monthly|quarterly))(?:\s+on\s+(?:the\s+)?(?:(last\s+day)|${order}\s+(${weekdayWord})|(\d{1,2})(?:st|nd|rd|th|\.)?(?!\s*(?:${monthWord}|[:.]\d))))?`,
);
const weekly = pattern(
  String.raw`(?:(?:every|each)\s+(?:${count}\s+)?weeks?|(weekly|fortnightly))(?:\s+on\s+${list})?`,
);
const onDays = pattern(String.raw`(?:every|each)\s+(?:${count}\s+)?${list}`);
const plural = pattern(String.raw`on\s+(${weekdayWord}s(?:\s*(?:,|and|&)\s*${weekdayWord}s)*)`);
const workdays = /(every\s+)?(weekday|weekend)(s)?/i;
const simple = pattern(
  String.raw`(?:every|each)\s+(?:${count}\s+)?(days?|years?)|(daily|yearly|annually)`,
);
const until = /^\s+(?:until|till|til)\s+/i;
const times = /^,?\s+(?:for\s+)?(\d{1,3})\s+times(?![a-z])/i;

/**
 * How often: daily, every monday, every mon and thu, weekdays, every 2 weeks, monthly on the 31st,
 * every month on the last day, every 10 days after done. "until 12 May" and "5 times" belong to it.
 *
 * Alone, "daily", "weekly", "monthly" and "yearly" count at the end or before a time or colon. In
 * "weekly review" the word describes the review and stays.
 *
 * Take it out before looking for a day, or "monthly until 12 May" seems to be due on 12 May.
 */
export function findRepeat(source: string, today: LocalDateString): RepeatFound | null {
  const text = plain(source);
  const atEdge = (hit: RegExpExecArray, start = false) => {
    const end = hit.index + hit[0].length;
    if (atEnd(text, end) || (start && atStart(text, hit.index))) return true;
    return (
      atStart(text, hit.index) &&
      /^\s*(?:[:,]|at\s+\d|\d{1,2}[:.]\d{2}|\d{1,2}\s?[ap]m)/i.test(text.slice(end))
    );
  };
  const first = (shape: RegExp, read: (hit: RegExpExecArray) => Rule | null) => {
    for (const hit of hits(text, shape)) {
      const found = read(hit);
      if (!found || !(found.rule.n > 0)) continue;
      return { ...cut(source, hit.index, hit.index + hit[0].length, found.rule), ...found };
    }
    return null;
  };
  const best = earliest([
    first(afterDone, (hit) => {
      if (!hit[3] && !atEnd(text, hit.index + hit[0].length)) return null;
      return { rule: { n: toCount(hit[1]), unit: toUnit(hit[2]), after: true } };
    }),
    first(inMonth, ([, every, which, day = '', of]) => {
      // "the last day of the month" on its own is one day and no repeat.
      if (!every && /the/i.test(of ?? '')) return null;
      const week = toWeek(which);
      const rule: Repeat = { n: 1, unit: 'month' };
      if (!/^day$/i.test(day)) return { rule: { ...rule, nth: { week, day: weekdayIndex(day) } } };
      return week === -1 ? { rule: { ...rule, last: true } } : { rule, anchor: week };
    }),
    first(monthly, (hit) => {
      const [all, n, word, last, week, day, date] = hit;
      if (word && !/\son\s/i.test(all) && !atEdge(hit)) return null;
      const rule: Repeat = { n: /^q/i.test(word ?? '') ? 3 : toCount(n), unit: 'month' };
      if (last) return { rule: { ...rule, last: true } };
      if (day) return { rule: { ...rule, nth: { week: toWeek(week), day: weekdayIndex(day) } } };
      if (!date) return { rule };
      const anchor = Number(date);
      return anchor >= 1 && anchor <= 31 ? { rule, anchor } : null;
    }),
    first(weekly, (hit) => {
      const [, n, word, days] = hit;
      if (word && !days && !atEdge(hit)) return null;
      const rule: Repeat = { n: /^f/i.test(word ?? '') ? 2 : toCount(n), unit: 'week' };
      return { rule: days ? { ...rule, days: toDays(days) } : rule };
    }),
    first(onDays, ([, n, days]) => ({
      rule: { n: toCount(n), unit: 'week', days: toDays(days) },
    })),
    first(plural, ([, days]) => ({ rule: { n: 1, unit: 'week', days: toDays(days) } })),
    first(workdays, (hit) => {
      const [, every, name = '', several] = hit;
      if (!every && !(several && atEdge(hit, true))) return null;
      const days = /end$/i.test(name) ? [5, 6] : [0, 1, 2, 3, 4];
      return { rule: { n: 1, unit: 'week', days } };
    }),
    first(simple, (hit) => {
      const [, n, unit, word] = hit;
      if (word && !atEdge(hit)) return null;
      return {
        rule: { n: toCount(n), unit: word ? (/^d/i.test(word) ? 'day' : 'year') : toUnit(unit) },
      };
    }),
  ]);
  if (!best) return null;

  // Where it ends is part of the same sentence.
  const { rule, anchor } = best;
  let { end } = best;
  const value: Repeat = { ...rule };
  const rest = source.slice(end);
  const lead = until.exec(rest);
  const day = lead && findDay(rest.slice(lead[0].length), today);
  const often = times.exec(rest);
  if (lead && day?.start === 0) {
    value.until = day.value;
    end += lead[0].length + day.end;
  } else if (Number(often?.[1]) > 0 && often) {
    value.count = Number(often[1]);
    end += often[0].length;
  }
  return {
    ...cut(source, best.start, end, value),
    first: firstOf(rule, today, anchor),
    ...(anchor ? { anchor } : {}),
  };
}
