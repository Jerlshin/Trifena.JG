import { MemoryDocuments } from '@adapters/memory/documents';
import { base, change } from '@core/data/documents';
import type { CaptureContext, SpaceContext } from '@core/plugins/types';
import { commit, match } from '@plugins/body/capture';
import type { BodyMonth, Mark } from '@plugins/body/engine';
import { describe, expect, it, vi } from 'vitest';

const everything = {
  features: { measures: true },
  measures: ['weight', 'pulse', 'pressure', 'temperature'],
};
// A Friday.
const ctx: CaptureContext = {
  today: '2026-12-18',
  timezone: 'Europe/Berlin',
  currency: 'EUR',
  spaceType: 'personal',
  weekStart: 'monday',
  index: [],
  settings: everything,
};
const said = (text: string, more: Partial<CaptureContext> = {}) => {
  const found = match(text, { ...ctx, ...more });
  return found && [found.previewTitle, (found.parsedPayload as { day: string }).day];
};
const today = '2026-12-18';

describe('a line about the body', () => {
  it.each([
    ['slept 7:30', 'Sleep · 7 h 30', today],
    ['slept 7,5h', 'Sleep · 7 h 30', today],
    ['Slept 8', 'Sleep · 8 h', today],
    ['i slept for 6h45 last night', 'Sleep · 6 h 45', today],
    ['slept 23:10-6:40', 'Sleep · 23:10 to 6:40', today],
    ['slept from 23:10 to 6:40 yesterday', 'Sleep · 23:10 to 6:40', '2026-12-17'],
    ['napped 25 min', 'Nap · 25 min', today],
    ['ran 5 km 28 min', 'Movement · Run · 5 km · 28 min', today],
    ['ran 5k', 'Movement · Run · 5 km', today],
    ['ran 10,5 km in 58 min', 'Movement · Run · 10.5 km · 58 min', today],
    ['walked 40m', 'Movement · Walk · 40 min', today],
    ['walked 800 m', 'Movement · Walk · 800 m', today],
    ['swam 30 min hard yesterday', 'Movement · Swim · 30 min', '2026-12-17'],
    ['yoga 45m', 'Movement · Yoga · 45 min', today],
    ['workout 45m', 'Movement · Workout · 45 min', today],
    ['cycled 1h30 on tue', 'Movement · Cycle · 1 h 30', '2026-12-15'],
    ['water 500 ml', 'Water · +500 ml', today],
    ['drank 0,5 l', 'Water · +500 ml', today],
    ['drank 2 glasses of water', 'Water · +500 ml', today],
    ['+250ml', 'Water · +250 ml', today],
    ['weight 71.4', 'Weight · 71.4 kg', today],
    ['weighed 71,45 kg yesterday', 'Weight · 71.45 kg', '2026-12-17'],
    ['weight 157 lb', 'Weight · 71.21 kg', today],
    ['pulse 58', 'Resting pulse · 58 bpm', today],
    ['bp 118/76', 'Blood pressure · 118/76 mmHg', today],
    ['temp 37.8', 'Temperature · 37.8 °C', today],
  ])('understands "%s"', (text, title, day) => {
    expect(said(text)).toEqual([title, day]);
  });
  it.each([
    'slept',
    'slept badly',
    'slept 7:30 and then walked',
    'slept 30 hours',
    'slept 08:00-07:00',
    'slept 7:30 tomorrow',
    'ran',
    'ran out of milk',
    'ran 5 errands',
    'walk 40m',
    'walk the dog 20 min',
    'walked Mia home 20 min',
    'run 5 km on sunday',
    'workout plan',
    'workout',
    'call the gym 45m',
    'water the plants',
    'water bill 40',
    'water plants 250 ml',
    'drank coffee with Ana',
    'weight loss book',
    'weight 7',
    'weight 714',
    'pulse survey 58',
    'bp 76/118',
    'temp 80',
    'spent 12.50 on water',
    'read 20 pages',
    '',
    '((((',
  ])('says nothing about "%s"', (text) => {
    expect(match(text, ctx)).toBeNull();
  });
  it('is silent in a shared space and about parts that are off', () => {
    expect(said('slept 7:30', { spaceType: 'circle' })).toBeNull();
    const off = (key: string) => ({ settings: { features: { [key]: false } } });
    expect(said('slept 7:30', off('sleep'))).toBeNull();
    expect(said('napped 20 min', off('sleep'))).toBeNull();
    expect(said('water 500 ml', off('hydration'))).toBeNull();
    expect(said('weight 71.4', off('measures'))).toBeNull();
    expect(said('ran 5 km', off('sleep'))).not.toBeNull();
    // Measurements start switched off, and only the chosen ones answer.
    expect(said('weight 71.4', { settings: undefined })).toBeNull();
    const only = { features: { measures: true }, measures: ['pulse'] };
    expect(said('weight 71.4', { settings: only })).toBeNull();
    expect(said('pulse 58', { settings: only })).not.toBeNull();
  });
  it('uses the names and cups someone set up', () => {
    const settings = { kinds: ['Climbing', 'Walk'], cups: [330] };
    expect(said('climbing 1h30', { settings })?.[0]).toBe('Movement · Climbing · 1 h 30');
    expect(said('drank a glass', { settings })?.[0]).toBe('Water · +330 ml');
    // "Walk" may be a plan, "walked" is not.
    expect(said('walk 40m', { settings })).toBeNull();
  });
});

const space = (repo: MemoryDocuments, more: Partial<SpaceContext> = {}): SpaceContext => ({
  repo,
  spaceType: 'personal',
  spaceId: 'me',
  viewerUid: 'me',
  effectiveScope: 'full_edit',
  readOnly: false,
  timezone: 'Europe/Berlin',
  settings: everything,
  ...more,
});
async function say(repo: MemoryDocuments, text: string, more: Partial<SpaceContext> = {}) {
  const found = match(text, ctx);
  if (!found) throw new Error(`Nothing was understood in "${text}".`);
  return commit(space(repo, more), found.parsedPayload);
}
const dayOf = async (repo: MemoryDocuments, day = today) =>
  (await repo.read<BodyMonth>(`users/me/bodyRollups/${day.slice(0, 7)}`))?.marks[day] as Mark;

describe('keeping it', () => {
  it('changes one field, says what was stored, and gives it back', async () => {
    const repo = new MemoryDocuments();
    const old: Mark = { sleepHours: 7.5, water: 1, ml: 330, note: 'x', m: { pulse: 58 } };
    await repo.write([
      change('users/me/bodyRollups', { ...base('2026-12'), marks: { [today]: old } } as BodyMonth),
    ]);
    const glass = await say(repo, 'water 500 ml');
    expect(glass).toMatchObject({ ok: true, uri: 'trifena://users/me/body/day/2026-12-18' });
    expect(glass.ok && glass.label).toMatch(/^Water · \+500 ml · /);
    expect(await dayOf(repo)).toEqual({ ...old, ml: 830, water: 3 });
    const weight = await say(repo, 'weight 71.4');
    expect(await dayOf(repo)).toMatchObject({ m: { pulse: 58, kg100: 7140 }, ml: 830 });
    if (glass.ok) await glass.undo?.();
    if (weight.ok) await weight.undo?.();
    await vi.waitFor(async () => expect(await dayOf(repo)).toEqual(old));
  });
  it('adds a second movement to the first, on the day that was named', async () => {
    const repo = new MemoryDocuments();
    await say(repo, 'ran 5 km 28 min yesterday');
    const second = await say(repo, 'walked 40m yesterday');
    const day = await dayOf(repo, '2026-12-17');
    expect(day).toMatchObject({
      moves: [
        { kind: 'Run', mins: 28, metres: 5000 },
        { kind: 'Walk', mins: 40 },
      ],
      moveMins: 68,
      moveType: 'Walk',
    });
    if (second.ok) await second.undo?.();
    await vi.waitFor(async () =>
      expect(await dayOf(repo, '2026-12-17')).toMatchObject({ moveMins: 28, moveType: 'Run' }),
    );
  });
  it('stores the times of a night', async () => {
    const repo = new MemoryDocuments();
    await say(repo, 'slept 23:10-6:40');
    expect(await dayOf(repo)).toEqual({ sleepHours: 7.5, bed: '23:10', up: '06:40' });
  });
  it('refuses where Body has no place, or when a sum would start from nothing', async () => {
    const repo = new MemoryDocuments();
    for (const more of [
      { spaceType: 'circle', spaceId: 'home' },
      { spaceId: 'ana' },
      { readOnly: true },
      { settings: { features: { hydration: false } } },
    ] as Partial<SpaceContext>[])
      expect(await say(repo, 'water 500 ml', more)).toMatchObject({ ok: false });
    vi.spyOn(repo, 'read').mockRejectedValue(new Error('offline'));
    const write = vi.spyOn(repo, 'write');
    expect(await say(repo, 'water 500 ml')).toMatchObject({ ok: false });
    expect(write).not.toHaveBeenCalled();
    // Sleep does not depend on what was there.
    expect(await say(repo, 'slept 7:30')).toMatchObject({ ok: true });
    expect(write).toHaveBeenCalledOnce();
  });
});
