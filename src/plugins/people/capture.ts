import { entryId, revise } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { deskOf, keep, pathOf } from '@core/data/save';
import { everyItem, featureEnabled } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SearchableItem,
  SpaceContext,
} from '@core/plugins/types';
import { findDay, findMoney, without } from '@shared/capture';
import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import {
  agoWords,
  type Gift,
  giftsOf,
  type How,
  longestLine,
  newPerson,
  plainName,
  type Row,
  spokeWords,
  wayNames,
  webAddress,
  withGifts,
} from './engine';
import { isOwn, keepInMine, meet, noteContact } from './store';

const said: [RegExp, How | undefined][] = [
  [/^(?:called|phoned|rang|facetimed|video ?called)\s+/i, 'call'],
  [/^(?:met(?: up)?(?: with)?|visited|saw)\s+/i, 'met'],
  [/^had (?:a )?(?:breakfast|brunch|lunch|dinner|coffee|tea|drinks?) with\s+/i, 'met'],
  [/^(?:wrote|sent) a (?:letter|card|postcard) to\s+/i, 'letter'],
  [/^(?:texted|messaged|emailed|mailed|wrote to|replied to)\s+/i, 'message'],
  [/^(?:spoke|talked|chatted) (?:to|with)\s+/i, undefined],
  [/^caught up with\s+/i, undefined],
];
/** After these a name that nobody here has is still likely to be a person. */
const sure = /^(?:called|phoned|rang|facetimed|met|texted|messaged|spoke|talked|chatted|caught)\b/i;
const kin = /^(?:mom|mum|mama|dad|papa|grandma|grandpa|granny|nana|sister|brother|aunt|uncle)$/i;
const own = /^my\s+/i;
const joined = /^(?:\s*,\s*|\s+(?:and|&)\s+)/i;
const about = /^\s*(?::|–|-|,)\s*|^\s+(?:about|regarding|re|to talk about)\s+/i;
const recent = /\s+(?:yesterday|today|just now|\d+ days? ago)$/i;

interface Named {
  /** Everyone the words may mean. One is an answer, several are a question. */
  ids: string[];
  name: string;
  rest: string;
}
const wordEnd = /^(?:[\s,:;.!?&–-]|$|['’]s\b)/;
/**
 * The person a text begins with. A full name wins over a first name, and of several names the longest.
 * Two people with the same first name are both returned, because guessing would note it on a stranger.
 */
export function whoIs(text: string, index: readonly SearchableItem[]): Named | undefined {
  const start = text.replace(own, '');
  const people = index.filter((i) => i.pluginId === 'people');
  let best: Named | undefined;
  const words = start.split(/(?<=\s)/);
  for (let n = Math.min(5, words.length); n > 0 && !best; n--) {
    const piece = words.slice(0, n).join('');
    const name = piece.trimEnd().replace(/(?:['’]s|[,:;.!?])+$/, '');
    const wanted = plainName(name);
    if (!wanted || !wordEnd.test(start.slice(name.length))) continue;
    const exact = people.filter((p) => plainName(p.title) === wanted);
    const partly = people.filter((p) => plainName(p.title).startsWith(`${wanted} `));
    const found = exact.length ? exact : partly;
    if (found.length) best = { ids: found.map((p) => p.id), name, rest: start.slice(name.length) };
  }
  return best;
}
/** A name nobody here has: up to three words that begin like a name. */
function stranger(text: string): Named | undefined {
  const start = text.replace(own, '');
  const [first = ''] = start.split(/[\s,:]/);
  const name = kin.test(first)
    ? first
    : (/^[\p{Lu}\p{Lo}][\p{L}\p{M}'’.-]*(?:\s+\p{Lu}[\p{L}\p{M}'’-]*){0,2}(?![\p{L}\d])/u.exec(
        start,
      )?.[0] ?? '');
  if (!name) return undefined;
  const title = name.charAt(0).toLocaleUpperCase() + name.slice(1);
  return { ids: [], name: title, rest: start.slice(name.length) };
}

interface Target {
  id?: string;
  name: string;
}
const chip = (label: string, tone?: CaptureCandidate['previewChips'][number]['tone']) => ({
  label,
  ...(tone ? { tone } : {}),
});
const titleOf = (id: string, index: readonly SearchableItem[]) =>
  index.find((i) => i.pluginId === 'people' && i.id === id)?.title ?? '';
const listed = (names: string[]) =>
  names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : (names[0] ?? '');
function answer(
  actionId: string,
  confidence: number,
  previewTitle: string,
  previewChips: CaptureCandidate['previewChips'],
  parsedPayload: Record<string, unknown>,
): CaptureCandidate {
  return {
    pluginId: 'people',
    actionId,
    confidence,
    previewTitle,
    previewChips: [chip('People', 'shared'), ...previewChips],
    parsedPayload,
  };
}
const unclear = (found: Named, index: readonly SearchableItem[]) => {
  const names = found.ids.map((id) => titleOf(id, index));
  return answer(
    'which-person',
    0.9,
    `Which ${found.name}?`,
    names.slice(0, 4).map((n) => chip(n)),
    {
      action: 'which',
      name: found.name,
      names,
    },
  );
};

function contact(text: string, { today, index }: CaptureContext): CaptureCandidate | null {
  const [verb, how] = said.find(([pattern]) => pattern.test(text)) ?? [];
  if (!verb) return null;
  let rest = text.replace(verb, '');
  const targets: Target[] = [];
  // "Met Sam and Maya". Someone unknown ends the list, so "and we talked" stays part of the words.
  for (;;) {
    const found = whoIs(rest, index) ?? (sure.test(text) ? stranger(rest) : undefined);
    if (!found) break;
    if (found.ids.length > 1) return unclear(found, index);
    const [id] = found.ids;
    targets.push(id ? { id, name: titleOf(id, index) } : { name: found.name });
    rest = found.rest;
    const next = joined.exec(rest)?.[0];
    const after = next ? rest.slice(next.length) : '';
    if (!next || !(whoIs(after, index) ?? stranger(after))) break;
    rest = after;
  }
  if (!targets.length) return null;
  const topic = about.exec(rest) ?? /\s+about\s+/i.exec(rest);
  // A day inside "about Friday’s party" is not the day you spoke.
  const head = topic ? rest.slice(0, topic.index) : rest;
  const tail = topic ? rest.slice(topic.index + topic[0].length) : '';
  const past = { past: true };
  const early = findDay(head, today, past);
  const late = early ? null : recent.exec(tail);
  const day: Day = early?.value ?? (late ? (findDay(late[0], today, past)?.value ?? today) : today);
  if (day > today) return null;
  const line = [without(head, early).trim(), (late ? tail.slice(0, late.index) : tail).trim()]
    .filter(Boolean)
    .join(', ')
    .slice(0, longestLine);
  const fresh = targets.filter((t) => !t.id);
  const names = listed(targets.map((t) => t.name));
  return answer(
    'note-contact',
    fresh.length ? 0.72 : 0.94,
    spokeWords(how, names),
    [
      ...(how ? [chip(wayNames[how])] : []),
      ...(day === today ? [] : [chip(format(day))]),
      ...(line ? [chip(line.length > 40 ? `${line.slice(0, 39)}…` : line)] : []),
      ...fresh.map((t) => chip(`Adds ${t.name}`, 'accent' as const)),
    ],
    {
      action: 'contact',
      targets,
      how,
      day,
      line: line.charAt(0).toLocaleUpperCase() + line.slice(1),
    },
  );
}

function present(text: string, ctx: CaptureContext): CaptureCandidate | null {
  const verb = /^(?:gift|present)(?: idea)?(?: for)?\s+/i.exec(text)?.[0];
  if (!verb) return null;
  const start = text.slice(verb.length);
  const colon = start.indexOf(':');
  const known = whoIs(start, ctx.index);
  if (known && known.ids.length > 1) return unclear(known, ctx.index);
  const written = colon > 0 ? stranger(start.slice(0, colon)) : undefined;
  const found =
    known ??
    (written && !written.rest.trim() ? { ...written, rest: start.slice(colon) } : undefined);
  if (!found) return null;
  const words = found.rest.replace(/^[\s:,–-]+/, '');
  const address = /https?:\/\/\S+/i.exec(words);
  const link = address && {
    value: address[0],
    text: address[0],
    start: address.index,
    end: address.index + address[0].length,
  };
  // Shops put numbers into their addresses, so those are hidden while looking for a price.
  const bare = link ? words.replace(link.text, ' '.repeat(link.text.length)) : words;
  const money = findMoney(bare, ctx.currency);
  const idea = without(words, link, money).replace(/^[\s:,–-]+|[\s,–-]+$/g, '');
  if (!idea) return null;
  const [id] = found.ids;
  const name = id ? titleOf(id, ctx.index) : found.name;
  return answer(
    'gift-idea',
    id ? 0.95 : 0.8,
    `${idea} for ${name}`,
    [
      chip('Gift idea'),
      ...(money ? [chip(money.text)] : []),
      ...(id ? [] : [chip(`Adds ${name}`, 'accent')]),
      ...(ctx.spaceType === 'circle' ? [chip('Kept in Mine', 'positive')] : []),
    ],
    {
      action: 'gift',
      id,
      name,
      text: idea.charAt(0).toLocaleUpperCase() + idea.slice(1),
      ...(money ? { minor: money.value.minorUnits, currency: money.value.currency } : {}),
      ...(link ? { url: link.value } : {}),
    },
  );
}

export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const text = raw.trim();
  const add = /^(?:add )?(?:a )?person:?\s+(.{1,80})$/i.exec(text)?.[1]?.trim();
  if (add && /^[\p{Lu}\p{Lo}]/u.test(add)) {
    const there = ctx.index.some(
      (i) => i.pluginId === 'people' && plainName(i.title) === plainName(add),
    );
    return answer('add-person', 0.9, add, [chip(there ? 'Here already' : 'New person')], {
      action: 'add',
      name: add,
    });
  }
  return present(text, ctx) ?? contact(text, ctx);
}

const gone = { ok: false, why: 'This person is not here any more.' } as const;
const closed = { ok: false, why: 'You can look here, but not add anything.' } as const;

async function store(ctx: SpaceContext, parsed: Record<string, unknown>): Promise<CommitResult> {
  const name = String(parsed.name ?? '');
  if (parsed.action === 'which')
    return {
      ok: false,
      why: `${name} could be ${listed(parsed.names as string[])}. Please write more of the name.`,
    };
  const today = getTodayLocalDate(ctx.timezone);
  /** One page is asked for by itself, so a dashboard need not fetch everyone. */
  const find = async (target: Target): Promise<Row | undefined> => {
    if (target.id && ctx.repo) {
      const path = `${pathOf(deskOf(ctx, 'people'))}/${target.id}`;
      const item = await ctx.repo.read<Row>(path, 300_000);
      if (item && !item.deletedAt) return item;
    }
    const people = await everyItem<Row>({ ...ctx, thrifty: false }, 'people');
    return people.find((p) => plainName(p.payload.title) === plainName(target.name));
  };
  const make = (title: string) =>
    makeItem(ctx.viewerUid, newPerson(title, today), ctx.spaceType === 'circle');

  if (parsed.action === 'add') {
    if (await find({ name })) return { ok: false, why: `${name} is here already.` };
    return keep(ctx, 'people', make(name));
  }
  if (parsed.action === 'gift') {
    if (!featureEnabled(ctx.settings, 'gifts'))
      return { ok: false, why: 'Gift ideas are switched off in People.' };
    const url = typeof parsed.url === 'string' ? webAddress(parsed.url) : undefined;
    const gift: Gift = {
      id: entryId(),
      text: String(parsed.text ?? ''),
      state: 'idea',
      ...(typeof parsed.minor === 'number'
        ? { minor: parsed.minor, currency: String(parsed.currency) }
        : {}),
      ...(url ? { url } : {}),
    };
    // Whoever is in the circle could read it there, also the person it is meant for.
    if (!isOwn(ctx) && ctx.repo)
      return keepInMine(
        { repo: ctx.repo, uid: ctx.viewerUid, timezone: ctx.timezone, manifest: ctx.manifest },
        name,
        gift,
      );
    const before = await find({ id: parsed.id as string | undefined, name });
    const label = `${gift.text} · gift idea for ${before?.payload.title ?? name}`;
    const item = before ?? make(name);
    const payload = { ...item.payload, ...withGifts([...giftsOf(item.payload), gift]) };
    if (!before) return keep(ctx, 'people', { ...item, payload }, { label });
    return keep(ctx, 'people', revise(item, { payload }), { before, label });
  }

  const targets = (parsed.targets ?? []) as Target[];
  const day = (parsed.day as Day | undefined) ?? today;
  const { how, line } = parsed as { how?: How; line?: string };
  const done: Extract<CommitResult, { ok: true }>[] = [];
  const back = () => {
    for (const { undo } of [...done].reverse()) undo?.();
  };
  const stop = (why: CommitResult) => {
    back();
    return why;
  };
  for (const target of targets) {
    const known = await find(target);
    if (!known && target.id) return stop(gone);
    if (!known && ctx.readOnly) return stop(closed);
    const saying = { day, how, line };
    const result = known ? noteContact(ctx, known, saying) : meet(ctx, target.name, saying);
    if (!result.ok) return stop(result);
    done.push(result);
  }
  const [first] = done;
  if (!first) return gone;
  return {
    ok: true,
    uri: first.uri,
    label: `${listed(targets.map((t) => t.name))} · ${agoWords(Math.max(0, diff(day, today)))}`,
    undo: back,
  };
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  try {
    return await store(ctx, parsed);
  } catch {
    // Without the whole list a second page for the same person could be made.
    return { ok: false, why: 'People has not fully arrived on this device yet. Please try again.' };
  }
}
