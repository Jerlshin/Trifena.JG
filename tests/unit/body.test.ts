import { base, type Change, change, marked } from '@core/data/documents';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import {
  apart,
  averages,
  byKind,
  type Care,
  choicePatch,
  cycles,
  doses,
  fromRoutine,
  isNoted,
  lastDone,
  lastSets,
  leftNow,
  type Mark,
  type Move,
  middleTime,
  movePatch,
  type Noted,
  night,
  type Patch,
  read,
  runsOut,
  shift,
  sides,
  sleepPatch,
  takingBack,
  undoing,
  usualNight,
  usualOf,
  waterPatch,
} from '@plugins/body/engine';
import { dayChange } from '@plugins/body/marks';
import { has, nameOf, prefsOf, standard } from '@plugins/body/prefs';
import {
  averageFinding,
  besideUsual,
  dayWords,
  distance,
  doseWords,
  kilos,
  length,
  nightsFinding,
  water,
} from '@plugins/body/words';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  listDaysLocalDate as listDays,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { describe, expect, it } from 'vitest';

const berlin = 'Europe/Berlin';
/** What an earlier version wrote for a day on which only one thing was said. */
const filled = (more: Mark = {}): Mark => ({
  sleepHours: 0,
  moveMins: 0,
  moveType: 'Rest',
  water: 0,
  recovery: 'Steady',
  factors: [],
  note: '',
  ...more,
});
const today: Day = '2026-12-18';
const after = (old: Mark | undefined, patch: Patch): Mark => {
  const month = old && ({ ...base('2026-12'), marks: { [today]: old } } as never);
  return marked(month, dayChange('me', today, patch))[today] as Mark;
};

describe('a day an earlier version wrote', () => {
  it('does not pass on what nobody said', () => {
    expect(isNoted(read(filled()))).toBe(false);
    const glass = read(filled({ water: 3 }));
    expect(glass).toMatchObject({ ml: 750, recovery: null, rest: false, slept: null, moves: [] });
    // Rest beside minutes was only the default, so the kind is not known.
    expect(read(filled({ moveMins: 20 })).moves).toEqual([{ id: 'old', kind: '', mins: 20 }]);
  });
  it('keeps what must have been a choice', () => {
    expect(read(filled({ recovery: 'Strong' })).recovery).toBe('Strong');
    expect(read(filled({ note: 'Long day' })).recovery).toBe('Steady');
    expect(read(filled({ factors: ['sore'] }))).toMatchObject({ recovery: 'Steady', rest: true });
    expect(read(filled({ sleepHours: 7.5, moveMins: 40, moveType: 'Run' }))).toMatchObject({
      slept: 450,
      moved: 40,
      moves: [{ kind: 'Run', mins: 40 }],
      recovery: 'Steady',
    });
  });
  it('stays as it was when one thing is changed', () => {
    const old = filled({ sleepHours: 7.5, water: 2, factors: ['sore'], note: 'x' });
    expect(after(old, waterPatch(750))).toEqual({ ...old, ml: 750, water: 3 });
  });
  it('can still be called steady, and a day of rest', () => {
    const steady = after(filled(), choicePatch(filled(), { recovery: 'Steady' }));
    expect(read(steady)).toMatchObject({ recovery: 'Steady', rest: false, slept: null, ml: null });
    const rest = after(
      filled({ water: 2 }),
      choicePatch(filled({ water: 2 }), { moveType: 'Rest' }),
    );
    expect(read(rest)).toMatchObject({ recovery: null, rest: true, ml: 500 });
    // Nothing else is touched on a day that was never in doubt.
    expect(choicePatch({ ml: 250, water: 1 }, { recovery: 'Steady' })).toEqual({
      recovery: 'Steady',
    });
  });
});

describe('a day two versions wrote', () => {
  const run: Move = { id: 'a', kind: 'Run', mins: 28, metres: 5000 };
  it('believes the sum an earlier version changed, not the list it does not know', () => {
    const now = after({}, movePatch([run]));
    expect(now).toEqual({ moves: [run], moveMins: 28, moveType: 'Run' });
    expect(read(now).moves).toEqual([run]);
    expect(read({ ...now, moveMins: 58, moveType: 'Walk' }).moves).toEqual([
      run,
      { id: 'old', kind: 'Walk', mins: 30 },
    ]);
    expect(read({ ...now, moveMins: 10, moveType: 'Walk' }).moves).toEqual([
      { id: 'old', kind: 'Walk', mins: 10 },
    ]);
    expect(read({ ...now, moveMins: 0, moveType: 'Rest' }).moves).toEqual([]);
  });
  it('keeps a movement that has only a distance', () => {
    const far = { id: 'b', kind: 'Cycle', mins: 0, metres: 12_000 };
    expect(read(after({}, movePatch([far]))).moves).toEqual([far]);
  });
  it('adds the glasses of an earlier version to the millilitres of this one', () => {
    expect(waterPatch(330)).toEqual({ ml: 330, water: 1 });
    expect(waterPatch(100)).toEqual({ ml: 100, water: 1 });
    expect(waterPatch(0)).toEqual({ ml: null, water: null });
    expect(waterPatch(-250)).toEqual({ ml: null, water: null });
    expect(read({ ml: 330, water: 1 }).ml).toBe(330);
    expect(read({ ml: 330, water: 3 }).ml).toBe(830);
    expect(read({ ml: 500, water: 0 }).ml).toBeNull();
  });
  it('drops times that no longer fit the length', () => {
    const slept = after({}, sleepPatch(today, { bed: '23:10', up: '06:40' }, berlin) ?? {});
    expect(read(slept)).toMatchObject({ slept: 450, bed: '23:10', up: '06:40' });
    expect(read({ ...slept, sleepHours: 5 })).toMatchObject({ slept: 300, bed: null, up: null });
  });
  it('ignores nulls that a restored file may carry', () => {
    const odd = { m: { pulse: null }, sym: { sore: null }, meds: { a: null } } as unknown as Mark;
    expect(isNoted(read(odd))).toBe(false);
  });
});

describe('sleep', () => {
  it('counts real minutes across midnight, after midnight and over the change of clocks', () => {
    expect(night(today, '23:10', '06:50', berlin)).toBe(460);
    expect(night(today, '00:20', '06:50', berlin)).toBe(390);
    // An hour is lost on 29 March and won on 25 October.
    expect(night('2026-03-29', '23:10', '06:50', berlin)).toBe(400);
    expect(night('2026-10-25', '23:10', '06:50', berlin)).toBe(520);
    expect(night('2026-10-25', '23:10', '06:50', 'Asia/Kolkata')).toBe(460);
    expect(night(today, '23:10', '23:10', berlin)).toBeNull();
    expect(night(today, '7', '', berlin)).toBeNull();
  });
  it('keeps the times of a night on which the clocks changed', () => {
    const patch = sleepPatch('2026-03-29', { bed: '23:10', up: '06:50' }, berlin);
    expect(patch).toEqual({ sleepHours: 6.67, bed: '23:10', up: '06:50' });
    expect(read(patch as Mark)).toMatchObject({ slept: 400, bed: '23:10', up: '06:50' });
  });
  it('takes a length alone, and takes everything back', () => {
    expect(sleepPatch(today, { minutes: 445 })).toEqual({ sleepHours: 7.42, bed: null, up: null });
    expect(read({ sleepHours: 7.42 }).slept).toBe(445);
    expect(sleepPatch(today, { minutes: null })).toEqual({ sleepHours: null, bed: null, up: null });
    expect(
      after(
        { sleepHours: 7, bed: '23:00', up: '06:00', ml: 250, water: 1 },
        {
          sleepHours: null,
          bed: null,
          up: null,
        },
      ),
    ).toEqual({ ml: 250, water: 1 });
  });
  it('finds the usual night around midnight', () => {
    expect(middleTime(['23:30', '00:30', '23:50'])).toBe('23:50');
    expect(middleTime(['23:00', '01:00'])).toBe('00:00');
    expect(middleTime([])).toBeNull();
    expect(shift('23:20', '00:30')).toBe(70);
    expect(shift('00:10', '23:40')).toBe(-30);
  });
});

const nights = (values: (number | null)[], from: Day = add(today, -values.length)) =>
  new Map<Day, Noted>(
    values.flatMap((v, i) => (v === null ? [] : [[add(from, i), read({ sleepHours: v / 60 })]])),
  );
const slept = (d: Noted) => d.slept;

describe('what is usual', () => {
  it('is the middle half of the 28 days before, and says nothing from fewer than seven', () => {
    // 400, 410 … 480: a quarter lies below 420 and a quarter above 460.
    const days = nights([400, 410, 420, 430, 440, 450, 460, 470, 480]);
    expect(usualOf(days, today, slept)).toEqual({ low: 420, mid: 440, high: 460, n: 9 });
    expect(usualOf(nights([400, 410, 420, 430, 440, 450]), today, slept)).toBeNull();
    // The day itself never counts towards what is usual.
    const late = new Map([...days, [today, read({ sleepHours: 2 })] as const]);
    expect(usualOf(late, today, slept)?.mid).toBe(440);
    expect(usualOf(days, add(today, 40), slept)).toBeNull();
  });
  it('gives the wheels their first position', () => {
    const night = read({ sleepHours: 7.5, bed: '23:10', up: '06:40' });
    const days = new Map([1, 2, 3].map((i) => [add(today, -i), night]));
    expect(usualNight(days, today)).toEqual({ bed: '23:10', up: '06:40', n: 3 });
    expect(usualNight(new Map(), today)).toBeNull();
  });
  it('averages a week and leaves gaps where nothing was noted', () => {
    const kg = (n: number) => read({ m: { kg100: n } });
    const days = new Map<Day, Noted>([
      ['2026-12-01', kg(7100)],
      ['2026-12-03', kg(7160)],
      ['2026-12-09', kg(7200)],
    ]);
    const range = listDays('2026-11-30', '2026-12-09');
    expect(averages(days, range, (d) => d.m.kg100 ?? null)).toEqual([
      null,
      7100,
      7100,
      7130,
      7130,
      7130,
      7130,
      7130,
      7160,
      7180,
    ]);
  });
  it('compares days with a factor to days without it, from five on each side', () => {
    const range = listDays('2026-12-01', '2026-12-12');
    const days = new Map(
      range.map((d, i) => [
        d,
        read({ sleepHours: i < 5 ? 6 : 8, ml: 250, factors: i < 5 ? ['late'] : [] }),
      ]),
    );
    const late = (d: Noted) => d.factors.includes('late');
    expect(sides(days, range, late, slept)).toEqual({
      with: { mid: 360, n: 5 },
      without: { mid: 480, n: 7 },
    });
    expect(sides(days, range.slice(1), late, slept)).toBeNull();
    // The night after a day is noted on the next one.
    expect(sides(days, range, late, slept, 1)).toEqual({
      with: { mid: 360, n: 5 },
      without: { mid: 480, n: 6 },
    });
    // A day nobody wrote down is not a day without it.
    days.set('2026-12-12', read());
    expect(sides(days, range, late, slept)?.without.n).toBe(6);
  });
});

const care = (more: Partial<Care> = {}): Care => ({
  kind: 'care',
  title: 'Vitamin D',
  category: 'Vitamins',
  targetMins: 0,
  body: '',
  tags: [],
  links: [],
  activity: {},
  ...more,
});

describe('care', () => {
  it('gives each time taken to the planned time nearest to it', () => {
    const item = care({ times: ['20:00', '08:00'] });
    expect(doses(item, [], today)).toEqual([
      { at: '08:00', taken: null },
      { at: '20:00', taken: null },
    ]);
    expect(doses(item, ['19:10'], today)).toEqual([
      { at: '08:00', taken: null },
      { at: '20:00', taken: '19:10' },
    ]);
    expect(doses(item, ['08:10', '', '21:00', '23:00'], today)).toEqual([
      { at: '08:00', taken: '08:10' },
      { at: '20:00', taken: '21:00' },
      { at: null, taken: '23:00' },
      { at: null, taken: '' },
    ]);
    expect(doses(care(), [], today)).toEqual([{ at: null, taken: null }]);
    // 18 December 2026 is a Friday.
    expect(doses(care({ days: [1], times: ['08:00'] }), [], today)).toEqual([]);
    expect(doses(care({ days: [5], times: ['08:00'] }), [], today)).toHaveLength(1);
  });
  it('knows the day a count no longer lasts for', () => {
    // Six for two a day last from the 18th to the 20th.
    expect(runsOut({ left: 6, perDay: 2 }, today)).toBe('2026-12-21');
    expect(runsOut({ left: 7, perDay: 2 }, today)).toBe('2026-12-21');
    expect(runsOut({ left: 0 }, today)).toBe(today);
    expect(runsOut({ left: 2, times: ['08:00', '20:00'] }, today)).toBe('2026-12-19');
    // Mondays only: the 21st and the 28th are covered.
    expect(runsOut({ left: 2, days: [1] }, today)).toBe('2027-01-04');
    expect(runsOut({}, today)).toBeNull();
    const item = care({ left: 6, perDay: 2, refillAt: '2026-12-21' });
    expect([0, 1, 2, 3, 9].map((i) => leftNow(item, add(today, i)))).toEqual([6, 4, 2, 0, 0]);
    expect(leftNow(care(), today)).toBeNull();
  });
  it('says what is known and nothing more', () => {
    expect(doseWords({ at: '08:00', taken: '08:10' }, '12:00')).toBe('Taken 8:10');
    expect(doseWords({ at: '08:00', taken: '' }, '12:00')).toBe('Taken');
    expect(doseWords({ at: '08:00', taken: null }, '12:00')).toBe('Not noted');
    expect(doseWords({ at: '20:00', taken: null }, '12:00')).toBe('Planned for 20:00');
    expect(doseWords({ at: '20:00', taken: null }, null)).toBe('Not noted');
    expect(doseWords({ at: null, taken: null }, '12:00')).toBe('Any time today');
  });
});

describe('workouts and cycles', () => {
  it('names the three largest kinds and adds up the rest', () => {
    const moved = (...all: [string, number][]) =>
      read({ moves: all.map(([kind, mins], i) => ({ id: `${i}`, kind, mins })) });
    const [a, b]: Day[] = ['2026-12-17', today];
    const days = new Map<Day, Noted>([
      [a as Day, moved(['Walk', 30], ['Run', 20], ['Yoga', 5], ['Swim', 0])],
      [b as Day, moved(['Walk', 10], ['Climb', 60], ['Row', 4], ['', 3])],
    ]);
    expect(byKind(days, [[a as Day], [b as Day]])).toEqual([
      { kind: 'Climb', mins: [0, 60] },
      { kind: 'Walk', mins: [30, 10] },
      { kind: 'Run', mins: [20, 0] },
      { kind: 'Other', mins: [5, 7] },
    ]);
    expect(byKind(new Map(), [[today]])).toEqual([]);
  });
  it('counts both sides also when there are too few to compare', () => {
    const days = new Map<Day, Noted>([
      ['2026-12-16', read({ factors: ['late'], recovery: 'Light' })],
      ['2026-12-17', read({ sleepHours: 6 })],
      [today, read({ sleepHours: 8 })],
    ]);
    const has = (d: Noted) => d.factors.includes('late');
    const both = apart(days, listDays('2026-12-16', today), has, (d) => d.slept, 1);
    expect([both.with.length, both.without.length]).toEqual([1, 1]);
    expect(sides(days, listDays('2026-12-16', today), has, (d) => d.slept, 1)).toBeNull();
  });
  it('knows when a routine was last done, now and in an earlier version', () => {
    const done = read({ moves: [{ id: fromRoutine('push', 'e1'), kind: 'Strength', mins: 40 }] });
    const days = new Map<Day, Noted>([['2026-12-10', done]]);
    const old = { activity: { '2026-12-02': 1, '2026-12-14': 0 } };
    expect(lastDone(days, 'push', old, today)).toBe('2026-12-10');
    expect(lastDone(days, 'push', old, '2026-12-05')).toBe('2026-12-02');
    expect(lastDone(days, 'pus', { activity: {} }, today)).toBeNull();
  });
  it('finds the last time an exercise was done', () => {
    const lift = (x: string, kg10: number) => read({ lifts: [{ x, sets: [{ reps: 5, kg10 }] }] });
    const days = new Map<Day, Noted>([
      ['2026-12-01', lift('Squat', 600)],
      ['2026-12-08', lift('squat ', 625)],
      ['2026-12-10', lift('Press', 300)],
      [today, lift('Squat', 650)],
    ]);
    expect(lastSets(days, 'Squat', today)).toEqual({
      day: '2026-12-08',
      sets: [{ reps: 5, kg10: 625 }],
    });
    expect(lastSets(days, 'Row', today)).toBeNull();
  });
  it('counts from one beginning to the next and predicts nothing', () => {
    const flow = (n: number) => read({ flow: n });
    const days = new Map<Day, Noted>([
      ['2026-10-01', flow(2)],
      ['2026-10-02', flow(3)],
      // Two quiet days in between are still the same one.
      ['2026-10-05', flow(1)],
      ['2026-10-20', flow(0)],
      ['2026-10-29', flow(2)],
      ['2026-11-28', flow(1)],
    ]);
    expect(cycles(days)).toEqual([
      { start: '2026-10-01', days: 3, length: 28 },
      { start: '2026-10-29', days: 1, length: 30 },
      { start: '2026-11-28', days: 1, length: null },
    ]);
    expect(cycles(new Map())).toEqual([]);
    // Seen only from its second day on, a beginning would be a day too late.
    const cut = new Map([...days].filter(([day]) => day > '2026-10-01'));
    expect(cycles(cut, '2026-10-02')).toEqual(cycles(days).slice(1));
    expect(cycles(days, '2026-09-01')).toHaveLength(3);
  });
});

describe('changing one thing', () => {
  it('names only that field, and the way back restores it', () => {
    const old: Mark = { ml: 500, water: 2, m: { kg100: 7140 }, factors: ['sore'] };
    for (const patch of [
      waterPatch(750),
      { m: { pulse: 58 } },
      { m: { kg100: null } },
      { factors: ['sore', 'late'] },
      { sym: { sore: 2 } },
      movePatch([{ id: 'a', kind: 'Walk', mins: 10 }]),
    ] as Patch[]) {
      const now = after(old, patch);
      const { m, sym, ...rest } = after(now, undoing(old, patch));
      expect({ ...rest, ...(m && Object.keys(m).length ? { m } : {}) }).toEqual(old);
      expect(Object.keys(sym ?? {})).toEqual([]);
    }
  });
  it('takes back only its own part when something newer came in between', () => {
    const run = { id: 'run', kind: 'Run', mins: 28 };
    const yoga = { id: 'yoga', kind: 'Yoga', mins: 40 };
    // The 20 minutes come from an earlier version, which knew only their sum.
    const old: Mark = { moveMins: 20, moveType: 'Walk', ml: 250, water: 1, meds: { d: ['08:00'] } };
    const own = read(old).moves;
    const change: Patch = {
      ...movePatch([...own, run]),
      ...waterPatch(500),
      factors: ['late'],
      meds: { d: ['08:00', '20:00'] },
    };
    const newer = after(after(old, change), {
      ...movePatch([...own, run, yoga]),
      ...waterPatch(1000),
      factors: ['late', 'outdoors'],
      meds: { d: ['08:00', '20:00', '22:00'] },
    });
    const back = after(newer, takingBack(newer, old, change));
    expect(back.moves?.map((m) => m.mins)).toEqual([20, 40]);
    expect(back).toMatchObject({
      moveMins: 60,
      moveType: 'Yoga',
      ml: 750,
      factors: ['outdoors'],
      meds: { d: ['08:00', '22:00'] },
    });
    // Nothing in between: the day is exactly what it was.
    const { factors: _, ...same } = after(
      after(old, change),
      takingBack(after(old, change), old, change),
    );
    expect(same).toEqual(old);
    // What was removed comes home beside what was added since.
    const without = after(newer, { factors: null });
    const later = after(without, { factors: ['sun'] });
    expect(takingBack(later, newer, { factors: null }).factors).toEqual([
      'sun',
      'late',
      'outdoors',
    ]);
  });
  it('sends one day of one month, as a patch', () => {
    const sent: Change = dayChange('me', today, { ml: 250, water: 1 });
    expect(sent).toMatchObject({
      path: 'users/me/bodyRollups/2026-12',
      mergeKey: today,
      patch: true,
      data: { schemaVersion: 1, marks: { [today]: { ml: 250, water: 1 } } },
    });
    expect(change('users/me/bodyRollups', sent.data as BaseDocument).path).toBe(sent.path);
  });
});

describe('words and settings', () => {
  it('describes a night beside what is usual, and never calls it poor', () => {
    const range = { low: 420, mid: 440, high: 465, n: 20 };
    expect(besideUsual(380, range)).toBe('Shorter than your usual 7 h to 7 h 45');
    expect(besideUsual(440, range)).toBe('Within your usual 7 h to 7 h 45');
    expect(besideUsual(500, range)).toBe('Longer than your usual 7 h to 7 h 45');
    expect(besideUsual(500, null)).toBe('');
  });
  it('writes numbers the way they are said', () => {
    expect([0, 45, 60, 445].map(length)).toEqual(['0 min', '45 min', '1 h', '7 h 25']);
    expect([7140, 7145, 7100].map(kilos)).toEqual(['71.4 kg', '71.45 kg', '71.0 kg']);
    expect([800, 5000, 5250].map(distance)).toEqual(['800 m', '5 km', '5.25 km']);
    expect(water(1250, { inCups: false, cups: [250] })).toBe('1,250 ml');
    expect(water(1250, { inCups: true, cups: [500] })).toBe('2.5 cups');
    expect(water(250, { inCups: true, cups: [250] })).toBe('1 cup');
  });
  it('names the night that began differently', () => {
    const night = (bed: string) => read({ sleepHours: 7.5, bed, up: '06:50' });
    const at = (bed: string, slept: number) => ({ ...night(bed), slept });
    const week = [
      ['2026-12-14', { ...at('23:20', 450), bed: '23:20', up: '06:50' }],
      ['2026-12-15', { ...at('00:30', 380), bed: '00:30', up: '06:50' }],
    ] as [Day, Noted][];
    const usual = { bed: '23:20', up: '06:50', n: 12 };
    expect(nightsFinding(week, usual)).toBe('Usually 23:20 to 6:50. Tuesday began 1 h 10 later.');
    expect(nightsFinding(week.slice(0, 1), usual)).toBe('Usually 23:20 to 6:50.');
    expect(nightsFinding(week, null)).toBe('2 of 2 nights are noted.');
    expect(nightsFinding(week, { ...usual, n: 6 })).toBe('2 of 2 nights are noted.');
  });
  it('compares two averages by the numbers it shows', () => {
    const say = (v: number) => `${(v / 100).toFixed(1)} kg`;
    expect(averageFinding('Weight', 7140, 7170, say)).toBe(
      '71.4 kg on average over seven days, 0.3 kg less than a month ago.',
    );
    expect(averageFinding('Weight', 7141, 7142, say)).toMatch(/the same as a month ago\.$/);
    expect(averageFinding('Weight', 7141, null, say)).toBe('71.4 kg on average over seven days.');
    expect(averageFinding('Weight', null, 7141, say)).toMatch(/^No number for weight/);
  });
  it('says of private parts only that they exist, and nothing when they are off', () => {
    const d = read({
      m: { kg100: 7140 },
      meds: { a: ['08:10'] },
      flow: 2,
      note: 'secret',
      sym: { sore: 2 },
    });
    const all = { sleep: true, hydration: true, care: true, measures: true };
    expect(dayWords(d, all, standard)).toEqual(['Care noted', 'Measured']);
    expect(dayWords(d, { ...all, care: false, measures: false }, standard)).toEqual([]);
  });
  it('reads settings from anywhere without trusting them', () => {
    expect(prefsOf(undefined)).toEqual(standard);
    expect(
      prefsOf({
        cups: [330, '2', -1, 99_999],
        kinds: [' Row ', 'Row', 3],
        measures: ['bmi', 'pulse'],
      }),
    ).toMatchObject({ cups: [330], kinds: ['Row'], measures: ['pulse'] });
    expect(prefsOf({ cups: [], rest: -5 })).toMatchObject({ cups: standard.cups, rest: 90 });
    expect(nameOf('  a.b/c__d  ')).toBe('a b c d');
    expect(['sleep', 'measures', 'cycle'].map((k) => has({}, k as never))).toEqual([
      true,
      false,
      false,
    ]);
  });
  it('keeps old records valid and dates a refill', () => {
    const manifest = createDefaultPluginRegistry().getById('body');
    const old = { ...care(), kind: 'workout' as const, targetMins: 30 };
    expect(manifest?.payloadSchema?.safeParse(old).success).toBe(true);
    const parsed = manifest?.payloadSchema?.safeParse(
      care({ times: ['08:00'], days: [1], left: 30, perDay: 1, refillAt: '2027-01-17' }),
    );
    expect(parsed?.success).toBe(true);
    expect(manifest?.payloadSchema?.safeParse(care({ times: ['8'] })).success).toBe(false);
    const soon = manifest?.soon as (p: Care, today: Day) => string | undefined;
    expect(soon(care({ refillAt: '2027-01-17' }), today)).toBe('2027-01-17');
    expect(soon(care(), today)).toBeUndefined();
    expect(soon({ ...care({ refillAt: '2027-01-17' }), kind: 'workout' }, today)).toBeUndefined();
  });
});
