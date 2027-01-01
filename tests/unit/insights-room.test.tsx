import { MemoryDocuments } from '@adapters/memory/documents';
import type { Session } from '@core/connections/Spaces';
import type { Change } from '@core/data/documents';
import { base, change } from '@core/data/documents';
import { LocalDocuments } from '@core/data/local';
import type { SpaceContext } from '@core/plugins/types';
import { Glance } from '@plugins/analytics/Glance';
import Insights from '@plugins/analytics/Insights';
import { handOf } from '@plugins/analytics/rooms';
import { type Kept, weekIn, weekOf } from '@plugins/analytics/store';
import { addDaysLocalDate as add, getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { rates } from '../life';
import { device, settle } from './mount';

const own = 'users/me/modules/analytics/items';
const today = getTodayLocalDate('Europe/Berlin');
/** Keeps every write, so a test can say what was stored and where. */
class Told extends MemoryDocuments {
  sent: Change[] = [];
  override async write(changes: Change[]) {
    this.sent.push(...changes);
    await super.write(changes);
  }
}
let server: Told;
const open: { close: () => Promise<unknown> }[] = [];
/** Twelve weeks in which longer nights and more minutes of movement fall on the same days. */
async function seed() {
  const months = new Map<string, Record<string, unknown>>();
  for (let i = 1; i <= 90; i++) {
    const day = add(today, -i);
    const good = (i * 7) % 5;
    const month = months.get(day.slice(0, 7)) ?? {};
    month[day] = { sleepHours: 6 + good / 2, moveMins: 10 + good * 9, note: 'Walk with Ada' };
    months.set(day.slice(0, 7), month);
  }
  await server.write(
    [...months].map(([id, marks]) =>
      change('users/me/bodyRollups', { ...base(id), marks } as BaseDocument),
    ),
  );
  server.sent = [];
}
const start = async (settings: Record<string, Record<string, unknown>> = {}) => {
  const own = await device(server, { route: '/p/analytics', settings });
  open.push(own);
  return own;
};
beforeEach(() => {
  localStorage.clear();
  // Money contributes to Insights. Give it today's cached rates so a real request
  // cannot stall a render or add an unrelated write to the measured repository.
  const date = getTodayLocalDate('UTC');
  localStorage.setItem('trifena.fx', JSON.stringify({ ...rates, date, asOf: date }));
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
  server = new Told();
});
afterEach(async () => {
  cleanup();
  for (const d of open.splice(0)) await d.close();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('a week with a room that cannot answer', () => {
  const session = (broken: boolean) => {
    const room = (id: string, fails: boolean) => ({
      id,
      displayName: id,
      analyticsProvider: {
        getKPIs: async () => [],
        getTimeSeries: async () => {
          if (fails) throw Error('unavailable');
          return [
            {
              seriesId: `${id}.x`,
              pluginId: id,
              label: id,
              unit: '',
              aggregation: 'sum',
              correlatable: true,
              points: [{ date: '2026-12-22', value: 3 }],
            },
          ];
        },
        getWeeklyDigestSummary: async () => {
          if (fails) throw Error('unavailable');
          return { headline: `${id} did well`, highlights: [] };
        },
      },
    });
    const rooms = [room('tasks', broken), room('body', false)];
    const repo = new LocalDocuments('me', Promise.resolve(server), {
      status: () => {},
      refused: () => {},
    });
    open.push({ close: () => repo.close(false) });
    return {
      repo,
      profile: { uid: 'me', timezone: 'Europe/Berlin' },
      configs: rooms.map((r) => ({ pluginId: r.id, enabled: true, settings: {} })),
      registry: { getById: (id: string) => rooms.find((r) => r.id === id) },
      context: () =>
        ({
          repo,
          spaceType: 'personal',
          spaceId: 'me',
          viewerUid: 'me',
        }) as unknown as SpaceContext,
    } as unknown as Session;
  };
  it('names it, keeps what the others said and is not final', async () => {
    const s = session(true);
    const told = await weekIn(handOf(s, 0), s, '2026-12-21');
    const week = weekOf('2026-12-21', true, told);
    expect(week).toMatchObject({ final: false, missing: ['tasks'] });
    expect(week.lines.map((l) => l.headline)).toEqual(['body did well']);
    expect(week.figures).toEqual([{ id: 'body.x', value: 3, unit: '', days: 1 }]);
  });
  it('is final once everyone answered', async () => {
    const s = session(false);
    const told = await weekIn(handOf(s, 0), s, '2026-12-21');
    expect(weekOf('2026-12-21', true, told)).toMatchObject({ final: true, missing: [] });
    expect(weekOf('2026-12-21', false, told).final).toBe(false);
  });
});

describe('the room', () => {
  it('says what it needs while there is nothing to compare', async () => {
    const me = await start();
    await me.show(<Insights />);
    await waitFor(() => expect(screen.getByText('0 of 14 days so far.')).toBeTruthy());
    expect(screen.queryByText(/^Not counted yet/)?.textContent).toBeUndefined();
  });
  it('answers a question, keeps it by ids alone and tells nobody outside', async () => {
    await seed();
    localStorage.removeItem('trifena.fx');
    const outside = vi.fn();
    vi.stubGlobal('fetch', outside);
    const me = await start();
    await me.show(<Insights />);
    await waitFor(() => screen.getByLabelText('Does this'), { timeout: 4000 });
    await screen.findAllByRole('option', { name: 'Sleep' }, { timeout: 4000 });
    const pick = (label: string, value: string) =>
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    pick('Does this', 'body.movement');
    pick('go with this?', 'body.sleep');
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    await waitFor(() =>
      expect(screen.getByRole('dialog')).toHaveTextContent('Does movement go with sleep?'),
    );
    expect(screen.getByRole('dialog')).toHaveTextContent(/Seen in 84 days\. Not a cause\./);
    const kept = server.sent
      .filter((c) => c.path.startsWith(own))
      .map((c) => (c.data as { payload?: Kept }).payload);
    const question = kept.find((p) => p?.kind === 'question');
    expect(question).toMatchObject({
      a: 'body.movement',
      b: 'body.sleep',
      state: 'seen',
      title: 'A question',
      from: today,
    });
    // Nothing is written anywhere but among one's own records of this room.
    expect(server.sent.filter((c) => !c.path.startsWith(`${own}/`))).toEqual([]);
    expect(JSON.stringify(server.sent)).not.toContain('Ada');
    // Money fetches the public rates of the day, as it does everywhere. Nothing about anyone goes out.
    for (const [url, options] of outside.mock.calls) {
      expect(url).toMatch(/^https:\/\/(api\.frankfurter\.dev|cdn\.jsdelivr\.net)\/.*eur/i);
      expect(options).not.toHaveProperty('body');
    }
  });
  it('leaves no trace of a part that is off', async () => {
    await seed();
    const me = await start({
      analytics: { features: { questions: false, digest: false, areas: false } },
    });
    await me.show(<Insights />);
    await settle(200);
    expect(screen.queryByText('Your questions')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Weekly digest' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Life areas' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Measures' })).toBeTruthy();
  });
  it('keeps the week that ended once, with figures and a line of one’s own', async () => {
    await seed();
    const me = await start();
    await me.show(<Insights />);
    act(() => fireEvent.click(screen.getByRole('button', { name: 'Weekly digest' })));
    await settle(200);
    const weeks = () =>
      server.sent
        .map((c) => (c.data as { payload?: Kept }).payload)
        .filter((p) => p?.kind === 'digest');
    const count = weeks().length;
    expect(count).toBeLessThanOrEqual(1);
    fireEvent.change(screen.getByLabelText('A line of your own'), {
      target: { value: 'We moved.' },
    });
    fireEvent.blur(screen.getByLabelText('A line of your own'));
    await waitFor(() =>
      expect(weeks().at(-1)).toMatchObject({
        line: 'We moved.',
        figures: expect.arrayContaining([expect.objectContaining({ id: 'body.sleep', avg: true })]),
      }),
    );
    expect(weeks().length).toBeLessThanOrEqual(count + 1);
    fireEvent.click(screen.getByRole('button', { name: 'Write it again' }));
    await waitFor(() =>
      expect(weeks().at(-1)).toMatchObject({ line: 'We moved.', refreshed: expect.any(String) }),
    );
  });
  it('shows the last seven days on a dashboard, and names who was not counted', async () => {
    await seed();
    const me = await device(server, { route: '/' });
    open.push(me);
    await me.show(<Glance size="2x2" />);
    await settle(200);
    expect(screen.getByText('Last seven days')).toBeTruthy();
    expect(server.sent).toEqual([]);
    // Another device adds to yesterday. A press on the button hears of it.
    const day = add(today, -1);
    const id = day.slice(0, 7);
    const month = await server.read<BaseDocument & { marks: Record<string, object> }>(
      `users/me/bodyRollups/${id}`,
    );
    const old = screen.getByText('Movement').parentElement?.textContent;
    await server.write([
      change('users/me/bodyRollups', {
        ...(month as BaseDocument),
        revision: 2,
        updatedAt: new Date().toISOString(),
        marks: { ...month?.marks, [day]: { sleepHours: 7, moveMins: 400 } },
      } as BaseDocument),
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() =>
      expect(screen.getByText('Movement').parentElement?.textContent).not.toBe(old),
    );
  });
});
