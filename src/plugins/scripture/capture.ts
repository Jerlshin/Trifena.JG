import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import { reference } from '@core/links/graph';
import { featureEnabled } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SearchableItem,
  SpaceContext,
} from '@core/plugins/types';
import { findClock, findDay, findRepeat, findTags, without } from '@shared/capture';
import {
  type LocalDateString as Day,
  formatLocalDate as format,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { describe, firstOf, type Repeat } from '@shared/repeat';
import { noteReading, plugin } from './deeds';
import {
  bookNamed,
  type Entry,
  exists,
  label,
  type Passage,
  type Prayer,
  parsePassage,
} from './engine';
import { waysOf } from './ways';

/** Books that are also names of people or everyday words, in full or in their short form. */
const ordinary = new Set(
  'mark john james joel amos daniel dan ruth esther job joshua samuel timothy titus peter micah jude judith nathan luke matthew numbers acts judges kings phil jon jonah tobit song wisdom hosea ezra isaiah philemon'.split(
    ' ',
  ),
);
/** Short forms that begin many ordinary sentences. They count only written like a name. */
const everyday = new Set(
  'is am ti bar mic song sir col gal ex est pro num mal lam hag jm ac pr ho'.split(' '),
);

const head =
  /^((?:[1-3]\s?)?\p{L}+\.?(?:\s+of\s+\p{L}+)?)\s*(\d{1,3}(?:\s?[:,]\s?\d{1,3}[a-c]?)?(?:\s?[-–—]\s?\d{1,3}(?:[:,]\d{1,3})?)?)(?![\p{L}\p{N}:])/iu;
interface Named {
  passage: Passage;
  name: string;
  exact: boolean;
  rest: string;
}
/** The passage a line begins with, by a real name or a known short form, inside the usual counts. */
export function passageFirst(text: string): Named | null {
  const found = head.exec(text);
  if (!found) return null;
  const [all, name = '', numbers = ''] = found;
  if (!bookNamed(name)) return null;
  const passage = parsePassage(`${name} ${numbers}`, true);
  if (!passage || !exists(passage)) return null;
  return { passage, name, exact: /[:,]/.test(numbers), rest: text.slice(all.length) };
}
const plainName = (name: string) => name.toLowerCase().replace(/[\s.]|^\d/g, '');

const chip = (text: string, tone?: 'accent' | 'positive') => ({
  label: text,
  ...(tone ? { tone } : {}),
});
function answer(
  actionId: string,
  confidence: number,
  previewTitle: string,
  chips: CaptureCandidate['previewChips'],
  parsedPayload: Record<string, unknown>,
): CaptureCandidate {
  return {
    pluginId: plugin,
    actionId,
    confidence,
    previewTitle,
    previewChips: [chip('Scripture', 'accent'), ...chips],
    parsedPayload,
  };
}

function verse(text: string, today: Day): CaptureCandidate | null {
  const found = passageFirst(text);
  if (!found) return null;
  const { passage, name, exact, rest } = found;
  const known = plainName(name);
  const common = ordinary.has(known);
  const tags = findTags(rest);
  const words = without(rest, ...tags)
    .replace(/^[\s:,;–—-]+/, '')
    .trim();
  if (everyday.has(known) && (words || !/^\p{Lu}/u.test(name))) return null;
  // Without a verse the number may be anything, so nothing else may stand beside it.
  if (!exact && words) return null;
  if (words) {
    // "John 14:30 dentist", "James 3:15 pm": more likely somebody's afternoon.
    if (/^(?:[ap]\.?m\b|o['’]?clock|uhr\b|h\b)/i.test(words)) return null;
    if (common && (words.split(/\s+/).length <= 2 || findDay(words, today))) return null;
  }
  const title = label(passage);
  return answer(
    'keep-verse',
    exact ? 0.94 : common ? 0.7 : 0.9,
    `Keep ${title}`,
    [chip(words ? 'With your words' : 'Reference only'), ...tags.map((t) => chip(`#${t.value}`))],
    { action: 'verse', passage, text: words, tags: tags.map((t) => t.value) },
  );
}

const verb = /^(?:pray|praying|prayer)\s*(?::|for\s+)\s*/i;
const own = /^(?:my|our|the)\s+/i;
/** The one person a prayer names. Two people with that name are nobody in particular. */
function personIn(subject: string, index: readonly SearchableItem[]) {
  const name = subject.replace(own, '').toLocaleLowerCase();
  const people = index.filter((i) => i.pluginId === 'people');
  const at = (i: SearchableItem) => i.title.toLocaleLowerCase();
  const exact = people.filter((i) => at(i) === name);
  const found = exact.length ? exact : people.filter((i) => at(i).startsWith(`${name} `));
  return found.length === 1 ? found[0] : undefined;
}
function prayer(text: string, ctx: CaptureContext): CaptureCandidate | null {
  const said = verb.exec(text)?.[0];
  if (!said || !featureEnabled(ctx.settings, 'prayers')) return null;
  const after = text.slice(said.length);
  if (/^\d+\s*(?:m|min|minutes?|h|hours?)\b/i.test(after)) return null;
  const repeat = findRepeat(after, ctx.today);
  const tags = findTags(after);
  const subject = without(after, repeat, ...tags).trim();
  // A prayer has no hour and no single day. Such a line is something to do.
  if (!subject || findClock(subject) || (!repeat && findDay(subject, ctx.today))) return null;
  // "every 14 days" and "after" need a date of their own, which one line cannot give.
  if (repeat?.value.after) return null;
  const plain = subject.replace(/^for\s+/i, '');
  const title = `For ${plain}`.slice(0, 140);
  const person = personIn(plain, ctx.index);
  return answer(
    'keep-prayer',
    0.93,
    title,
    [
      chip('Prayer'),
      ...(repeat ? [chip(`${describe(repeat.value)}, from ${format(repeat.first)}`)] : []),
      ...(person ? [chip(`About ${person.title}`)] : []),
      ...tags.map((t) => chip(`#${t.value}`)),
    ],
    {
      action: 'prayer',
      title,
      tags: tags.map((t) => t.value),
      ...(repeat ? { every: repeat.value } : {}),
      ...(person ? { person: { id: person.id } } : {}),
    },
  );
}

function reading(text: string, ctx: CaptureContext): CaptureCandidate | null {
  const said = /^read\s+/i.exec(text)?.[0];
  if (!said || !featureEnabled(ctx.settings, 'record')) return null;
  const found = passageFirst(text.slice(said.length));
  if (!found) return null;
  const day = findDay(found.rest, ctx.today, { past: true });
  if (without(found.rest, day).replace(/[\s.,!]+/g, '')) return null;
  const on = day?.value ?? ctx.today;
  if (on > ctx.today) return null;
  return answer(
    'note-reading',
    0.95,
    `Read ${label(found.passage)}`,
    [chip('Reading record'), ...(on === ctx.today ? [] : [chip(format(on))])],
    { action: 'read', passage: found.passage, day: on },
  );
}

export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const text = raw.trim();
  return prayer(text, ctx) ?? reading(text, ctx) ?? verse(text, ctx.today);
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const today = getTodayLocalDate(ctx.timezone);
  const passage = parsed.passage as Passage;
  if (parsed.action === 'read') return noteReading(ctx, passage, parsed.day as Day);
  const common = {
    tags: (parsed.tags as string[] | undefined) ?? [],
    links: [],
    activity: { [today]: 1 },
  };
  const make = (payload: Entry) =>
    makeItem<Entry>(ctx.viewerUid, payload, ctx.spaceType === 'circle');
  if (parsed.action === 'prayer') {
    const every = parsed.every as Repeat | undefined;
    const { id } = (parsed.person ?? {}) as { id?: string };
    const person = ctx.index?.find((i) => i.pluginId === 'people' && i.id === id);
    const root = `${ctx.spaceType === 'circle' ? 'circles' : 'users'}/${ctx.spaceId}`;
    const payload: Prayer = {
      ...common,
      kind: 'prayer',
      title: String(parsed.title),
      body: '',
      status: 'Active',
      ...(every ? { every, since: firstOf(every, today) } : {}),
      ...(person ? { person: reference(person, person.title, root, 'about_person') } : {}),
    };
    return keep(ctx, plugin, make(payload), {
      label: every ? `${payload.title} · ${describe(every)}` : payload.title,
    });
  }
  const text = String(parsed.text ?? '');
  const title = label(passage);
  return keep(
    ctx,
    plugin,
    make({
      ...common,
      ...passage,
      kind: 'verse',
      title,
      translation: waysOf(ctx.settings).translation,
      text,
      body: '',
      codes: [],
    }),
    { label: text ? `${title}, with your words` : title },
  );
}
