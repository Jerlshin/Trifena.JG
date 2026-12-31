import { MemoryDocuments } from '@adapters/memory/documents';
import { change } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import type { Goal } from '@plugins/goals/engine';
import { Widget } from '@plugins/goals/Widget';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { device, settle } from './mount';

const today = getTodayLocalDate('Europe/Berlin');
const items = 'users/me/modules/goals/items';
let server: MemoryDocuments;
let here: Awaited<ReturnType<typeof device>> | undefined;
const goal = (id: string, inDays: number | null, more: Partial<Goal> = {}) => {
  const due: Day | null = inDays === null ? null : add(today, inDays);
  return server.write([
    change(items, {
      ...makeItem<Goal>('me', {
        title: id,
        body: '',
        tags: [],
        links: [],
        activity: {},
        start: add(today, -100),
        due,
        target: 10,
        unit: 'books',
        currency: '',
        metric: null,
        progress: { value: 4, asOf: `${add(today, -30)}T10:00:00.000Z` },
        milestones: [],
        state: 'Active',
        ...(due ? { soon: due } : {}),
        ...more,
      } as Goal),
      id,
    }),
  ]);
};
beforeEach(() => {
  server = new MemoryDocuments();
});
afterEach(async () => {
  cleanup();
  await here?.close();
  here = undefined;
});
const widget = async (size: WidgetSize, config?: Record<string, unknown>) => {
  here = await device(server, { route: '/' });
  const shown = await here.show(<Widget size={size} config={config} />);
  await settle(80);
  return shown;
};

it('shows the nearest goal, and three where there is room', async () => {
  await goal('Later', 60);
  await goal('Soon', 5);
  await goal('Open', null);
  await goal('Next', 20);
  await goal('Resting', 1, { state: 'Resting' });
  await widget('1x1');
  expect(screen.getAllByRole('progressbar')).toHaveLength(1);
  expect(screen.getByRole('progressbar', { name: /^Soon/ })).toHaveAttribute('aria-valuenow', '40');
  expect(screen.getByText('4 of 10 books · 5 days left')).toBeInTheDocument();
  cleanup();
  await here?.close();
  await widget('2x2');
  expect(
    screen.getAllByRole('progressbar').map((b) => b.getAttribute('aria-labelledby')),
  ).toHaveLength(3);
  expect(screen.queryByText(/Resting/)).toBeNull();
  expect(screen.queryByText('Open')).toBeNull();
});
it('draws one line of time where it is wide, and each goal opens', async () => {
  await goal('Soon', 5);
  await goal('Later', 60);
  await widget('4x1');
  expect(screen.getByRole('figure', { name: 'Goals over time' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /^Later: 4 of 10 books/ }));
  expect(here?.went.join()).toContain('goals');
});
it('says the day of a number that its module cannot tell now, and never makes one up', async () => {
  const metric = { plugin: 'habits', id: 'habit:gone', label: 'Evening walk' };
  await goal('Walk', 5, { metric, unit: 'walks' });
  await goal('Never', 9, { metric, progress: { value: 0, asOf: '' } });
  await widget('2x2');
  expect(await screen.findByText(/^4 of 10 walks · as of /)).toBeInTheDocument();
  expect(screen.getByText('No number yet')).toBeInTheDocument();
  expect(screen.getAllByRole('progressbar')).toHaveLength(1);
});
it('forgets the number of a week that is over', async () => {
  const progress = { value: 3, asOf: `${add(today, -8)}T10:00:00.000Z`, base: 0 };
  await goal('Run', 30, { direction: 'keep', perWeek: 3, target: 0, unit: 'runs', progress });
  await widget('1x1');
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
});
it('listens to its own name and tag, and is calm when there is nothing', async () => {
  await goal('Soon', 5);
  await widget('2x1', { label: 'Study', filter: '#thesis' });
  expect(screen.getByRole('heading', { name: 'Study' })).toBeInTheDocument();
  expect(screen.queryByRole('progressbar')).toBeNull();
});
