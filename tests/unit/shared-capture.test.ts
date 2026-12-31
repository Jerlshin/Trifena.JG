import {
  type Found,
  findArea,
  findClock,
  findClocks,
  findDay,
  findDays,
  findDistance,
  findHours,
  findLinks,
  findMoney,
  findPeople,
  findPriority,
  findQuantity,
  findRepeat,
  findSpan,
  findTags,
  guard,
  splitList,
  without,
} from '@shared/capture/index';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { describe, expect, it } from 'vitest';

/** A Wednesday. */
const today = '2026-12-30';
const value = <T>(found: Found<T> | null) => found?.value ?? null;
/** Words that sit on every object. None of them may match or throw. */
const inherited = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];

describe('days', () => {
  it.each<[string, string | null, string?]>([
    ['call bank today', '2026-12-30', 'call bank'],
    ['film tonight', '2026-12-30', 'film'],
    ['tomorrow swim', '2026-12-31', 'swim'],
    ['coffee yesterday', '2026-12-29', 'coffee'],
    ['the day after tomorrow pack', '2027-01-01', 'pack'],
    ['call mom sun', '2027-01-03', 'call mom'],
    ['wed lunch with Sam', '2027-01-06', 'lunch with Sam'],
    ['next fri dentist', '2027-01-08', 'dentist'],
    ['report by friday please', '2027-01-01', 'report please'],
    ['paint the fence on sat with Ana', '2027-01-02', 'paint the fence with Ana'],
    ['event dentist fri 14:00 45m', '2027-01-01'],
    ['call bank fri 10:00 #admin !high 15m every month', '2027-01-01'],
    ['dinner fri: lasagne', '2027-01-01', 'dinner: lasagne'],
    ['this weekend hike', '2027-01-02', 'hike'],
    ['water plants in 3d', '2027-01-02', 'water plants'],
    ['water plants in 3 days', '2027-01-02', 'water plants'],
    ['review in 2 weeks', '2027-01-13', 'review'],
    ['review in a week', '2027-01-06', 'review'],
    ['renew in one month', '2027-01-30', 'renew'],
    ['party 12 May', '2027-05-12', 'party'],
    ['party May 12th', '2027-05-12', 'party'],
    ['party on the 1st of Jan', '2027-01-01', 'party'],
    ['party 12 May 2027', '2027-05-12', 'party'],
    ['party Wed, 12 May 2027', '2027-05-12', 'party'],
    ['2027-03-04 visa', '2027-03-04', 'visa'],
    ['goal: read 24 books by 31 Dec', '2026-12-31', 'goal: read 24 books'],
    ['party 29 Feb', '2028-02-29', 'party'],
    // Not days.
    ['Buy sun cream', null],
    ['buy sun cream tomorrow', '2026-12-31', 'buy sun cream'],
    ['sun cream', null],
    ['spent 5 on sun cream', null],
    ['sun-dried tomatoes', null],
    ['read The Sun', null],
    ['he sat down', null],
    ['our wed plans changed', null],
    ['I may be late', null],
    ['30 February', null],
    ['2026-02-30', null],
    ['[[12 May]] notes', null],
    ['#friday', null],
    ['@Sun is here', null],
    ['Swim 800m', null],
    ['every mon and thu gym', null],
    ['', null],
  ])('%s', (text, day, rest) => {
    const found = findDay(text, today);
    expect(value(found)).toBe(day);
    if (rest !== undefined) expect(without(text, found)).toBe(rest);
  });

  it('says where the piece stands', () => {
    expect(findDay('Swim tomorrow', today)).toEqual({
      value: '2026-12-31',
      start: 5,
      end: 13,
      text: 'tomorrow',
    });
  });

  it('never takes a bare weekday for today, and looks back when asked', () => {
    expect(value(findDay('gym wed', today))).toBe('2027-01-06');
    expect(value(findDay('met Sam wed', today, { past: true }))).toBe('2026-12-23');
    expect(value(findDay('met Sam fri', today, { past: true }))).toBe('2026-12-25');
    expect(value(findDay('lunch 12 May', today, { past: true }))).toBe('2026-05-12');
    expect(value(findDay('met Sam 3 days ago', today))).toBe('2026-12-27');
  });

  it('reads "next" as the coming calendar week of the reader', () => {
    expect(value(findDay('next sun', '2026-12-28'))).toBe('2027-01-10');
    expect(value(findDay('next sun', '2026-12-28', { weekStart: 'sunday' }))).toBe('2027-01-03');
    expect(value(findDay('this weekend', '2027-01-03'))).toBe('2027-01-03');
  });

  it.each<[string, [string, string] | null]>([
    ['trip Lisbon 12-18 May', ['2027-05-12', '2027-05-18']],
    ['trip Lisbon May 12-18', ['2027-05-12', '2027-05-18']],
    ['28 Apr - 3 May', ['2027-04-28', '2027-05-03']],
    ['28 Apr to 3 May 2028', ['2028-04-28', '2028-05-03']],
    ['28 Dec - 3 Jan', ['2026-12-28', '2027-01-03']],
    ['28 Dec 2027 - 3 Jan 2028', ['2027-12-28', '2028-01-03']],
    ['2027-05-12 to 2027-05-18', ['2027-05-12', '2027-05-18']],
    ['2027-05-18 to 2027-05-12', null],
    ['18-12 May', null],
    ['pages 12-18', null],
    ['12 May', null],
  ])('range: %s', (text, days) => {
    const found = value(findDays(text, today));
    expect(found && [found.from, found.to]).toEqual(days);
  });
});

describe('times', () => {
  it.each<[string, string | null, string?]>([
    ['Dentist 14:30', '14:30', 'Dentist'],
    ['tea 5pm', '17:00', 'tea'],
    ['tea at 5:30 pm', '17:30', 'tea'],
    ['12am', '00:00'],
    ['12pm', '12:00'],
    ['lunch at 7.30', '07:30', 'lunch'],
    ['Essen um 7.30', '07:30', 'Essen'],
    ['lunch at noon', '12:00', 'lunch'],
    ['leave by midnight', '00:00', 'leave'],
    ['coffee 4.50 EUR', null],
    ['coffee €4.50', null],
    ['version 7.30', null],
    ['ran 7.30 km', null],
    ['25:00', null],
    ['12:75', null],
    ['midnight snack', null],
    ['14:00-15:30', null],
    ['spent 12', null],
  ])('%s', (text, time, rest) => {
    const found = findClock(text);
    expect(value(found)).toBe(time);
    if (rest !== undefined) expect(without(text, found)).toBe(rest);
  });

  it.each<[string, [string, string] | null]>([
    ['slept 23:10-6:40', ['23:10', '06:40']],
    ['call 14:00 to 15:30', ['14:00', '15:30']],
    ['5-6pm', ['17:00', '18:00']],
    ['11-1pm', ['11:00', '13:00']],
    ['10pm-6am', ['22:00', '06:00']],
    ['John 3:16-18', null],
    ['1 Cor 13:4-7', null],
    ['Luke 10:15-20', null],
    ['pages 9-17', null],
    ['2027-03-04', null],
  ])('two: %s', (text, times) => {
    const found = value(findClocks(text));
    expect(found && [found.from, found.to]).toEqual(times);
  });
});

describe('lengths and distances', () => {
  it.each<[string, number | null]>([
    ['25m', 25],
    ['25 min', 25],
    ['90 minutes', 90],
    ['15 minutes stretching', 15],
    ['1h', 60],
    ['1h30', 90],
    ['1 h 30 min', 90],
    ['1.5h', 90],
    ['1,25 hours', 75],
    ['Swim 800m tomorrow', null],
    ['walked 800 m', null],
    ['500 min', null],
    ['25 mice', null],
    ['log reading 20', null],
  ])('span: %s', (text, minutes) => expect(value(findSpan(text))).toBe(minutes));

  it('takes other limits and plain numbers when asked', () => {
    expect(value(findSpan('fast 16h', { max: 1440 }))).toBe(960);
    expect(value(findSpan('log reading 20', { bare: true }))).toBe(20);
    expect(value(findSpan('log reading 900', { bare: true }))).toBeNull();
    expect(value(findSpan('read 20 pages', { bare: true }))).toBeNull();
  });

  it.each<[string, number | null]>([
    ['ran 5 km 28 min', 5000],
    ['ran 5km', 5000],
    ['ran 5,5 km', 5500],
    ['ran 10.250 km', 10250],
    ['Swim 800m tomorrow', 800],
    ['walked 800 m', 800],
    ['walked 1.200 m', 1200],
    ['walked 40m', null],
    ['walked 25 m', 25],
    ['5 miles', null],
  ])('distance: %s', (text, metres) => expect(value(findDistance(text))).toBe(metres));

  it.each<[string, number | null]>([
    ['slept 7:30', 450],
    ['7:30', 450],
    ['slept 7.5h', 450],
    ['slept 7,5h', 450],
    ['slept 7h30', 450],
    ['slept 8', 480],
    ['slept 10h', 600],
    ['slept 23:10-6:40', null],
    ['slept 25:00', null],
    ['slept badly', null],
  ])('sleep: %s', (text, minutes) => expect(value(findHours(text))).toBe(minutes));
});

describe('money', () => {
  it.each<[string, number, string]>([
    ['€12', 1200, 'EUR'],
    ['12 EUR', 1200, 'EUR'],
    ['12 eur', 1200, 'EUR'],
    ['12,50 €', 1250, 'EUR'],
    ['€4.50 coffee yesterday', 450, 'EUR'],
    ['$4.50', 450, 'USD'],
    ['1.250,00 €', 125000, 'EUR'],
    ['1,250.00 EUR', 125000, 'EUR'],
    ["1'250 CHF", 125000, 'CHF'],
    ['1 250,00 €', 125000, 'EUR'],
    ['€1.250', 125000, 'EUR'],
    ['₹1,00,000', 10000000, 'INR'],
    ['Rs. 500', 50000, 'INR'],
    ['¥1200', 1200, 'JPY'],
    ['1.200 JPY', 1200, 'JPY'],
    ['KWD 1.250', 1250, 'KWD'],
    ['12,5 KWD', 12500, 'KWD'],
    ['$12 CAD', 1200, 'CAD'],
    ['€12/month', 1200, 'EUR'],
  ])('%s', (text, minorUnits, currency) =>
    expect(value(findMoney(text, 'EUR'))).toEqual({ minorUnits, currency }),
  );

  it.each([
    '15 minutes stretching',
    'spent 12 for lunch',
    'Dentist 14:30',
    '12,50 kr',
    '12 BBQ ribs',
    '5 CNY',
    'php 8 course',
    '€1.2345',
    '12 all in',
    'room 12',
  ])('is not money: %s', (text) => expect(findMoney(text, 'EUR')).toBeNull());

  it.each<[string, number | null, string?]>([
    ['spent 12 for lunch', 1200],
    ['spent 12 lunch', 1200],
    ['got 200 refund', 20000],
    ['spent 18.50 EUR coffee #kyoto', 1850],
    ['spent 1.250 rent', 125000],
    ['bought 2 books for 30', 3000],
    ['bought 2 coffees 7.40', 740],
    ['moved 100 to savings', 10000],
    ['spent 12 cad lunch', 1200, 'CAD'],
    ['spent 15 minutes stretching', null],
    ['spent 3 days there', null],
    ['spent 5 CNY', null],
    ['spent 50 kr', null],
  ])('after a verb: %s', (text, minorUnits, currency = 'EUR') =>
    expect(value(findMoney(text, 'EUR', { bare: true }))).toEqual(
      minorUnits && { minorUnits, currency },
    ),
  );

  it('lets the home currency decide a sign that several share', () => {
    expect(value(findMoney('12,50 kr', 'SEK'))).toEqual({ minorUnits: 1250, currency: 'SEK' });
    expect(value(findMoney('12,50 kr', 'DKK'))?.currency).toBe('DKK');
    expect(value(findMoney('500 kr', 'ISK'))).toEqual({ minorUnits: 500, currency: 'ISK' });
    expect(value(findMoney('$5', 'AUD'))?.currency).toBe('AUD');
    expect(value(findMoney('$5', 'SEK'))?.currency).toBe('USD');
  });

  it('keeps 0, 2 and 3 decimals of a home currency', () => {
    const bare = { bare: true };
    expect(value(findMoney('spent 1200', 'JPY', bare))?.minorUnits).toBe(1200);
    expect(findMoney('spent 12.50', 'JPY', bare)).toBeNull();
    expect(value(findMoney('spent 12.5', 'USD', bare))?.minorUnits).toBe(1250);
    expect(value(findMoney('spent 1.250', 'KWD', bare))?.minorUnits).toBe(1250);
  });

  it('knows every currency of the ledger and no other', () => {
    for (const code of Object.keys(ISO_4217_CURRENCIES))
      expect(value(findMoney(`5 ${code}`, 'EUR'))?.currency).toBe(code);
    expect(findMoney('5 XYZ', 'EUR')).toBeNull();
  });
});

describe('repeats', () => {
  it.each<[string, object | null, string?]>([
    ['meditate daily', { n: 1, unit: 'day' }, 'meditate'],
    ['meditate every day', { n: 1, unit: 'day' }, 'meditate'],
    ['bins every monday', { n: 1, unit: 'week', days: [0] }, 'bins'],
    ['gym every mon and thu', { n: 1, unit: 'week', days: [0, 3] }, 'gym'],
    ['gym every thu, mon & sat', { n: 1, unit: 'week', days: [0, 3, 5] }, 'gym'],
    ['run weekdays', { n: 1, unit: 'week', days: [0, 1, 2, 3, 4] }, 'run'],
    ['bins every 2 weeks', { n: 2, unit: 'week' }, 'bins'],
    ['bins every other week on fri', { n: 2, unit: 'week', days: [4] }, 'bins'],
    ['rent monthly', { n: 1, unit: 'month' }, 'rent'],
    ['rent monthly on the 31st', { n: 1, unit: 'month' }, 'rent'],
    ['rent every month on the last day', { n: 1, unit: 'month', last: true }, 'rent'],
    ['club every month on the second tuesday', { n: 1, unit: 'month', nth: { week: 2, day: 1 } }],
    ['club second tue of every month', { n: 1, unit: 'month', nth: { week: 2, day: 1 } }, 'club'],
    ['club last fri of each month', { n: 1, unit: 'month', nth: { week: -1, day: 4 } }, 'club'],
    ['taxes yearly', { n: 1, unit: 'year' }, 'taxes'],
    ['taxes quarterly', { n: 3, unit: 'month' }, 'taxes'],
    ['chore clean oven every 90 days', { n: 90, unit: 'day' }, 'chore clean oven'],
    ['filter 10 days after', { n: 10, unit: 'day', after: true }, 'filter'],
    ['filter every 10 days after done', { n: 10, unit: 'day', after: true }, 'filter'],
    ['bins every monday until 12 May', { n: 1, unit: 'week', days: [0], until: '2027-05-12' }],
    ['pills every day for 5 times', { n: 1, unit: 'day', count: 5 }, 'pills'],
    ['weekly review', null],
    ['read the daily news', null],
    ['the last day of the month', null],
    ['call 10 days after the exam', null],
    ['every 0 days', null],
    ['everyday carry', null],
  ])('%s', (text, rule, rest) => {
    const found = findRepeat(text, today);
    expect(value(found)).toEqual(rule);
    if (rest !== undefined) expect(without(text, found)).toBe(rest);
  });

  it('names the first day and the day of the month', () => {
    expect(findRepeat('rent monthly on the 31st', today)).toMatchObject({
      first: '2026-12-31',
      anchor: 31,
    });
    expect(findRepeat('gym every mon and thu', today)?.first).toBe('2026-12-31');
    expect(findRepeat('gym daily', today)?.first).toBe(today);
    expect(findRepeat('club second tue of every month', today)?.first).toBe('2027-01-12');
  });
});

describe('amounts of things', () => {
  it.each<[string, number | null, string?, string?]>([
    ['2x milk', 2000, undefined, 'milk'],
    ['2 x milk', 2000, undefined, 'milk'],
    ['milk x2', 2000, undefined, 'milk'],
    ['2 bread', 2000, undefined, 'bread'],
    ['2 lemons', 2000, undefined, 'lemons'],
    ['eggs 6', 6000, undefined, 'eggs'],
    ['500 g flour', 500000, 'g', 'flour'],
    ['500g flour', 500000, 'g', 'flour'],
    ['flour 1.000 g', 1000000, 'g', 'flour'],
    ['1 l', 1000, 'l', ''],
    ['1/2 onion', 500, undefined, 'onion'],
    ['½ onion', 500, undefined, 'onion'],
    ['1½ l milk', 1500, 'l', 'milk'],
    ['1 1/2 cups of sugar', 1500, 'cup', 'sugar'],
    ['1,5 kg potatoes', 1500, 'kg', 'potatoes'],
    ['1.5 kg potatoes', 1500, 'kg', 'potatoes'],
    ['0,125 kg butter', 125, 'kg', 'butter'],
    ['1.250 kg flour', 1250, 'kg', 'flour'],
    ['2 cans of tuna', 2000, 'can', 'tuna'],
    ['1 can opener', 1000, undefined, 'can opener'],
    ['milk', null],
    ['milk for 7 days', null],
    ['24/7 shop', null],
    ['0 eggs', null],
  ])('%s', (text, qty, unit, rest) => {
    const found = findQuantity(text);
    expect(value(found)).toEqual(qty && (unit ? { qty, unit } : { qty }));
    if (rest !== undefined) expect(without(text, found)).toBe(rest);
  });

  it.each<[string, string[]]>([
    ['milk, eggs and 2 bread', ['milk', 'eggs', '2 bread']],
    ['milk, 6 eggs, bread', ['milk', '6 eggs', 'bread']],
    ['1,5 kg potatoes, salt & pepper', ['1,5 kg potatoes', 'salt', 'pepper']],
    ['mac and cheese; tea', ['mac and cheese', 'tea']],
    ['eggs (large, brown), and jam', ['eggs (large, brown)', 'jam']],
    ['- milk\n- eggs\n', ['milk', 'eggs']],
    ['brandy', ['brandy']],
    [' , ', []],
  ])('list: %s', (text, parts) => expect(splitList(text)).toEqual(parts));
});

describe('marks', () => {
  const text = 'a #Home #12 me@site.com #über ~Health ~5 @Maya and @Jo-Ann [[Big Plan]] [[ ]] !low';
  const values = (found: Found<string>[]) => found.map((f) => f.value);

  it('reads tags, area, people and links', () => {
    expect(values(findTags(text))).toEqual(['home', 'über']);
    expect(value(findArea(text))).toBe('health');
    expect(values(findPeople(text))).toEqual(['Maya', 'Jo-Ann']);
    expect(values(findLinks(text))).toEqual(['Big Plan']);
    expect(findTags('[[C #sharp]] https://a.b/#part')).toEqual([]);
  });

  it.each<[string, string | null]>([
    ['x !high', 'high'],
    ['x !urgent', 'high'],
    ['x !1', 'high'],
    ['x !2', 'normal'],
    ['x !normal', 'normal'],
    ['x !3', 'low'],
    ['x !4', null],
    ['x !highest', null],
    ['wow!high', null],
  ])('priority: %s', (source, priority) => expect(value(findPriority(source))).toBe(priority));
});

describe('taking pieces out', () => {
  it('removes everything a task line said about itself', () => {
    const text = 'call bank on fri at 10:00 #admin !high for 15m every month';
    const repeat = findRepeat(text, today);
    const pieces = [
      findDay(text, today),
      findClock(text),
      findSpan(text),
      findPriority(text),
      ...findTags(text),
      repeat,
    ];
    expect(pieces.every(Boolean)).toBe(true);
    expect(without(text, ...pieces)).toBe('call bank');
  });

  it('keeps small words that still have something to lead to', () => {
    const lunch = 'lunch with Sam tomorrow 12:30';
    expect(without(lunch, findDay(lunch, today), findClock(lunch))).toBe('lunch with Sam');
    const spent = 'spent 12 for lunch';
    const verb = { value: '', start: 0, end: 5, text: 'spent' };
    expect(without(spent, verb, findMoney(spent, 'EUR', { bare: true }))).toBe('lunch');
    expect(without('look at the stars tonight', findDay('look at the stars tonight', today))).toBe(
      'look at the stars',
    );
    expect(without('  two   spaces  ')).toBe('two spaces');
    expect(without('no pieces', null, undefined)).toBe('no pieces');
  });

  it('answers null when a matcher fails', () => {
    expect(guard(() => findDay('x', 'broken' as '2026-12-30'))).toBeNull();
    expect(
      guard(() => {
        throw new Error('no');
      }),
    ).toBeNull();
    expect(guard(() => 4)).toBe(4);
  });

  it.each(inherited)('leaves the word %s alone', (word) => {
    for (const text of [word, `${word} 5`, `5 ${word}`, `every ${word}`, `!${word}`]) {
      expect(findDay(text, today)).toBeNull();
      expect(findDays(text, today)).toBeNull();
      expect(findClock(text)).toBeNull();
      expect(findSpan(text)).toBeNull();
      expect(findMoney(text, 'EUR')).toBeNull();
      expect(findRepeat(text, today)).toBeNull();
      expect(findPriority(text)).toBeNull();
      expect(findQuantity(text)?.value.unit).toBeUndefined();
    }
  });

  it('stays quick on long text', () => {
    const long = `${'1 1.1 at on fri, and 12 - '.repeat(800)} end`;
    const before = performance.now();
    for (const read of [findClock, findClocks, findSpan, findQuantity, findHours, findDistance])
      read(long);
    findDay(long, today);
    findDays(long, today);
    findRepeat(long, today);
    without(long, findMoney(long, 'EUR', { bare: true }));
    expect(performance.now() - before).toBeLessThan(1500);
  });
});
