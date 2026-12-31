// @vitest-environment jsdom
import { useFacts } from '@core/facts/Facts';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const asked: string[] = [];
vi.mock('@core/connections/Spaces', () => {
  const session = {
    configs: ['money', 'tasks', 'travel', 'rhythm'].map((pluginId) => ({
      pluginId,
      enabled: pluginId !== 'rhythm',
    })),
    context: (id: string) => id,
    index: undefined,
    repo: { noted: 0, onNote: () => () => {} },
    registry: {
      getById: (id: string) =>
        id
          ? {
              factsProvider: {
                facts: async () => {
                  asked.push(id);
                  return [{ id, pluginId: id, label: id, formatted: '' }];
                },
              },
            }
          : undefined,
    },
  };
  return { useSpace: () => session };
});
afterEach(() => {
  cleanup();
  asked.length = 0;
});
function Answers({ except, only }: { except?: string; only?: string }) {
  const facts = useFacts({ tag: 'oslo' }, except, only);
  return <p>{facts.map((f) => f.id).join() || 'nothing'}</p>;
}

it('asks every module that is on, but not the one that asks', async () => {
  render(<Answers except="travel" />);
  await screen.findByText('money,tasks');
  expect(asked).toEqual(['money', 'tasks']);
});
it('leaves all others alone when only one answer matters', async () => {
  render(<Answers only="money" />);
  await screen.findByText('money');
  expect(asked).toEqual(['money']);
});
it('gets nothing from a module that is off', async () => {
  render(<Answers only="rhythm" />);
  await new Promise((done) => setTimeout(done, 20));
  expect(screen.getByText('nothing')).toBeTruthy();
  expect(asked).toEqual([]);
});
