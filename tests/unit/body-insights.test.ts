import { MemoryDocuments } from '@adapters/memory/documents';
import type { Session } from '@core/connections/Spaces';
import { change } from '@core/data/documents';
import { makeItem } from '@core/data/item';
import { LocalDocuments } from '@core/data/local';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import type { SpaceContext } from '@core/plugins/types';
import { gatherDays } from '@core/river/gather';
import { type BodyMonth, type Care, type Mark, read } from '@plugins/body/engine';
import {
  exportDays,
  guess,
  type Line,
  linePatch,
  linesOf,
  openTable,
  orderOf,
  writeLines,
} from '@plugins/body/file';
import * as all from '@plugins/body/insights';
import { dayChange } from '@plugins/body/marks';
import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const insights = all as { [K in keyof typeof all]: NonNullable<(typeof all)[K]> };
let repo: MemoryDocuments;
const ctx = (patch: Partial<SpaceContext> = {}): SpaceContext => ({
  repo,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  timezone: 'Europe/Berlin',
  ...patch,
});
const today: Day = '2026-12-18';
const keepDays = (days: Record<string, Mark>) =>
  repo.write(Object.entries(days).map(([day, mark]) => dayChange('me', day as Day, mark)));
const care = (id: string, more: Partial<Care>) =>
  repo.write([
    change('users/me/modules/body/items', {
      ...makeItem('me', {
        kind: 'care',
        title: 'Vitamin D',
        category: '',
        targetMins: 0,
        body: 'secret words',
        tags: [],
        links: [],
        activity: {},
        ...more,
      }),
      id,
    }),
  ]);
const december = { startDate: '2026-12-01', endDate: '2026-12-31' } as const;
const off = (...keys: string[]) => ({
  settings: { features: Object.fromEntries(keys.map((k) => [k, false])) },
});
const measuring = { settings: { features: { measures: true }, measures: ['weight'] } };

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-18T09:30:00.000Z'));
  repo = new MemoryDocuments();
  await keepDays({
    '2026-12-01': { sleepHours: 7, moves: [{ id: 'a', kind: 'Run', mins: 28 }], moveMins: 28 },
    '2026-12-02': { sleepHours: 8, ml: 1500, water: 6, recovery: 'Strong' },
    '2026-12-03': { ml: 500, water: 2, recovery: 'Rest & Recover', m: { kg100: 7140 } },
    // Written by an earlier version: one glass, and nothing else was said.
    '2026-12-04': {
      sleepHours: 0,
      moveMins: 0,
      moveType: 'Rest',
      water: 1,
      recovery: 'Steady',
      factors: [],
      note: '',
    },
  });
});
afterEach(() => void vi.useRealTimers());

describe('what Insights may compare', () => {
  it('gives only what was noted', async () => {
    const rows = await insights.series(ctx(), december);
    const points = Object.fromEntries(rows.map((s) => [s.seriesId, s.points.map((p) => p.value)]));
    expect(points).toEqual({
      'body.sleep': [7, 8],
      'body.movement': [28],
      'body.water': [1500, 500, 250],
      // The "Steady" of an earlier version was never chosen.
      'body.recovery': [4, 1],
    });
    const kpis = await insights.kpis(ctx(), december, rows);
    expect(kpis.map((k) => k.formattedValue)).toEqual([
      '7.5 h a night',
      '28 min',
      '750 ml a day',
      'mostly steady',
    ]);
    expect((await insights.digest(ctx(), december, rows)).headline).toBe('Sleep: 7.5 h a night');
  });
  it('compares a factor once there are five days on each side', async () => {
    const days = (n: number): Record<string, Mark> =>
      Object.fromEntries(
        Array.from({ length: 11 }, (_, i) => [
          `2026-12-${String(i + 5).padStart(2, '0')}`,
          { sleepHours: 7, ...(i < n ? { factors: ['late-caffeine'] } : {}) },
        ]),
      );
    const factor = async (more = {}) =>
      (await insights.series(ctx(more), december)).find((s) => /factor/.test(s.seriesId));
    await keepDays(days(4));
    expect(await factor()).toBeUndefined();
    await keepDays(days(5));
    expect(await factor()).toMatchObject({ seriesId: 'body.factor.late-caffeine', unit: 'days' });
    expect((await factor())?.points.filter((p) => p.value)).toHaveLength(5);
    expect(await factor(off('care'))).toBeUndefined();
  });
  it('leaves no trace of a part that is off', async () => {
    const ids = async (...keys: string[]) =>
      (await insights.series(ctx(off(...keys)), december)).map((s) => s.seriesId);
    expect(await ids('sleep', 'hydration')).toEqual(['body.movement', 'body.recovery']);
    const metrics = async (more = {}) => (await insights.metrics(ctx(more))).map((m) => m.id);
    expect(await metrics()).toEqual(['move_mins', 'active_days', 'usual_nights']);
    expect(await metrics(off('sleep'))).toEqual(['move_mins', 'active_days']);
    expect(await metrics(measuring)).toContain('weight');
    expect(await insights.readMetric(ctx(), 'weight', december)).toBeNull();
    expect(await insights.readMetric(ctx(off('sleep')), 'usual_nights', december)).toBeNull();
    const river = await insights.timeline(ctx(off('sleep', 'hydration')), december);
    expect(JSON.stringify(river)).not.toMatch(/sleep|water|ml/i);
    expect(river.map((e) => e.date)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });
});

describe('what a goal can follow', () => {
  it('reads minutes, days and the weight of the last week', async () => {
    expect(await insights.readMetric(ctx(), 'move_mins', december)).toMatchObject({ value: 28 });
    expect(await insights.readMetric(ctx(), 'active_days', december)).toMatchObject({ value: 1 });
    await keepDays({ '2026-12-10': { m: { kg100: 7100 } }, '2026-12-14': { m: { kg100: 7150 } } });
    // (7100 + 7150) / 2. The third of December is more than a week before the last number.
    expect(await insights.readMetric(ctx(measuring), 'weight', december)).toMatchObject({
      value: 7125,
    });
    const [weight] = (await insights.metrics(ctx(measuring))).filter((m) => m.id === 'weight');
    expect(weight).toMatchObject({ scale: 2, unit: 'kg', usual: 7125 });
    expect(weight).not.toHaveProperty('better');
  });
  it('counts nights against what was usual before the period', async () => {
    const from: Day = '2026-12-01';
    const night = (minutes: number): Mark => ({ sleepHours: minutes / 60 });
    expect(await insights.readMetric(ctx(), 'usual_nights', december)).toBeNull();
    await keepDays({
      // Seven nights of 420 to 480 minutes: the middle half is 435 to 465.
      ...Object.fromEntries(
        [420, 430, 440, 450, 460, 470, 480].map((m, i) => [add(from, i - 7), night(m)]),
      ),
      '2026-12-01': night(450),
      '2026-12-02': night(435),
      '2026-12-03': night(300),
      '2026-12-04': night(600),
    });
    expect(await insights.readMetric(ctx(), 'usual_nights', december)).toMatchObject({ value: 2 });
  });
});

describe('days in the River', () => {
  it('shows days with a record and the day of a refill', async () => {
    await care('d', { left: 14, refillAt: '2026-12-29' });
    await care('gone', { refillAt: '2027-02-01' });
    const river = await insights.timeline(ctx(), december);
    expect(river.map((e) => [e.date, e.title, e.subtitle, e.kind])).toEqual([
      ['2026-12-01', '7 h of sleep', 'Run, 28 min', 'log'],
      ['2026-12-02', '8 h of sleep', '1,500 ml of water · Felt: strong', 'log'],
      ['2026-12-03', '500 ml of water', 'Felt: rest & recover', 'log'],
      ['2026-12-04', '250 ml of water', '', 'log'],
      [
        '2026-12-29',
        'Refill Vitamin D',
        'None left from this day, if taken as planned',
        'schedule',
      ],
    ]);
    expect(JSON.stringify(river)).not.toMatch(/7140|71\.4|secret/);
    const quiet = await insights.timeline(ctx(off('care')), december);
    expect(quiet.some((e) => /Refill/.test(e.title))).toBe(false);
  });
  it('brings the day of a refill to a page of plans', async () => {
    await care('d', { refillAt: '2026-12-29' });
    const read = vi.spyOn(repo, 'read');
    const plans = await gatherDays(
      {
        configs: [{ pluginId: 'body', enabled: true }],
        registry: createDefaultPluginRegistry(),
        context: () => ctx(),
        space: { root: 'users/me' },
      } as unknown as Session,
      december,
      true,
    );
    expect(plans.missing).toEqual([]);
    // The months of what was logged are not even read.
    expect(read).not.toHaveBeenCalled();
    expect(plans.events.map((e) => [e.date, e.title])).toEqual([
      ['2026-12-29', 'Refill Vitamin D'],
    ]);
  });
  it('finds a refill on a dashboard without fetching a long list', async () => {
    await care('d', { refillAt: '2026-12-29' });
    for (let i = 0; i < 12; i++) await care(`w${i}`, { kind: 'workout' });
    const local = new LocalDocuments('me', Promise.resolve(repo), {
      status: () => {},
      refused: () => {},
    });
    const page = vi.spyOn(repo, 'page');
    const river = await insights.timeline(ctx({ repo: local, thrifty: true }), december);
    expect(river.at(-1)?.title).toBe('Refill Vitamin D');
    for (const [path, filter] of page.mock.calls)
      if (path.endsWith('/items')) expect(filter).toMatchObject({ 'payload.kind': 'care' });
  });
});

describe('the wall', () => {
  it('answers nobody else, and no shared space', async () => {
    await care('d', { refillAt: '2026-12-29' });
    for (const where of [
      ctx({ spaceType: 'circle', spaceId: 'home', ...measuring }),
      ctx({ spaceId: 'ana', viewerUid: 'me', ...measuring }),
    ]) {
      expect(await insights.series(where, december)).toEqual([]);
      expect(await insights.timeline(where, december)).toEqual([]);
      expect(await insights.metrics(where)).toEqual([]);
      expect(await insights.readMetric(where, 'move_mins', december)).toBeNull();
      expect(await insights.exportCsv(where)).toEqual([]);
    }
    expect('facts' in all).toBe(false);
  });
});

describe('a spreadsheet of one’s own', () => {
  it('writes one line for each day, with plain numbers', async () => {
    await care('d', {});
    await keepDays({
      '2026-12-05': {
        sleepHours: 7.5,
        bed: '23:10',
        up: '06:40',
        m: { kg100: 7145, sys: 118, dia: 76, temp10: 368 },
        meds: { d: ['08:10'] },
        sym: { sore: 2 },
        lifts: [{ x: 'Squat', sets: [{ reps: 5, kg10: 625 }] }],
        note: '=1+1',
      },
    });
    const [file] = await exportDays(repo, 'me');
    const rows = (file?.csvContent ?? '').trim().split('\r\n');
    expect(rows).toHaveLength(6);
    const [header = '', ...days] = rows.map((r) => r.split(','));
    const day = Object.fromEntries((header as string[]).map((h, i) => [h, days.at(-1)?.[i]]));
    expect(day).toMatchObject({
      date: '2026-12-05',
      bed: '23:10',
      up: '06:40',
      sleep_min: '450',
      weight_kg: '71.45',
      systolic_mmhg: '118',
      temperature_c: '36.8',
      care_taken: 'Vitamin D 08:10',
      symptoms_1_3: 'sore 2',
      sets: 'Squat 5x62.5kg',
      movement_min: '',
      note: "'=1+1",
    });
    expect(await exportDays(new MemoryDocuments(), 'me')).toEqual([]);
  });
});

describe('a file from a scale or a watch', () => {
  const lines = (text: string, more: Partial<Parameters<typeof linesOf>[2]> = {}) => {
    const table = openTable(text);
    if (!table) throw new Error('No table.');
    return linesOf(table, guess(table), { order: 'day', pounds: false, today, ...more });
  };
  it('reads weight and sleep in the ways they are written', () => {
    expect(lines('Date;Weight (kg)\n01.12.2026;71,4\n02.12.2026;71,35\nTotal;\n')).toEqual({
      days: [
        { day: '2026-12-01', kg100: 7140 },
        { day: '2026-12-02', kg100: 7135 },
      ],
      unread: 1,
    });
    expect(lines('date,sleep\n2026-12-01,7:30\n2026-12-02,7.5\n2026-12-03,444\n').days).toEqual([
      { day: '2026-12-01', minutes: 450 },
      { day: '2026-12-02', minutes: 450 },
      { day: '2026-12-03', minutes: 444 },
    ]);
    expect(lines('Date,Weight (lbs)\n2026-12-01,157\n', { pounds: true }).days).toEqual([
      { day: '2026-12-01', kg100: 7121 },
    ]);
  });
  it('gives a night to the day it ends on, and keeps the longest', () => {
    const text = [
      'Start,End',
      '2026-12-01 23:10:00 +0100,2026-12-02 06:40:00 +0100',
      '2026-12-02 14:00:00 +0100,2026-12-02 14:30:00 +0100',
      '2026-12-03T00:20:00,2026-12-03T06:50:00',
      '2027-01-01 23:00:00,2027-01-02 07:00:00',
    ].join('\n');
    expect(lines(text)).toEqual({
      days: [
        { day: '2026-12-02', minutes: 450, bed: '23:10', up: '06:40' },
        { day: '2026-12-03', minutes: 390, bed: '00:20', up: '06:50' },
      ],
      unread: 1,
    });
  });
  it('asks when a date can be read both ways', () => {
    expect(orderOf(['01/02/2026', '03/04/2026'])).toBeNull();
    expect(orderOf(['01/02/2026', '03/14/2026'])).toBe('month');
    expect(orderOf(['01/02/2026', '14/03/2026'])).toBe('day');
    expect(orderOf(['2026-02-01', '05.05.2026'])).toBe('day');
    expect(lines('Date,Weight\n02/01/2026,71\n', { order: 'month' }).days[0]?.day).toBe(
      '2026-02-01',
    );
  });
  it('finds columns by their names, each only once', () => {
    const of = (header: string) => guess({ header: header.split(','), rows: [] });
    expect(of('Date,Bed time,Wake time,Hours')).toEqual({ day: 0, bed: 1, up: 2, sleep: 3 });
    expect(of('startDate,endDate')).toEqual({ bed: 0, up: 1 });
    expect(of('Datum,Gewicht')).toEqual({ day: 0, weight: 1 });
    expect(of('a,b')).toEqual({});
    expect(openTable('just words')).toBeNull();
  });
  it('fills in what is missing and replaces only when asked', () => {
    const line: Line = { day: today, kg100: 7100, minutes: 450, bed: '23:10', up: '06:40' };
    const night = { sleepHours: 7.5, bed: '23:10', up: '06:40' };
    expect(linePatch(line, read(), false)).toEqual({ m: { kg100: 7100 }, ...night });
    const known = read({ sleepHours: 6, m: { kg100: 7200 }, ml: 250, water: 1 });
    expect(linePatch(line, known, false)).toBeNull();
    expect(linePatch(line, known, true)).toEqual({ m: { kg100: 7100 }, ...night });
    expect(linePatch(line, read({ ...night, m: { kg100: 7100 } }), true)).toBeNull();
  });
  it('writes each day once and leaves the rest of it alone', async () => {
    const patches = Array.from({ length: 30 }, (_, i) => ({
      day: add('2026-11-20', i),
      patch: { m: { kg100: 7000 + i } },
    }));
    const write = vi.spyOn(repo, 'write');
    const done: number[] = [];
    await writeLines(repo, 'me', patches, new Map(), (n) => done.push(n));
    expect(done).toEqual([20, 30]);
    expect(write).toHaveBeenCalledTimes(2);
    const month = await repo.read<BodyMonth>('users/me/bodyRollups/2026-12');
    expect(month?.marks['2026-12-02']).toMatchObject({ ml: 1500, m: { kg100: 7012 } });
  });
});
