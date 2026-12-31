import type { Session } from '@core/connections/Spaces';
import type { TimelineEvent, TrifenaPluginManifest } from '@core/plugins/types';
import { gatherDays } from '@core/river/gather';
import { expect, it, vi } from 'vitest';

const range = { startDate: '2026-12-01', endDate: '2026-12-31' };
function room(id: string, more: Partial<TrifenaPluginManifest> = {}) {
  const projectTimeline = vi.fn(async () => [
    { id, title: id, date: '2026-12-02', kind: 'log' } as unknown as TimelineEvent,
  ]);
  const manifest = { id, displayName: id, timelineProvider: { projectTimeline }, ...more };
  return { manifest: manifest as unknown as TrifenaPluginManifest, projectTimeline };
}
it('a page of plans never asks a room that only logs, and The River asks them all', async () => {
  const rooms = [room('travel'), room('journal', { onlyLogs: true })];
  const session = {
    configs: rooms.map((r) => ({ pluginId: r.manifest.id, enabled: true })),
    registry: { getById: (id: string) => rooms.find((r) => r.manifest.id === id)?.manifest },
    context: () => ({}),
    space: { root: 'users/me' },
  } as unknown as Session;
  const titles = async (plans?: boolean) =>
    (await gatherDays(session, range, plans)).events.map((e) => e.title);
  expect(await titles(true)).toEqual(['travel']);
  expect(rooms[1]?.projectTimeline).not.toHaveBeenCalled();
  // A room that holds both hears which of them is wanted.
  expect(rooms[0]?.projectTimeline).toHaveBeenLastCalledWith({}, range, true);
  expect(await titles()).toEqual(['journal', 'travel']);
  expect(rooms[0]?.projectTimeline).toHaveBeenLastCalledWith({}, range, false);
});
