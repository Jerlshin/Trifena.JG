import { makeItem } from '@core/data/item';
import type { Mark } from '@core/data/logs';
import {
  atEnd,
  authorKey,
  byLastRead,
  byRank,
  byWork,
  clampTo,
  dailyOf,
  dayWords,
  donesOf,
  type Entry,
  endOf,
  episodesSeen,
  everything,
  finished,
  formatFields,
  formatOf,
  found,
  happened,
  hourWords,
  isAhead,
  leftOf,
  leftWords,
  loanWords,
  monthsOf,
  newWork,
  nothing,
  type Pace,
  paceOf,
  paceWords,
  placed,
  placeWords,
  quotesFile,
  quotesOf,
  type Read,
  type Row,
  ratings,
  ratioOf,
  type Search,
  shelfNames,
  soon,
  standingFor,
  standingIn,
  standingOf,
  timeKey,
  timesOf,
  unitsOf,
  unitsRead,
  type Work,
  withQuotes,
  yearFor,
} from '@plugins/library/engine';
import { addDaysLocalDate as add, type LocalDateString as Day } from '@shared/dates/localDate';
import { describe, expect, it } from 'vitest';

const today = '2026-05-20' as Day;
const work = (patch: Partial<Work> = {}) => newWork('Dune', { total: 412, ...patch });
const row = (patch: Partial<Work> = {}, id = 'dune'): Row => ({
  ...makeItem('me', work(patch)),
  id,
  createdAt: '2026-05-01T08:00:00.000Z',
});
/** Moments as the log writes them, a second apart. */
const at = (n: number) => (Date.UTC(2026, 4, 20) + n * 1000).toString(36);
let n = 0;
const read = (day: string, from: number, to: number, more: Partial<Read> = {}): Read => ({
  key: `dune_me_${day}_${at(n++)}abc`,
  by: 'me',
  day: day as Day,
  unit: 'pages',
  from,
  to,
  ...more,
});

it('calls a format by its newer name only while an older app has not chosen another', () => {
  expect(formatOf({ mediaType: 'Film', kindOf: 'Series' })).toBe('Series');
  expect(formatOf({ mediaType: 'Book', kindOf: 'Series' })).toBe('Book');
  expect(formatOf({ mediaType: 'Podcast' })).toBe('Podcast');
  expect(formatFields('Paper')).toEqual({ mediaType: 'Article', kindOf: 'Paper' });
  expect(formatFields('Book')).toEqual({ mediaType: 'Book', kindOf: undefined });
  expect(unitsOf('Series')).toEqual(['episodes', 'percent']);
  expect(unitsOf('Film', 'scenes')).toEqual(['percent', 'minutes', 'scenes']);
  expect(shelfNames.Shelved).toBe('Put aside');
});
it('says a place in the words of its format', () => {
  expect(placeWords(work(), 212)).toBe('Page 212 of 412');
  expect(placeWords(work({ total: 0 }), 212)).toBe('Page 212');
  expect(placeWords(newWork('Talk', formatFields('Talk')), 45)).toBe('45%');
  expect(placeWords({ unit: 'lessons', total: 14 }, 9)).toBe('9 of 14 lessons');
  expect(placeWords({ unit: 'chapters', total: 0 }, 1)).toBe('1 chapter');
  expect(placeWords({ unit: 'episodes', total: 20, season: 2, episode: 4 }, 12)).toBe(
    'Season 2, episode 4',
  );
  expect(ratioOf({ total: 0 }, 40)).toBeUndefined();
  expect(ratioOf({ total: 200 }, 50)).toBe(0.25);
  expect(atEnd({ total: 0 }, 0)).toBe(false);
  expect(atEnd({ total: 412 }, 412)).toBe(true);
  expect([
    clampTo({ total: 412 }, 900),
    clampTo({ total: 0 }, 900),
    clampTo({ total: 5 }, -3),
  ]).toEqual([412, 900, 0]);
});
it('counts episodes across seasons without knowing how long a season is', () => {
  const none = { progress: 0 };
  expect(episodesSeen(none, 1, 3)).toBe(3);
  // Eight seen in season one, then the third of season two: eleven.
  expect(episodesSeen({ progress: 8, season: 1, episode: 8 }, 2, 3)).toBe(11);
  expect(episodesSeen({ progress: 11, season: 2, episode: 3 }, 2, 5)).toBe(13);
  // A correction in the same season, and back to the first one.
  expect(episodesSeen({ progress: 13, season: 2, episode: 5 }, 2, 4)).toBe(12);
  expect(episodesSeen({ progress: 12, season: 2, episode: 4 }, 1, 6)).toBe(6);
});

it('is wanted on the day it goes back, and on no other', () => {
  expect(soon(work())).toBeUndefined();
  expect(soon(work({ borrowed: { from: 'City library' } }))).toBeUndefined();
  expect(soon(work({ borrowed: { from: 'City library', until: '2026-06-01' } }))).toBe(
    '2026-06-01',
  );
  expect(soon(work({ borrowed: { from: 'City library', until: 'soon' } }))).toBeUndefined();
});
it('says when a loan goes back from two weeks before', () => {
  const loan = (until: string) => loanWords({ borrowed: { from: 'City library', until } }, today);
  expect(loan(add(today, 2))).toBe('Goes back on Friday');
  expect(loan(add(today, 15))).toBeUndefined();
  expect(loan(add(today, -1))).toBe('Was to go back yesterday');
  expect(loanWords({}, today)).toBeUndefined();
});
it('says finished once, and never for an edit, an undo or a reading of years ago', () => {
  const reading = work({ status: 'In Progress', progress: 400 });
  const done = work({ status: 'Finished', finishedOn: today, times: 1 });
  expect(finished(reading, done)).toBe(true);
  expect(happened(reading, done)).toEqual(['book.finished']);
  expect(finished(done, { ...done, rating: 4 })).toBe(false);
  expect(finished(done, reading)).toBe(false);
  expect(finished(undefined, done)).toBe(false);
  // Another time in 2015 was written down. Then it was read again and finished today.
  const more = { ...done, times: 2 };
  expect(happened(done, more)).toEqual([]);
  expect(finished(done, { ...more, finishedOn: add(today, 9) })).toBe(true);
  // An app from before v3 saves the same change without counting it.
  expect(finished(reading, { ...reading, status: 'Finished' })).toBe(true);
});

it('puts what is written in one moment in the order it was written', () => {
  const keys = Array.from({ length: 40 }, () => timeKey('dune', 'me'));
  expect([...keys].sort()).toEqual(keys);
});
describe('the log', () => {
  const marks: Record<string, Mark<Entry>> = {
    [`dune_me_2026-05-18_${at(1)}abc`]: { by: 'me', from: 0, to: 30 },
    [`dune_me_2026-05-19_${at(2)}abc`]: { by: 'me', from: 30, to: 60, mins: 50 },
    [`dune_maya_2026-05-19_${at(3)}abc`]: { by: 'maya', from: 0, to: 200 },
    [`dune_me_f${at(0)}abc`]: { by: 'me', start: '2019-01-01', end: '2019', rating: 5 },
    [`film_me_2026-05-19_${at(4)}abc`]: { by: 'me', from: 0, to: 90, unit: 'minutes' },
    nonsense: { by: 'me', from: 0, to: 1 },
    'dune_me_2026-13-45_x': { by: 'me', from: 0, to: 1 },
  };
  const past = byWork(marks);
  it('is read by work, oldest first, and passes over what it cannot read', () => {
    expect([...past.keys()]).toEqual(['dune', 'film']);
    const dune = past.get('dune');
    expect(dune?.reads.map((r) => [r.by, r.day, r.from, r.to, r.unit])).toEqual([
      ['me', '2026-05-18', 0, 30, 'pages'],
      ['me', '2026-05-19', 30, 60, 'pages'],
      ['maya', '2026-05-19', 0, 200, 'pages'],
    ]);
    expect(dune?.times.map((t) => t.end)).toEqual(['2019']);
    expect(past.get('film')?.reads[0]?.unit).toBe('minutes');
  });
  it('gives everyone in a circle a place of their own', () => {
    const item = row({ status: 'In Progress', progress: 200 });
    const dune = past.get('dune') ?? nothing;
    expect(standingFor(item, dune, 'me', true)).toMatchObject({
      status: 'In Progress',
      progress: 60,
      startedOn: '2026-05-18',
    });
    expect(standingFor(item, dune, 'maya', true).progress).toBe(200);
    expect(standingFor(item, dune, 'sam', true)).toMatchObject({ progress: 0, mine: false });
    // In Mine the record itself says it.
    expect(standingFor(item, dune, 'me', false).progress).toBe(200);
    // A record from before there was a log holds one place for everybody.
    expect(standingFor(item, nothing, 'sam', true).progress).toBe(200);
  });
  it('knows who has finished, who began again, and who put it aside', () => {
    const made = Date.UTC(2026, 4, 20) / 1000;
    const stamped = (s: number) => `${((made + s) * 1000).toString(36)}abc`;
    const done = byWork({
      [`dune_me_2026-05-19_${stamped(1)}`]: { by: 'me', from: 0, to: 300 },
      [`dune_me_f${stamped(2)}`]: { by: 'me', end: '2026-05-20', rating: 4 },
      [`dune_maya_2026-05-20_${stamped(3)}`]: { by: 'maya', from: 0, to: 80 },
    }).get('dune');
    const item = row({ status: 'Finished', finishedOn: today });
    expect(standingIn(item, done ?? nothing, 'me')).toMatchObject({
      status: 'Finished',
      rating: 4,
      finishedOn: today,
      progress: 412,
    });
    expect(standingIn(item, done ?? nothing, 'maya')).toMatchObject({
      status: 'In Progress',
      progress: 80,
    });
    const again = byWork({
      [`dune_me_2026-05-20_${stamped(1)}`]: { by: 'me', from: 0, to: 412 },
      [`dune_me_f${stamped(2)}`]: { by: 'me', end: '2026-05-20', rating: 4 },
      [`dune_me_f${stamped(3)}`]: { by: 'me', start: '2026-05-20' },
    }).get('dune');
    // On the same day, and still from the first page.
    expect(standingIn(row({ status: 'In Progress' }), again ?? nothing, 'me')).toMatchObject({
      status: 'In Progress',
      progress: 0,
      startedOn: '2026-05-20',
    });
    expect(standingIn(row({ status: 'Shelved' }), again ?? nothing, 'me')?.status).toBe('Shelved');
  });
  it('keeps every time it was read, also one only the record knows', () => {
    const dune = past.get('dune') ?? nothing;
    const item = row({ status: 'Finished', finishedOn: '2026-05-19', rating: 3 });
    expect(timesOf(item, dune).map((t) => [t.end, t.rating, !!t.key])).toEqual([
      ['2019', 5, true],
      ['2026-05-19', 3, false],
    ]);
    expect(timesOf(row({ status: 'Finished', finishedYear: 2019 }), dune)).toHaveLength(1);
    expect(timesOf(row(), nothing)).toEqual([]);
    expect(endOf({})).toBe('');
    expect(yearFor({ end: '2019' }, today)).toBe('2019');
    expect(yearFor({ end: '' }, today)).toBe('2026');
    expect(yearFor({ start: '2024-12-30' }, today)).toBe('2024');
  });
});

describe('pace', () => {
  // By hand: 24 + 36 + 12 = 72 pages on 3 days, 9 days from the first to today.
  const reads = [read('2026-05-12', 0, 24), read('2026-05-15', 24, 60), read('2026-05-20', 60, 72)];
  it('counts days with reading, and the days between them', () => {
    const pace = paceOf(reads, 'pages', today) as Pace;
    expect(pace).toMatchObject({ days: 3, sum: 72, perDay: 24, even: 8 });
    expect(pace.week).toBeCloseTo((3 / 9) * 7);
    expect(pace.perHour).toBeUndefined();
    expect(paceWords(pace, 'pages')).toBe('24 pages on days you read, 2 days a week');
    // 412 - 72 = 340 pages at 8 a day are 43 days: 2 July.
    expect(leftOf(work(), 72, pace, today)).toEqual({ amount: 340, day: '2026-07-02' });
  });
  it('says nothing from fewer than three days, another measure, or long ago', () => {
    expect(paceOf(reads.slice(1), 'pages', today)).toBeUndefined();
    expect(paceOf(reads, 'minutes', today)).toBeUndefined();
    expect(paceOf(reads, 'pages', add(today, 88))).toBeUndefined();
    const three = [
      read('2026-05-18', 0, 10),
      read('2026-05-19', 10, 20),
      read('2026-05-20', 20, 30),
    ];
    // Three evenings in a row are no proof of a page every day.
    expect(paceOf(three, 'pages', today)?.week).toBe(3);
  });
  it('knows hours once the time was noted on three days', () => {
    const timed = [
      read('2026-05-12', 0, 24, { mins: 48 }),
      read('2026-05-15', 24, 60, { mins: 72 }),
      read('2026-05-20', 60, 72, { mins: 24 }),
    ];
    const pace = paceOf(timed, 'pages', today) as Pace;
    // 72 pages in 144 minutes are 30 an hour, so 340 pages take a little over 11 hours.
    expect(pace.perHour).toBe(30);
    const left = leftOf(work(), 72, pace, today);
    expect(left?.hours).toBeCloseTo(11.33, 1);
    expect(left && leftWords(work(), left, today)).toMatch(
      /^About 11 h left\. At your usual pace, done around .*(2 Jul|Jul 2)\.$/,
    );
    expect([hourWords(0.4), hourWords(1.6), hourWords(5.2)]).toEqual(['25 min', '1.5 h', '5 h']);
  });
  it('takes a slip back, and lets a correction in one work take nothing from another', () => {
    const slip = [read('2026-05-20', 60, 300), read('2026-05-20', 300, 72)];
    expect([...dailyOf(slip)]).toEqual([['2026-05-20', 12]]);
    const other = read('2026-05-20', 0, 40, { key: `tide_me_2026-05-20_${at(999)}abc` });
    expect([...dailyOf([read('2026-05-20', 72, 60), other])]).toEqual([['2026-05-20', 40]]);
    expect(unitsRead([...slip, read('2026-05-19', 0, 5, { unit: 'minutes' })])).toEqual([
      'pages',
      'minutes',
    ]);
  });
  it('says near days by their name, and gives no date a year away', () => {
    expect(dayWords(today, today)).toBe('today');
    expect(dayWords(add(today, 1), today)).toBe('tomorrow');
    expect(dayWords(add(today, 2), today)).toBe('on Friday');
    const slow = { days: 3, sum: 3, perDay: 1, week: 0.5, even: 0.1 };
    const left = leftOf(work(), 0, slow, today);
    expect(left?.day).toBeUndefined();
    expect(left && leftWords(work(), left, today)).toBe(
      '412 pages left. At your usual pace that is more than a year.',
    );
    expect(leftOf(work({ total: 0 }), 50, slow, today)).toBeUndefined();
  });
});

describe('shelves', () => {
  it('puts what was read last on top, whatever was edited since', () => {
    const a = { ...row({ activity: { '2026-05-10': 1 } }, 'a'), updatedAt: '2026-05-20T09:00:00Z' };
    const b = { ...row({ activity: { '2026-05-19': 1 } }, 'b'), updatedAt: '2026-05-19T09:00:00Z' };
    expect([a, b].sort(byLastRead).map((r) => r.id)).toEqual(['b', 'a']);
  });
  const ids = (rows: Row[], changes: Map<string, number>) =>
    rows
      .map((r) => {
        const rank = changes.get(r.id);
        return rank === undefined ? r : { ...r, payload: { ...r.payload, rank } };
      })
      .sort(byRank)
      .map((r) => r.id)
      .join('');
  it('moves one work on the list and writes no more than it must', () => {
    const rows = ['a', 'b', 'c', 'd'].map((id, i) => row({ rank: (i + 1) * 1024 }, id));
    const up = placed(rows, 3, 0);
    expect([ids(rows, up), up.size]).toEqual(['dabc', 1]);
    const down = placed(rows, 0, 2);
    expect([ids(rows, down), down.size]).toEqual(['bcad', 1]);
    expect(placed(rows, 1, 1).size).toBe(0);
    expect(placed(rows, 9, 1).size).toBe(0);
  });
  it('places works that nobody has placed, and finds room when two numbers touch', () => {
    const rows = ['a', 'b', 'c'].map((id) => row({}, id)).sort(byRank);
    expect(ids(rows, placed(rows, 0, 2))).toBe('bca');
    expect(ids(rows, placed(rows, 2, 0))).toBe('cab');
    expect(placed(rows, 2, 0).size).toBe(1);
    const close = [row({ rank: 1 }, 'a'), row({ rank: 1 + 1e-7 }, 'b'), row({ rank: 5 }, 'c')];
    expect(ids(close, placed(close, 2, 1))).toBe('acb');
  });
  const shelf = [
    row(
      {
        creator: 'Frank Herbert',
        tags: ['desert'],
        rating: 5,
        status: 'Finished',
        finishedOn: '2026-02-03',
      },
      'dune',
    ),
    {
      ...row({}, 'tide'),
      payload: newWork('Tide Tables', { creator: 'Herbert, Frank', total: 90 }),
    },
    {
      ...row({}, 'glass'),
      payload: newWork('Glass Garden', {
        ...formatFields('Series'),
        creator: 'Zoë Ahn',
        status: 'Finished',
        finishedYear: 2019,
        rating: 3,
        quotes: ['A lamp left on for the moths'],
      }),
    },
  ].map((item) => ({ item, now: standingOf(item) }));
  const names = (search: Partial<Search>, quotes = true) =>
    found(shelf, { ...everything, ...search }, quotes).map((s) => s.item.id);
  it('finds by title, author, tag and quote', () => {
    expect(names({ text: 'dun' })).toEqual(['dune']);
    expect(names({ text: 'herbert frank' }).sort()).toEqual(['dune', 'tide']);
    expect(names({ text: 'zoe' })).toEqual(['glass']);
    expect(names({ text: 'desert' })).toEqual(['dune']);
    expect(names({ text: 'moths' })).toEqual(['glass']);
    expect(names({ text: 'moths' }, false)).toEqual([]);
    expect(names({ author: 'Frank Herbert' }).sort()).toEqual(['dune', 'tide']);
    expect(authorKey('Le Guin, Ursula')).toBe(authorKey('Ursula Le Guin'));
    expect(names({ format: 'Series' })).toEqual(['glass']);
    expect(names({ format: 'Film' })).toEqual([]);
    expect(names({ rating: 4 })).toEqual(['dune']);
  });
  it('sorts by day, title, author, length and rating', () => {
    expect(names({ sort: 'Newest' })).toEqual(['tide', 'dune', 'glass']);
    expect(names({ sort: 'Title' })).toEqual(['dune', 'glass', 'tide']);
    expect(names({ sort: 'Author' })[0]).toBe('glass');
    expect(names({ sort: 'Length' })).toEqual(['dune', 'tide', 'glass']);
    expect(names({ sort: 'Rating' })).toEqual(['dune', 'glass', 'tide']);
  });
  it('counts a year by hand: works by month, their pages, and what has no month', () => {
    const more = [...shelf, ...shelf.slice(0, 1)];
    const dones = donesOf(more, new Map(), 'me');
    const { works, pages, undated } = monthsOf(dones, '2026');
    expect([works[1], pages[1], undated]).toEqual([2, 824, 0]);
    expect(monthsOf(dones, '2019')).toMatchObject({ undated: 1 });
    // 5 + 5 stars on two books, 3 on one series.
    expect(ratings(more)).toEqual([
      { format: 'Book', count: 2, average: 50 },
      { format: 'Series', count: 1, average: 30 },
    ]);
  });
});

describe('quotes', () => {
  it('keeps those an older app added, and none that was changed or taken away since', () => {
    const own = [{ id: 'a', text: 'One lamp', page: 12 }];
    expect(
      quotesOf({ quotes: ['One lamp', 'Two lamps'], quoteList: own }).map((q) => q.text),
    ).toEqual(['One lamp', 'Two lamps']);
    // The text was corrected on another device, whose list of texts lost against this one.
    expect(quotesOf({ quotes: ['One lmap'], quoteList: own })).toEqual(own);
    expect(quotesOf({ quotes: ['Only here'] })).toEqual([{ id: 'old-0-9', text: 'Only here' }]);
    const next = withQuotes(quotesOf({ quotes: ['Only here'] }));
    expect(next.quotes).toEqual(['Only here']);
    expect(next.quoteList?.[0]?.id).not.toMatch(/^old-/);
  });
  it('covers what lies ahead of a reader, and never what they kept themselves', () => {
    const quote = { id: 'q', text: 'The door was open', page: 200, who: 'maya' };
    const reading = { status: 'In Progress', progress: 120 } as const;
    expect(isAhead(quote, work(), reading, 'me')).toBe(true);
    expect(isAhead(quote, work(), reading, 'maya')).toBe(false);
    expect(isAhead(quote, work(), { ...reading, progress: 200 }, 'me')).toBe(false);
    expect(isAhead(quote, work(), { status: 'Finished', progress: 0 }, 'me')).toBe(false);
    expect(isAhead({ ...quote, page: undefined }, work(), reading, 'me')).toBe(false);
  });
  it('writes one page for each work', () => {
    const quoteList = [
      { id: 'a', text: 'One lamp\nand a chair', page: 12, remark: 'My grandmother’s room' },
      { id: 'b', text: 'Salt' },
    ];
    expect(quotesFile({ title: 'Dune', creator: 'F. H.', ...withQuotes(quoteList) })).toBe(
      '# Dune\n\nF. H.\n\n> One lamp\n> and a chair\n\nPage 12\n\nMy grandmother’s room\n\n---\n\n> Salt\n',
    );
  });
});
