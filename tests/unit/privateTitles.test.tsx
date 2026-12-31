import { MemoryDocuments } from '@adapters/memory/documents';
import { useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { localIndex } from '@core/index/localIndex';
import { expect, it } from 'vitest';
import { device, settle } from './mount';

const record = (id: string, title: string, body: string) => ({
  ...base(id),
  author: 'me',
  shared: false,
  cap: 'full_edit',
  payload: {
    kind: 'day',
    title,
    body,
    month: '2026-05',
    day: '2026-05-03',
    tags: [],
    links: [],
    activity: {},
    mood: 4,
    energy: 3,
    line: 'A secret line',
    gratitude: [],
    folder: '',
    pinned: false,
  },
});
it('a whole list of the Journal on this device never becomes titles, links or search results', async () => {
  const server = new MemoryDocuments();
  await server.write([
    change('users/me/modules/journal/items', record('2026-05-03', 'Journal', 'A secret page')),
    change('users/me/modules/notes/items', record('n', 'Garden', 'Tomatoes')),
  ]);
  const here = await device(server, { route: '/p/tasks' });
  let seen = '';
  function Titles() {
    const { index, records } = useSpace();
    seen = JSON.stringify([index, records]);
    return null;
  }
  // What the search inside the Journal does, and what a visit to Notes does.
  await here.repo.all('users/me/modules/journal/items');
  await here.repo.all('users/me/modules/notes/items');
  await here.show(<Titles />);
  await settle(300);
  expect(seen).toContain('Tomatoes');
  expect(seen).not.toContain('secret');
  expect(JSON.stringify(localIndex.listSpace('users/me'))).not.toContain('secret');
  await here.close();
});
