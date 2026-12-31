import {
  addAmounts,
  aisleFor,
  alreadyThere,
  amountText,
  byRest,
  claimLabel,
  cookedOf,
  dueUsuals,
  fillOf,
  goodKey,
  goodsName,
  goodsText,
  type HearthEntry,
  inAisles,
  isGrocery,
  type Marks,
  mealsOf,
  type Planned,
  partsOf,
  type Row,
  readGoods,
  readMeal,
  readPart,
  readRecipe,
  readStep,
  readWish,
  restingRows,
  revealTime,
  scaled,
  shelfOf,
  soonestReveal,
  standing,
  suggestedReveal,
  suggestions,
  usualsOf,
  usualWords,
  weekDays,
} from '@plugins/hearth/engine';
import { describe, expect, it } from 'vitest';

let n = 0;
const row = (payload: Partial<HearthEntry>, more: Partial<Row> = {}): Row => ({
  id: `r${++n}`,
  schemaVersion: 1,
  createdAt: '2026-06-01T08:00:00.000Z',
  updatedAt: '2026-06-01T08:00:00.000Z',
  deletedAt: null,
  deletedBy: null,
  purgeAfter: null,
  revision: 1,
  author: 'me',
  shared: false,
  cap: 'full_edit',
  payload: {
    kind: 'grocery',
    title: 'Milk',
    body: '',
    tags: [],
    links: [],
    activity: {},
    ...payload,
  },
  ...more,
});

describe('a line of goods', () => {
  const said = (line: string) => readGoods(line).map((g) => goodsText(g.title, g, 'en'));
  it.each([
    ['milk, 6 eggs, bread', ['Milk', '6 Eggs', 'Bread']],
    ['milk, eggs, 2 bread', ['Milk', 'Eggs', '2 Bread']],
    ['oat milk 2x', ['2 Oat milk']],
    ['2x oat milk', ['2 Oat milk']],
    ['eggs 6', ['6 Eggs']],
    ['1.5 kg flour', ['1.5 kg Flour']],
    ['1,5 kg flour', ['1.5 kg Flour']],
    ['1,5 kg flour, 2 lemons', ['1.5 kg Flour', '2 Lemons']],
    ["1'250 g potatoes", ['1250 g Potatoes']],
    ['1.250 g potatoes', ['1250 g Potatoes']],
    ['1,250 g potatoes', ['1250 g Potatoes']],
    ['500g pasta', ['500 g Pasta']],
    ['pasta 500 g', ['500 g Pasta']],
    ['½ watermelon', ['½ Watermelon']],
    ['1 1/2 cups rice', ['1½ cup Rice']],
    ['0,5 l cream', ['0.5 l Cream']],
    ['2 cans of tomatoes', ['2 cans of Tomatoes']],
    ['2 jars olives; 3 bags rice', ['2 jars of Olives', '3 bags of Rice']],
    ['mac and cheese', ['Mac and cheese']],
    ['salt and pepper', ['Salt', 'Pepper']],
    ['7up', ['7up']],
    ['Milch, Brötchen & Käse', ['Milch', 'Brötchen', 'Käse']],
    ['பால், 2 முட்டை', ['பால்', '2 முட்டை']],
    ['- milk\n- 2 l juice', ['Milk', '2 l Juice']],
  ])('reads %s', (line, goods) => expect(said(line)).toEqual(goods));

  it('keeps who asked, a note, a tag and an address', () => {
    expect(readGoods('socks for Sam, flour (for the cake), pasta for tonight, soap #bath')).toEqual(
      [
        { title: 'Socks', for: 'Sam', tags: [] },
        { title: 'Flour', note: 'for the cake', tags: [] },
        { title: 'Pasta for tonight', tags: [] },
        { title: 'Soap', tags: ['bath'] },
      ],
    );
    expect(readGoods('lamp https://example.org/a?b=1.')[0]).toEqual({
      title: 'Lamp',
      url: 'https://example.org/a?b=1',
      tags: [],
    });
    expect(readGoods(' , ; ')).toEqual([]);
  });
  it('writes amounts that read back as the same amount', () => {
    for (const amount of [
      { qty: 1500 },
      { qty: 333 },
      { qty: 1500, unit: 'kg' },
      { qty: 12_500, unit: 'g' },
      { qty: 250, unit: 'tsp' },
      { qty: 2000, unit: 'jar' },
      { qty: 1000, unit: 'bunch' },
      { qty: 2000, unit: 'box' },
    ])
      expect(readPart(goodsText('thyme', amount, 'en'), 'x')).toEqual({
        id: 'x',
        name: 'thyme',
        ...amount,
      });
    expect(amountText({ qty: 1500, unit: 'kg' }, 'de')).toBe('1,5 kg');
    expect(amountText({ qty: 3000, unit: 'bunch' })).toBe('3 bunches');
  });
  it('compares names without case, spaces or number', () => {
    expect(goodKey('  Red  Onions ')).toBe('red onion');
    expect(goodKey('Tomatoes')).toBe('tomato');
    expect(goodKey('Cherries')).toBe('cherry');
    expect(goodKey('Couscous')).toBe('couscous');
    expect(goodKey('Asparagus')).toBe('asparagus');
    expect(goodKey('Käse')).toBe('käse');
  });
  it('does not put the same plain thing on the list twice', () => {
    const rows = [row({ title: 'Milk', checked: false }), row({ title: 'Eggs', checked: true })];
    const [milk, eggs, two] = readGoods('milk, egg, 2 milk');
    if (!milk || !eggs || !two) throw Error();
    expect(alreadyThere(milk, rows)).toBe(rows[0]);
    expect(alreadyThere(eggs, rows)).toBeUndefined();
    expect(alreadyThere(two, rows)).toBeUndefined();
    expect(alreadyThere(milk, rows, 'Market')).toBeUndefined();
  });
});

describe('shelves', () => {
  it('knows common goods by what they are', () => {
    expect(shelfOf('Greek yoghurt')).toBe('Dairy & Cold');
    expect(shelfOf('peanut butter')).toBe('Pantry');
    expect(shelfOf('oat milk')).toBe('Dairy & Cold');
    expect(shelfOf('Tomatoes')).toBe('Produce');
    expect(shelfOf('tickets')).toBeUndefined();
    expect(isGrocery('Tickets', new Set())).toBe(false);
    expect(isGrocery('Kimchi', new Set(['kimchi']))).toBe(true);
  });
  it('remembers where something stood last time', () => {
    const rows = [
      row({ title: 'Eggs', aisle: 'Pantry', boughtOn: '2026-05-01', checked: true }),
      row(
        { title: 'Egg', aisle: 'Bakery', boughtOn: '2026-05-09', checked: true },
        { updatedAt: '2026-06-09T08:00:00.000Z' },
      ),
    ];
    expect(aisleFor('eggs', rows)).toBe('Bakery');
    expect(aisleFor('Kimchi', rows)).toBe('Other');
  });
  it('does not trust the shelf that quick entries used to get', () => {
    expect(aisleFor('milk', [row({ title: 'Milk', aisle: 'Produce' })])).toBe('Dairy & Cold');
    expect(aisleFor('kimchi', [row({ title: 'Kimchi', aisle: 'Produce' })])).toBe('Produce');
  });
  it('keeps the order of one shop and leaves out empty aisles', () => {
    const rows = ['Bakery', 'Produce', 'Deli'];
    expect(inAisles(rows, (r) => r, ['Bakery']).map((g) => g.name)).toEqual([
      'Bakery',
      'Produce',
      'Deli',
    ]);
  });
});

describe('usuals', () => {
  const coffee = (day: string, more: Partial<HearthEntry> = {}) =>
    row({ title: 'Coffee', checked: true, boughtOn: day, ...more });
  // 1 May, 19 May and 7 June: 18 and 19 days apart, so the middle is 18.5, rounded to 19.
  const rows = [coffee('2026-05-01'), coffee('2026-05-19'), coffee('2026-06-07')];
  it('works out the days between from your own purchases', () => {
    const [one, ...rest] = usualsOf(rows, '2026-06-23');
    expect(rest).toEqual([]);
    expect(one).toMatchObject({ title: 'Coffee', every: 19, last: '2026-06-07', since: 16 });
    expect(one && usualWords(one)).toBe('About every 19 days, last 16 days ago');
  });
  it('needs three days, and two on one day count once', () => {
    expect(usualsOf(rows.slice(0, 2), '2026-06-23')).toEqual([]);
    expect(usualsOf([...rows.slice(0, 2), coffee('2026-05-19')], '2026-06-23')).toEqual([]);
  });
  it('offers it when it is nearly time, and not when it is on the list', () => {
    const at = (day: `${number}-${string}-${string}`, listed: Row[] = []) =>
      dueUsuals(usualsOf(rows, day), listed).length;
    expect(at('2026-06-15')).toBe(0);
    expect(at('2026-06-23')).toBe(1);
    expect(at('2026-06-23', [row({ title: 'coffee', checked: false })])).toBe(0);
    expect(at('2026-09-23')).toBe(0);
  });
  it('keeps the rhythm once the old rows are gone, and forgets one that is turned off', () => {
    const remembered = { coffee: { title: 'Coffee', every: 19, last: '2026-06-07' } };
    expect(usualsOf([], '2026-06-23', { remembered })).toMatchObject([{ every: 19, since: 16 }]);
    expect(usualsOf([coffee('2026-06-20')], '2026-06-23', { remembered })).toMatchObject([
      { every: 19, since: 3 },
    ]);
    const off = { coffee: { ...remembered.coffee, off: true as const } };
    expect(usualsOf(rows, '2026-06-23', { remembered: off })).toEqual([]);
  });
  it('dates an old tick by when it was last touched, in the zone of the person', () => {
    const old = row({ checked: true }, { updatedAt: '2026-06-01T22:30:00.000Z' });
    expect(restingRows([old], '2026-07-31', 'Europe/Berlin')).toEqual([]);
    expect(restingRows([old], '2026-08-02', 'Europe/Berlin')).toEqual([old]);
    expect(restingRows([row({ checked: false })], '2027-01-01')).toEqual([]);
  });
});

describe('the week', () => {
  const marks: Marks = {
    '2026-12-31_dinner_a': { by: 'me', title: 'Soup', state: 'cooked', recipe: 'soup' },
    '2027-01-01_dinner_b': { by: 'me', title: 'Out', state: 'out' },
    '2027-01-01_breakfast_c': { by: 'me', title: 'Eggs', state: 'planned' },
    '2027-01-02_dinner_d': { by: 'me', title: 'Soup', state: 'left', recipe: 'soup' },
    '2027-13-02_dinner_d': { by: 'me', title: 'Broken', state: 'planned' },
    '2027-01-02_snack_d': { by: 'me', title: 'Unknown', state: 'planned' },
  };
  it('reads the log across New Year', () => {
    expect(weekDays('2027-01-01')).toEqual([
      '2026-12-28',
      '2026-12-29',
      '2026-12-30',
      '2026-12-31',
      '2027-01-01',
      '2027-01-02',
      '2027-01-03',
    ]);
    expect(weekDays('2027-01-01', 'sunday')[0]).toBe('2026-12-27');
    expect(mealsOf(marks).map((m) => `${m.day} ${m.slot} ${m.title}`)).toEqual([
      '2026-12-31 dinner Soup',
      '2027-01-01 breakfast Eggs',
      '2027-01-01 dinner Out',
      '2027-01-02 dinner Soup',
    ]);
  });
  it('counts a recipe as made when it was cooked, not when the rest was eaten', () => {
    expect(cookedOf(mealsOf(marks)).get('soup')).toEqual(['2026-12-31']);
  });
  it('puts what rested longest first', () => {
    const [a, b, c] = [row({ title: 'A' }), row({ title: 'B' }), row({ title: 'C' })];
    const cooked = new Map([
      [a.id, ['2026-06-01' as const]],
      [b.id, ['2026-05-01' as const]],
    ]);
    expect(byRest([a, b, c], cooked).map((r) => r.payload.title)).toEqual(['B', 'A', 'C']);
  });
  it('suggests an old weekday recipe for a free evening still to come', () => {
    const recipes = [
      row({ kind: 'recipe', title: 'Pizza', dayOfWeek: 'Friday' }),
      row({ kind: 'recipe', title: 'Dal', dayOfWeek: 'Monday' }),
      row({ kind: 'recipe', title: 'Pie', dayOfWeek: 'Unplanned' }),
    ];
    const week = weekDays('2026-06-10');
    const ideas = suggestions(week, [], recipes, '2026-06-10');
    expect([...ideas].map(([d, r]) => [d, r.payload.title])).toEqual([['2026-06-12', 'Pizza']]);
    const taken = mealsOf({ '2026-06-12_dinner_x': { by: 'me', title: 'Out', state: 'out' } });
    expect(suggestions(week, taken, recipes, '2026-06-10').size).toBe(0);
    const moved = mealsOf({
      '2026-06-11_dinner_x': { by: 'me', title: 'Pizza', state: 'planned', recipe: recipes[0]?.id },
    });
    expect(suggestions(week, moved, recipes, '2026-06-10').size).toBe(0);
  });
  it('plans only behind a colon', () => {
    // 10 June 2026 is a Wednesday.
    expect(readMeal('dinner fri: lasagne', '2026-06-10')).toEqual({
      slot: 'dinner',
      day: '2026-06-12',
      title: 'Lasagne',
    });
    expect(readMeal('Supper: soup', '2026-06-10')).toMatchObject({
      slot: 'dinner',
      day: '2026-06-10',
    });
    expect(readMeal('lunch tomorrow: salad', '2026-06-10')).toMatchObject({ day: '2026-06-11' });
    for (const other of [
      'dinner with Sam friday',
      'dinner with Sam: 7pm',
      'dinner at 7:30',
      'lunch 12€',
      'dinner fri:',
      'dinnerware: plates',
    ])
      expect(readMeal(other, '2026-06-10')).toBeNull();
  });
});

describe('recipes', () => {
  it('reads old ingredient lines and keeps their places as identifiers', () => {
    expect(partsOf({ ingredients: ['2 onions, chopped', '', 'salt'] })).toEqual([
      { id: 'i0', name: 'onions, chopped', qty: 2000 },
      { id: 'i2', name: 'salt' },
    ]);
    expect(goodsName({ name: 'onions, chopped' })).toBe('Onions');
    expect(goodsName({ name: 'lemon (zest only)' })).toBe('Lemon');
  });
  it('halves servings', () => {
    expect(scaled({ qty: 3000 }, 2, 4)).toEqual({ qty: 1500, unit: undefined });
    expect(scaled({ qty: 500_000, unit: 'g' }, 2, 4)).toEqual({ qty: 250_000, unit: 'g' });
    expect(scaled({ qty: 1000 }, 1, 3)).toEqual({ qty: 333, unit: undefined });
    expect(scaled({ qty: 125_000, unit: 'g' }, 1, 3)).toEqual({ qty: 42_000, unit: 'g' });
    expect(scaled({ unit: 'jar' }, 1, 3)).toEqual({ qty: undefined, unit: 'jar' });
  });
  it('separates a pasted text with headings', () => {
    const text = `Lentil soup
Serves 4 · 45 minutes
https://example.org/soup

Ingredients
- 250 g red lentils
- 2 onions, chopped
Salt

Method
1. Fry the onions for 5 minutes.
2. Add everything and simmer 20-25 minutes.
Serve with bread`;
    expect(readRecipe(text)).toEqual({
      title: 'Lentil soup',
      servings: 4,
      mins: 45,
      url: 'https://example.org/soup',
      parts: [
        { name: 'red lentils', qty: 250_000, unit: 'g' },
        { name: 'onions, chopped', qty: 2000 },
        { name: 'Salt' },
      ],
      steps: [
        { text: 'Fry the onions for 5 minutes.', mins: 5 },
        { text: 'Add everything and simmer 20-25 minutes.', mins: 20 },
        { text: 'Serve with bread' },
      ],
    });
  });
  it('separates one without headings, also in German', () => {
    const plain = readRecipe(`Pancakes
2 eggs
250 ml milk
Whisk everything together until it is smooth.
Fry in butter.`);
    expect(plain.parts.map((p) => p.name)).toEqual(['eggs', 'milk']);
    expect(plain.steps.map((s) => s.text)).toEqual([
      'Whisk everything together until it is smooth.',
      'Fry in butter.',
    ]);
    const german = readRecipe(
      'Kartoffelsuppe\nFür 4 Personen\nZutaten:\n1,5 kg Kartoffeln\nZubereitung:\nAlles kochen',
    );
    expect(german).toMatchObject({
      title: 'Kartoffelsuppe',
      servings: 4,
      parts: [{ name: 'Kartoffeln', qty: 1500, unit: 'kg' }],
      steps: [{ text: 'Alles kochen' }],
    });
    expect(readRecipe('')).toEqual({ parts: [], steps: [] });
  });
  it('finds the minutes a timer needs', () => {
    expect(readStep('3) Bake 1 h 10 min').mins).toBe(70);
    expect(readStep('Rest for an hour or overnight').mins).toBeUndefined();
    expect(readStep('Heat to 180 degrees').mins).toBeUndefined();
  });
});

describe('filling the list', () => {
  const soup = row({
    kind: 'recipe',
    title: 'Soup',
    servings: 2,
    parts: [
      { id: 'o', name: 'onions, chopped', qty: 2000 },
      { id: 'l', name: 'lentils', qty: 250_000, unit: 'g' },
    ],
  });
  const tart = row({
    kind: 'recipe',
    title: 'Tart',
    servings: 4,
    parts: [
      { id: 'o', name: 'Onion', qty: 3000 },
      { id: 'l', name: 'lentils', qty: 1000, unit: 'kg' },
      { id: 's', name: 'salt' },
    ],
  });
  const recipes = [soup, tart];
  const today = '2026-06-10';
  const week = weekDays(today);
  const meal = (key: string, recipe: Row, more: Partial<Planned> = {}) =>
    mealsOf({
      [key]: {
        by: 'me',
        title: recipe.payload.title,
        state: 'planned',
        recipe: recipe.id,
        ...more,
      },
    });
  const both = [...meal('2026-06-11_dinner_a', soup), ...meal('2026-06-12_dinner_b', tart)];
  const stored = (fill: ReturnType<typeof fillOf>) =>
    fill.add.map(({ key: _, dishes: __, ...line }) => row({ ...line, checked: false }));

  it('adds up the week', () => {
    const { add } = fillOf(both, recipes, [], { days: week, today });
    expect(add.map((l) => goodsText(l.title, l, 'en'))).toEqual([
      '1.25 kg Lentils',
      '5 Onions',
      'Salt',
    ]);
    expect(add.find((l) => l.title === 'Onions')).toMatchObject({
      aisle: 'Produce',
      dishes: ['Soup', 'Tart'],
      from: [
        { meal: '2026-06-11_dinner_a', ingredient: `${soup.id}.o`, qty: 2000 },
        { meal: '2026-06-12_dinner_b', ingredient: `${tart.id}.o`, qty: 3000 },
      ],
    });
  });
  it('adds nothing the second time, also when something was bought or taken off', () => {
    const rows = stored(fillOf(both, recipes, [], { days: week, today }));
    expect(fillOf(both, recipes, rows, { days: week, today })).toEqual({
      add: [],
      change: [],
      drop: [],
    });
    const [a, b, c] = rows;
    if (!a || !b || !c) throw Error();
    const later = [
      { ...a, payload: { ...a.payload, checked: true } },
      { ...b, deletedAt: '2026-06-10T10:00:00.000Z' },
      c,
    ];
    expect(fillOf(both, recipes, later, { days: week, today })).toEqual({
      add: [],
      change: [],
      drop: [],
    });
  });
  it('leaves an amount alone that someone set by hand', () => {
    const rows = stored(fillOf(both, recipes, [], { days: week, today })).map((r) => ({
      ...r,
      payload: { ...r.payload, ...(r.payload.qty ? { qty: 7000 } : {}) },
    }));
    expect(fillOf(both, recipes, rows, { days: week, today }).change).toEqual([]);
  });
  it('offers to follow a changed plan', () => {
    const rows = stored(fillOf(both, recipes, [], { days: week, today }));
    // Four for the soup instead of two: 4 + 3 onions, 500 g + 1 kg of lentils.
    const more = [...meal('2026-06-11_dinner_a', soup, { eat: 4 }), ...both.slice(1)];
    const grown = fillOf(more, recipes, rows, { days: week, today });
    expect(grown.change.map(({ to }) => goodsText(to.title, to, 'en')).sort()).toEqual([
      '1.5 kg Lentils',
      '7 Onions',
    ]);
    // Without the tart its salt goes, and the rest shrinks.
    const less = fillOf(both.slice(0, 1), recipes, rows, { days: week, today });
    expect(less.drop.map((r) => r.payload.title)).toEqual(['Salt']);
    expect(less.change.map(({ to }) => goodsText(to.title, to, 'en')).sort()).toEqual([
      '2 Onions',
      '250 g Lentils',
    ]);
    // One more soup on Saturday goes on top of the rows that are there.
    const third = fillOf([...both, ...meal('2026-06-13_dinner_c', soup)], recipes, rows, {
      days: week,
      today,
    });
    expect(third.add).toEqual([]);
    expect(third.change.map(({ to }) => goodsText(to.title, to, 'en')).sort()).toEqual([
      '1.5 kg Lentils',
      '7 Onions',
    ]);
  });
  it('shops for another dish on the same evening', () => {
    const rows = stored(fillOf(both, recipes, [], { days: week, today }));
    const pie = row({
      kind: 'recipe',
      title: 'Pie',
      parts: [{ id: 'o', name: 'Leek', qty: 1000 }],
    });
    const plan = [...meal('2026-06-11_dinner_a', pie), ...both.slice(1)];
    const other = fillOf(plan, [...recipes, pie], rows, { days: week, today });
    expect(other.add.map((l) => goodsText(l.title, l, 'en'))).toEqual(['1 Leek']);
    expect(other.change.map(({ to }) => goodsText(to.title, to, 'en')).sort()).toEqual([
      '1 kg Lentils',
      '3 Onions',
    ]);
  });
  it('counts a plan once when someone else wrote down that it was cooked', () => {
    const marks: Marks = {
      '2026-06-11_dinner_a': { by: 'sam', title: 'Soup', state: 'planned', recipe: soup.id },
      '2026-06-11_dinner_b': { by: 'ida', title: 'Soup', state: 'cooked', recipe: soup.id },
    };
    expect(mealsOf(marks).map((m) => m.state)).toEqual(['cooked']);
  });
  it('shops only for days to come, and only for meals to be cooked', () => {
    const run = (meals: Planned[]) => fillOf(meals, recipes, [], { days: week, today }).add.length;
    expect(run(meal('2026-06-09_dinner_a', soup))).toBe(0);
    expect(run(meal('2026-06-10_dinner_a', soup))).toBe(2);
    expect(run(meal('2026-06-20_dinner_a', soup))).toBe(0);
    expect(run(meal('2026-06-11_dinner_a', soup, { state: 'left' }))).toBe(0);
    expect(run(meal('2026-06-11_dinner_a', soup, { state: 'cooked' }))).toBe(0);
  });
  it('never adds up what cannot be added', () => {
    expect(addAmounts([{ qty: 1000 }, { qty: 2000, unit: 'g' }])).toBeUndefined();
    expect(addAmounts([{ qty: 1000 }, {}])).toBeUndefined();
    expect(addAmounts([{}, {}])).toEqual({});
    expect(
      addAmounts([
        { qty: 500_000, unit: 'ml' },
        { qty: 1000, unit: 'l' },
      ]),
    ).toEqual({
      qty: 1500,
      unit: 'l',
    });
  });
});

describe('wishes', () => {
  const wish = (author: string, recipientUid?: string, revealAt?: string) =>
    row({ kind: 'wishlist', title: 'Kettle', recipientUid, revealAt }, { author });
  it('never asks about a claim for the person it is for or for whoever wrote it down', () => {
    expect(standing(wish('sam', 'sam'), 'sam', '2026-06-10')).toBe('secret');
    expect(standing(wish('sam'), 'sam', '2026-06-10')).toBe('secret');
    expect(standing(wish('sam', 'ida'), 'sam', '2027-06-10')).toBe('secret');
    expect(standing(wish('sam', 'ida'), 'ida', '2026-06-10')).toBe('secret');
    expect(standing(wish('sam', 'ida'), 'max', '2026-06-10')).toBe('giver');
  });
  it('opens for that person on the day of the wish', () => {
    expect(standing(wish('sam', 'sam', '2026-06-20'), 'sam', '2026-06-19')).toBe('secret');
    expect(standing(wish('sam', 'sam', '2026-06-20'), 'sam', '2026-06-20')).toBe('opens');
    // Without a day, a month after it was written on 1 June.
    expect(standing(wish('sam', 'sam'), 'sam', '2026-06-30')).toBe('secret');
    expect(standing(wish('sam', 'sam'), 'sam', '2026-07-01')).toBe('opens');
  });
  it('picks a day the server accepts', () => {
    expect(suggestedReveal(wish('sam', 'sam', '2026-06-20'), '2026-06-10')).toBe('2026-07-10');
    expect(suggestedReveal(wish('sam', 'sam', '2026-12-24'), '2026-06-10')).toBe('2026-12-24');
    expect(soonestReveal('2026-12-30')).toBe('2027-01-01');
    const now = Date.parse('2026-06-10T21:59:00Z');
    // Midnight in Berlin on 12 June is 22:00 UTC the evening before: 24 h and 1 min away.
    expect(revealTime('2026-06-12', 'Europe/Berlin', now) - now).toBe(86_400_000 + 600_000);
    expect(revealTime('2026-07-10', 'Europe/Berlin', now)).toBe(Date.parse('2026-07-09T22:00:00Z'));
  });
  it('reads a wish with its price, address and person', () => {
    expect(readWish('kettle 45€ https://example.org/k', 'EUR')).toEqual({
      title: 'Kettle',
      url: 'https://example.org/k',
      minor: 4500,
      currency: 'EUR',
    });
    expect(readWish('bike for Ida', 'EUR')).toEqual({ title: 'Bike', for: 'Ida' });
    expect(readWish('kettle for the camping trip', 'EUR')).toEqual({
      title: 'Kettle for the camping trip',
    });
    expect(readWish('https://example.org', 'EUR')).toBeNull();
    expect(claimLabel('x'.repeat(90))).toHaveLength(80);
  });
});
