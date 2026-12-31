import { readLog } from '@core/data/logs';
import { deskOf, pathOf } from '@core/data/save';
import { everyItem, featureEnabled } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SearchableItem,
  SpaceContext,
} from '@core/plugins/types';
import { findDay, findTags, without } from '@shared/capture';
import {
  type LocalDateString as Day,
  formatLocalDate,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import {
  byWork,
  clampTo,
  type Entry,
  type Format,
  formatFields,
  formatOf,
  newWork,
  nothing,
  type Past,
  pastOf,
  plainText,
  type Row,
  standingFor,
  unitsOf,
} from './engine';
import { addWork, finishWork, noteProgress } from './store';

const article = /^(?:the|a|an)\s+/;
const nameOf = (title: string) => plainText(title).replace(article, '');
interface Named {
  /** As it was typed. */
  name: string;
  items: SearchableItem[];
  rest: string;
}
const wordEnd = /^(?:[\s,:;.!?–-]|$)/;
/**
 * The work a text begins with. A full title wins over the beginning of one, and of several titles
 * the longest. Several works with one name are all returned, because a guess would note it on a
 * wrong one.
 */
export function workIn(text: string, index: readonly SearchableItem[]): Named | undefined {
  const works = index.filter((i) => i.pluginId === 'library');
  const words = text.trimStart().split(/(?<=\s)/);
  for (let n = Math.min(12, words.length); n > 0; n--) {
    const name = words.slice(0, n).join('').trimEnd();
    const bare = name.replace(/[,:;.!?]+$/, '');
    const wanted = nameOf(bare);
    const rest = text.trimStart().slice(bare.length);
    if (wanted.length < 2 || !wordEnd.test(rest)) continue;
    const exact = works.filter((w) => nameOf(w.title) === wanted);
    // One short word is the beginning of too many titles.
    const partly =
      wanted.length > 3 ? works.filter((w) => nameOf(w.title).startsWith(`${wanted} `)) : [];
    const items = exact.length ? exact : partly;
    if (items.length) return { name: bare, items, rest };
  }
  return undefined;
}

interface Place {
  to?: number;
  more?: number;
  percent?: number;
  unit?: string;
  season?: number;
  episode?: number;
}
const number = String.raw`(\d{1,5})`;
const places: [RegExp, (hit: string[]) => Place][] = [
  [
    /^s(?:eason)?\s*(\d{1,2})[\s,]*e(?:p(?:isode)?)?\s*(\d{1,3})$/i,
    ([, s, e]) => ({ season: Number(s), episode: Number(e) }),
  ],
  [/^(\d{1,3})\s*%$/, ([, n]) => ({ percent: Number(n) })],
  [
    new RegExp(`^(?:p|pp|pg|page)\\.?\\s*${number}(?:\\s*(?:/|of)\\s*\\d{1,5})?$`, 'i'),
    ([, n]) => ({ to: Number(n), unit: 'pages' }),
  ],
  [
    new RegExp(`^(?:ch|chapter)\\.?\\s*${number}$`, 'i'),
    ([, n]) => ({ to: Number(n), unit: 'chapters' }),
  ],
  [new RegExp(`^lesson\\s*${number}$`, 'i'), ([, n]) => ({ to: Number(n), unit: 'lessons' })],
  [new RegExp(`^\\+\\s*${number}\\s*(?:p|pages?)?$`, 'i'), ([, n]) => ({ more: Number(n) })],
];
function placeIn(text: string): Place | undefined {
  const words = text
    .trim()
    .replace(/^[,:–-]\s*/, '')
    .replace(/^(?:to|at|on|until|up to|now)\s+/i, '')
    .trim();
  for (const [pattern, read] of places) {
    const hit = pattern.exec(words);
    if (hit) return read([...hit]);
  }
  return undefined;
}
/** Four stars, 4/5 or ★★★★, at the end of a line. */
function starsIn(text: string) {
  const hit = /[\s,]+(?:([1-5])\s*(?:\/\s*5|stars?)|(★{1,5})☆*)\s*$/i.exec(text);
  if (!hit) return undefined;
  return {
    rating: hit[1] ? Number(hit[1]) : (hit[2]?.length ?? 0),
    rest: text.slice(0, hit.index),
  };
}

const chip = (label: string, tone?: CaptureCandidate['previewChips'][number]['tone']) => ({
  label,
  ...(tone ? { tone } : {}),
});
const answer = (
  actionId: string,
  confidence: number,
  previewTitle: string,
  chips: CaptureCandidate['previewChips'],
  parsedPayload: Record<string, unknown>,
): CaptureCandidate => ({
  pluginId: 'library',
  actionId,
  confidence,
  previewTitle,
  previewChips: [...chips, chip('Library')],
  parsedPayload,
});
/** What this device knows about a work already, for a preview that says what will be stored. */
const heldOf = (id: string, ctx: CaptureContext) =>
  (ctx.held?.('modules/library/items') as Row[] | undefined)?.find((r) => r.id === id);
/** Of several works with one name, the one somebody is reading right now. */
function meant({ items }: Named, ctx: CaptureContext): SearchableItem[] {
  if (items.length < 2) return items;
  const open = items.filter((i) => heldOf(i.id, ctx)?.payload.status === 'In Progress');
  return open.length === 1 ? open : items;
}
const which = (name: string, items: readonly SearchableItem[]) =>
  answer(
    'which-work',
    0.9,
    `Which ${name}?`,
    items.slice(0, 4).map((i) => chip(i.title)),
    { action: 'which', name, names: items.map((i) => i.title) },
  );
const dayChip = (day: Day, today: Day) => (day === today ? [] : [chip(formatLocalDate(day))]);

function progress(text: string, ctx: CaptureContext): CaptureCandidate | null {
  const spoken =
    /^(?:read|reading|watched|listened to|heard|on|am on|i'm on)\s+/i.exec(text)?.[0] ?? '';
  const line = text.slice(spoken.length);
  const day = findDay(line, ctx.today, { past: true });
  const plain = day ? without(line, day) : line;
  // "read 20 pages of Dune"
  const amount = /^(\d{1,4})\s*(?:p|pages?)\s+(?:of|in)\s+/i.exec(plain);
  const named = workIn(amount ? plain.slice(amount[0].length) : plain, ctx.index);
  if (!named) return null;
  const place = amount
    ? named.rest.trim()
      ? undefined
      : { more: Number(amount[1]) }
    : placeIn(named.rest);
  if (!place || (day && day.value > ctx.today)) return null;
  const items = meant(named, ctx);
  const [item] = items;
  if (!item) return null;
  if (items.length > 1) return which(named.name, items);
  const held = heldOf(item.id, ctx)?.payload;
  const words =
    place.season && place.episode
      ? `Season ${place.season}, episode ${place.episode}`
      : place.percent !== undefined
        ? held?.unit === 'pages' && held.total
          ? `Page ${Math.round((held.total * place.percent) / 100)}`
          : `${place.percent}%`
        : place.more
          ? `${place.more} more`
          : `${place.unit === 'pages' ? 'Page' : place.unit === 'chapters' ? 'Chapter' : 'Lesson'} ${place.to}`;
  return answer(
    'library-progress',
    0.95,
    item.title,
    [chip(words, 'accent'), ...dayChip(day?.value ?? ctx.today, ctx.today)],
    { action: 'progress', id: item.id, title: item.title, place, day: day?.value },
  );
}

const ended = /^(?:finished|completed)\s+(?:reading\s+|watching\s+|listening to\s+)?/i;
function finish(text: string, ctx: CaptureContext): CaptureCandidate | null {
  const verb = ended.exec(text)?.[0];
  if (!verb) return null;
  const line = text.slice(verb.length);
  const day = findDay(line, ctx.today, { past: true });
  const plain = day ? without(line, day) : line;
  const stars = starsIn(plain);
  const named = workIn(stars?.rest ?? plain, ctx.index);
  if (!named || named.rest.replace(/[\s,.!]+/g, '') || (day && day.value > ctx.today)) return null;
  const items = meant(named, ctx);
  const [item] = items;
  if (!item) return null;
  if (items.length > 1) return which(named.name, items);
  if (heldOf(item.id, ctx)?.payload.status === 'Finished' && ctx.spaceType === 'personal')
    return answer('library-finish', 0.8, item.title, [chip('Finished already')], {
      action: 'known',
      title: item.title,
    });
  return answer(
    'library-finish',
    0.95,
    item.title,
    [
      chip('Finished', 'positive'),
      ...(stars ? [chip('★'.repeat(stars.rating))] : []),
      ...dayChip(day?.value ?? ctx.today, ctx.today),
    ],
    { action: 'finish', id: item.id, title: item.title, day: day?.value, rating: stars?.rating },
  );
}

const words: Record<string, Format | undefined> = {
  read: 'Book',
  book: 'Book',
  film: 'Film',
  movie: 'Film',
  watch: 'Film',
  series: 'Series',
  show: 'Series',
  podcast: 'Podcast',
  'listen to': 'Podcast',
  course: 'Course',
  article: 'Article',
  paper: 'Paper',
  talk: 'Talk',
  game: 'Game',
  play: 'Game',
};
const first = new RegExp(String.raw`^(${Object.keys(words).join('|')})(:)?\s+(\S.*)$`, 'i');
/** "Book a table" and "book the flight" are errands. So is anything one can only reserve. */
const errand =
  /\b(?:flights?|hotels?|hostels?|tables?|trains?|bus(?:es)?|ferry|ferries|rooms?|tickets?|seats?|appointments?|dentist|doctor|dr|trips?|holidays?|vacations?|cars?|taxis?|cabs?|restaurants?|courts?|massages?|haircuts?|hairdresser|venues?|tours?|airbnb|slots?|meetings?|calls?|class(?:es)?|sessions?|places?|visits?|stays?|dinner|lunch|brunch|breakfast|photographer|plumber|movers|van|gym|spa|check-?up|for)\b/i;
/** Reading that is no work: mail, a meter, to the children. A title has a capital there. */
const chores =
  /^(?:to|with|up|about|through|out|aloud|me|him|her|them|more|less|again|every|each|\d+\s*(?:p|pages?|chapters?|min|minutes))\b|^(?:(?:the|a|an|my|our|your|this|that|his|her|their|some)\s+)?(?:news|e-?mails?|mail|contracts?|manuals?|instructions?|meters?|reports?|letters?|terms|docs?|documents?|documentation|messages?|chat|slides?|notes|minutes|proofs?|draft|label|menu|map|room|rules|guidelines|policy|agreement|lease|invoice|bill|feedback|comments|reviews?|kids|children|baby|dog|cat|house|game|match|weather|stove|oven|video|recording)\b/;
const quoted = /^["“„«](.+?)["”“»]/;
const named = /^[\p{Lu}\p{Lo}\p{N}"“„«]/u;

function add(text: string, ctx: CaptureContext): CaptureCandidate | null {
  const hit = first.exec(text);
  if (!hit) return null;
  const [, verb = '', colon, line = ''] = hit;
  const word = verb.toLowerCase();
  const tags = findTags(line);
  // Someone who names a day means a plan, and that is a task or an event.
  if (findDay(line, ctx.today)) return null;
  const bare = without(line, ...tags);
  const long =
    /[\s,(]+(\d{1,5})\s*(p|pp|pages|min|minutes|episodes|lessons|chapters)\.?\)?\s*$/i.exec(bare);
  const lead = long ? bare.slice(0, long.index) : bare;
  // "Stand by Me" has a by of its own, so only a name after it makes an author.
  const by =
    /^(.+?)\s+by\s+(\p{Lu}[\p{L}\p{M}.'’-]*(?:\s+[\p{L}\p{M}.'’-]+){0,4}(?:\s*(?:,|and|&)\s*\p{Lu}[^,]{1,40}){0,3})$/u.exec(
      lead,
    );
  const quote = quoted.exec(lead);
  const certain = !!colon || !!by || !!long || !!quote;
  const title = (quote?.[1] ?? by?.[1] ?? lead).trim().replace(/[.,;]+$/, '');
  if (!title || title.length > 140) return null;
  if (!certain) {
    if (word === 'book' && (errand.test(title) || /^(?:a|an|the|my|our|some)\s/.test(title)))
      return null;
    if (word === 'read' && chores.test(title)) return null;
    if (
      /^(?:film|movie)$/.test(word) &&
      /^(?:the|a|an|my|our|us|him|her|it)\s+[^\p{Lu}]/u.test(title)
    )
      return null;
    // The other words are everyday ones: "watch the kids", "show Emma the garden".
    if (!/^(?:book|read|film|movie)$/.test(word)) {
      if (!/^(?:podcast|course|series)$/.test(word) || !named.test(title)) return null;
    }
  }
  const creator = by?.[2]?.trim() ?? '';
  const known = ctx.index.find(
    (i) => i.pluginId === 'library' && plainText(i.title) === plainText(title),
  );
  if (known)
    return answer('add-library', 0.88, known.title, [chip('Here already')], {
      action: 'known',
      title: known.title,
    });
  const format = words[word] ?? 'Book';
  const unit = long ? unitOf(long[2] ?? '') : (unitsOf(format)[0] ?? 'pages');
  const total = long ? Number(long[1]) : unit === 'percent' ? 100 : 0;
  return answer(
    'add-library',
    certain ? 0.93 : 0.88,
    title,
    [
      chip(format, 'accent'),
      ...(creator ? [chip(creator)] : []),
      ...(long ? [chip(`${total} ${unit}`)] : []),
      ...tags.map((t) => chip(`#${t.value}`)),
      chip('Want'),
    ],
    { action: 'add', title, creator, format, unit, total, tags: tags.map((t) => t.value) },
  );
}
const unitOf = (word: string) =>
  /^p/i.test(word) ? 'pages' : /^m/i.test(word) ? 'minutes' : word.toLowerCase();

export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const text = raw.trim();
  return finish(text, ctx) ?? progress(text, ctx) ?? add(text, ctx);
}

async function find(ctx: SpaceContext, id: string): Promise<Row | undefined> {
  if (!ctx.repo) return undefined;
  // One record is asked for by itself, so a dashboard need not fetch every work.
  const path = `${pathOf(deskOf(ctx, 'library'))}/${id}`;
  const item = await ctx.repo.read<Row>(path, 300_000);
  return item && !item.deletedAt ? item : undefined;
}
async function store(ctx: SpaceContext, parsed: Record<string, unknown>): Promise<CommitResult> {
  const title = String(parsed.title ?? '');
  if (parsed.action === 'which')
    return {
      ok: false,
      why: `That could be ${(parsed.names as string[]).slice(0, 4).join(' or ')}. Please write more of the title.`,
    };
  if (parsed.action === 'known') return { ok: false, why: `${title} is in your library already.` };
  if (parsed.action === 'add') {
    const rows = await everyItem<Row>({ ...ctx, thrifty: false }, 'library').catch(() => []);
    if (rows.some((r) => plainText(r.payload.title) === plainText(title)))
      return { ok: false, why: `${title} is in your library already.` };
    const work = newWork(title, {
      ...formatFields((parsed.format as Format | undefined) ?? 'Book'),
      creator: String(parsed.creator ?? ''),
      unit: String(parsed.unit ?? 'pages'),
      total: Number(parsed.total ?? 0),
      tags: (parsed.tags as string[] | undefined) ?? [],
    });
    return addWork(ctx, work).result;
  }
  const item = await find(ctx, String(parsed.id ?? ''));
  if (!item) return { ok: false, why: `${title} is not here any more.` };
  const today = getTodayLocalDate(ctx.timezone);
  const day = (parsed.day as Day | undefined) ?? today;
  // In a circle only the log knows how far each person is. In Mine it says whether today has begun.
  const circle = ctx.spaceType === 'circle';
  const years = circle ? 10 : 0;
  const from = `${Number(today.slice(0, 4)) - years}-01-01`;
  const past: Past =
    circle || featureEnabled(ctx.settings, 'sessions')
      ? pastOf(
          item,
          byWork(await readLog<Entry>(ctx, 'library', { startDate: from, endDate: today })),
        )
      : nothing;
  if (parsed.action === 'finish')
    return finishWork(
      ctx,
      item,
      { end: day, rating: parsed.rating as number | undefined },
      { past },
    );
  const p = item.payload;
  const now = standingFor(item, past, ctx.viewerUid, circle);
  const place = (parsed.place ?? {}) as Place;
  if (now.status === 'Finished')
    return { ok: false, why: `${title} is finished. Open it to read it again.` };
  if (place.unit && place.unit !== p.unit)
    return {
      ok: false,
      why: `${title} is counted in ${p.unit}, so ${place.unit} say nothing about it.`,
    };
  if (place.season && formatOf(p) !== 'Series')
    return { ok: false, why: `${title} has no seasons.` };
  if (place.percent !== undefined && p.unit !== 'percent' && !p.total)
    return {
      ok: false,
      why: `The length of ${title} is not known, so a share of it is not either.`,
    };
  const to = clampTo(
    p,
    place.more
      ? now.progress + place.more
      : place.percent !== undefined && p.unit !== 'percent'
        ? (p.total * place.percent) / 100
        : (place.percent ?? place.to ?? 0),
  );
  const { season, episode } = place;
  return noteProgress(ctx, item, { to, day, season, episode }, { past });
}
export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  try {
    return await store(ctx, parsed);
  } catch {
    return {
      ok: false,
      why: 'Library has not fully arrived on this device yet. Please try again.',
    };
  }
}
