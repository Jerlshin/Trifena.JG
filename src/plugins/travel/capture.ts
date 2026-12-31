import { entryId, revise } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { keep } from '@core/data/save';
import { everyItem, featureEnabled } from '@core/plugins/live';
import type {
  CaptureCandidate,
  CaptureContext,
  CommitResult,
  SearchableItem,
  SpaceContext,
} from '@core/plugins/types';
import { findDay, findDays, findTags, without } from '@shared/capture';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
  getUserTimezone,
} from '@shared/dates/localDate';
import {
  addThings,
  bookingsOf,
  count,
  firstTrip,
  listed,
  newTrip,
  nightsOf,
  packingOf,
  type Row,
  readThings,
  span,
  stageOf,
  takenTags,
} from './engine';

const travelling =
  /^(?:(?:new|plan(?:\s+an?)?|add(?:\s+an?)?)\s+)?(?:trip|journey)(?:\s+to|\s*:)?\s+/i;
const lengthOf = /\s*\bfor\s+(?:(\d{1,3})|an?|one)\s+(days?|nights?|weeks?)\b/i;
const longest = 731;
const chip = (label: string, tone?: CaptureCandidate['previewChips'][number]['tone']) => ({
  label,
  ...(tone ? { tone } : {}),
});
const capital = (text: string) => text.charAt(0).toLocaleUpperCase() + text.slice(1);
const plain = (text: string) => text.trim().toLocaleLowerCase();

/** The days of a trip: a stretch, a weekend, or one day with a length. One day alone is no trip. */
function stretch(text: string, today: Day) {
  const both = findDays(text, today);
  if (both) return { ...both.value, rest: without(text, both) };
  const first = findDay(text, today);
  if (!first) return undefined;
  if (/weekend/i.test(first.text)) {
    const to = add(first.value, 1);
    return { from: first.value, to, rest: without(text, first) };
  }
  const rest = without(text, first);
  const [long, n = '1', unit = ''] = lengthOf.exec(rest) ?? [];
  if (!long) return undefined;
  const days = Number(n) * (/^w/i.test(unit) ? 7 : 1) - (/^d|^w/i.test(unit) ? 1 : 0);
  return { from: first.value, to: add(first.value, days), rest: rest.replace(long, ' ') };
}
function trip(text: string, { today }: CaptureContext): CaptureCandidate | null {
  const verb = travelling.exec(text)?.[0];
  if (!verb) return null;
  const found = stretch(text.slice(verb.length), today);
  if (!found || diff(found.from, found.to) < 0 || diff(found.from, found.to) >= longest)
    return null;
  const tags = findTags(found.rest);
  const place = without(found.rest, ...tags)
    .replace(/\s+/g, ' ')
    .replace(/^[\s,:;–-]+|[\s,:;–-]+$/g, '')
    .replace(/\s+(?:from|on|in|over)$/i, '');
  if (!place || place.length > 80 || !/\p{L}/u.test(place)) return null;
  const days = { startDate: found.from, endDate: found.to };
  const nights = nightsOf(days);
  return {
    pluginId: 'travel',
    actionId: 'new-trip',
    confidence: 0.94,
    previewTitle: capital(place),
    previewChips: [
      chip('New trip', 'shared'),
      chip(span(days)),
      chip(nights ? count(nights, 'night') : 'One day'),
      ...tags.map((t) => chip(`#${t.value}`)),
    ],
    parsedPayload: {
      action: 'trip',
      place: capital(place),
      ...days,
      tags: tags.map((t) => t.value),
    },
  };
}

/** Whether a trip in the index or one that is loaded goes by this name. */
const goesBy = (title: string, tags: readonly string[], name: string) =>
  plain(title)
    .split(/[\s,.:;–-]+/)
    .join(' ')
    .includes(plain(name)) ||
  tags.some((t) => t.startsWith(`${plain(name).replace(/\s+/g, '-')}-`));
const known = (index: readonly SearchableItem[], name: string) =>
  index.some((i) => i.pluginId === 'travel' && goesBy(i.title, i.tags, name));
/** "Pack up", "pack the car", "pack my bags" and "pack lunch" are things to do. */
const leave =
  /^pack:?\s+(?!(?:up|away|the|for|in)\b|(?:my\s+)?(?:bags?|things|suitcases?|backpack|lunch)\b)(.+)$/i;
function pack(text: string, { today, index }: CaptureContext): CaptureCandidate | null {
  const words = leave.exec(text)?.[1];
  if (!words || findDay(words, today) || !index.some((i) => i.pluginId === 'travel')) return null;
  const [, before = '', name = ''] = /^(.+)\s+for\s+(.+?)$/i.exec(words) ?? [];
  const named = !!name && known(index, name);
  const things = readThings(named ? before : words).map((t) => ({ ...t, label: capital(t.label) }));
  if (!things.length || things.length > 30) return null;
  const labels = things.map((t) => (t.n ? `${t.label} × ${t.n}` : t.label));
  return {
    pluginId: 'travel',
    actionId: 'pack',
    confidence: 0.9,
    previewTitle: listed(labels.slice(0, 4)) + (labels.length > 4 ? ' and more' : ''),
    previewChips: [
      chip('To pack', 'shared'),
      chip(named ? `For ${capital(name)}` : 'For your next trip'),
      ...(things.length > 1 ? [chip(count(things.length, 'thing'))] : []),
    ],
    parsedPayload: { action: 'pack', things, ...(named ? { name } : {}) },
  };
}
export function match(raw: string, ctx: CaptureContext): CaptureCandidate | null {
  const text = raw.trim();
  return trip(text, ctx) ?? pack(text, ctx);
}

export async function commit(
  ctx: SpaceContext,
  parsed: Record<string, unknown>,
): Promise<CommitResult> {
  const today = getTodayLocalDate(ctx.timezone);
  let trips: Row[] | undefined;
  try {
    trips = await everyItem<Row>({ ...ctx, thrifty: false }, 'travel');
  } catch {
    // A new trip can be written down without the others. Only its tag needs to know theirs.
  }
  if (parsed.action === 'trip') {
    const known = (ctx.index ?? []).flatMap((i) => (i.pluginId === 'travel' ? i.tags : []));
    const { place, startDate, endDate, tags } = parsed as {
      place: string;
      startDate: Day;
      endDate: Day;
      tags: string[];
    };
    const currency = ctx.currency ?? 'EUR';
    const facts = { title: place, destination: place, startDate, endDate, currency, tags };
    const payload = newTrip(facts, today, trips ? takenTags(trips) : known);
    return keep(ctx, 'travel', makeItem(ctx.viewerUid, payload, ctx.spaceType === 'circle'), {
      label: `${place} · ${span(payload)}`,
    });
  }
  if (!featureEnabled(ctx.settings, 'packing'))
    return { ok: false, why: 'Packing is switched off in Travel.' };
  if (!trips)
    return {
      ok: false,
      why: 'Your trips are not on this device yet. Please try again when online.',
    };
  const name = typeof parsed.name === 'string' ? parsed.name : '';
  const fits = trips.filter(
    ({ payload: t }) => !name || goesBy(`${t.title} ${t.destination}`, t.tags, name),
  );
  const stage = (row: Row) => stageOf(row.payload, ctx.timezone ?? getUserTimezone());
  const before = firstTrip(fits, stage);
  if (!before)
    return {
      ok: false,
      why: name
        ? `${capital(name)} is over already, so there is nothing to pack for it.`
        : 'There is no trip ahead to pack for. You could write “trip Lisbon 12-18 May” first.',
    };
  const { payload } = before;
  const things = (parsed.things as { label: string; n?: number }[]).map((t) =>
    // In a circle everybody packs their own bag first.
    ctx.spaceType === 'circle' ? { ...t, who: ctx.viewerUid } : t,
  );
  const old = packingOf(payload);
  const packing = addThings(old, things, entryId);
  if (packing.length === old.length)
    return { ok: false, why: `That is on the list for ${payload.title} already.` };
  const added = packing.slice(old.length).map((t) => t.label);
  const next = revise(before, {
    payload: { ...payload, bookings: bookingsOf(payload), packing, phase: stage(before).phase },
  });
  return keep(ctx, 'travel', next, {
    before,
    label: `${listed(added.slice(0, 3))}${added.length > 3 ? ' and more' : ''} · to pack for ${payload.title}`,
  });
}
