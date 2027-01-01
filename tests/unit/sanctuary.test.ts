import { blessingFor, lightNames } from '@core/canvas/blessings';
import { homeOrder } from '@core/canvas/order';
import { type Known, standingOf } from '@core/canvas/quiet';
import { defaultPluginRegistry } from '@core/plugins/catalog';
import type { Light } from '@core/theme/useTheme';
import type { BaseDocument } from '@shared/schemas/base';
import { describe, expect, it } from 'vitest';

const lights = Object.keys(lightNames) as Light[];
const row = (deletedAt: string | null = null) =>
  ({ id: 'a', deletedAt }) as unknown as BaseDocument;
const known = (more: Partial<Known> = {}): Known => ({
  loaded: {},
  records: {},
  broken: {},
  index: [],
  ...more,
});
const stand = (pluginId: string, now: Known) => {
  const manifest = defaultPluginRegistry.getById(pluginId);
  const widgetId = manifest?.dashboardWidgets[0]?.widgetId ?? '';
  if (!manifest) throw Error(pluginId);
  return standingOf({ pluginId, widgetId }, manifest, now);
};

describe('the blessing over Home', () => {
  it('is the same all day, another one tomorrow, and fits the light', () => {
    for (const light of lights) {
      const days = Array.from({ length: 40 }, (_, i) =>
        new Date(Date.UTC(2026, 11, 20 + i)).toISOString().slice(0, 10),
      );
      const lines = days.map((d) => blessingFor(d, light));
      expect(lines.every(Boolean)).toBe(true);
      expect(blessingFor('2026-12-31', light)).toBe(blessingFor('2026-12-31', light));
      lines.slice(1).forEach((line, i) => {
        expect(line).not.toBe(lines[i]);
      });
    }
    expect(blessingFor('1969-12-30', 'night')).not.toBe('');
  });
});
describe('where a widget stands', () => {
  it('waits with the seeds while its room is empty, and blooms with the first record', () => {
    expect(stand('habits', known({ loaded: { habits: true }, records: { habits: [] } }))).toBe(
      'quiet',
    );
    expect(stand('habits', known({ loaded: { habits: true }, records: { habits: [row()] } }))).toBe(
      'open',
    );
  });
  it('does not count what lies in the Trash, but never hides a record it cannot read', () => {
    const habits = [row('2026-01-01T00:00:00Z')];
    expect(stand('habits', known({ loaded: { habits: true }, records: { habits } }))).toBe('quiet');
    expect(stand('habits', known({ loaded: { habits: true }, broken: { habits: [row()] } }))).toBe(
      'open',
    );
  });
  it('keeps what is useful while it is empty', () => {
    for (const id of ['tasks', 'notes', 'journal', 'body'])
      expect(stand(id, known({ loaded: { [id]: true } }))).toBe('open');
  });
  it('says so while this device does not know, and trusts the titles it remembers', () => {
    expect(stand('goals', known({ loaded: { goals: false } }))).toBe('unknown');
    expect(
      stand('goals', known({ loaded: { goals: false }, index: [{ pluginId: 'goals' }] })),
    ).toBe('open');
    expect(stand('goals', known())).toBe('open');
  });
  it('has nothing to add up before another room has something', () => {
    expect(stand('analytics', known())).toBe('quiet');
    expect(stand('analytics', known({ records: { tasks: [row()] } }))).toBe('open');
  });
  it('opens the day with one widget at most from each module', () => {
    const sky = defaultPluginRegistry
      .getAll()
      .flatMap((m) => m.dashboardWidgets.filter((w) => w.sky).map((w) => w.widgetId));
    expect(sky).toEqual(['scripture.daily_card']);
  });
});

describe('starter Home order', () => {
  const ids = ['habits', 'tasks', 'notes', 'money', 'analytics', 'goals', 'journal', 'body'];
  const list = defaultPluginRegistry.buildStarterBentoLayouts(ids).desktop;
  it('puts daily actions first and totals last without editing the saved layout', () => {
    const next = homeOrder(list, 'daily');
    expect(next.map((p) => p.pluginId)).toEqual([
      'habits',
      'tasks',
      'journal',
      'body',
      'notes',
      'money',
      'goals',
      'analytics',
    ]);
    expect(next.map((p) => p.order)).toEqual(ids.map((_, i) => i));
    expect(list.map((p) => p.pluginId)).toEqual(ids);
  });
  it('leaves manually arranged and configured pages alone', () => {
    const moved = defaultPluginRegistry.buildStarterBentoLayouts([
      'notes',
      'tasks',
      'journal',
    ]).mobile;
    const named = list.map((p) => ({ ...p, config: { label: 'My page' } }));
    expect(homeOrder(moved, 'daily')).toBe(moved);
    expect(homeOrder(named, 'daily')).toBe(named);
  });
});
