import { MemoryDocuments } from '@adapters/memory/documents';
import { marksOf } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import type { Mark } from '@core/data/logs';
import type { CaptureContext, SearchableItem, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/goals/capture';
import type { Goal, Step } from '@plugins/goals/engine';
import { goals } from '@plugins/goals/manifest';
import { assertLocalDate as day } from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const today = day('2026-06-21');
const item = (id: string, title: string, pluginId = 'goals'): SearchableItem => ({
  id,
  pluginId,
  title,
  entityType: 'items',
  tags: [],
  routePath: '/p/goals',
  updatedAt: '',
});
const index = [
  item('sav', 'Savings'),
  item('sav2', 'Savings for Kyoto'),
  item('read', 'Read 24 books'),
  item('run1', 'Run in spring'),
  item('run2', 'Run in autumn'),
  item('bank', 'Bank', 'money'),
];
const ctx: CaptureContext = {
  today,
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index,
};
const chips = (raw: string) => match(raw, ctx)?.previewChips.map((c) => c.label);

describe('a new goal in one line', () => {
  it.each<[string, string, string[]]>([
    ['goal: read 24 books by 31 Dec', 'read 24 books', ['New goal', '24 books', 'By 31 Dec']],
    ['Goal: walk 1,250 km this year', 'walk 1,250 km', ['New goal', '1,250 km', 'By 31 Dec']],
    [
      'new goal learn to sail',
      'learn to sail',
      ['New goal', 'Counted by its milestones', 'No date set'],
    ],
    [
      'goal: run 3 times a week this quarter',
      'run 3 times a week',
      ['New goal', '3 times a week', 'By 30 Jun'],
    ],
    [
      'goal: 2.5 hours a week of piano',
      '2.5 hours a week of piano',
      ['New goal', '2.5 hours a week', 'No date set'],
    ],
    [
      'goal: weight from 80 to 72.5 kg by 1 Oct',
      'weight from 80 to 72.5 kg',
      ['New goal', 'From 80 to 72.5 kg', 'By 1 Oct'],
    ],
    [
      'goal: body fat 24 → 18 %',
      'body fat 24 → 18 %',
      ['New goal', 'From 24 to 18 %', 'No date set'],
    ],
    [
      'goal: save €5,000 by 1 May #kyoto',
      'save €5,000',
      ['New goal', '€5,000.00', 'By 1 May 2027', '#kyoto'],
    ],
    [
      'goal: swim 20 lengths in 30 days',
      'swim 20 lengths',
      ['New goal', '20 lengths', 'By 21 Jul'],
    ],
    ['goal: turn 40', 'turn 40', ['New goal', 'Counted by its milestones', 'No date set']],
    [
      'goal: run a marathon under 4 hours',
      'run a marathon under 4 hours',
      ['New goal', 'Counted by its milestones', 'No date set'],
    ],
  ])('%s', (raw, title, labels) => {
    const found = match(raw, ctx);
    expect(found?.previewTitle).toBe(title);
    // The order of day and month depends on the language of the reader.
    const plain = (text: string) => text.replace(/[,.]/g, '').split(' ').sort().join(' ');
    expect(found?.previewChips.map((c) => plain(c.label))).toEqual(labels.map(plain));
    expect(found?.confidence).toBeGreaterThan(0.9);
  });
  it('is less sure without a colon, and says nothing when it is something else', () => {
    expect(match('goal read 24 books', ctx)?.confidence).toBeLessThan(0.8);
    for (const raw of [
      'goal setting workshop tomorrow 10:00',
      'goal posts for the garden',
      'goal',
      'goal: ',
      'read 24 books by 31 Dec',
      'goalkeeper training fri 18:00',
      '24 books',
      '+200',
      '200',
      'savings +200',
      'savings 200',
      'goal savings 200',
      'well-being 5',
    ])
      expect([raw, match(raw, ctx)]).toEqual([raw, null]);
  });
});
describe('adding to a goal that is there', () => {
  it('names the goal, the amount and the day', () => {
    expect(match('goal savings +200', ctx)).toMatchObject({
      actionId: 'add-to-goal',
      previewTitle: 'Savings',
      parsedPayload: { what: 'more', id: 'sav', typed: '200', day: today },
    });
    expect(chips('goal savings +200')).toEqual(['Goal', '+200', 'Today']);
    expect(chips('goal savings +€50 birthday')).toEqual(['Goal', '+50 EUR', 'Today', 'birthday']);
    expect(match('goal: read 24 books +1 yesterday', ctx)?.parsedPayload).toMatchObject({
      id: 'read',
      typed: '1',
      day: '2026-06-20',
    });
    expect(match('goal kyoto −20', ctx)?.parsedPayload).toMatchObject({ id: 'sav2', typed: '-20' });
  });
  it('asks nobody to guess which goal, or takes a wallet for one', () => {
    for (const raw of ['goal run +5', 'goal bank +200', 'goal painting +1', 'goal +200'])
      expect([raw, match(raw, ctx)]).toEqual([raw, null]);
  });
});

describe('what is stored', () => {
  let repo: LocalDocuments;
  let server: MemoryDocuments;
  const open = () =>
    new LocalDocuments('me', Promise.resolve(server), { status() {}, refused: vi.fn() });
  const manifest = goals({ id: 'goals', routes: [], dashboardWidgets: [] } as never);
  const path = 'users/me/modules/goals/items';
  const space = (more: Partial<SpaceContext> = {}): SpaceContext => ({
    repo,
    spaceType: 'personal',
    spaceId: 'me',
    viewerUid: 'me',
    effectiveScope: 'full_edit',
    readOnly: false,
    timezone: 'Europe/Berlin',
    currency: 'EUR',
    manifest,
    ...more,
  });
  const goal = (more: Partial<Goal>): Goal => ({
    title: 'Savings',
    body: '',
    tags: [],
    links: [],
    activity: {},
    start: day('2026-01-01'),
    due: null,
    target: 0,
    aim: 500000,
    money: 'EUR',
    unit: '',
    currency: '',
    metric: null,
    progress: { value: 25000, asOf: '2026-06-01T08:00:00Z', base: 25000 },
    milestones: [],
    state: 'Active',
    ...more,
  });
  const put = (more: Partial<Goal>, root = 'users/me', author = 'me') =>
    server.write([
      {
        path: `${root}/modules/goals/items/sav`,
        data: { ...makeItem<Goal>(author, goal(more), root !== 'users/me'), id: 'sav' },
      },
    ]);
  const stored = async (root = 'users/me') =>
    (await repo.read<Item<Goal>>(`${root}/modules/goals/items/sav`))?.payload;
  const log = async (root = 'users/me') => {
    const [year] = await repo.page<{ id: string } & Item<unknown>>(`${root}/modules/goals/logs`);
    return Object.entries(marksOf((year ?? {}) as never) as Record<string, Mark<Step>>);
  };
  const run = async (raw: string, more: Partial<SpaceContext> = {}) =>
    commit(space(more), match(raw, ctx)?.parsedPayload ?? {});
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-06-21T08:00:00Z'));
    localStorage.clear();
    server = new MemoryDocuments();
    repo = open();
  });
  afterEach(() => {
    repo.close(false);
    vi.useRealTimers();
  });

  it('keeps a new goal that an older version reads right, or not at all', async () => {
    const result = await run('goal: read 24 books by 31 Dec');
    expect(result).toMatchObject({ ok: true });
    const [books] = await repo.page<Item<Goal>>(path);
    expect(books?.payload).toMatchObject({
      target: 24,
      unit: 'books',
      start: today,
      due: '2026-12-31',
      horizon: 'Year',
      review: 'Monthly',
      nextReview: '2026-07-21',
      soon: '2026-07-21',
      progress: { value: 0, base: 0 },
    });
    expect(books?.payload).not.toHaveProperty('aim');
    await run('goal: weight from 80 to 72.5 kg');
    const weight = (await repo.page<Item<Goal>>(path)).find((g) => g.payload.unit === 'kg');
    // An earlier version would take 80 of 72 for reached. It sees a goal without a number instead.
    expect(weight?.payload).toMatchObject({
      target: 0,
      aim: 725,
      from: 800,
      scale: 1,
      direction: 'down',
    });
    expect(manifest.payloadSchema?.safeParse(weight?.payload).success).toBe(true);
  });
  it('sets no review where reviews are switched off', async () => {
    await run('goal: read 24 books', { settings: { features: { reviews: false } } });
    expect((await repo.page<Item<Goal>>(path))[0]?.payload).not.toHaveProperty('nextReview');
  });
  it('adds to the log and to the goal in one step, and takes both back', async () => {
    await put({});
    const result = await run('goal savings +200 bonus');
    expect(result).toMatchObject({ ok: true, label: 'Savings · +€200.00 · €450.00 of €5,000.00' });
    expect((await stored())?.progress).toMatchObject({ value: 45000, base: 25000 });
    expect((await stored())?.activity).toEqual({ '2026-06-21': 1 });
    const [[key, mark] = []] = await log();
    expect(key).toMatch(/^sav_2026-06-21_me_[0-9a-f]{8}$/);
    expect(mark).toMatchObject({ kind: 'add', add: 20000, note: 'bonus', by: 'me' });
    if (result.ok) result.undo?.();
    expect((await stored())?.progress.value).toBe(25000);
    expect((await log())[0]?.[1]).toEqual({ by: 'me', gone: true });
  });
  it('takes a number with decimals into a goal that had none', async () => {
    await put({
      title: 'Savings',
      money: undefined,
      aim: undefined,
      target: 24,
      unit: 'books',
      progress: { value: 3, asOf: 'x', base: 3 },
    });
    expect(await run('goal savings +0.5')).toMatchObject({
      label: 'Savings · +0.5 books · 3.5 of 24 books',
    });
    expect(await stored()).toMatchObject({
      target: 0,
      aim: 240,
      scale: 1,
      progress: { value: 35, base: 30 },
    });
  });
  it('says why it cannot, and then changes nothing', async () => {
    const refuse = async (more: Partial<Goal>, raw = 'goal savings +200') => {
      repo.close(false);
      localStorage.clear();
      server = new MemoryDocuments();
      repo = open();
      await put(more);
      const result = await run(raw);
      expect(await log()).toEqual([]);
      return result.ok ? result : result.why;
    };
    expect(await refuse({ metric: { plugin: 'money', id: 'w', label: 'Savings balance' } })).toBe(
      '“Savings” follows savings balance and moves by itself.',
    );
    expect(await refuse({ aim: undefined })).toBe('“Savings” counts by its milestones.');
    expect(await refuse({ state: 'Reached' })).toBe('“Savings” is reached already.');
    expect(await refuse({}, 'goal savings +$200')).toBe('“Savings” counts in EUR.');
    expect(await run('goal kyoto +5')).toMatchObject({ ok: false });
  });
  it('lets a member of a circle add their part to a goal of someone else', async () => {
    const root = 'circles/c1';
    await put({}, root, 'you');
    const circle = {
      spaceType: 'circle' as const,
      spaceId: 'c1',
      effectiveScope: 'contribute' as const,
    };
    const result = await run('goal savings +200', circle);
    expect(result).toMatchObject({ ok: true });
    // The goal itself belongs to its author. The total rests on the log, so nothing is missing.
    expect((await stored(root))?.progress.value).toBe(25000);
    expect((await log(root))[0]?.[1]).toMatchObject({ add: 20000, by: 'me' });
    const viewer = { ...circle, effectiveScope: 'view_only' as const, readOnly: true };
    expect(await run('goal savings +200', viewer)).toMatchObject({ ok: false });
  });
});
