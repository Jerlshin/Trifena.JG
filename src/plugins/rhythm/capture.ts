import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import { entityUri, type Reference } from '@core/links/types';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import {
  type Clock,
  type Found,
  findClock,
  findClocks,
  findDay,
  findDays,
  findRepeat,
  findSpan,
  findTags,
  guard,
  without,
} from '@shared/capture';
import {
  type LocalDateString as Day,
  formatLocalDate,
  getUserTimezone,
} from '@shared/dates/localDate';
import type { Repeat } from '@shared/repeat';
import {
  clockAt,
  isPlainYear,
  type Kind,
  kinds,
  lengthWords,
  minuteOf,
  partsOf,
  type RhythmEntry,
  repeatWords,
  retimed,
} from './engine';

const asked = /^\s*(event|cal|calendar|appointment|block|countdown|count down)(?:\s+to)?\s*:?\s+/i;
/** Things people have an appointment for. A time beside one of these is not a task. */
const occasion =
  /\b(?:appointment|meeting|meetup|meet|call with|lunch|brunch|breakfast|dinner|drinks|coffee|party|birthday|wedding|concert|gig|show|play|opera|cinema|film|movie|theatre|theater|museum|exhibition|flight|train|dentist|doctor|physio|therapy|haircut|hairdresser|barber|vet|interview|exam|lecture|class|lesson|course|seminar|workshop|conference|webinar|standup|stand-up|retro|demo|match|game|race|rehearsal|choir|mass|service|church|funeral|baptism|graduation|ceremony|visit|viewing|picnic|barbecue|bbq|date night|playdate|parents['’]? evening|yoga|pilates|swimming|football|tennis|check-?up)\b/i;
/** A line that tells someone to do something belongs to Tasks. */
const errand =
  /^\s*(?:call(?!\s+with)|phone|ring|email|e-mail|mail|write|send|buy|get|pick|fetch|pay|book|cancel|order|return|bring|take|clean|wash|fix|finish|submit|prepare|check|ask|tell|text|remind|remember|renew|water|read|review|plan|do|make|print|post|upload|update|reply|learn|study|try|clear|tidy|move|put|sort|sign|file|collect|drop|schedule|task|note|goal|habit)\b/i;
/** What happened already, or is counted, has its own room. */
const past =
  /^\s*(?:slept|spent|paid|got|bought|watered|finished|ate|had|ran|walked|weighed|felt|mood|log|logged|drank|read|trained|earned|received)\b/i;

/** "dinner fri: lasagne" plans a meal, which Hearth keeps. */
const menu = /^\s*(?:breakfast|brunch|lunch|dinner|snack)\b[^:]*:(?!\d)/i;

interface Parsed {
  kind: Kind;
  title: string;
  day: Day;
  endDay?: Day;
  time?: string;
  end?: string;
  every?: Repeat;
  anchor?: number;
  tags: string[];
  links: Pick<Reference, 'targetPlugin' | 'targetId' | 'label'>[];
}
const weekdays = (day: Day) =>
  formatLocalDate(day, undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

function read(raw: string, ctx: CaptureContext): (Parsed & { sure: number }) | null {
  const word = asked.exec(raw);
  const named = word?.[1]?.toLowerCase() ?? '';
  const text = raw.slice(word?.[0].length ?? 0);
  if (!text.trim()) return null;
  if (!word && (errand.test(text) || past.test(text) || menu.test(text))) return null;
  const kind: Kind = named.startsWith('count')
    ? 'countdown'
    : named === 'block'
      ? 'timeblock'
      : 'event';

  const repeat = findRepeat(text, ctx.today);
  // The end of a repeat is a date too, so the rest is read without it.
  const rest = repeat
    ? text.slice(0, repeat.start) + ' '.repeat(repeat.end - repeat.start) + text.slice(repeat.end)
    : text;
  const stretch = findDays(rest, ctx.today);
  const one = stretch ? null : findDay(rest, ctx.today, { weekStart: ctx.weekStart });
  const clocks = findClocks(rest);
  const clock = clocks ? null : findClock(rest);
  const time: Clock | undefined = clocks?.value.from ?? clock?.value;
  const span: Found<number> | null = time && !clocks ? findSpan(rest, { max: 1440 }) : null;
  const tags = findTags(rest);
  const title = without(text, repeat, stretch, one, clocks, clock, span, ...tags);
  if (!title || repeat?.value.after) return null;

  // "every tue 18:00 until 1 Sep": the time stands between the repeat and its end.
  const last =
    repeat && one && /\b(?:until|till|til)\s+$/i.test(rest.slice(0, one.start))
      ? one.value
      : undefined;
  const day = stretch?.value.from ?? (last ? repeat?.first : one?.value) ?? repeat?.first;
  const isOccasion = occasion.test(title);
  // "lunch 12.50" is a price and "yoga 45m" is something that was done.
  const price =
    clock && /^\d+\.\d+$/.test(clock.text) && !/\b(?:at|um)\s+$/i.test(rest.slice(0, clock.start));
  if (!word && (price ? !day : !time && findSpan(rest))) return null;
  let sure = 0;
  if (word) sure = 0.96;
  else if (price) sure = isOccasion ? 0.6 : 0;
  else if (isOccasion && time) sure = 0.9;
  else if (clocks && day) sure = 0.86;
  else if (isOccasion && day) sure = 0.72;
  else if (time && day) sure = 0.55;
  if (!sure) return null;
  // Counting down needs a day to count to.
  if (kind === 'countdown' && !day) return null;

  const end =
    clocks?.value.to ?? (time && span ? clockAt((minuteOf(time) + span.value) % 1440) : undefined);
  // "with Sam" links to Sam where exactly one record has that name.
  const name = /\bwith\s+(\p{L}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)?)/u.exec(title)?.[1];
  const people = name
    ? ctx.index.filter(
        (i) =>
          i.pluginId === 'people' &&
          (i.title.toLowerCase() === name.toLowerCase() ||
            i.title.toLowerCase().startsWith(`${name.toLowerCase()} `)),
      )
    : [];
  const [person] = people.length === 1 ? people : [];
  return {
    sure,
    kind,
    title,
    day: day ?? ctx.today,
    ...(stretch ? { endDay: stretch.value.to } : {}),
    ...(time ? { time } : {}),
    ...(end && end !== time ? { end } : {}),
    ...(repeat ? { every: { ...repeat.value, ...(last ? { until: last } : {}) } } : {}),
    ...(repeat?.anchor ? { anchor: repeat.anchor } : {}),
    tags: tags.map((t) => t.value),
    links: person ? [{ targetPlugin: 'people', targetId: person.id, label: person.title }] : [],
  };
}
/** The entry as it will be stored. The chips are read from this and never from the text. */
function build(p: Parsed, home: string, circle: boolean, root?: string): RhythmEntry {
  const blank: RhythmEntry = {
    kind: p.kind,
    title: p.title,
    date: p.day,
    body: '',
    tags: p.tags,
    links: p.links.map((link) => ({
      ...link,
      ...(root
        ? {
            uri: entityUri(root, link.targetPlugin, 'items', link.targetId),
            relation: 'about_person' as const,
          }
        : {}),
    })),
    activity: {},
  };
  const entry = retimed(
    blank,
    { day: p.day, time: p.time, endDay: p.endDay, end: p.end },
    home,
    circle,
  );
  if (!p.every) return entry;
  const own = Number(p.day.slice(8));
  return {
    ...entry,
    every: p.every,
    repeatYearly: isPlainYear(p.every),
    ...(p.anchor && p.anchor !== own ? { anchor: p.anchor } : {}),
  };
}
function words(e: RhythmEntry) {
  const minutes = e.durationMins;
  return [
    kinds[e.kind],
    e.endDate && !e.time ? `${weekdays(e.date)} – ${weekdays(e.endDate)}` : weekdays(e.date),
    ...(e.time ? [e.end ? `${e.time}–${e.end}` : e.time] : []),
    ...(minutes && e.end ? [lengthWords(minutes)] : []),
    ...(e.every ? [repeatWords(e) ?? ''] : []),
    ...e.links.map((l) => `with ${l.label}`),
    ...e.tags.map((t) => `#${t}`),
  ].filter(Boolean);
}

export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const found = guard(() => read(raw, ctx));
  if (!found) return null;
  const { sure, ...parsed } = found;
  const entry = build(parsed, ctx.timezone, ctx.spaceType === 'circle');
  return {
    pluginId: 'rhythm',
    actionId: 'add-rhythm',
    confidence: sure,
    previewTitle: entry.title,
    previewChips: words(entry).map((label, i) => (i ? { label } : { label, tone: 'accent' })),
    parsedPayload: parsed as unknown as Record<string, unknown>,
  };
}

export async function commit(
  ctx: SpaceContext,
  given: Record<string, unknown>,
): Promise<CommitResult> {
  const parsed = given as unknown as Parsed;
  const parts = partsOf(ctx.settings);
  if (parsed.kind === 'countdown' && !parts.countdowns)
    return { ok: false, why: 'Countdowns are switched off in Time.' };
  if (parsed.kind === 'timeblock' && !parts.blocks)
    return { ok: false, why: 'Time blocks are switched off in Time.' };
  const circle = ctx.spaceType === 'circle';
  const root = `${circle ? 'circles' : 'users'}/${ctx.spaceId}`;
  const entry = build(parsed, ctx.timezone ?? getUserTimezone(), circle, root);
  const [, ...rest] = words(entry);
  return keep(ctx, 'rhythm', makeItem(ctx.viewerUid, entry, circle), {
    label: [entry.title, ...rest].join(' · '),
  });
}
