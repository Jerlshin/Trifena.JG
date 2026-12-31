import { MemoryDocuments } from '@adapters/memory/documents';
import { CommandPalette } from '@core/command/CommandPalette';
import { type Session, useSpace } from '@core/connections/Spaces';
import { base, change } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { useShellStore } from '@core/state/shellStore';
import { UserPreferencesSchema } from '@shared/schemas/base';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { device, settle } from './mount';

let seen: Session | undefined;
function Look() {
  seen = useSpace();
  return null;
}
const open: { close: () => Promise<unknown> }[] = [];
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = () => {};
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }));
});
afterEach(async () => {
  act(() => useShellStore.getState().setQuickCaptureOpen(false));
  cleanup();
  for (const d of open.splice(0)) await d.close();
  vi.unstubAllGlobals();
});
it('gives a module that only looks at others its own records in one’s own space', async () => {
  const server = new MemoryDocuments();
  const week = {
    kind: 'digest',
    title: 'Week',
    day: '2026-12-21',
    asOf: '',
    final: true,
    numbers: [],
    lines: [],
  };
  await server.write([
    change('users/me/modules/analytics/items', {
      ...makeItem('me', week),
      id: 'digest_2026-12-21',
    }),
  ]);
  const me = await device(server, { route: '/p/analytics' });
  open.push(me);
  await me.show(<Look />);
  expect(seen?.records.analytics?.map((r) => r.id)).toEqual(['digest_2026-12-21']);
  // They link to nothing, so a search for links does not wait for them.
  expect(seen?.unseen).not.toContain('analytics');
});
it('opens what a line only looks up, and does not say that something was saved', async () => {
  const me = await device(new MemoryDocuments(), { route: '/' });
  open.push(me);
  function Line() {
    const { configs } = useSpace();
    return (
      <CommandPalette
        parked=""
        park={() => {}}
        moduleConfigs={configs}
        preferences={UserPreferencesSchema.parse({ ...base('me'), uid: 'me' })}
        onNavigate={() => {}}
        onToggleTheme={() => {}}
      />
    );
  }
  await me.show(<Line />);
  act(() => useShellStore.getState().setQuickCaptureOpen(true));
  await settle(300);
  fireEvent.change(screen.getByLabelText('Universal quick capture'), {
    target: { value: 'insights sleep and mood' },
  });
  // The words of a module arrive on demand, which takes longer on a busy computer.
  expect(
    await screen.findByRole('button', { name: /Compare sleep with mood/ }, { timeout: 4000 }),
  ).toBeTruthy();
  const before = useShellStore.getState().toasts.length;
  fireEvent.submit(
    screen.getByLabelText('Universal quick capture').closest('form') as HTMLFormElement,
  );
  await settle(60);
  expect(me.went).toEqual(['/p/analytics']);
  expect(useShellStore.getState().toasts).toHaveLength(before);
});
