/** @vitest-environment jsdom */
import { MemoryDocuments } from '@adapters/memory/documents';
import { useSpace } from '@core/connections/Spaces';
import { base } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { newWork } from '@plugins/library/engine';
import { cleanup, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { device, stored } from './mount';

afterEach(cleanup);
function Titles() {
  return (
    <ul>
      {useSpace().index.map((i) => (
        <li key={i.id}>{`${i.title}: ${i.subtitle}`}</li>
      ))}
    </ul>
  );
}
it('finds a work by who wrote it, and leaves the text of other records as it is', async () => {
  const server = new MemoryDocuments();
  const work = { ...makeItem('me', newWork('Dune', { creator: 'Frank Herbert' })), id: 'dune' };
  const noted = newWork('Tide', { creator: 'A. Shore', body: 'For the summer' });
  await server.write([
    stored('users/me/modules/library/items/dune', work),
    stored('users/me/modules/library/items/tide', { ...makeItem('me', noted), id: 'tide' }),
    stored('users/me/modules/library/items/none', {
      ...base('none'),
      ...makeItem('me', newWork('Untold', { body: 'Only words' })),
      id: 'none',
    }),
  ]);
  const { show, close } = await device(server, { route: '/p/library' });
  await show(<Titles />);
  expect(screen.getByText(/^Dune: Frank Herbert$/)).toBeInTheDocument();
  expect(screen.getByText(/^Tide: A\. Shore\s+For the summer$/)).toBeInTheDocument();
  expect(screen.getByText(/^Untold: Only words$/)).toBeInTheDocument();
  close();
});
