import { type Reference, references } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import { normalizeTags } from '@core/taxonomy/areas';
import {
  type Found,
  findArea,
  findClock,
  findClocks,
  findDay,
  findPeople,
  findPriority,
  findRepeat,
  findSpan,
  findTags,
  without,
} from '@shared/capture';
import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { describe, firstOf, occurrences } from '@shared/repeat';
import { type Repeat, type Rule, repeating, ruleOf, type Task } from './task';

export interface Knowing {
  weekStart?: 'monday' | 'sunday';
  /** Only these areas are read. Without a list any `~word` is taken. */
  areas?: readonly { id: string; label: string }[];
  people?: readonly { uid: string; label: string }[];
  /** Projects there are, so a name keeps the spelling it has. */
  projects?: readonly string[];
  /** Parts of the module that are switched off. Their words stay in the title. */
  off?: readonly string[];
}

/** "John 3:16" looks like sixteen past three. */
const verse =
  /\b(?:gen(?:esis)?|ex(?:odus)?|lev(?:iticus)?|num(?:bers)?|deut(?:eronomy)?|josh(?:ua)?|judges|ruth|samuel|kings|chronicles|ezra|neh(?:emiah)?|esther|job|ps(?:alms?)?|prov(?:erbs)?|eccl(?:esiastes)?|isa(?:iah)?|jer(?:emiah)?|ezek(?:iel)?|dan(?:iel)?|hosea|joel|amos|micah|mal(?:achi)?|matt?(?:hew)?|mk|mark|lk|luke|jn|john|acts|rom(?:ans)?|cor(?:inthians)?|gal(?:atians)?|eph(?:esians)?|phil(?:ippians)?|col(?:ossians)?|thess(?:alonians)?|tim(?:othy)?|titus|heb(?:rews)?|james|pet(?:er)?|jude|rev(?:elation)?)\.?\s+\d{1,3}:\d{1,3}(?:\s?[-–]\s?\d{1,3})?/gi;
const slug = (name: string) => name.toLowerCase().replace(/[\s_-]+/g, '-');
const cut = <T>(text: string, start: number, end: number, value: T): Found<T> => ({
  value,
  start,
  end,
  text: text.slice(start, end),
});

/** The readers take this character for something that has a meaning already. */
const hidden = '\uFFFC';
const blank = (found: Found<unknown> | null, text: string) =>
  found
    ? text.slice(0, found.start) + hidden.repeat(found.end - found.start) + text.slice(found.end)
    : text;

/** `/kitchen` or `/kitchen/floor`, a project and a section in it. */
function findProject(text: string) {
  const hit =
    /(?:^|\s)\/(\p{L}[\p{L}\p{N}_-]{0,59})(?:\/(\p{L}[\p{L}\p{N}_-]{0,59}))?(?=$|[\s,;.!?])/u.exec(
      text,
    );
  if (!hit) return null;
  const start = hit.index + hit[0].indexOf('/');
  const [, project = '', section] = hit;
  return cut(text, start, hit.index + hit[0].length, { project, section });
}
/** "not before 12 Jan": hidden until then. */
function findFrom(text: string, today: Day, known: Knowing): Found<Day> | null {
  const hit = /\bnot before\s+/i.exec(text);
  if (!hit) return null;
  const at = hit.index + hit[0].length;
  const day = findDay(text.slice(at), today, known);
  return day?.start === 0 ? cut(text, hit.index, at + day.end, day.value) : null;
}
/** The name typed after @, when exactly one person here has it. */
function findAssignee(text: string, people: Knowing['people'] = []) {
  for (const found of findPeople(text)) {
    const name = slug(found.value);
    const same = people.filter((p) => slug(p.label) === name);
    const near = same.length ? same : people.filter((p) => slug(p.label).startsWith(name));
    if (near.length === 1 && near[0]) return { ...found, value: near[0].uid };
  }
  return null;
}
/** A number of times becomes a last day, which stays true however late one of them is done. */
function ending(rule: Rule, first: Day, anchor?: number): Rule {
  const { count, ...rest } = rule;
  if (!count || rule.after) return rest;
  const to = '9999-12-31' as Day;
  const until = occurrences(rule, first, { from: first, to }, { anchor, cap: count }).at(-1);
  return { ...rest, until: until ?? first };
}

/**
 * Reads one line into a task. Every screen and the capture line use this, so a chip never promises
 * anything else than what is stored. Words that could mean two things stay in the title.
 */
export function parse(
  source: string,
  today: Day,
  index: SearchableItem[] = [],
  known: Knowing = {},
): Task {
  // Same length, so everything found further on still points at the right place.
  const words = source.replace(verse, (all) => hidden.repeat(all.length));
  const project = known.off?.includes('projects') ? null : findProject(words);
  const text = blank(project, words);
  const tags = findTags(text);
  const priority = findPriority(text);
  const assignee = findAssignee(text, known.people);
  const typed = findArea(text);
  const area = known.areas?.find((a) => [slug(a.id), slug(a.label)].includes(typed?.value ?? ''));
  const areaId = known.areas ? area?.id : typed?.value;
  const from = findFrom(text, today, known);

  const repeat = findRepeat(text, today);
  // The end of a repeat and a "not before" name a day of their own.
  const rest = blank(from, blank(repeat, text));
  const named = findDay(rest, today, known);
  // "yesterday" tells about the past. A date written out in full is taken as it is.
  const day = named && (named.value >= today || isValidLocalDate(named.text)) ? named : null;
  const range = findClocks(rest);
  const time = range ? null : findClock(rest);
  // A time alone means today when it is said like one: "at 17:00" or "5pm", but not "Level 3:16".
  const said =
    time &&
    (/[ap]\.?m\b/i.test(time.text) || /\b(?:at|by|um)\s+$/i.test(rest.slice(0, time.start)));
  const clock = day || repeat || said ? time : null;
  const hours = range && (day || repeat) ? range : null;
  const length = known.off?.includes('estimates') ? null : findSpan(rest);
  const minutes = hours ? between(hours.value.from, hours.value.to) : length?.value;

  const title = without(
    source,
    ...tags,
    priority,
    project,
    assignee,
    areaId ? typed : null,
    from,
    repeat,
    day,
    clock,
    hours,
    minutes === length?.value ? length : null,
  );
  const anchor = repeat?.anchor ?? (day ? Number(day.value.slice(8)) : undefined);
  const due = repeat
    ? day
      ? firstOf(repeat.value, day.value, anchor)
      : repeat.first
    : (day?.value ?? (clock ? today : null));
  const links: Reference[] = references(title, index);
  const same = known.projects?.find((p) => slug(p) === slug(project?.value.project ?? ''));
  return tidy({
    title,
    estimateMins: minutes && minutes <= 480 ? minutes : undefined,
    areaId,
    tags: normalizeTags(tags.map((t) => t.value)),
    due,
    at: hours?.value.from ?? clock?.value,
    from: from?.value,
    project: same ?? project?.value.project,
    section: project?.value.section,
    priority: priority?.value ?? 'normal',
    repeat: 'Never' as Repeat,
    ...(repeat && due ? repeating(ending(repeat.value, due, anchor), due, anchor) : {}),
    stage: 'Inbox',
    assignee: assignee?.value ?? '',
    subtasks: [],
    links,
    rank: Date.now(),
    activity: {},
  });
}
const tidy = (t: Task) =>
  Object.fromEntries(Object.entries(t).filter(([, v]) => v !== undefined)) as unknown as Task;
function between(from: string, to: string) {
  const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
  return (at(to) - at(from) + 1440) % 1440;
}

export interface Chip {
  label: string;
  tone?: 'accent' | 'shared' | 'warning' | 'positive';
}
const near = new Map([
  [0, 'Today'],
  [1, 'Tomorrow'],
]);
export const dayName = (day: Day, today: Day) =>
  near.get(diff(today, day)) ??
  formatLocalDate(day, undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(day.slice(0, 4) === today.slice(0, 4) || diff(today, day) < 180 ? {} : { year: 'numeric' }),
  });
/** What a task says besides its title, made from what is stored and nothing else. */
export function chips(t: Task, today: Day, name?: (uid: string) => string | undefined): Chip[] {
  const rule = ruleOf(t);
  const list: (Chip | false | 0 | '' | null | undefined)[] = [
    t.due && { label: [dayName(t.due, today), t.at].filter(Boolean).join(' '), tone: 'accent' },
    t.from && { label: `Not before ${dayName(t.from, today)}` },
    rule && { label: describe(rule, undefined, t.anchor) },
    t.priority !== 'normal' && {
      label: `${t.priority === 'high' ? 'High' : 'Low'} priority`,
      ...(t.priority === 'high' ? { tone: 'warning' as const } : {}),
    },
    t.estimateMins && { label: `${t.estimateMins} min` },
    t.project && { label: t.section ? `${t.project} · ${t.section}` : t.project },
    t.assignee && { label: name?.(t.assignee) ?? 'Assigned', tone: 'shared' },
    t.areaId && { label: `~${t.areaId}` },
    ...t.tags.map((tag) => ({ label: `#${tag}` })),
  ];
  return list.filter((chip): chip is Chip => !!chip);
}
