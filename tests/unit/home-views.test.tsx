import { MemoryDocuments } from '@adapters/memory/documents';
import { type Session, Sessions } from '@core/connections/Spaces';
import { change } from '@core/data/documents';
import { type Item, makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import type { Log } from '@core/data/logs';
import { useRows } from '@core/data/useRows';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { Fact, HandoffDraft } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { AssetView } from '@plugins/home/Assets';
import type { HomeEntry, Work } from '@plugins/home/engine';
import { PlanSheet } from '@plugins/home/House';
import { type Model, useHome, useWork, type WorkLog } from '@plugins/home/model';
import { Widget } from '@plugins/home/Widget';
import { addDaysLocalDate as add, getTodayLocalDate } from '@shared/dates/localDate';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const zone = 'Europe/Berlin';
const today = getTodayLocalDate(zone);
const ago = (n: number) => add(today, -n);
type Row = Item<HomeEntry>;
let store: MemoryDocuments;
let repo: LocalDocuments;
let held: Record<string, Partial<Fact>[]>;
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  localStorage.clear();
  store = new MemoryDocuments();
  repo = new LocalDocuments('me', Promise.resolve(store), { status() {}, refused: vi.fn() });
  held = {};
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useShellStore.getState().setQuickCaptureOpen(false);
});

/** Neighbours as their own chapters describe them. */
const neighbour = (id: string, accepts: (keyof HandoffDraft)[]) => ({
  id,
  accepts,
  quickCaptureAction: {},
  factsProvider: {
    facts: async (_: unknown, { about }: { about: { uri?: string } }) =>
      held[about.uri ?? ''] ?? [],
  },
});
const others = [
  neighbour('money', ['title', 'day', 'minorUnits', 'currency', 'tags', 'links']),
  neighbour('tasks', ['title', 'body', 'day', 'links']),
];
interface Where {
  circle?: string;
  people?: { uid: string; label: string; role: string }[];
  scope?: 'full_edit' | 'contribute';
  neighbours?: typeof others;
  /** False on a dashboard that asked for the first few records only. */
  whole?: boolean;
}
function Space({
  circle,
  people = [],
  scope = 'full_edit',
  neighbours = others,
  whole = true,
  children,
}: Where & { children: ReactNode }) {
  const root = circle ? `circles/${circle}` : 'users/me';
  const { rows } = useRows<Row>(repo, `${root}/modules/home/items`, {}, 100);
  const session = {
    repo,
    registry: {
      getById: (id: string) =>
        neighbours.find((n) => n.id === id) ?? defaultPluginRegistry.getById(id),
    },
    configs: neighbours.map(({ id }) => ({ pluginId: id, enabled: true, settings: {} })),
    records: { home: rows ?? [] },
    index: [],
    unseen: [],
    ready: true,
    loaded: { home: true },
    whole: { home: whole },
    profile: { uid: 'me', timezone: zone, displayCurrency: 'EUR' },
    people: people.map((p) => ({ ...p, active: true })),
    space: { root, circle, title: 'House', role: circle ? 'editor' : 'owner', scopes: {} },
    mine: !circle,
    weekStart: 'monday',
    updateModuleSettings: async () => {},
    context: (plugin: string) => ({
      repo,
      spaceType: circle ? 'circle' : 'personal',
      spaceId: circle ?? 'me',
      viewerUid: 'me',
      effectiveScope: scope,
      readOnly: false,
      timezone: zone,
      currency: 'EUR',
      manifest: defaultPluginRegistry.getById(plugin),
      records: { home: rows ?? [] },
    }),
  } as unknown as Session;
  return <Sessions.Provider value={session}>{children}</Sessions.Provider>;
}
let model: Model;
let work: WorkLog;
function Room({ draw }: { draw?: (model: Model, work: WorkLog) => ReactNode }) {
  model = useHome();
  work = useWork(model);
  return draw?.(model, work);
}
const seed = async (at: string, ...rows: Row[]) => {
  for (const row of rows) await store.write([change(`${at}/modules/home/items`, row)]);
};
const row = (id: string, payload: Partial<HomeEntry>, author = 'me'): Row => ({
  ...makeItem<HomeEntry>(author, {
    kind: 'chore',
    title: 'Descale the kettle',
    room: 'Kitchen',
    body: '',
    tags: [],
    links: [],
    activity: {},
    ...payload,
  }),
  id,
});
const kettle = row('kettle', {
  cadenceDays: 60,
  lastDone: ago(72),
  activity: { [ago(72)]: 1 },
});
const uri = (id: string, at = 'users/me') => `trifena://${at}/home/items/${id}`;
const boiler = row('boiler', {
  kind: 'asset',
  title: 'Boiler',
  room: 'Cellar',
  minor: 320_000,
  currency: 'EUR',
  purchaseDate: ago(900),
});
const service = row('service', {
  title: 'Have the boiler serviced',
  room: 'Cellar',
  cadenceDays: 365,
  lastDone: ago(20),
  activity: { [ago(20)]: 1 },
  asset: { targetPlugin: 'home', targetId: 'boiler', label: 'Boiler', uri: uri('boiler') },
});
const live = (id: string) => model.items.find((r) => r.id === id) as Row;
const marksOf = async (at = 'users/me') =>
  (await store.page<Log<Work>>(`${at}/modules/home/logs`, {}, undefined, 50)).flatMap((l) =>
    Object.values(l.marks),
  );
/** The rows arrive a moment after the page. */
const ready = () => act(() => vi.waitFor(() => expect(model.items.length).toBeGreaterThan(0)));
/** How many marks each commit touched. The rules of a circle take one, named in `last`. */
const watched = () => {
  const post = vi.spyOn(repo, 'post');
  return () =>
    post.mock.calls
      .map(([changes]) => changes.filter((c) => c.path.includes('/logs/')).length)
      .filter(Boolean);
};

describe('the history', () => {
  it('moves one time to another day, and one call brings it back', async () => {
    await seed('users/me', kettle);
    render(
      <Space>
        <Room />
      </Space>,
    );
    await ready();
    act(() => void work.done(live('kettle'), { day: today, mins: 10 }));
    expect(live('kettle').payload).toMatchObject({ lastDone: today });
    const [first] = work.of('kettle');
    if (!first) throw Error('Nothing in the history');
    act(() => void work.correct(first, { day: ago(3), mins: 25 }));
    expect(live('kettle').payload).toMatchObject({
      lastDone: ago(3),
      activity: { [ago(72)]: 1, [ago(3)]: 1 },
    });
    expect(work.of('kettle').map((x) => [x.day, x.work.mins])).toEqual([
      [ago(3), 25],
      [ago(72), undefined],
    ]);
    const { toasts } = useShellStore.getState();
    act(() => toasts.at(-1)?.onUndo?.());
    expect(live('kettle').payload).toMatchObject({ lastDone: today });
    expect(work.of('kettle').map((x) => [x.day, x.work.mins])).toEqual([
      [today, 10],
      [ago(72), undefined],
    ]);
  });
  it('takes a slip out of a chore that comes back in five years', async () => {
    await seed(
      'users/me',
      row('alarms', {
        every: { n: 5, unit: 'year' },
        cadenceDays: 1825,
        lastDone: ago(1600),
        activity: { [ago(1600)]: 1 },
      }),
    );
    render(
      <Space>
        <Room />
      </Space>,
    );
    await ready();
    act(() => void work.done(live('alarms')));
    const [slip] = work.of('alarms');
    if (!slip) throw Error('Nothing in the history');
    act(() => void work.remove(slip));
    expect(live('alarms').payload).toMatchObject({
      lastDone: ago(1600),
      activity: { [ago(1600)]: 1 },
    });
    expect(live('alarms').payload.notYet).toBeUndefined();
    await waitFor(async () => expect(await marksOf()).toEqual([{ by: 'me', gone: true }]));
  });
  it('touches one mark a commit in a circle, and leaves what others wrote alone', async () => {
    await seed(
      'circles/h',
      row('kettle', { ...kettle.payload, turns: ['me', 'left', 'bea'], turn: 'me' }, 'bea'),
    );
    const touched = watched();
    const people = [
      { uid: 'me', label: 'Me', role: 'editor' },
      { uid: 'bea', label: 'Bea', role: 'owner' },
    ];
    render(
      <Space circle="h" people={people} scope="contribute">
        <Room />
      </Space>,
    );
    await ready();
    expect(model.may(live('kettle'))).toBe('help');
    act(() => void work.done(live('kettle')));
    // The turn passes over the person who left.
    expect(live('kettle').payload).toMatchObject({ turn: 'bea', lastBy: 'me' });
    const [mine] = work.of('kettle');
    if (!mine) throw Error('Nothing in the history');
    act(() => void work.correct(mine, { day: ago(1), cost: { minor: 900, currency: 'EUR' } }));
    // A helper may not write a cost on the chore itself. It stands in the history.
    expect(live('kettle').payload.cost).toBeUndefined();
    expect(work.of('kettle')[0]?.work).toMatchObject({ minor: 900, by: 'me' });
    // Done, then the new day, then the old day cleared.
    expect(touched()).toEqual([1, 1, 1]);
  });
});

describe('costs and neighbours', () => {
  const page = (m: Model, w: WorkLog) => {
    const item = m.assets.find((a) => a.id === 'boiler');
    return (
      item && (
        <AssetView model={m} work={w} item={item} open={() => {}} add={() => {}} print={() => {}}>
          {null}
        </AssetView>
      )
    );
  };
  const paid = async () => {
    await seed('users/me', boiler, service);
    const view = render(
      <Space>
        <Room draw={page} />
      </Space>,
    );
    await ready();
    act(
      () =>
        void work.done(live('service'), {
          day: ago(1),
          cost: { minor: 14_000, currency: 'EUR' },
          line: 'Kern',
        }),
    );
    return view;
  };
  it('hands a cost to Money with its day, its tag and the way back', async () => {
    await paid();
    fireEvent.click(await screen.findByRole('button', { name: 'Add to Money: Kern' }));
    const { quickCaptureTarget, captureDraft } = useShellStore.getState();
    expect(quickCaptureTarget).toBe('money');
    expect(captureDraft).toMatchObject({
      title: 'Kern',
      day: ago(1),
      minorUnits: 14_000,
      currency: 'EUR',
      tags: ['boiler'],
      from: { targetPlugin: 'home', targetId: 'service', uri: uri('service') },
    });
  });
  it('counts what Money holds once, and Money is right about the amount', async () => {
    // Someone corrected the amount in Money, and the entry names the chore and the asset.
    const entry = {
      id: 'ledger-1',
      label: 'Kern',
      minorUnits: 15_000,
      currency: 'EUR',
      day: ago(1),
    };
    held = { [uri('service')]: [entry], [uri('boiler')]: [entry] };
    await paid();
    const worth = await screen.findByRole('region', { name: 'What it cost so far' });
    // 3,200 to buy and 150 since then. Not 140 and not both.
    await waitFor(() => expect(worth.textContent).toContain('€3,350.00'));
    expect(worth.textContent).toContain('5% of its price');
    const life = screen.getByRole('region', { name: 'Its life so far' });
    expect(within(life).getAllByText('€150.00')).toHaveLength(1);
    expect(within(life).getByText('in Money')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Add to Money/ })).toBeNull();
  });
  it('plans several jobs as one task, with a link to each', async () => {
    await seed('users/me', kettle, service);
    const close = vi.fn();
    render(
      <Space>
        <Room draw={(m) => <PlanSheet model={m} close={close} />} />
      </Space>,
    );
    await ready();
    fireEvent.click(screen.getByRole('checkbox', { name: /Descale the kettle/ }));
    fireEvent.click(screen.getByRole('checkbox', { name: /Have the boiler serviced/ }));
    expect(screen.queryByRole('button', { name: 'Add to Time' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add to Tasks' }));
    expect(close).toHaveBeenCalled();
    const { captureDraft: draft } = useShellStore.getState();
    expect(draft).toMatchObject({
      title: 'Around the house',
      body: '- Descale the kettle (Kitchen)\n- Have the boiler serviced (Cellar)',
    });
    expect(draft?.links?.map((l) => l.targetId)).toEqual(['kettle', 'service']);
  });
  it('offers nothing to a neighbour that is off', async () => {
    await seed('users/me', boiler, service);
    render(
      <Space neighbours={[]}>
        <Room draw={page} />
      </Space>,
    );
    await ready();
    act(
      () => void work.done(live('service'), { day: today, cost: { minor: 100, currency: 'EUR' } }),
    );
    expect(screen.queryByRole('button', { name: /Add to Money/ })).toBeNull();
  });
});

describe('the widget', () => {
  const waiting = (id: string, room: string, since: number) =>
    row(id, {
      title: `Job ${id}`,
      room,
      cadenceDays: 10,
      lastDone: ago(since),
      activity: { [ago(since)]: 1 },
      soon: ago(since - 10),
    });
  const show = async (size: '1x1' | '2x1' | '2x2' | '4x1', whole: boolean, ...rows: Row[]) => {
    await seed('users/me', ...rows);
    const { container } = render(
      <Space whole={whole}>
        <Room />
        <Widget size={size} />
      </Space>,
    );
    await ready();
    return {
      title: screen.getByRole('heading').textContent,
      chores: container.querySelectorAll('.chore').length,
      text: container.textContent ?? '',
    };
  };
  const six = ['Attic', 'Kitchen', 'Cellar', 'Hall', 'Shed', 'Kitchen'].map((room, i) =>
    waiting(`j${i}`, room, 20 + i),
  );
  it('counts rooms, and says so when there may be more', async () => {
    expect(await show('1x1', false, ...six)).toMatchObject({
      title: '5 or more rooms ready for care',
      chores: 0,
    });
  });
  it('counts exactly once every record is here', async () => {
    expect(await show('2x2', true, ...six)).toMatchObject({
      title: '5 rooms ready for care',
      chores: 3,
    });
  });
  it('names the rooms on a wide one, the longest waiting first', async () => {
    const { text } = await show('4x1', true, waiting('a', 'Attic', 11), waiting('b', 'Cellar', 40));
    expect(text).toContain('2 rooms ready for care');
    expect(text.indexOf('Cellar')).toBeLessThan(text.indexOf('Attic'));
  });
  it.each([
    [false, 'Nothing is due yet'],
    [true, 'Everything is cared for'],
  ])('with every record here being %s it says: %s', async (whole, title) => {
    const fresh = Array.from({ length: 6 }, (_, i) => waiting(`f${i}`, 'Hall', i));
    expect((await show('2x1', whole, ...fresh)).title).toBe(title);
  });
});
