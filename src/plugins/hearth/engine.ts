import type { Item } from '@core/data/item';
import type { Reference } from '@core/links/types';
import {
  type Found,
  findDay,
  findMoney,
  findQuantity,
  findSpan,
  findTags,
  splitList,
  without,
} from '@shared/capture';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  getWeekStartLocalDate,
  isValidLocalDate,
  localMidnightMillis,
} from '@shared/dates/localDate';
import { median } from '@shared/stats';

/** The first web address. Nothing asks the network about it. */
export function findUrl(source: string): Found<string> | null {
  const hit = /(?:https?:\/\/|www\.)[^\s<>"]+/i.exec(source);
  if (!hit) return null;
  const text = hit[0].replace(/[.,;:!?)]+$/, '');
  const value = /^www\./i.test(text) ? `https://${text}` : text;
  return { value, start: hit.index, end: hit.index + text.length, text };
}

/** Whole thousandths of a unit, so half an onion is 500 and nothing is ever rounded twice. */
export interface Amount {
  qty?: number;
  unit?: string;
}
export interface Part extends Amount {
  id: string;
  name: string;
  aisle?: string;
}
export interface Step {
  id: string;
  text: string;
  mins?: number;
}
export interface HearthEntry extends Amount {
  kind: 'grocery' | 'recipe' | 'wishlist';
  title: string;
  aisle?: string;
  checked?: boolean;
  dayOfWeek?: string;
  ingredients?: string[];
  recipientUid?: string;
  url?: string;
  priceHint?: string;
  revealAt?: string;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
  soon?: string;
  list?: string;
  /** On the list: who asked for it. On a wish: whom it is for, when that is nobody in the circle. */
  for?: string;
  /** The planned meals that asked for it, so filling the list again adds nothing twice. */
  from?: Source[];
  boughtOn?: string;
  boughtBy?: string;
  servings?: number;
  mins?: number;
  parts?: Part[];
  steps?: Step[];
  size?: string;
  minor?: number;
  currency?: string;
}
export type Row = Item<HearthEntry>;

export const AISLES = ['Produce', 'Pantry', 'Dairy & Cold', 'Bakery', 'Household', 'Other'];
export const WEEKDAYS = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
] as const;
export const SLOTS = ['breakfast', 'lunch', 'dinner'] as const;
export type Slot = (typeof SLOTS)[number];
export const slotNames: Record<Slot, string> = {
  breakfast: 'Breakfast',
  lunch: 'Lunch',
  dinner: 'Dinner',
};

/* ---------------------------------------------------------------- amounts and names */

const fractions = new Map([
  [125, '⅛'],
  [250, '¼'],
  [333, '⅓'],
  [375, '⅜'],
  [500, '½'],
  [625, '⅝'],
  [667, '⅔'],
  [750, '¾'],
  [875, '⅞'],
]);
/** Measures a kitchen divides by halves and quarters. The rest is read off a scale. */
const spooned = new Set([undefined, 'tsp', 'tbsp', 'cup']);
const vessels = new Set([
  'can',
  'tin',
  'jar',
  'bottle',
  'bag',
  'box',
  'pack',
  'packet',
  'carton',
  'bunch',
  'slice',
  'clove',
  'tube',
  'roll',
]);
/** "1½", "500 g", "2 jars". Reads back as the same amount. */
export function amountText({ qty, unit }: Amount, locale?: string) {
  if (!qty) return '';
  const part = fractions.get(qty % 1000);
  const whole = Math.floor(qty / 1000);
  const loose = spooned.has(unit) || vessels.has(unit ?? '');
  const number =
    loose && part
      ? `${whole || ''}${part}`
      : (qty / 1000).toLocaleString(locale, { maximumFractionDigits: 3, useGrouping: false });
  if (!unit) return number;
  const many = vessels.has(unit) && qty !== 1000;
  const ending = /(?:x|ch|s)$/.test(unit) ? 'es' : 's';
  return `${number} ${unit}${many ? ending : ''}`;
}
/** One line as the list, the recipe and older versions show it. */
export function goodsText(name: string, amount: Amount, locale?: string) {
  const many = amountText(amount, locale);
  return many ? `${many} ${vessels.has(amount.unit ?? '') ? 'of ' : ''}${name}` : name;
}
/** "Eggs", "egg " and "EGG" are the same thing on a shelf. Used to compare, never to show. */
export function goodKey(name: string) {
  const plainName = name.normalize('NFKC').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  return plainName.replace(/([a-z]{2,})\b$/, (word) => {
    if (word.length < 4 || /(?:ss|us|is|ous)$/.test(word)) return word;
    if (/ies$/.test(word)) return `${word.slice(0, -3)}y`;
    if (/(?:oes|shes|ches|xes)$/.test(word)) return word.slice(0, -2);
    return word.replace(/s$/, '');
  });
}
const families: Record<string, { base: string; factor: number }> = {
  mg: { base: 'g', factor: 0.001 },
  g: { base: 'g', factor: 1 },
  kg: { base: 'g', factor: 1000 },
  ml: { base: 'ml', factor: 1 },
  cl: { base: 'ml', factor: 10 },
  dl: { base: 'ml', factor: 100 },
  l: { base: 'ml', factor: 1000 },
};
const sized = (qty: number, unit: string | undefined) => {
  if (unit === 'g' && qty >= 1_000_000) return { qty: Math.round(qty / 1000), unit: 'kg' };
  if (unit === 'ml' && qty >= 1_000_000) return { qty: Math.round(qty / 1000), unit: 'l' };
  return { qty, ...(unit ? { unit } : {}) };
};
/** Adds amounts that can be added. Grams and kilos can, a clove and a gram cannot. */
export function addAmounts(amounts: readonly Amount[]): Amount | undefined {
  const [first] = amounts;
  if (!first) return undefined;
  if (amounts.every((a) => a.qty === undefined && a.unit === first.unit)) return { ...first };
  if (amounts.some((a) => a.qty === undefined)) return undefined;
  if (amounts.every((a) => a.unit === first.unit)) {
    const qty = amounts.reduce((sum, a) => sum + (a.qty ?? 0), 0);
    return { qty, ...(first.unit ? { unit: first.unit } : {}) };
  }
  const family = families[first.unit ?? '']?.base;
  if (!family || amounts.some((a) => families[a.unit ?? '']?.base !== family)) return undefined;
  const qty = amounts.reduce(
    (sum, a) => sum + (a.qty ?? 0) * (families[a.unit ?? '']?.factor ?? 1),
    0,
  );
  return sized(Math.round(qty), family);
}
/** An amount for another number of people. Scales show whole grams, spoons show quarters. */
export function scaled({ qty, unit }: Amount, eat: number, servings: number): Amount {
  if (!qty || !servings || eat === servings) return { qty, unit };
  const exact = (qty * eat) / servings;
  // A third of an egg is written as a third. Everything else is as exact as a kitchen can be.
  const step = spooned.has(unit) || vessels.has(unit ?? '') ? 1 : exact >= 10_000 ? 1000 : 100;
  return { qty: Math.max(1, Math.round(exact / step) * step), unit };
}

/* ---------------------------------------------------------------- shelves */

const shelves: [string, string][] = [
  [
    'Produce',
    'apple avocado banana basil bean sprout beetroot berry blueberry broccoli cabbage carrot cauliflower celery cherry chilli coriander corn courgette cucumber dill fennel fig garlic ginger grape herb kale leek lemon lettuce lime mango melon mint mushroom onion orange parsley parsnip pea peach pear pepper pineapple plum potato pumpkin radish raspberry rocket rosemary salad spinach squash strawberry sweet potato thyme tomato turnip zucchini',
  ],
  [
    'Pantry',
    'baking powder bean bouillon broth cereal chickpea chocolate cocoa coconut milk coffee couscous cracker crisp curry dal flour honey jam juice ketchup lentil maple syrup mayonnaise mustard noodle nut oat oats oil olive oil pasta peanut butter pesto quinoa raisin rice salt soy sauce spaghetti spice stock sugar tea tofu tomato paste tuna vanilla vinegar water wine yeast',
  ],
  [
    'Dairy & Cold',
    'bacon beef butter cheese chicken cream cream cheese egg feta fish halloumi ham hummus ice cream milk mince mozzarella oat milk parmesan pork salmon sausage soy milk yoghurt yogurt yoghourt',
  ],
  ['Bakery', 'bagel baguette bread bun cake croissant loaf roll sourdough toast tortilla'],
  [
    'Household',
    'battery bin bag bleach candle cleaner cling film detergent dish soap foil kitchen roll light bulb napkin nappy paper towel shampoo soap sponge tissue toilet paper toothbrush toothpaste washing powder washing-up liquid',
  ],
];
/** Names of two words are listed as they are, so "peanut butter" does not end up with the butter. */
const pairs = [
  'baking powder',
  'bean sprout',
  'bin bag',
  'cling film',
  'coconut milk',
  'cream cheese',
  'dish soap',
  'ice cream',
  'kitchen roll',
  'light bulb',
  'maple syrup',
  'oat milk',
  'olive oil',
  'paper towel',
  'peanut butter',
  'soy milk',
  'soy sauce',
  'sweet potato',
  'toilet paper',
  'tomato paste',
  'washing powder',
  'washing-up liquid',
];
const known = new Map<string, string>();
for (const [shelf, words] of shelves) {
  let rest = words;
  for (const pair of pairs)
    if (` ${rest} `.includes(` ${pair} `)) {
      known.set(goodKey(pair), shelf);
      rest = ` ${rest} `.replace(` ${pair} `, ' ').trim();
    }
  for (const word of rest.split(' '))
    if (!known.has(goodKey(word))) known.set(goodKey(word), shelf);
}
/** Where a shop usually keeps something. Unknown goods get no answer instead of a wrong one. */
export function shelfOf(name: string): string | undefined {
  const key = goodKey(name);
  if (known.has(key)) return known.get(key);
  const words = key.split(' ');
  // "Greek yoghurt" and "red onion" end with what they are.
  for (let i = 1; i < words.length; i++) {
    const shelf = known.get(goodKey(words.slice(i).join(' ')));
    if (shelf) return shelf;
  }
  return undefined;
}
/**
 * The aisle something stood in last time. A row bought since amounts exist was sorted on purpose.
 * Before that a quick entry always landed under Produce, so there common sense comes first.
 */
export function aisleFor(name: string, rows: readonly Row[]): string {
  const key = goodKey(name);
  let latest: Row | undefined;
  let older: Row | undefined;
  for (const row of rows) {
    if (row.payload.kind !== 'grocery' || !row.payload.aisle) continue;
    if (goodKey(row.payload.title) !== key) continue;
    if (sorted(row)) {
      if (!latest || row.updatedAt > latest.updatedAt) latest = row;
    } else if (!older || row.updatedAt > older.updatedAt) older = row;
  }
  return latest?.payload.aisle ?? shelfOf(name) ?? older?.payload.aisle ?? 'Other';
}
const sorted = ({ payload: p }: Row) =>
  !!p.boughtOn ||
  !!p.list ||
  p.qty !== undefined ||
  (p.aisle !== 'Produce' && p.aisle !== 'Pantry');
/** Aisles in the order of one shop. What the order does not know yet follows at the end. */
export function inAisles<T>(
  rows: readonly T[],
  aisle: (row: T) => string,
  order: readonly string[] = AISLES,
) {
  const names = [...new Set([...order, ...AISLES, ...rows.map(aisle)])];
  return names
    .map((name) => ({ name, rows: rows.filter((r) => aisle(r) === name) }))
    .filter((group) => group.rows.length);
}

/* ---------------------------------------------------------------- a line of goods */

export interface Good extends Amount {
  title: string;
  for?: string;
  note?: string;
  tags: string[];
  url?: string;
}
const capital = (s: string) => s.charAt(0).toLocaleUpperCase() + s.slice(1);
/** "milk, 6 eggs, 1,5 kg flour (for the cake), socks for Sam" as rows of a list. */
export function readGoods(line: string): Good[] {
  return splitList(line).flatMap((raw) => {
    const note = /\s*\(([^()]{1,200})\)\s*/.exec(raw);
    const text = note ? raw.replace(note[0], ' ') : raw;
    const link = findUrl(text);
    const tags = findTags(text);
    const amount = findQuantity(text);
    let title = without(text, amount, link, ...tags);
    if (amount) title = title.replace(/^(?:of|x)\s+/i, '');
    const asked = /\s+for\s+(\p{Lu}[\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*)?)$/u.exec(title);
    if (asked) title = title.slice(0, asked.index);
    title = title.replace(/[\s.:;–-]+$/, '').trim();
    if (!title) return [];
    return [
      {
        title: capital(title).slice(0, 120),
        ...(amount ? amount.value : {}),
        ...(note?.[1] ? { note: note[1].trim() } : {}),
        ...(asked?.[1] ? { for: asked[1] } : {}),
        ...(link ? { url: link.value } : {}),
        tags: tags.map((t) => t.value),
      },
    ];
  });
}
/** Things already on the list, so typing "milk" twice does not buy it twice. */
export function alreadyThere(good: Good, rows: readonly Row[], list = '') {
  if (good.qty || good.note || good.for) return undefined;
  const key = goodKey(good.title);
  return rows.find(
    ({ payload: p }) =>
      p.kind === 'grocery' && !p.checked && (p.list ?? '') === list && goodKey(p.title) === key,
  );
}
/** Whether a word is known as something one buys regularly: from this household, or by itself. */
export const isGrocery = (name: string, titles: ReadonlySet<string>) =>
  titles.has(goodKey(name)) || !!shelfOf(name);

/* ---------------------------------------------------------------- buying */

/** The day something was bought. Older rows only know when they were last touched. */
export function boughtDay({ payload: p, updatedAt }: Row, timezone?: string): Day | undefined {
  if (p.kind !== 'grocery' || !p.checked) return undefined;
  if (p.boughtOn && isValidLocalDate(p.boughtOn)) return p.boughtOn;
  const when = new Date(updatedAt);
  return Number.isNaN(when.getTime()) ? undefined : getTodayLocalDate(timezone, when);
}
/** The fields a tick changes. Someone else's row takes exactly these and no others (R-3). */
export function ticked({ activity, boughtOn }: HearthEntry, on: boolean, today: Day, uid: string) {
  const day = on ? today : boughtOn;
  const count = day ? (activity[day] ?? 0) + (on ? 1 : -1) : 0;
  const rest = Object.fromEntries(Object.entries(activity).filter(([d]) => d !== day));
  return {
    checked: on,
    boughtOn: on ? today : undefined,
    boughtBy: on ? uid : undefined,
    activity: day && count > 0 ? { ...rest, [day]: count } : rest,
  };
}
export const tickFields = ['checked', 'boughtOn', 'boughtBy', 'activity', 'soon'] as const;

export interface Usual {
  key: string;
  title: string;
  /** Days between two purchases, the middle one of your own. */
  every: number;
  last: Day;
  since: number;
}
/** What the settings keep once old rows are gone. `off` means: do not offer this. */
export type Remembered = Record<string, { title: string; every: number; last: string; off?: true }>;
/**
 * Goods with a rhythm: bought on at least three days, and not offered before the usual time has
 * nearly passed. Something not bought for three rhythms has lost its rhythm.
 */
export function usualsOf(
  rows: readonly Row[],
  today: Day,
  { remembered = {}, timezone }: { remembered?: Remembered; timezone?: string } = {},
): Usual[] {
  const goods = new Map<string, { title: string; days: Set<Day>; at: string }>();
  for (const row of rows) {
    const day = boughtDay(row, timezone);
    if (!day || day > today) continue;
    const key = goodKey(row.payload.title);
    const entry = goods.get(key) ?? { title: row.payload.title, days: new Set<Day>(), at: '' };
    entry.days.add(day);
    if (row.updatedAt > entry.at)
      Object.assign(entry, { at: row.updatedAt, title: row.payload.title });
    goods.set(key, entry);
  }
  const all: Usual[] = [];
  for (const key of new Set([...goods.keys(), ...Object.keys(remembered)])) {
    const kept = remembered[key];
    if (kept?.off) continue;
    const days = [...(goods.get(key)?.days ?? [])].sort();
    const newest = days.at(-1);
    const gaps = days.slice(1).map((d, i) => diff(days[i] ?? d, d));
    const every = gaps.length >= 2 ? Math.round(median(gaps) ?? 0) : kept?.every;
    const last = [newest, kept?.last]
      .filter((d): d is Day => !!d && isValidLocalDate(d))
      .sort()
      .at(-1);
    if (!every || !last) continue;
    all.push({
      key,
      title: goods.get(key)?.title ?? kept?.title ?? key,
      every,
      last,
      since: diff(last, today),
    });
  }
  return all.sort(
    (a, b) => b.since / b.every - a.since / a.every || a.title.localeCompare(b.title),
  );
}
/** The usuals it is nearly time for, without what is on the list already. */
export function dueUsuals(usuals: readonly Usual[], toBuy: readonly Row[]) {
  const listed = new Set(toBuy.map((r) => goodKey(r.payload.title)));
  return usuals.filter(
    (u) => !listed.has(u.key) && u.since >= u.every * 0.8 && u.since <= u.every * 3 + 3,
  );
}
export const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
export const usualWords = (u: Pick<Usual, 'every' | 'since'>) =>
  `About every ${u.every === 1 ? 'day' : days(u.every)}, last ${u.since === 0 ? 'today' : u.since === 1 ? 'yesterday' : `${u.since} days ago`}`;
/** Bought rows old enough to leave. The newer ones keep saying what was bought lately. */
export function restingRows(rows: readonly Row[], today: Day, timezone?: string) {
  return rows.filter((r) => {
    const day = boughtDay(r, timezone);
    return !!day && diff(day, today) > 60;
  });
}

/* ---------------------------------------------------------------- meals of a week */

export interface Meal {
  recipe?: string;
  title: string;
  state: 'planned' | 'cooked' | 'out' | 'left';
  /** How many eat. Without it the recipe's own number counts. */
  eat?: number;
}
export type Marks = Record<string, Meal & { by: string }>;
export interface Planned extends Meal {
  key: string;
  day: Day;
  slot: Slot;
  by: string;
}
/** Every meal of the log in the order of the days. Entries that cannot be read are left out. */
export function mealsOf(marks: Marks): Planned[] {
  const all: Planned[] = [];
  for (const [key, mark] of Object.entries(marks)) {
    const [day = '', slot = ''] = key.split('_');
    if (!isValidLocalDate(day) || !SLOTS.includes(slot as Slot) || !mark.title) continue;
    all.push({ ...mark, key, day, slot: slot as Slot });
  }
  const same = (a: Planned, b: Planned) =>
    a.day === b.day &&
    a.slot === b.slot &&
    (a.recipe ? a.recipe === b.recipe : goodKey(a.title) === goodKey(b.title));
  // In a circle someone who may not change a plan writes down next to it that it was cooked.
  return all
    .filter((m) => m.state !== 'planned' || !all.some((o) => o.state === 'cooked' && same(m, o)))
    .sort(
      (a, b) =>
        a.day.localeCompare(b.day) ||
        SLOTS.indexOf(a.slot) - SLOTS.indexOf(b.slot) ||
        a.key.localeCompare(b.key),
    );
}
export function weekDays(day: Day, weekStart: 'monday' | 'sunday' = 'monday') {
  const first = getWeekStartLocalDate(day, weekStart);
  return Array.from({ length: 7 }, (_, i) => add(first, i));
}
export const weekdayName = (day: Day) =>
  WEEKDAYS[diff(getWeekStartLocalDate(day, 'monday'), day)] ?? 'Monday';
/**
 * Recipes with a usual weekday, for evenings that are still free. It is a suggestion: nothing is
 * planned until someone says so, and it stays away from days that are over.
 */
export function suggestions(
  week: readonly Day[],
  meals: readonly Planned[],
  recipes: readonly Row[],
  today: Day,
) {
  const taken = new Set(meals.filter((m) => m.slot === 'dinner').map((m) => m.day));
  const planned = new Set(meals.filter((m) => week.includes(m.day)).map((m) => m.recipe));
  const ideas = new Map<Day, Row>();
  for (const day of week) {
    if (day < today || taken.has(day)) continue;
    const idea = recipes.find(
      (r) => r.payload.dayOfWeek === weekdayName(day) && !planned.has(r.id),
    );
    if (idea) ideas.set(day, idea);
  }
  return ideas;
}
/** How often and when each recipe was cooked. Leftovers are eaten, not cooked. */
export function cookedOf(meals: readonly Planned[]) {
  const by = new Map<string, Day[]>();
  for (const m of meals)
    if (m.state === 'cooked' && m.recipe) by.set(m.recipe, [...(by.get(m.recipe) ?? []), m.day]);
  return by;
}
/** What was not cooked for a while comes first, then what was never cooked. */
export function byRest(recipes: readonly Row[], cooked: ReadonlyMap<string, Day[]>) {
  const last = (r: Row) => cooked.get(r.id)?.at(-1);
  return [...recipes].sort((a, b) => {
    const [x, y] = [last(a), last(b)];
    if (x && y) return x.localeCompare(y);
    return Number(!x) - Number(!y) || a.payload.title.localeCompare(b.payload.title);
  });
}
export const isHome = (m: Pick<Meal, 'state'>) => m.state === 'cooked';

/* ---------------------------------------------------------------- recipes */

/** The ingredients of a recipe with amounts, also of one written before amounts existed. */
export function partsOf({
  parts,
  ingredients,
}: Pick<HearthEntry, 'parts' | 'ingredients'>): Part[] {
  if (parts) return parts;
  return (ingredients ?? []).flatMap((line, i) => {
    const text = line.trim();
    return text ? [readPart(text, `i${i}`)] : [];
  });
}
/** "500 g flour" as a name and an amount. Commas stay: "2 onions, chopped" is one thing. */
export function readPart(line: string, id: string): Part {
  const text = line.replace(/^\s*[-*•–]\s+/, '').trim();
  const amount = findQuantity(text);
  const name = amount
    ? without(text, amount)
        .replace(/^(?:of|x)\s+/i, '')
        .trim()
    : text;
  if (!name) return { id, name: text };
  return { id, name, ...(amount ? amount.value : {}) };
}
/** What to buy: "onions, finely chopped" is onions. */
export const goodsName = (part: Pick<Part, 'name'>) =>
  capital((part.name.split(/\s*[,(]/)[0] || part.name).trim()).slice(0, 120);

const isHead = (line: string, words: string) =>
  new RegExp(`^[#*\\s]*(?:${words})(?:\\s*\\([^)]*\\))?[:*\\s]*$`, 'i').test(line);
const ingredientWords = 'ingredients?|you need|shopping list|zutaten|ingrédients|ingredientes';
const stepWords =
  'method|directions?|instructions?|steps?|preparation|how to make it|zubereitung|préparation|preparación';
export interface Recipe {
  title?: string;
  servings?: number;
  mins?: number;
  url?: string;
  parts: Omit<Part, 'id'>[];
  steps: Omit<Step, 'id'>[];
}
/**
 * Reads a pasted recipe on this device. Headings decide where there are any. Without them, a short
 * line that begins with an amount or a dash is an ingredient and a sentence is a step.
 */
export function readRecipe(text: string): Recipe {
  const recipe: Recipe = { parts: [], steps: [] };
  let section: 'parts' | 'steps' | undefined;
  const lines = text
    .slice(0, 20_000)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const [i, line] of lines.entries()) {
    if (isHead(line, ingredientWords)) section = 'parts';
    else if (isHead(line, stepWords)) section = 'steps';
    else if (!section && facts(recipe, line)) continue;
    else if (!i && !recipe.title && !/^\s*[-*•\d½¼¾]/.test(line) && line.length <= 120)
      recipe.title = line.replace(/^#+\s*/, '');
    else {
      const numbered = /^(?:step\s*)?\d{1,2}\s*[.):]\s+(?=\p{L})/iu.exec(line);
      const amount = findQuantity(line.replace(/^\s*[-*•–]\s+/, ''));
      const short = line.length <= 80 && !/[.!?]$/.test(line);
      const goods = section
        ? section === 'parts'
        : !numbered && short && (/^[-*•–]\s/.test(line) || amount?.start === 0);
      if (goods) {
        const { id: _, ...part } = readPart(line, '');
        recipe.parts.push(part);
      } else if (section || numbered || !short) recipe.steps.push(readStep(line));
    }
  }
  recipe.parts = recipe.parts.slice(0, 100);
  recipe.steps = recipe.steps.slice(0, 100);
  return recipe;
}
/** Serves how many, how long, from where. True when the line said only that. */
function facts(recipe: Recipe, line: string) {
  const link = findUrl(line);
  if (link) recipe.url ??= link.value;
  const people =
    /\b(?:serves|servings?|makes|yield|portions?|für)\s*:?\s*(\d{1,3})\b/i.exec(line) ??
    /\b(\d{1,3})\s+(?:servings|portions|people|personen|personnes|portionen)\b/i.exec(line);
  if (people && Number(people[1])) recipe.servings ??= Number(people[1]);
  const time = /^[^.]{0,60}$/.test(line) ? findSpan(line, { max: 6000 }) : null;
  if (time) recipe.mins ??= time.value;
  return !!(link || people || time) && line.length <= 80;
}
/** A step and, when it names a time, the minutes a timer would need. */
export function readStep(line: string): Omit<Step, 'id'> {
  const text = line
    .replace(/^(?:step\s*)?\d{1,2}\s*[.):]\s+(?=\p{L})/iu, '')
    .replace(/^[-*•–]\s+/, '')
    .trim();
  // "20 to 25 minutes" rings at 20, so someone can look.
  const span = findSpan(
    text.replace(/(\d+)\s*(?:-|–|to|bis)\s*\d+(?=\s*(?:min|hour|h\b))/i, '$1'),
    {
      max: 1440,
    },
  );
  return { text, ...(span ? { mins: span.value } : {}) };
}

/* ---------------------------------------------------------------- filling the list */

/** One ingredient of one planned meal, and how much it asked for at the time. */
export interface Source {
  meal: string;
  ingredient: string;
  qty?: number;
}
const sourceKey = (s: Pick<Source, 'meal' | 'ingredient'>) => `${s.meal} ${s.ingredient}`;
export interface Line extends Amount {
  key: string;
  title: string;
  aisle: string;
  from: Source[];
  /** The dishes it is for. */
  dishes: string[];
}
export interface Fill {
  /** Not on the list yet. */
  add: Line[];
  /** Added earlier, and the plan now asks for more or less. */
  change: { row: Row; to: Line }[];
  /** Added earlier for meals that are no longer planned. */
  drop: Row[];
}
/**
 * What the planned meals still need. Every row remembers which meal asked for it, so a second run
 * finds nothing to add, and a changed plan shows up as a difference. Rows already bought, taken off
 * the list or written by hand are left alone.
 */
export function fillOf(
  meals: readonly Planned[],
  recipes: readonly Row[],
  rows: readonly Row[],
  { days: week, today }: { days: readonly Day[]; today: Day },
): Fill {
  const cookbook = new Map(recipes.map((r) => [r.id, r]));
  const wanted = new Map<
    string,
    { part: Part; amount: Amount; dish: string; meal: Planned; ingredient: string }
  >();
  for (const meal of meals) {
    const recipe = meal.recipe ? cookbook.get(meal.recipe) : undefined;
    if (!recipe || meal.state !== 'planned') continue;
    const { servings } = recipe.payload;
    for (const part of partsOf(recipe.payload)) {
      // Another dish on the same evening is another reason to shop, so the recipe is part of the name.
      const ingredient = `${recipe.id}.${part.id}`;
      wanted.set(sourceKey({ meal: meal.key, ingredient }), {
        part,
        ingredient,
        amount: scaled(part, meal.eat ?? servings ?? 1, servings ?? meal.eat ?? 1),
        dish: meal.title,
        meal,
      });
    }
  }
  const lineOf = (key: string, from: Source[]): Line | undefined => {
    const all = from.flatMap((s) => wanted.get(sourceKey(s)) ?? []);
    const [first] = all;
    const amount = addAmounts(all.map((w) => w.amount));
    if (!first || !amount) return undefined;
    const title = goodsName(first.part);
    return {
      key,
      title,
      aisle: first.part.aisle ?? aisleFor(title, rows),
      from: from.map(({ meal, ingredient }) => {
        const qty = wanted.get(sourceKey({ meal, ingredient }))?.amount.qty;
        return { meal, ingredient, ...(qty ? { qty } : {}) };
      }),
      dishes: [...new Set(all.map((w) => w.dish))],
      ...amount,
    };
  };
  const fill: Fill = { add: [], change: [], drop: [] };
  const covered = new Set<string>();
  const open: { row: Row; from: Source[]; touched: boolean }[] = [];
  for (const row of rows) {
    const { from, checked, kind } = row.payload;
    if (kind !== 'grocery' || !from?.length) continue;
    for (const s of from) covered.add(sourceKey(s));
    if (checked || row.deletedAt) continue;
    const still = from.filter((s) => wanted.has(sourceKey(s)));
    // Someone may have set another amount by hand. Only a change in the plan is worth a question.
    const other = still.some((s) => wanted.get(sourceKey(s))?.amount.qty !== s.qty);
    // A day that is over needs no shopping, but nobody asked to take it off either.
    const past = from.every((s) => s.meal.slice(0, 10) < today);
    if (!past) open.push({ row, from: still, touched: other || still.length !== from.length });
  }
  const groups = new Map<string, Source[]>();
  for (const [id, { part, meal, amount, ingredient }] of wanted) {
    if (covered.has(id) || !week.includes(meal.day) || meal.day < today) continue;
    const source = { meal: meal.key, ingredient };
    const name = goodKey(goodsName(part));
    const mine = open.find(
      ({ row, from }) => goodKey(row.payload.title) === name && !!lineOf(name, [...from, source]),
    );
    if (mine) {
      mine.from.push(source);
      mine.touched = true;
      continue;
    }
    const unit = amount.qty ? (families[amount.unit ?? '']?.base ?? amount.unit ?? '#') : '';
    const key = `${name} ${unit}`;
    groups.set(key, [...(groups.get(key) ?? []), source]);
  }
  for (const [key, from] of groups) {
    const line = lineOf(key, from);
    if (line) fill.add.push(line);
  }
  for (const { row, from, touched } of open) {
    const to = lineOf(row.id, from);
    if (!to) {
      if (!from.length) fill.drop.push(row);
      continue;
    }
    const { title, aisle = to.aisle } = row.payload;
    if (touched) fill.change.push({ row, to: { ...to, title, aisle } });
  }
  fill.add.sort((a, b) => a.title.localeCompare(b.title));
  return fill;
}

/* ---------------------------------------------------------------- wishes and secret claims */

export interface Claim {
  itemId: string;
  recipientUid: string;
  author: string;
  claimerLabel: string;
  /** Milliseconds. From then on the person the wish is for may see it. */
  revealAt: number;
}
const DAY = 86_400_000;
export const recipientOf = (w: Pick<Row, 'author' | 'payload'>) =>
  w.payload.recipientUid ?? w.author;

/**
 * What one viewer may be told about a wish. The person it is for and whoever wrote it down are told
 * the same words whether it is taken or not, and for them nothing is even asked before its day.
 */
export type Standing = 'secret' | 'opens' | 'giver';
export function standing(wish: Row, uid: string, today: Day): Standing {
  const recipient = recipientOf(wish) === uid;
  if (!recipient) return wish.author === uid ? 'secret' : 'giver';
  const { revealAt } = wish.payload;
  const from =
    revealAt && isValidLocalDate(revealAt)
      ? revealAt
      : add(getTodayLocalDate('UTC', new Date(wish.createdAt)), 30);
  return today >= from ? 'opens' : 'secret';
}
export const soonestReveal = (today: Day) => add(today, 2);
/** The later of the wish's own day and a month from now. */
export function suggestedReveal(wish: Row, today: Day): Day {
  const month = add(today, 30);
  const { revealAt } = wish.payload;
  return revealAt && isValidLocalDate(revealAt) && revealAt > month ? revealAt : month;
}
/** Midnight where the giver lives, and always more than the full day the server asks for. */
export function revealTime(day: Day, timezone: string, now: number) {
  return Math.max(localMidnightMillis(day, timezone), now + DAY + 600_000);
}
/** Where the words on the claim stop. Longer names are refused by the server. */
export const claimLabel = (name: string) => name.trim().slice(0, 80) || 'Someone';

/* ---------------------------------------------------------------- one line for a meal or a wish */

export interface MealLine {
  slot: Slot;
  day: Day;
  title: string;
}
const slotWords: Record<string, Slot> = {
  breakfast: 'breakfast',
  lunch: 'lunch',
  dinner: 'dinner',
  supper: 'dinner',
};
/** "dinner fri: lasagne". Only with the colon, because "dinner with Sam friday" is a date. */
export function readMeal(
  line: string,
  today: Day,
  weekStart: 'monday' | 'sunday' = 'monday',
): MealLine | null {
  const m = /^(breakfast|lunch|dinner|supper)\b([^:]{0,40}):\s*(\S.*)$/iu.exec(line.trim());
  const slot = slotWords[m?.[1]?.toLowerCase() ?? ''];
  if (!m || !slot) return null;
  const between = (m[2] ?? '').trim();
  const title = capital((m[3] ?? '').trim()).slice(0, 120);
  if (!between) return { slot, day: today, title };
  const day = findDay(between, today, { weekStart });
  if (!day || without(between, day).replace(/^(?:on|for)$/i, '')) return null;
  return { slot, day: day.value, title };
}
export const dayWords = (day: Day, today: Day) => {
  const away = diff(today, day);
  if (away === 0) return 'today';
  if (away === 1) return 'tomorrow';
  return dateWords(day);
};
/** A date that still says the right thing next week. */
export const dateWords = (day: Day) =>
  format(day, undefined, { weekday: 'short', day: 'numeric', month: 'short' });

export interface WishLine {
  title: string;
  url?: string;
  minor?: number;
  currency?: string;
  for?: string;
}
/** "kettle 45€ https://…" and "bike for Ida". A name in small letters stays part of the wish. */
export function readWish(line: string, currency: string): WishLine | null {
  const link = findUrl(line);
  const money = findMoney(link ? without(line, link) : line, currency);
  let title = without(link ? without(line, link) : line, money)
    .replace(/[\s,–-]+$/, '')
    .trim();
  const whom = /\s+for\s+(\p{Lu}[\p{L}'’-]*)$/u.exec(title);
  if (whom) title = title.slice(0, whom.index).trim();
  if (!title) return null;
  return {
    title: capital(title).slice(0, 120),
    ...(link ? { url: link.value } : {}),
    ...(money ? { minor: money.value.minorUnits, currency: money.value.currency } : {}),
    ...(whom?.[1] ? { for: whom[1] } : {}),
  };
}
