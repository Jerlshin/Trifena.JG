import { MemoryDocuments } from '@adapters/memory/documents';
import type { Item } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/rhythm/capture';
import type { RhythmEntry } from '@plugins/rhythm/engine';
import { assertLocalDate as day, formatLocalDate } from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const person = (id: string, title: string): SearchableItem => ({
  id,
  pluginId: 'people',
  entityType: 'items',
  title,
  tags: [],
  routePath: `/p/people/item/${id}`,
  updatedAt: '2026-06-01T00:00:00Z',
});
/** A Thursday. */
const ctx: CaptureContext = {
  today: day('2026-06-18'),
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index: [person('sam', 'Sam Okafor'), person('ana', 'Ana'), person('ana2', 'Ana Ruiz')],
};
const read = (raw: string, more: Partial<CaptureContext> = {}) => match(raw, { ...ctx, ...more });
/** As the browser of the person writes it, here in American order. */
const said = (value: string) =>
  formatLocalDate(day(value), undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
const chips = (raw: string) => {
  const found = read(raw);
  return found && [found.previewTitle, ...found.previewChips.map((c) => c.label)];
};

describe('a line that is an event', () => {
  it.each([
    [
      'event dentist fri 14:00 45m',
      ['dentist', 'Event', said('2026-06-19'), '14:00–14:45', '45 min'],
    ],
    [
      'lunch with Sam tomorrow 12:30',
      ['lunch with Sam', 'Event', said('2026-06-19'), '12:30', 'with Sam Okafor'],
    ],
    ['countdown Kyoto 12 May', ['Kyoto', 'Countdown', said('2027-05-12')]],
    ['countdown to exam in 12 days', ['exam', 'Countdown', said('2026-06-30')]],
    [
      'block writing 9:00-11:30 #book',
      ['writing', 'Time block', said('2026-06-18'), '09:00–11:30', '2 h 30 min', '#book'],
    ],
    [
      'yoga every tue 18:00 until 1 Sep',
      ['yoga', 'Event', said('2026-06-23'), '18:00', 'Every Tuesday, until 1 September 2026'],
    ],
    [
      'event Lisbon 12-18 July',
      ['Lisbon', 'Event', `${said('2026-07-12')} – ${said('2026-07-18')}`],
    ],
    ['dentist 14:00', ['dentist', 'Event', said('2026-06-18'), '14:00']],
    ['party sat 22:00-1:30', ['party', 'Event', said('2026-06-20'), '22:00–01:30', '3 h 30 min']],
  ])('%s', (raw, expected) => {
    expect(chips(raw)).toEqual(expected);
  });
  it('is surer of a named event than of a day with a time', () => {
    const sure = (raw: string) => read(raw)?.confidence ?? 0;
    expect(sure('event review fri 14:00')).toBeGreaterThan(sure('dentist fri 14:00'));
    expect(sure('dentist fri 14:00')).toBeGreaterThan(0.85);
    // Tasks reads a line with a day at 0.85 and stays ahead of a guess.
    expect(sure('garden with the kids fri 14:00')).toBeLessThan(0.85);
  });
  it('links nobody when two people have the name', () => {
    expect(read('coffee with Ana tomorrow 10:00')?.parsedPayload.links).toEqual([]);
  });
});

describe('a line for another room', () => {
  it.each([
    'call bank fri 10:00 #admin',
    'dinner fri: lasagne',
    'buy milk tomorrow',
    'slept 7:30',
    'slept 23:10-6:40',
    'lunch 12.50',
    'spent 12.50 lunch',
    'yoga 45m',
    'ran 5 km 25m',
    'read 24 books by 31 Dec',
    'John 3:16',
    '#book 20 pages',
    'water plants every 3 days',
    'goal: read 24 books by 31 Dec',
    'train',
    'milk',
    '',
    'event',
    'countdown',
    'countdown Kyoto',
  ])('%s', (raw) => {
    expect(read(raw)).toBeNull();
  });
});

describe('what is stored', () => {
  let repo: LocalDocuments;
  let context: SpaceContext;
  beforeEach(() => {
    localStorage.clear();
    repo = new LocalDocuments('me', Promise.resolve(new MemoryDocuments()), {
      status() {},
      refused: vi.fn(),
    });
    context = {
      repo,
      spaceType: 'personal',
      spaceId: 'me',
      viewerUid: 'me',
      effectiveScope: 'full_edit',
      readOnly: false,
      timezone: ctx.timezone,
      manifest: createDefaultPluginRegistry().getById('rhythm'),
    };
  });
  afterEach(() => repo.close(false));
  const stored = async () => {
    const items = await repo.all<Item<RhythmEntry>>('users/me/modules/rhythm/items');
    return items.filter((d) => !d.deletedAt).map((d) => d.payload);
  };
  it('is what the chips and the notice say', async () => {
    const found = read('lunch with Sam tomorrow 12:30-14:00 #friends');
    const result = await commit(context, found?.parsedPayload ?? {});
    expect(result).toMatchObject({
      ok: true,
      label: `lunch with Sam · ${said('2026-06-19')} · 12:30–14:00 · 1 h 30 min · with Sam Okafor · #friends`,
    });
    expect(await stored()).toMatchObject([
      {
        kind: 'event',
        title: 'lunch with Sam',
        date: '2026-06-19',
        time: '12:30',
        end: '14:00',
        durationMins: 90,
        tags: ['friends'],
        links: [{ targetId: 'sam', uri: 'trifena://users/me/people/items/sam' }],
      },
    ]);
    if (result.ok) result.undo?.();
    expect(await stored()).toEqual([]);
  });
  it('keeps the 31st as the aim of a monthly event', async () => {
    const found = read('event rent monthly on the 31st');
    await commit(context, found?.parsedPayload ?? {});
    expect(await stored()).toMatchObject([
      { date: '2026-06-30', anchor: 31, every: { n: 1, unit: 'month' }, repeatYearly: false },
    ]);
  });
  it('is nothing where that part is switched off', async () => {
    const off = { ...context, settings: { features: { countdowns: false, blocks: false } } };
    for (const raw of ['countdown Kyoto 12 May', 'block writing 9:00-11:00'])
      expect(await commit(off, read(raw)?.parsedPayload ?? {})).toMatchObject({ ok: false });
    expect(await stored()).toEqual([]);
  });
});
