// @vitest-environment jsdom
import { MemoryDocuments } from '@adapters/memory/documents';
import { change } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { entriesOfLog, type Log } from '@core/data/logs';
import { type Entry, newWork, type Row, type Work } from '@plugins/library/engine';
import { Capture } from '@plugins/library/Form';
import Library from '@plugins/library/Library';
import { Widget } from '@plugins/library/Widget';
import { addDaysLocalDate as add, getTodayLocalDate } from '@shared/dates/localDate';
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { device, settle } from './mount';

const today = getTodayLocalDate('Europe/Berlin');
const path = 'users/me/modules/library/items';
let server: MemoryDocuments;
let close = () => {};
const work = (id: string, title: string, patch: Partial<Work> = {}): Row => ({
  ...makeItem('me', newWork(title, patch)),
  id,
});
const dune = work('dune', 'Dune', {
  creator: 'Frank Herbert',
  status: 'In Progress',
  progress: 100,
  total: 412,
  mood: 'Restful',
  quoteList: [{ id: 'q', text: 'An invented line' }],
  quotes: ['An invented line'],
  borrowed: { from: 'City library', until: add(today, 3) },
});
async function room(
  list: Row[],
  view: React.ReactNode = <Library />,
  features: Record<string, boolean> = {},
  route = '/p/library',
) {
  for (const item of list) await server.write([change(path, item)]);
  const d = await device(server, { route, settings: { library: { features } } });
  close = d.close;
  await d.show(view);
  await settle();
  return d;
}
const press = (name: string | RegExp) =>
  act(async () => void fireEvent.click(screen.getByRole('button', { name })));
beforeEach(() => {
  localStorage.clear();
  server = new MemoryDocuments();
  // A phone: nothing is wide, and a work opens as a sheet.
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(() => {
  cleanup();
  close();
});

it('shows two works in progress among sixty on a dashboard, without the whole list', async () => {
  const many = Array.from({ length: 58 }, (_, i) =>
    work(`w${String(i).padStart(2, '0')}`, `Work ${i}`, { status: i % 2 ? 'Finished' : 'Want' }),
  );
  const other = work('tide', 'Tide Tables', { status: 'In Progress', total: 90 });
  const { repo } = await room([...many, dune, other], <Widget size="2x2" />, {}, '/');
  expect(screen.getByText('Dune')).toBeInTheDocument();
  expect(screen.getByText('Tide Tables')).toBeInTheDocument();
  expect(repo.rows({ path, whole: true }).whole).toBeFalsy();
  // Two of three asked for is no whole list: links from the other works may still be missing.
  expect(repo.holds(path)).toBe(false);
});
it('moves ten pages from the dashboard', async () => {
  const { repo } = await room([dune], <Widget />, {}, '/');
  await press('10 more pages');
  await press('Save');
  expect(screen.getByText('Page 110 of 412')).toBeInTheDocument();
  const logs = await repo.page<Log<Entry>>('users/me/modules/library/logs', {}, undefined, 9, 0);
  expect(Object.values(entriesOfLog(logs))).toMatchObject([{ from: 100, to: 110 }]);
});
it('counts no year from a dashboard that holds only what is open', async () => {
  await room([dune], <Widget size="4x2" />, {}, '/');
  expect(screen.getByText(/appears once you have opened Library/)).toBeInTheDocument();
});
it('leaves no trace of a part that is switched off', async () => {
  const off = { quotes: false, moods: false, sessions: false, borrowed: false };
  await room([dune], <Library />, off);
  expect(screen.queryByRole('button', { name: 'Quotes' })).toBeNull();
  expect(screen.queryByRole('button', { name: /timer/i })).toBeNull();
  await press('Dune');
  const sheet = await screen.findByRole('dialog');
  for (const word of [/An invented line/, /Restful/, /Reading days/, /Borrowed from/, /Goes back/])
    expect(within(sheet).queryByText(word)).toBeNull();
  expect(within(sheet).getByText('412 pages')).toBeInTheDocument();
});
it('asks for no mood and no loan in the form when those are off', async () => {
  await room([], <Capture onComplete={() => {}} />, { moods: false, borrowed: false });
  expect(screen.queryByLabelText('Mood')).toBeNull();
  expect(screen.queryByLabelText('Borrowed from')).toBeNull();
  expect(screen.getByLabelText('Recommended by')).toBeInTheDocument();
});
it('keeps what a switched off part holds when a form is saved', async () => {
  const { repo } = await room([dune], <Library />, { moods: false, borrowed: false });
  const desk = within(screen.getByRole('region', { name: 'In progress' }));
  await act(async () => void fireEvent.click(desk.getByRole('button', { name: 'Dune' })));
  await press('Edit');
  const sheet = screen.getByRole('dialog');
  fireEvent.change(within(sheet).getByLabelText('Title'), { target: { value: 'Dune, again' } });
  await press('Save changes');
  const kept = await repo.read<Row>(`${path}/dune`);
  expect(kept?.payload).toEqual({ ...dune.payload, title: 'Dune, again', soon: add(today, 3) });
});
it('begins with one title', async () => {
  const { repo } = await room([]);
  expect(screen.getByRole('heading', { name: 'What is on your bedside table?' })).toBeVisible();
  fireEvent.change(screen.getByLabelText('A title you are reading'), {
    target: { value: 'Tide Tables' },
  });
  await press('Add');
  expect(await repo.all<Row>(path)).toMatchObject([
    { payload: { title: 'Tide Tables', status: 'In Progress', startedOn: today, total: 0 } },
  ]);
  expect(screen.getByText('Page 0')).toBeInTheDocument();
});
it('puts a work on the shelf it was added to, and an old one in its own year', async () => {
  const { repo } = await room([dune]);
  await press('Finished');
  await press('Add to this shelf');
  const sheet = screen.getByRole('dialog');
  fireEvent.change(within(sheet).getByLabelText('Title'), { target: { value: 'Tide Tables' } });
  fireEvent.change(within(sheet).getByRole('combobox', { name: 'Finished' }), {
    target: { value: 'year' },
  });
  fireEvent.change(within(sheet).getByLabelText('Year finished'), { target: { value: '2019' } });
  await act(
    async () =>
      void fireEvent.click(
        within(sheet).getAllByRole('button', { name: 'Add work' }).at(-1) as HTMLElement,
      ),
  );
  const added = (await repo.all<Row>(path)).find((r) => r.payload.title === 'Tide Tables');
  expect(added?.payload).toMatchObject({ status: 'Finished', finishedYear: 2019, activity: {} });
  expect(added?.payload.finishedOn).toBeUndefined();
});
