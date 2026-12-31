import { makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { keep, Unsaved } from '@core/data/save';
import { entityUri } from '@core/links/types';
import { featureEnabled, rootOf } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SpaceContext,
} from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { type Found, findDay, findMoney, findRepeat, findSpan, without } from '@shared/capture';
import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import {
  type Amount,
  type HomeEntry,
  onDay,
  type Row,
  rhythmFields,
  rhythmWords,
  roomKey,
} from './engine';
import { namedAfter, type Rhythm } from './rhythm';
import { itemsOf, markDone, reach } from './work';

// ---- Reading a line ----

/** Verbs of upkeep whose past does not end in -ed. */
const irregular = new Map(
  Object.entries({
    done: 'do',
    did: 'do',
    swept: 'sweep',
    bled: 'bleed',
    fed: 'feed',
    cut: 'cut',
    mown: 'mow',
    took: 'take',
    made: 'make',
    hung: 'hang',
    dug: 'dig',
    wound: 'wind',
    put: 'put',
    ground: 'grind',
    rewound: 'rewind',
    shut: 'shut',
    reset: 'reset',
    shook: 'shake',
    beat: 'beat',
  }),
);
const small = new Set(
  'the a an my our your of in on at to up out off for and again it its'.split(' '),
);
/** "Descaled", "descale" and "descaling" have one root. Rough, but the same for both sides. */
export function root(word: string): string {
  const known = irregular.get(word);
  if (known) return root(known);
  let w = word;
  if (w.length > 4) w = w.replace(/i(?:ed|es)$/, 'y');
  if (w.length > 5) w = w.replace(/ing$/, '');
  if (w.length > 4) w = w.replace(/ed$/, '');
  if (w.length > 3) w = w.replace(/([^s])s$/, '$1').replace(/e$/, '');
  return w.replace(/(\p{L})\1$/u, '$1');
}
const wordsOf = (text: string) =>
  (text.toLocaleLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? []).filter((w) => !small.has(w));
const isPast = (word: string) => irregular.has(word) || /\p{L}{2}ed$/u.test(word);

/**
 * The chore that a sentence in the past is about. Its verb and every other word have to be in the
 * title, and only one title may fit best. "Cleaned up my inbox" is about nothing here.
 */
export function findDone<T extends { title: string }>(line: string, chores: readonly T[]) {
  const [verb = '', ...rest] = wordsOf(line);
  if (!isPast(verb)) return undefined;
  const plain = verb === 'done' || verb === 'did';
  // "Done: clean the oven" says the title as it is.
  const said = new Set((plain ? rest : [verb, ...rest]).map(root));
  if (said.size < (plain ? 1 : 2)) return undefined;
  const fits = chores.flatMap((chore) => {
    const title = new Set(wordsOf(chore.title).map(root));
    if (![...said].every((w) => title.has(w))) return [];
    const share = said.size / title.size;
    return share >= (plain ? 1 : 0.5) ? [{ chore, share }] : [];
  });
  const [best, second] = fits.sort((a, b) => b.share - a.share);
  return best && best.share > (second?.share ?? 0) ? best.chore : undefined;
}

const monthNames = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
const month =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const eachMonth = new RegExp(
  String.raw`(?:^|\s)(?:every|each|in)\s+(${month}(?:\s*(?:,|and|&)\s*${month})*)(?![\p{L}\p{N}])`,
  'iu',
);
/** "Each October", "every April and November". With "in" there have to be two, or it is a date. */
export function findMonths(text: string): Found<number[]> | null {
  const hit = eachMonth.exec(text);
  if (!hit?.[1]) return null;
  const names = hit[1].toLowerCase().match(new RegExp(month, 'g')) ?? [];
  const value = [...new Set(names.map((n) => monthNames.indexOf(n.slice(0, 3)) + 1))];
  if (/^\s?in\s/i.test(hit[0]) && value.length < 2) return null;
  const start = hit.index;
  return { value: value.sort((a, b) => a - b), start, end: start + hit[0].length, text: hit[0] };
}
/** How often, and the first day where the words name one. */
function readRhythm(text: string, today: Day) {
  const months = findMonths(text);
  if (months)
    return { found: months, rhythm: { months: months.value }, first: firstOf(months.value, today) };
  const found = findRepeat(text, today);
  if (!found) return undefined;
  const { n, unit, days, nth, last, months: chosen } = found.value;
  if (chosen?.length) return { found, rhythm: { months: chosen }, first: firstOf(chosen, today) };
  // The rhythm of a home counts from the last time. A named weekday or date is where it starts.
  const starts = days?.length || nth || last || found.anchor;
  return { found, rhythm: { every: { n, unit } }, first: starts ? found.first : undefined };
}
function firstOf(months: number[], today: Day): Day | undefined {
  return months.includes(Number(today.slice(5, 7))) ? today : namedAfter({ months }, today);
}

const places =
  'kitchen,bathroom,bedroom,living room,dining room,hallway,study,office,attic,cellar,basement,garage,garden,shed,balcony,terrace,roof,laundry room,pantry,nursery,car'.split(
    ',',
  );
/** "in the kitchen" at the end, when that is a room. */
function findRoom(text: string, rooms: readonly string[]): Found<string> | null {
  const hit = /\s(?:in|on)\s+(?:the\s+|my\s+|our\s+)?(\S.*)$/iu.exec(text);
  const key = roomKey(hit?.[1] ?? '');
  if (!hit || !key) return null;
  const known = rooms.find((r) => roomKey(r) === key);
  const place = places.find((p) => p === key);
  const name = known?.trim() ?? (place && place.charAt(0).toUpperCase() + place.slice(1));
  if (!name) return null;
  return { value: name, start: hit.index, end: text.length, text: hit[0] };
}

export interface ChoreLine extends Pick<Rhythm, 'every' | 'months'> {
  title: string;
  room: string;
  first?: Day;
  mins?: number;
}
export function readChore(line: string, today: Day, rooms: readonly string[]): ChoreLine | null {
  const how = readRhythm(line, today);
  let rest = without(line, how?.found);
  const span = findSpan(rest);
  rest = without(rest, span);
  const day = how?.first ? null : findDay(rest, today);
  rest = without(rest, day).replace(/[\s,]+(?:on|by|from|starting)$/i, '');
  const room = findRoom(rest, rooms);
  const title = without(rest, room).trim();
  if (!title) return null;
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    room: room?.value ?? 'Home',
    ...(how?.rhythm ?? { every: { n: 14, unit: 'day' } }),
    ...((how?.first ?? day?.value) ? { first: how?.first ?? day?.value } : {}),
    ...(span ? { mins: span.value } : {}),
  };
}
export interface AssetLine {
  title: string;
  room: string;
  price?: Amount;
  bought?: Day;
}
export function readAsset(
  line: string,
  today: Day,
  currency: string,
  rooms: readonly string[],
): AssetLine | null {
  const money = findMoney(line, currency);
  let rest = without(line, money);
  const day = findDay(rest, today, { past: true });
  const bought = day && day.value <= today ? day : null;
  rest = without(rest, bought).replace(/[\s,]+(?:bought(?:\s+on)?|for|on|from)$/i, '');
  const room = findRoom(rest, rooms);
  const title = without(rest, room).trim();
  if (!title) return null;
  return {
    title: title.charAt(0).toUpperCase() + title.slice(1),
    room: room?.value ?? 'Home',
    ...(money ? { price: { minor: money.value.minorUnits, currency: money.value.currency } } : {}),
    ...(bought ? { bought: bought.value } : {}),
  };
}

const dayWords = (day: Day, today: Day) => {
  const ago = diff(day, today);
  if (ago === 0) return 'today';
  return ago === 1 ? 'yesterday' : `on ${onDay(day, today)}`;
};
const work =
  /^(?:clean|descale|replace|change|service|wash|vacuum|hoover|dust|mop|sweep|scrub|water|mow|prune|trim|feed|defrost|bleed|oil|grease|sharpen|empty|check|test|flush|air|polish|wipe|rinse|turn|rotate|tidy|weed|drain|inspect|clear)\s+\S/i;

export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const text = raw.trim();
  const { today, currency, settings, index } = ctx;
  const chores = featureEnabled(settings, 'chores');
  const rooms = (settings?.rooms as string[] | undefined) ?? [];
  const found = (
    previewTitle: string,
    confidence: number,
    chips: (string | number | false | null | undefined)[],
    parsedPayload: Record<string, unknown>,
  ): CaptureCandidate => ({
    pluginId: 'home',
    actionId: 'add-home',
    confidence,
    previewTitle,
    previewChips: chips.flatMap((chip, i) =>
      chip ? [{ label: String(chip), ...(i ? {} : { tone: 'accent' as const }) }] : [],
    ),
    parsedPayload,
  });

  const thing =
    /^(?:asset|appliance)(?:\s*:\s*|\s+(?!allocations?\b|management\b|class(?:es)?\b|managers?\b))(.+)$/i.exec(
      text,
    )?.[1];
  if (thing) {
    const asset = featureEnabled(settings, 'assets')
      ? readAsset(thing, today, currency, rooms)
      : null;
    if (!asset) return null;
    const costs = featureEnabled(settings, 'costs');
    const price = costs ? asset.price : undefined;
    return found(
      asset.title,
      0.9,
      [
        'Thing in the house',
        asset.room !== 'Home' && asset.room,
        price && cash(price.minor, price.currency),
        asset.bought && `Bought ${dayWords(asset.bought, today)}`,
      ],
      { ...asset, price, as: 'asset' },
    );
  }
  if (!chores) return null;

  const told = /^(?:chore(?:\s*:\s*|\s+)|(?:upkeep|maintenance|home)\s*:\s*)(.+)$/i.exec(text)?.[1];
  const repeats = !told && work.test(text) && !!readRhythm(text, today);
  if (told || repeats) {
    const chore = readChore(told ?? text, today, rooms);
    if (!chore) return null;
    return found(
      chore.title,
      told ? 0.92 : 0.86,
      [
        rhythmWords(chore),
        chore.room !== 'Home' && chore.room,
        chore.first ? `First ${dayWords(chore.first, today)}` : 'Not yet done',
        chore.mins && `${chore.mins} min`,
      ],
      { ...chore, as: 'chore' },
    );
  }

  const day = findDay(text, today, { past: true });
  if (day && day.value > today) return null;
  let rest = without(text, day);
  const money = findMoney(rest, currency);
  rest = without(rest, money);
  const span = findSpan(rest);
  rest = without(rest, span);
  const known = index.filter((i) => i.pluginId === 'home');
  const chore = findDone(rest, known);
  if (!chore) return null;
  const on = day?.value ?? today;
  const cost =
    money && featureEnabled(settings, 'costs')
      ? { minor: money.value.minorUnits, currency: money.value.currency }
      : undefined;
  return found(
    chore.title,
    0.93,
    [
      `Done ${dayWords(on, today)}`,
      span && `${span.value} min`,
      cost && cash(cost.minor, cost.currency),
    ],
    { as: 'done', id: chore.id, title: chore.title, day: on, mins: span?.value, cost },
  );
}

// ---- Storing it ----

const plain = (kind: HomeEntry['kind'], title: string, room: string): HomeEntry => ({
  kind,
  title,
  room,
  body: '',
  tags: [],
  links: [],
  activity: {},
});
export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const shared = ctx.spaceType === 'circle';
  const today = getTodayLocalDate(ctx.timezone);
  if (parsed.as === 'done') return done(ctx, parsed, today);
  if (parsed.as === 'asset') {
    const { title, room, price, bought } = parsed as unknown as AssetLine;
    const entry: HomeEntry = {
      ...plain('asset', title, room),
      ...(price ?? {}),
      ...(bought ? { purchaseDate: bought } : {}),
    };
    return keep(ctx, 'home', makeItem(ctx.viewerUid, entry, shared), {
      label: `${title} · Things in the house`,
    });
  }
  const { title, room, every, months, first, mins } = parsed as unknown as ChoreLine;
  const entry: HomeEntry = {
    ...plain('chore', title, room),
    ...rhythmFields({ every, months }),
    notYet: true,
    ...(first ? { snoozeUntil: first } : {}),
    ...(mins ? { mins } : {}),
  };
  return keep(ctx, 'home', makeItem(ctx.viewerUid, entry, shared), {
    label: `${title} · ${rhythmWords(entry)}`,
  });
}
async function done(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
  today: Day,
): Promise<CommitResult> {
  const { id, day, mins, cost } = parsed as {
    id: string;
    day: string;
    mins?: number;
    cost?: Amount;
  };
  const { repo } = ctx;
  if (!repo) throw Error('Missing data store');
  const path = `${itemsOf(ctx)}/${id}`;
  const here = repo instanceof LocalDocuments ? repo.find<Row>(path) : undefined;
  const item = here ?? (await repo.read<Row>(path));
  const title = item?.payload.title ?? String(parsed.title);
  if (!item || item.deletedAt) return { ok: false, why: `“${title}” is not here any more.` };
  if (item.payload.kind !== 'chore')
    return { ok: false, why: `“${title}” is a thing. Its page is where a service is noted.` };
  if (reach(ctx, item) === 'look')
    return { ok: false, why: 'You can look here, but not mark anything as done.' };
  const on = isValidLocalDate(day) && day <= today ? day : today;
  try {
    const undo = markDone(ctx, item, { day: on, mins, cost }, { active: item.payload.turns ?? [] });
    return {
      ok: true,
      uri: entityUri(rootOf(ctx), 'home', 'items', id),
      label: [
        `${title} · Done ${dayWords(on, today)}`,
        mins && `${mins} min`,
        cost && cash(cost.minor, cost.currency),
      ]
        .filter(Boolean)
        .join(' · '),
      undo,
    };
  } catch (error) {
    if (error instanceof Unsaved) return { ok: false, why: error.message };
    throw error;
  }
}
