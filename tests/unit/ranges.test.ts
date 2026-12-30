import { MemoryDocuments } from '@adapters/memory/documents';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import { forget } from '@core/plugins/live';
import type { DateRange, SpaceContext } from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  getWeekStartLocalDate,
  listDaysLocalDate,
} from '@shared/dates/localDate';
import { beforeAll, describe, expect, it } from 'vitest';
import { life, rates, today, uid } from '../life';

const registry = createDefaultPluginRegistry();
let context: SpaceContext;
beforeAll(() => {
  localStorage.setItem('trifena.sandbox.documents', JSON.stringify(life()));
  localStorage.setItem('trifena.fx', JSON.stringify(rates));
  context = {
    repo: new MemoryDocuments(true),
    spaceType: 'personal',
    spaceId: uid,
    viewerUid: uid,
    effectiveScope: 'full_edit',
    readOnly: false,
    timezone: 'Europe/Berlin',
    currency: 'EUR',
  };
  forget();
});
const span = (from: number, to: number): DateRange => ({
  startDate: add(today, from),
  endDate: add(today, to),
});
/** Averages and rates do not add up by nature. Everything else must. */
const averages = /mood|energy|consistency/i;
const measured = registry.getAll().filter((p) => p.analyticsProvider);

describe('every number covers exactly the days it names', () => {
  it('has something to say for all fifteen modules that record anything', () => {
    expect(measured.map((p) => p.id).sort()).toEqual([
      'body',
      'decisions',
      'goals',
      'habits',
      'hearth',
      'home',
      'journal',
      'library',
      'money',
      'notes',
      'people',
      'rhythm',
      'scripture',
      'tasks',
      'travel',
    ]);
  });
  it.each(measured.map((p) => [p.id, p] as const))(
    '%s: single days add up to the whole stretch',
    async (_, plugin) => {
      const source = plugin.analyticsProvider;
      if (!source) throw Error('Missing provider');
      // Crosses at least one month end, where whole-month documents would leak in.
      const whole = await source.getKPIs(context, span(-40, 0));
      const each = await Promise.all(
        listDaysLocalDate(add(today, -40), today).map((d) =>
          source.getKPIs(context, { startDate: d, endDate: d }),
        ),
      );
      for (const kpi of whole.filter((k) => !averages.test(k.id + k.label))) {
        const sum = each.flat().reduce((n, k) => n + (k.id === kpi.id ? k.value : 0), 0);
        expect([kpi.id, sum]).toEqual([kpi.id, kpi.value]);
      }
    },
  );
  it.each(measured.map((p) => [p.id, p] as const))(
    '%s: series stay inside the range and carry one point a day',
    async (_, plugin) => {
      const range = span(-12, -3);
      for (const s of (await plugin.analyticsProvider?.getTimeSeries(context, range)) ?? []) {
        const dates = s.points.map((p) => p.date);
        expect(dates.every((d) => d >= range.startDate && d <= range.endDate)).toBe(true);
        expect(new Set(dates).size).toBe(dates.length);
      }
    },
  );
  it('cannot keep more habits in a week than there are habits and days', async () => {
    const monday = add(getWeekStartLocalDate(today, 'monday'), -7);
    const line = await registry
      .getById('habits')
      ?.analyticsProvider?.getWeeklyDigestSummary?.(context, monday);
    const kept = Number.parseInt(line?.headline ?? '', 10);
    expect(kept).toBeGreaterThan(0);
    expect(kept).toBeLessThanOrEqual(21);
  });
  it('counts a goal only from the day it starts', async () => {
    const metrics = registry.getById('habits')?.goalMetricProvider;
    const read = (days: number) => metrics?.readMetric(context, 'habit:walk', span(1 - days, 0));
    const [week, month] = [await read(7), await read(30)];
    expect(week?.value).toBeLessThanOrEqual(7);
    expect(month?.value).toBeLessThanOrEqual(30);
    const all = await metrics?.readMetric(context, 'all', span(-6, 0));
    expect(all?.value).toBeLessThanOrEqual(21);
  });
});
