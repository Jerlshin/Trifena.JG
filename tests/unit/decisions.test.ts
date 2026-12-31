import { type Item, makeItem } from '@core/data/item';
import { createDefaultPluginRegistry } from '@core/plugins/catalog';
import {
  ahead,
  blank,
  calibrate,
  calibrationNeed,
  calibrationWords,
  casesOf,
  changedLater,
  type DecisionEntry,
  dayName,
  decidedDay,
  easilyUndone,
  everything,
  feelingOf,
  finished,
  type Happened,
  happened,
  isDue,
  leaningsOf,
  leaningWords,
  line,
  looked,
  mayCorrect,
  moods,
  moodWords,
  nextLook,
  outcomeWords,
  phaseOf,
  printOf,
  reviewDay,
  reviewsOf,
  sieved,
  soon,
  sumsOf,
  undecided,
  usedIn,
} from '@plugins/decisions/engine';
import type { LocalDateString as Day } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

const day = (text: string) => text as Day;
const today = day('2026-05-20');
const row = (more: Partial<DecisionEntry> = {}, id = 'd'): Item<DecisionEntry> => ({
  ...makeItem('me', blank({ title: 'Which flat', ...more })),
  id,
  createdAt: '2026-05-01T23:30:00.000Z',
});
const manifest = createDefaultPluginRegistry().getById('decisions');
const look = (id: string, on: string, more: object = {}) => ({
  id,
  day: day(on),
  happened: 'yes' as Happened,
  view: '',
  lesson: '',
  by: 'me',
  ...more,
});

/** Exactly what the version before this one wrote. */
const old = {
  kind: 'decision' as const,
  title: 'Drop the evening course',
  context: 'Three nights had become five.',
  options: ['Drop it', 'Finish the term'],
  chosen: 'Drop it',
  assumptions: 'The evenings go to rest.',
  emotionalState: 'Tired',
  reviewDate: day('2026-05-16'),
  status: 'Open' as const,
  tags: [],
  links: [],
  activity: { '2026-02-14': 1 },
};

describe('records from before', () => {
  it('reads a decision, a review and a question that were never called that', () => {
    expect(phaseOf(old)).toBe('decided');
    expect(phaseOf({ ...old, chosen: '' })).toBe('weighing');
    expect(phaseOf({ ...old, chosen: '', status: 'Reviewed' })).toBe('decided');
    expect(casesOf(old).map((c) => c.option)).toEqual(['Drop it', 'Finish the term']);
    // A chosen path that was not on the list still belongs in it.
    expect(casesOf({ ...old, chosen: 'Pause' }).at(-1)?.option).toBe('Pause');
    expect(feelingOf({ emotionalState: 'Calm' })).toBe('Calm & Clear');
    expect(feelingOf(old)).toBe('Tired');
    expect(isDue(old, today)).toBe(true);
    expect(changedLater(old)).toBe(false);
  });
  it('shows the one review they had, without claiming to know what happened', () => {
    const reviewed = { ...old, status: 'Reviewed' as const, outcome: 'Choir, yes.', lessons: '' };
    expect(reviewsOf(reviewed)).toMatchObject([
      { id: 'first', day: '2026-02-14', view: 'Choir, yes.', lesson: '' },
    ]);
    expect(reviewsOf(reviewed)[0]?.happened).toBeUndefined();
    expect(reviewsOf(old)).toEqual([]);
  });
  it('keeps every field through the schema, old and new', () => {
    expect(manifest?.payloadSchema?.parse(old)).toEqual(old);
    const full = blank({
      title: 'A',
      phase: 'decided',
      decidedOn: today,
      cases: [
        { id: 'a', option: 'A', for: ['x'], against: [], cost: { minorUnits: 5, currency: 'EUR' } },
      ],
      criteria: [{ id: 'c', name: 'Quiet', weight: 5 }],
      scores: { c: { a: 4 } },
      expect: 'It is quiet',
      sure: 80,
      reviews: [look('r', '2026-05-20')],
      later: [{ id: 'n', day: today, text: 'More', by: 'me' }],
      closed: 'k',
    });
    expect(manifest?.payloadSchema?.parse(full)).toEqual(full);
    expect(manifest?.payloadSchema?.safeParse({ ...full, sure: 40 }).success).toBe(false);
  });
});

describe('when it wants to be seen', () => {
  it('is the day to decide by, then the day to look back', () => {
    const asked = blank({ phase: 'weighing', decideBy: day('2026-05-22') });
    expect(soon(asked)).toBe('2026-05-22');
    expect(soon(blank({ phase: 'weighing' }))).toBeUndefined();
    expect(soon(old)).toBe('2026-05-16');
    expect(soon({ ...old, status: 'Reviewed' })).toBeUndefined();
    expect(soon({ ...asked, phase: 'let_go' })).toBeUndefined();
    expect(soon({ ...old, kind: 'principle' })).toBeUndefined();
  });
  it('is finished when it is decided, and only then', () => {
    const asked = blank({ phase: 'weighing' });
    const made = { ...asked, phase: 'decided' as const, chosen: 'A' };
    expect(finished(asked, made)).toBe(true);
    expect(finished(made, made)).toBe(false);
    expect(finished(undefined, made)).toBe(false);
    expect(finished(asked, { ...asked, phase: 'let_go' })).toBe(false);
  });
  it('says that it was looked back on, and whether a lesson came with it', () => {
    const plain = { ...old, reviews: [look('a', '2026-05-20')] };
    expect(happened(old, plain)).toEqual(['decision.reviewed']);
    const taught = { ...old, reviews: [look('a', '2026-05-20', { lesson: 'Rest first' })] };
    expect(happened(old, taught)).toEqual(['decision.reviewed', 'decision.lesson']);
    // Correcting words is not another look back.
    expect(happened(plain, taught)).toEqual([]);
    expect(happened(undefined, taught)).toEqual([]);
  });
});

describe('the page that closes', () => {
  it('can be corrected until the end of the next day', () => {
    const made = row({ phase: 'decided', chosen: 'A', decidedOn: day('2026-05-19') });
    expect(mayCorrect(made, today)).toBe(true);
    expect(mayCorrect(made, day('2026-05-21'))).toBe(false);
    expect(mayCorrect(row({ phase: 'weighing' }), today)).toBe(false);
  });
  it('names the year of a day that is not in this one', () => {
    expect(dayName(day('2026-08-18'), today)).not.toContain('2026');
    expect(dayName(day('2027-05-20'), today)).toContain('2027');
    expect(dayName(day('2025-12-28'), today)).toContain('2025');
  });
  it('knows the local day an old one was made', () => {
    const made = row({ chosen: 'A' });
    // Half past eleven at night in London is already tomorrow in Berlin.
    expect(decidedDay(made, 'Europe/Berlin')).toBe('2026-05-02');
    expect(decidedDay(made, 'UTC')).toBe('2026-05-01');
    expect(decidedDay(row(old))).toBe('2026-02-14');
    expect(decidedDay(row({ phase: 'weighing' }))).toBeUndefined();
  });
  it('notices reasoning that something else changed later', () => {
    const made = blank({ phase: 'decided', chosen: 'A', context: 'Quiet', options: ['A', 'B'] });
    const closed = { ...made, closed: printOf(made) };
    expect(changedLater(closed)).toBe(false);
    expect(changedLater({ ...closed, context: 'Loud' })).toBe(true);
    expect(changedLater({ ...closed, chosen: 'B' })).toBe(true);
    // What came afterwards is not reasoning.
    const after = { ...closed, reviewDate: today, outcome: 'Fine', tags: ['home'] };
    expect(changedLater(after)).toBe(false);
  });
  it('takes only the end off when a question is opened again', () => {
    const again = { ...old, ...undecided };
    expect(phaseOf(again)).toBe('weighing');
    expect(again).toMatchObject({ context: old.context, options: old.options, chosen: '' });
    expect(soon(again)).toBeUndefined();
  });
});

describe('looking back', () => {
  it('fills what earlier versions read, and ends when nothing follows', () => {
    const p = { ...old, expect: 'I rest twice a week' };
    const next = {
      ...p,
      ...looked(p, look('a', '2026-05-20', { view: 'Right.', lesson: 'Rest' })),
    };
    expect(next).toMatchObject({
      status: 'Reviewed',
      outcome: 'It happened. Right.',
      lessons: 'Rest',
      reviewDate: '2026-05-16',
      activity: { '2026-02-14': 1, '2026-05-20': 1 },
    });
    expect(reviewDay(next)).toBeUndefined();
    expect(reviewsOf(next)).toEqual(next.reviews);
  });
  it('comes back when it is meant to repeat', () => {
    const again = { ...old, ...looked(old, look('a', '2026-05-20'), nextLook(90, today)) };
    expect(again).toMatchObject({ status: 'Open', reviewDate: '2026-08-18' });
    expect(reviewDay(again)).toBe('2026-08-18');
    expect(nextLook(365, day('2028-02-29'))).toBe('2029-02-28');
    // Correcting it counts no second time.
    const right = { ...again, ...looked(again, look('a', '2026-05-20', { view: 'Good' })) };
    expect(right.reviews).toHaveLength(1);
    expect(right.activity).toEqual(again.activity);
  });
  it('shows words that an older app corrected in the meantime', () => {
    const p = { ...old, ...looked(old, look('a', '2026-05-20', { view: 'Fine', lesson: 'One' })) };
    expect(reviewsOf({ ...p, outcome: 'Mostly fine', lessons: 'Two' })).toMatchObject([
      { view: 'Mostly fine', lesson: 'Two' },
    ]);
    // An expectation written down later changes how the result is said, not what was seen.
    expect(reviewsOf({ ...p, expect: 'Rest' })[0]?.view).toBe('Fine');
    expect(outcomeWords({ expect: '' }, { happened: 'no', view: '' })).toBe(
      'It did not go as hoped.',
    );
  });
});

describe('what matters', () => {
  const p = blank({
    cases: ['Stay', 'Move'].map((option, i) => ({
      id: 'ab'[i] ?? '',
      option,
      for: [],
      against: [],
    })),
    criteria: [
      { id: 'q', name: 'Quiet', weight: 5 },
      { id: 'c', name: 'Cost', weight: 2 },
    ],
    scores: { q: { a: 2, b: 5 }, c: { a: 5, b: 1 } },
  });
  it('sums by weight, checked by hand', () => {
    // Stay: (5·2 + 2·5) / 7. Move: (5·5 + 2·1) / 7.
    expect(sumsOf(p).map((s) => s.value?.toFixed(3))).toEqual(['2.857', '3.857']);
    expect(ahead(sumsOf(p))?.option).toBe('Move');
  });
  it('says nothing while a score is missing or two are even', () => {
    const part = { ...p, scores: { q: { a: 2, b: 5 }, c: { a: 5 } } };
    expect(sumsOf(part)[1]).toEqual({ id: 'b', option: 'Move' });
    expect(ahead(sumsOf(part))).toBeUndefined();
    const even = { ...p, scores: { q: { a: 3, b: 3 }, c: { a: 3, b: 3 } } };
    expect(ahead(sumsOf(even))).toBeUndefined();
    expect(sumsOf({ ...p, criteria: [] })[0]?.value).toBeUndefined();
  });
  it('calls a question easy only when every way can be taken back', () => {
    const undo = (...all: ('easy' | 'no' | undefined)[]) =>
      blank({
        cases: all.map((u, i) => ({ id: `${i}`, option: `${i}`, for: [], against: [], undo: u })),
      });
    expect(easilyUndone(undo('easy', 'easy'))).toBe(true);
    expect(easilyUndone(undo('easy', 'no'))).toBe(false);
    expect(easilyUndone(undo('easy', undefined))).toBe(false);
    expect(easilyUndone(blank())).toBe(false);
  });
});

describe('how sure, how often it happened', () => {
  const said = (sure: number, ...results: Happened[]) =>
    results.map((happened, i) =>
      row(
        {
          phase: 'decided',
          chosen: 'A',
          expect: 'It works',
          sure,
          reviews: [look('r', '2026-05-01', { happened })],
        },
        `${sure}-${i}`,
      ),
    );
  it('waits for ten', () => {
    const nine = said(80, 'yes', 'yes', 'yes', 'yes', 'yes', 'yes', 'no', 'no', 'no');
    expect(calibrate(nine)).toEqual({ total: 9, levels: [] });
    expect(calibrationNeed(calibrate(nine))).toBe(
      'This needs 10 reviewed expectations with a number. There are 9 so far.',
    );
    // Nine at one level and one at another: the lonely one is counted and not drawn.
    const ten = calibrate([...nine, ...said(50, 'yes')]);
    expect(ten.total).toBe(10);
    expect(ten.levels).toHaveLength(1);
    expect(ten.levels[0]).toMatchObject({ sure: 80, n: 9, yes: 6, partly: 0 });
    expect(ten.levels[0]?.share).toBeCloseTo(6 / 9);
    expect(calibrationWords(ten)).toBe('When you said 80%, it happened 6 of 9 times.');
    expect(calibrationNeed(ten)).toBeUndefined();
  });
  it('counts forty by hand, with partly as half', () => {
    const many = (sure: number, yes: number, partly: number, no: number) =>
      said(
        sure,
        ...Array<Happened>(yes).fill('yes'),
        ...Array<Happened>(partly).fill('partly'),
        ...Array<Happened>(no).fill('no'),
      );
    const forty = calibrate([
      ...many(50, 4, 2, 4),
      ...many(70, 9, 2, 4),
      ...many(90, 10, 1, 1),
      ...many(95, 3, 0, 0),
    ]);
    expect(forty.total).toBe(40);
    // 5 of 10, 10 of 15 and 10.5 of 12. The three at 95% are too few to say anything.
    expect(forty.levels.map((l) => [l.sure, l.n, Number(l.share.toFixed(4))])).toEqual([
      [50, 10, 0.5],
      [70, 15, 0.6667],
      [90, 12, 0.875],
    ]);
    for (const l of forty.levels) {
      expect(l.low).toBeLessThan(l.share);
      expect(l.high).toBeGreaterThan(l.share);
      expect(l.high).toBeLessThanOrEqual(1);
    }
    expect(calibrationWords(forty)).toBe(
      'When you said 70%, it happened 9 of 15 times, and partly 2 times more.',
    );
  });
  it('takes the latest look, and leaves out what had no number or no answer', () => {
    const p: Partial<DecisionEntry> = {
      phase: 'decided',
      chosen: 'A',
      expect: 'It works',
      sure: 80,
    };
    const twice = [look('a', '2026-03-01'), look('b', '2026-05-01', { happened: 'no' })];
    const rows = Array.from({ length: 10 }, (_, i) => row({ ...p, reviews: twice }, `${i}`));
    expect(calibrate(rows).levels[0]).toMatchObject({ yes: 0, n: 10 });
    const none = [
      row({ ...p, sure: undefined, reviews: twice }),
      row({ ...p, expect: ' ', reviews: twice }),
      row(p),
      row({ ...old, status: 'Reviewed', outcome: 'Fine', sure: 80, expect: 'x' }),
    ];
    expect(calibrate(none).total).toBe(0);
  });
  it('compares feelings only from five each', () => {
    const felt = (emotionalState: string, results: Happened[]) =>
      results.map((happened, i) =>
        row(
          {
            phase: 'decided',
            chosen: 'A',
            emotionalState,
            reviews: [look('r', '2026-05-01', { happened })],
          },
          `${emotionalState}${i}`,
        ),
      );
    const rows = [
      ...felt('Calm & Clear', ['yes', 'yes', 'partly']),
      ...felt('Calm', ['yes', 'yes']),
      ...felt('Stretched', ['no', 'no', 'yes', 'partly', 'no']),
      ...felt('Excited', ['no', 'no', 'no', 'no']),
    ];
    // The two ways of writing calm are one feeling: 4.5 of 5. Stretched: 1.5 of 5.
    expect(moods(rows)).toEqual([
      { feeling: 'Calm & Clear', n: 5, share: 0.9 },
      { feeling: 'Stretched', n: 5, share: 0.3 },
    ]);
    expect(moodWords(moods(rows))).toBe(
      'Feeling calm & clear, it came as you hoped in 90% of 5. Feeling stretched, in 30% of 5.',
    );
    expect(moods(rows.slice(0, 4))).toEqual([]);
  });
});

describe('finding', () => {
  const rows = [
    row(
      {
        phase: 'weighing',
        cases: [{ id: 'a', option: 'Stay', for: ['Near the choir'], against: [] }],
      },
      'a',
    ),
    row({ ...old, areaId: 'growth', sure: 80 }, 'b'),
    row({ phase: 'let_go', reason: 'It answered itself' }, 'c'),
    row({ ...old, status: 'Reviewed', lessons: 'Protect an empty evening' }, 'd'),
  ];
  const ids = (more: Partial<typeof everything>) =>
    sieved(rows, { ...everything, ...more }).map((r) => r.id);
  it('looks into reasons, reviews and the end', () => {
    expect(ids({ query: 'choir' })).toEqual(['a']);
    expect(ids({ query: 'evening protect' })).toEqual(['d']);
    expect(ids({ query: 'ANSWERED' })).toEqual(['c']);
    expect(ids({ query: 'nothing like it' })).toEqual([]);
  });
  it('filters by state, area and number together', () => {
    expect(ids({ state: 'open' })).toEqual(['a']);
    expect(ids({ state: 'review' })).toEqual(['b']);
    expect(ids({ state: 'decided' })).toEqual(['b', 'd']);
    expect(ids({ state: 'let_go' })).toEqual(['c']);
    expect(ids({ area: 'growth', sure: '80' })).toEqual(['b']);
    expect(ids({ area: 'growth', sure: '90' })).toEqual([]);
  });
  it('knows where a principle was used', () => {
    const rule = row({ kind: 'principle' }, 'rule');
    const link = { targetPlugin: 'decisions', targetId: 'rule', label: 'Sleep on it' };
    const used = row({ ...old, principles: [link] }, 'u');
    expect(usedIn(rule, [...rows, used]).map((r) => r.id)).toEqual(['u']);
  });
  it('lines up what happened, newest first, without reviews when they are off', () => {
    const p = row({ ...old, reviews: [look('r', '2026-05-20')] });
    expect(line([p]).map((e) => [e.day, e.kind])).toEqual([
      ['2026-05-20', 'Looked back'],
      ['2026-02-14', 'Decided'],
    ]);
    expect(line([p], 'UTC', false)).toHaveLength(1);
  });
});

describe('in a circle', () => {
  const cases = [
    { id: 'a', option: 'Stay' },
    { id: 'b', option: 'Move' },
  ];
  const all = (...ids: string[]) => ids.map((caseId, i) => ({ by: `${i}`, caseId, why: '' }));
  it('says how it leans without naming a winner', () => {
    expect(leaningWords(all('a', 'b', 'a', 'a'), cases)).toBe('3 of 4 lean to Stay.');
    expect(leaningWords(all('b', 'a'), cases)).toBe('You are even between Stay and Move.');
    expect(leaningWords(all('b', 'b'), cases)).toBe('All 2 lean to Move.');
    expect(leaningWords(all('b'), cases)).toBe('One person leans to Move.');
    expect(leaningWords(all('', ''), cases)).toBe('2 wrote something.');
    // An option that was removed is not counted for another one.
    expect(leaningWords(all('gone', 'a'), cases)).toBe('1 of 2 leans to Stay.');
  });
  it('finds the leanings of one decision, each under the name of its writer', () => {
    const mark = (by: string) => ({ by, caseId: 'a', why: '' });
    const marks = { d1_noa: mark('noa'), d1_me: mark('me'), d2_me: mark('me'), d1_x: mark('noa') };
    expect(leaningsOf(marks, 'd1').map((l) => l.by)).toEqual(['me', 'noa']);
  });
});
