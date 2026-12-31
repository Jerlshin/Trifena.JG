import { cut, earliest, type Found, hits, measured, plain, thousandths } from './text.js';

export interface Quantity {
  /** Whole thousandths, so 1.5 kg is 1500 and a half is 500. */
  qty: number;
  unit?: string;
}

/** The short name a unit is stored under. */
const units = new Map([
  ['g', 'g'],
  ['gram', 'g'],
  ['grams', 'g'],
  ['kg', 'kg'],
  ['kilo', 'kg'],
  ['kilos', 'kg'],
  ['mg', 'mg'],
  ['l', 'l'],
  ['litre', 'l'],
  ['litres', 'l'],
  ['liter', 'l'],
  ['liters', 'l'],
  ['ml', 'ml'],
  ['cl', 'cl'],
  ['dl', 'dl'],
  ['lb', 'lb'],
  ['lbs', 'lb'],
  ['oz', 'oz'],
  ['tsp', 'tsp'],
  ['tbsp', 'tbsp'],
  ['cup', 'cup'],
  ['cups', 'cup'],
]);
/** Units of which three decimals make sense. In "1.000 g" the point groups thousands. */
const large = new Set(['kg', 'l', 'lb']);
// "1 can opener" is no can, so these need a plural or "of".
const containers = 'can|tin|jar|bottle|bag|box|pack|packet|carton|bunch|slice|clove|tube|roll';
const container = new RegExp(`^\\s*(${containers})(?:(?:e?s)(?![a-z])|(?=\\s+of\\b))`, 'i');
const unit = new RegExp(`^\\s*(${[...units.keys()].join('|')})(?![\\p{L}\\p{N}'’])`, 'iu');

const glyphs = new Map([
  ['½', 500],
  ['¼', 250],
  ['¾', 750],
  ['⅓', 333],
  ['⅔', 667],
  ['⅛', 125],
  ['⅜', 375],
  ['⅝', 625],
  ['⅞', 875],
]);
const glyph = new RegExp(`(?:(\\d{1,3})\\s?)?([${[...glyphs.keys()].join('')}])`);
const fraction = /(?:(\d{1,3})\s+)?(\d)\/(2|3|4|5|6|8|10)/;
const number = /\d+(?:[.,'’]\d+)*/;
const multiplied = /[x×]\s?(\d{1,3})/i;

/**
 * How much of something: 2x milk, 2 bread, 500 g flour, 1 l, ½, 1 1/2, 1,5 kg. With a unit, an x or a
 * fraction it may stand anywhere. A plain number has to come first or last, as in "2 bread" and
 * "eggs 6". Split a list with `splitList` first.
 */
export function findQuantity(source: string): Found<Quantity> | null {
  const text = plain(source);
  const read = (hit: RegExpExecArray, amount: (unit?: string) => number | null, loose: boolean) => {
    let end = hit.index + hit[0].length;
    const rest = text.slice(end);
    const known = unit.exec(rest);
    const held = known ? null : container.exec(rest);
    const times = /^\s?[x×](?![\p{L}\p{N}])/iu.exec(rest);
    const name = known ? units.get(known[1]?.toLowerCase() ?? '') : held?.[1]?.toLowerCase();
    const qty = amount(name);
    if (!qty || qty > 1_000_000_000) return null;
    const more = (known ?? held ?? times)?.[0];
    if (!more) {
      const edge = !text.slice(0, hit.index).trim() || !rest.replace(/[\s.!]+/g, '');
      if (measured(rest) || (!loose && !edge)) return null;
    }
    end += more?.length ?? 0;
    return cut<Quantity>(source, hit.index, end, name ? { qty, unit: name } : { qty });
  };
  const first = (
    pattern: RegExp,
    amount: (hit: RegExpExecArray, unit?: string) => number | null,
    loose = false,
  ) => {
    // A unit may stand close to its number, so what follows is checked by `read`.
    for (const hit of numbersBefore(text, pattern)) {
      const found = read(hit, (name) => amount(hit, name), loose);
      if (found) return found;
    }
    return null;
  };
  return earliest([
    first(
      glyph,
      ([, whole, part = '']) => Number(whole ?? 0) * 1000 + (glyphs.get(part) ?? 0),
      true,
    ),
    first(
      fraction,
      ([, whole, top, bottom]) =>
        Number(top) < Number(bottom)
          ? Number(whole ?? 0) * 1000 + Math.round((Number(top) * 1000) / Number(bottom))
          : null,
      true,
    ),
    first(number, ([raw], name) => thousandths(raw, !name || !large.has(name))),
    first(multiplied, ([, n]) => Number(n) * 1000, true),
  ]);
}

/** Like `hits`, but a unit or an x may touch the number. */
function* numbersBefore(text: string, pattern: RegExp): Generator<RegExpExecArray> {
  const open = new RegExp(
    `${pattern.source}(?=\\s*(?:[x×]|${[...units.keys(), containers].join('|')}))`,
    'gi',
  );
  const close = new Set<number>();
  for (const hit of text.matchAll(open)) {
    const before = text.slice(0, hit.index);
    if (/(?:[\p{L}\p{N}_\p{Sc}]|\d[.,:'’/–-])$/u.test(before)) continue;
    close.add(hit.index);
    yield hit as RegExpExecArray;
  }
  for (const hit of hits(text, pattern)) if (!close.has(hit.index)) yield hit;
}

/** Goods that have an "and" in their name. */
const pairs =
  /^(?:mac(?:aroni)?|half|fish|gin|cookies|salt and vinegar|salt|sweet|ben|peanut butter|rum)\s+(?:and|&)\s+(?:cheese|half|chips|tonic|cream|vinegar|sour|jerry|jelly|raisin)/i;

/**
 * A line of goods as single entries: "milk, eggs and 2 bread". Commas, semicolons, line breaks and
 * "and" divide it. "1,5 kg", what stands in brackets and names such as "mac and cheese" stay whole.
 */
export function splitList(source: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let i = 0; i < source.length; i++) {
    const char = source.charAt(i);
    if ('(['.includes(char)) depth += 1;
    else if (')]'.includes(char)) depth = Math.max(0, depth - 1);
    const decimal =
      char === ',' && /\d/.test(source.charAt(i - 1)) && /\d/.test(source.charAt(i + 1));
    if (char !== '\n' && (depth > 0 || decimal || !',;'.includes(char))) continue;
    parts.push(source.slice(from, i));
    from = i + 1;
    if (char === '\n') depth = 0;
  }
  parts.push(source.slice(from));
  return parts
    .flatMap((part) => {
      const whole = part.replace(/^\s*(?:[-*•]\s+|and\s+)/i, '').trim();
      const goods = whole.replace(/^[\d.,/½¼¾]+\s*(?:x\s+)?/i, '');
      if (pairs.test(goods) || /[([].*\s(?:and|&)\s.*[)\]]/i.test(whole)) return [whole];
      return whole.split(/\s+(?:and|&)\s+/i);
    })
    .map((part) => part.trim())
    .filter(Boolean);
}
