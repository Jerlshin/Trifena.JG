import { effective, permits } from '@core/connections/model';
import { entryId, put } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { logChange, logKey } from '@core/data/logs';
import { keep } from '@core/data/save';
import { entityUri } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import {
  type Found,
  findClock,
  findDay,
  findMoney,
  findTags,
  guard,
  without,
} from '@shared/capture';
import {
  type LocalDateString as Day,
  daysInMonth,
  formatLocalDate,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import {
  amount,
  atScale,
  bare,
  currencyOf,
  type Direction,
  type Entry,
  earlierDay,
  type Goal,
  horizonFor,
  isCounted,
  laterDay,
  measuredIn,
  progressAfter,
  quarterEnd,
  readNumber,
  reviewed,
  type Scale,
  type Step,
  signed,
  standing,
  yearEnd,
} from './engine';
import { historyOf, type Row } from './reading';

const asked = /^\s*(new\s+goal|goal)(\s*:\s*|\s+)/i;
const amountPattern = String.raw`(?:\p{Sc}\s?)?\d[\d.,'’]*(?:\s?\p{Sc})?`;
/** "+200", "+€50" or "−0.5", with a space before it, so "well-being 5" is not one. */
const change = new RegExp(String.raw`(?:^|\s)([+−-])(${amountPattern})(?=\s|$)`, 'u');
const stretch = new RegExp(
  String.raw`(?:\bfrom\s+(${amountPattern})\s?([\p{L}%]{1,12})?\s+(?:down\s+|up\s+)?to|(${amountPattern})\s?([\p{L}%]{1,12})?\s*(?:→|->))\s*(${amountPattern})(?:\s?([\p{L}%]{1,12}))?`,
  'iu',
);
const weekly =
  /\b(\d{1,4}(?:[.,]\d{1,2})?)\s?(x|×|times|[\p{L}]{1,20})?\s*(?:a|per|each|every|\/)\s*week\b/iu;
const counted = /(?<![\p{L}\p{N}.,:])(\d[\d.,'’]*)\s?(\p{L}[\p{L}-]{0,23}|%)/gu;
/** A number after one of these is a limit or a date, and nothing to count up to. */
const aside = /\b(?:in|by|until|till|under|below|within|before|after|at|since|over|for)\s+$/i;
/** Words that stand after a number without being what it counts. */
const notUnit =
  /^(?:st|nd|rd|th|k|am|pm|uhr|of|a|an|and|or|to|by|in|for|per|the|on|at|with|until|till|before|from|x)$/i;
const ends =
  /\b(?:by\s+|until\s+)?(?:the\s+)?(?:end\s+of\s+)?(?:the|this)\s+(month|quarter|year)\b/i;

interface Fresh {
  what: 'goal';
  title: string;
  due: Day | null;
  tags: string[];
  direction?: Direction;
  aim: number;
  from?: number;
  scale: Scale;
  unit: string;
  currency: string;
}
interface More {
  what: 'more';
  id: string;
  title: string;
  /** The amount with its sign, as it was typed. What it counts is known only by the goal. */
  typed: string;
  currency?: string;
  note?: string;
  day: Day;
}
type Parsed = Fresh | More;

const plain = (raw: string) => raw.replace(/\p{Sc}/gu, '').trim();
const dated = (day: Day, today: Day) =>
  formatLocalDate(day, undefined, {
    day: 'numeric',
    month: 'short',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });

/** The one goal someone means by a few words, or nothing when it could be several. */
function meant(name: string, ctx: CaptureContext) {
  const wanted = name.trim().toLocaleLowerCase();
  if (!wanted) return undefined;
  const goals = ctx.index.filter((i) => i.pluginId === 'goals');
  const titled = (test: (title: string) => boolean) =>
    goals.filter((g) => test(g.title.trim().toLocaleLowerCase()));
  for (const found of [
    titled((t) => t === wanted),
    titled((t) => t.startsWith(`${wanted} `)),
    titled((t) => wanted.split(/\s+/).every((w) => t.split(/[^\p{L}\p{N}]+/u).includes(w))),
  ])
    if (found.length) return found.length === 1 ? found[0] : undefined;
  return undefined;
}
function more(text: string, ctx: CaptureContext): More | null {
  const hit = change.exec(text);
  if (!hit) return null;
  const [all, sign = '', number = ''] = hit;
  const goal = meant(text.slice(0, hit.index), ctx);
  if (!goal || readNumber(plain(number), 'EUR') === null) return null;
  const rest = text.slice(hit.index + all.length);
  const when = findDay(rest, ctx.today, { past: true, weekStart: ctx.weekStart });
  const money = findMoney(number, ctx.currency);
  const note = without(rest, when);
  const day = when?.value ?? ctx.today;
  return {
    what: 'more',
    id: goal.id,
    title: goal.title,
    typed: `${sign === '+' ? '' : '-'}${plain(number)}`,
    ...(money ? { currency: money.value.currency } : {}),
    ...(note ? { note } : {}),
    day: earlierDay(day, ctx.today),
  };
}

const monthEnd = (today: Day) =>
  `${today.slice(0, 7)}-${String(daysInMonth(today.slice(0, 7))).padStart(2, '0')}` as Day;
function fresh(text: string, ctx: CaptureContext): Fresh | null {
  const { today } = ctx;
  const end = ends.exec(text);
  const span: Found<Day> | null = end && {
    start: end.index,
    end: end.index + end[0].length,
    text: end[0],
    value: { month: monthEnd, quarter: quarterEnd, year: yearEnd }[
      (end[1] ?? 'year').toLowerCase() as 'month'
    ](today),
  };
  const when = span ?? findDay(text, today, { weekStart: ctx.weekStart });
  const tags = findTags(text);
  // What is left may still hold the number, which belongs into the title: "read 24 books".
  const title = without(text, when, ...tags);
  if (!title) return null;
  const goal: Fresh = {
    what: 'goal',
    title,
    due: when && when.value > today ? when.value : null,
    tags: tags.map((t) => t.value),
    aim: 0,
    scale: 0,
    unit: '',
    currency: '',
  };
  const week = weekly.exec(title);
  if (week) {
    const typed = readNumber(week[1] ?? '');
    const unit = /^(?:x|×|times)?$/i.test(week[2] ?? '') ? 'times' : (week[2] ?? '');
    if (typed && typed.value > 0)
      return { ...goal, direction: 'keep', aim: typed.value, scale: typed.scale, unit };
  }
  const way = stretch.exec(title);
  if (way) {
    const [first = '', last = ''] = [way[1] ?? way[3] ?? '', way[5] ?? ''];
    const money = findMoney(first, ctx.currency) ?? findMoney(last, ctx.currency);
    const currency = money?.value.currency ?? '';
    const [a, b] = [readNumber(plain(first), currency), readNumber(plain(last), currency)];
    if (a && b) {
      const scale = Math.max(a.scale, b.scale) as Scale;
      const [from, aim] = [atScale(a, scale), atScale(b, scale)];
      if (from !== aim)
        return {
          ...goal,
          direction: aim < from ? 'down' : 'up',
          from,
          aim,
          scale,
          currency,
          unit: currency ? '' : (way[6] ?? way[2] ?? way[4] ?? ''),
        };
    }
  }
  const money = findMoney(title, ctx.currency);
  if (money && money.value.minorUnits > 0)
    return { ...goal, aim: money.value.minorUnits, currency: money.value.currency };
  for (const hit of title.matchAll(counted)) {
    const [, number = '', unit = ''] = hit;
    if (aside.test(title.slice(0, hit.index)) || notUnit.test(unit)) continue;
    const typed = readNumber(number.replace(/[.,]$/, ''));
    if (typed && typed.value > 0) return { ...goal, aim: typed.value, scale: typed.scale, unit };
  }
  return goal;
}

/** The goal as it will be stored. The chips are read from this and never from the text. */
export function build(p: Fresh, today: Day, reviews: boolean): Goal {
  const simple = !p.scale && !p.currency && (p.direction ?? 'up') === 'up';
  const from = p.from ?? 0;
  const goal: Goal = {
    title: p.title,
    body: '',
    horizon: horizonFor(p.due, today),
    tags: p.tags,
    links: [],
    activity: {},
    start: today,
    due: p.due,
    target: simple ? p.aim : 0,
    unit: p.unit,
    currency: '',
    metric: null,
    progress: { value: p.direction === 'keep' ? 0 : from, asOf: '', base: from },
    milestones: [],
    state: 'Active',
    ...(p.direction && p.direction !== 'up' ? { direction: p.direction } : {}),
    ...(p.from ? { from: p.from } : {}),
    ...(p.scale ? { scale: p.scale } : {}),
    ...(p.currency ? { money: p.currency } : {}),
    ...(p.direction === 'keep' ? { perWeek: p.aim } : simple ? {} : { aim: p.aim }),
  };
  if (!reviews) return goal;
  return { ...goal, review: 'Monthly', nextReview: reviewed(goal, today) };
}
function words(goal: Goal, today: Day) {
  const aims = !isCounted(goal)
    ? 'Counted by its milestones'
    : goal.direction === 'keep'
      ? `${amount(goal, goal.perWeek ?? 0)} a week`
      : goal.from
        ? `From ${bare(goal, goal.from)} to ${amount(goal, goal.aim ?? goal.target)}`
        : amount(goal, goal.aim ?? goal.target);
  return [
    aims,
    goal.due ? `By ${dated(goal.due, today)}` : 'No date set',
    ...goal.tags.map((t) => `#${t}`),
  ];
}

function read(raw: string, ctx: CaptureContext): { parsed: Parsed; sure: number } | null {
  const word = asked.exec(raw);
  if (!word) return null;
  const text = raw.slice(word[0].length);
  const named = word[2]?.includes(':') || /^new/i.test(word[1] ?? '');
  // "goal savings +200" adds to a goal that is there. Without one that fits, nobody knows what to do.
  if (change.test(text)) {
    const parsed = more(text, ctx);
    return parsed && { parsed, sure: 0.96 };
  }
  const parsed = fresh(text, ctx);
  if (!parsed) return null;
  if (named) return { parsed, sure: 0.96 };
  // "goal setting workshop tomorrow 10:00" is an appointment. Without a colon it takes a number.
  return parsed.aim && !findClock(text) ? { parsed, sure: 0.72 } : null;
}
export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const found = guard(() => read(raw, ctx));
  if (!found) return null;
  const { parsed, sure } = found;
  const chips =
    parsed.what === 'more'
      ? [
          'Goal',
          `${parsed.typed.startsWith('-') ? '' : '+'}${parsed.typed.replace('-', '−')}${parsed.currency ? ` ${parsed.currency}` : ''}`,
          parsed.day === ctx.today ? 'Today' : dated(parsed.day, ctx.today),
          ...(parsed.note ? [parsed.note] : []),
        ]
      : ['New goal', ...words(build(parsed, ctx.today, false), ctx.today)];
  return {
    pluginId: 'goals',
    actionId: parsed.what === 'more' ? 'add-to-goal' : 'add-goal',
    confidence: sure,
    previewTitle: parsed.title,
    previewChips: chips.map((label, i) => (i ? { label } : { label, tone: 'accent' })),
    parsedPayload: parsed as unknown as Record<string, unknown>,
  };
}

const no = (why: string): CommitResult => ({ ok: false, why });
async function addTo(ctx: SpaceContext, parsed: More, today: Day): Promise<CommitResult> {
  const { repo, viewerUid: uid, timezone: zone } = ctx;
  const root = `${ctx.spaceType === 'circle' ? 'circles' : 'users'}/${ctx.spaceId}`;
  const row = await repo?.read<Row>(`${root}/modules/goals/items/${parsed.id}`);
  if (!repo || !row || row.deletedAt) return no(`“${parsed.title}” is not here any more.`);
  const { payload: old } = row;
  if (old.metric)
    return no(`“${old.title}” follows ${old.metric.label.toLowerCase()} and moves by itself.`);
  if (!isCounted(old)) return no(`“${old.title}” counts by its milestones.`);
  if (old.state === 'Reached') return no(`“${old.title}” is reached already.`);
  const currency = currencyOf(old);
  if (parsed.currency && parsed.currency !== currency)
    return no(`“${old.title}” counts in ${currency || old.unit || 'plain numbers'}.`);
  const typed = readNumber(parsed.typed, currency);
  if (!typed?.value) return no('This amount could not be read.');
  const day = laterDay(parsed.day, old.start);
  const { goal, mark } = measuredIn(old, typed, 'add');
  const step: Step = {
    kind: 'add',
    ...mark,
    t: Math.floor(Date.now() / 1000),
    ...(parsed.note ? { note: parsed.note } : {}),
  };
  const key = logKey(row.id, day, uid, entryId());
  const place = { root, plugin: 'goals', uid };
  const extra = [logChange(place, day, key, step)];
  const before: Entry[] = await historyOf(ctx, [row], today).then(
    (of) => of(row),
    () => [],
  );
  const after = [...before, { ...step, by: uid, key, day }].sort(
    (a, b) => a.day.localeCompare(b.day) || a.t - b.t,
  );
  const weekStart = ctx.weekStart ?? 'monday';
  const progress = progressAfter(goal, before, after, { today, zone, weekStart });
  const label = [
    old.title,
    signed(goal, mark.add ?? 0),
    ...(day === today ? [] : [dated(day, today)]),
    standing(goal, progress.value),
  ].join(' · ');
  const back = () => void put(repo, [logChange(place, day, key, null)]);
  const mayEdit = permits(
    effective('editor', ctx.effectiveScope, row.cap),
    row.author === uid ? 'contribute' : 'full_edit',
  );
  // In a circle anyone may add their part, also to a goal that only others may change.
  if (!ctx.readOnly && !mayEdit) {
    await put(repo, extra);
    return { ok: true, uri: entityUri(root, 'goals', 'items', row.id), label, undo: back };
  }
  const activity = { ...goal.activity, [day]: (goal.activity[day] ?? 0) + 1 };
  const next: Row = {
    ...row,
    payload: { ...goal, progress, activity },
    revision: row.revision + 1,
    updatedAt: new Date().toISOString(),
  };
  const kept = keep(ctx, 'goals', next, { before: row, label, extra });
  if (!kept.ok) return kept;
  return {
    ...kept,
    undo: () => {
      kept.undo?.();
      back();
    },
  };
}
export async function commit(
  ctx: SpaceContext,
  given: Record<string, unknown>,
): Promise<CommitResult> {
  const parsed = given as unknown as Parsed;
  const today = getTodayLocalDate(ctx.timezone);
  if (parsed.what === 'more') return addTo(ctx, parsed, today);
  const goal = build(parsed, today, featureEnabled(ctx.settings, 'reviews'));
  return keep(ctx, 'goals', makeItem(ctx.viewerUid, goal, ctx.spaceType === 'circle'), {
    label: [goal.title, ...words(goal, today)].join(' · '),
  });
}
