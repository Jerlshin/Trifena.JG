import { ISO_4217_CURRENCIES, parseAmountInput } from '../money/minorUnits.js';
import { atEnd, cut, earliest, type Found, hits, numbersIn, plain } from './text.js';

export interface MoneyFound {
  minorUnits: number;
  currency: string;
}

/** Signs that mean one currency. */
const signs = new Map([
  ['€', 'EUR'],
  ['euro', 'EUR'],
  ['euros', 'EUR'],
  ['£', 'GBP'],
  ['¥', 'JPY'],
  ['￥', 'JPY'],
  ['yen', 'JPY'],
  ['₹', 'INR'],
  ['₨', 'INR'],
  ['rs', 'INR'],
  ['rupee', 'INR'],
  ['rupees', 'INR'],
  ['₩', 'KRW'],
  ['₫', 'VND'],
  ['฿', 'THB'],
  ['₱', 'PHP'],
  ['zł', 'PLN'],
  ['rp', 'IDR'],
  ['rupiah', 'IDR'],
  ['rm', 'MYR'],
  ['us$', 'USD'],
  ['a$', 'AUD'],
  ['au$', 'AUD'],
  ['c$', 'CAD'],
  ['ca$', 'CAD'],
  ['s$', 'SGD'],
  ['nz$', 'NZD'],
  ['r$', 'BRL'],
  ['mx$', 'MXN'],
]);
/** Signs that several countries use. The home currency decides, else the first, if one is usual. */
const shared = new Map<string, (string | null)[]>([
  ['$', ['USD', 'AUD', 'CAD', 'NZD', 'SGD', 'MXN', 'CLP']],
  ['dollar', ['USD', 'AUD', 'CAD', 'NZD', 'SGD']],
  ['dollars', ['USD', 'AUD', 'CAD', 'NZD', 'SGD']],
  ['kr', [null, 'SEK', 'NOK', 'DKK', 'ISK']],
  ['r', [null, 'ZAR']],
  ['fr', [null, 'CHF']],
  ['dh', [null, 'AED']],
]);

/** The currency a sign or code stands for. Null for any other word, such as the "for" in "12 for". */
function currencyOf(sign: string, home: string, before: boolean, sure = false): string | null {
  const name = sign.replace(/\.$/, '').toLowerCase();
  const known = signs.get(name);
  if (known) return known;
  const several = shared.get(name);
  if (several) return several.includes(home) ? home : (several[0] ?? null);
  const code = name.toUpperCase();
  if (!Object.hasOwn(ISO_4217_CURRENCIES, code)) return null;
  // "php 8" and "cad files" are not money. In small letters a code has to follow its number.
  const written = sign === code;
  const doubtful = (code === 'PHP' || code === 'CAD') && code !== home && !sure;
  if (doubtful && (before || !written)) return null;
  return written || !before ? code : null;
}

/** A real currency the app cannot hold. Its number must not turn into the home currency. */
const foreign = (code: string) => {
  try {
    return !!new Intl.DisplayNames('en', { type: 'currency', fallback: 'none' }).of(code);
  } catch {
    return false;
  }
};

const digits = String.raw`\d+(?:[.,'’\u00a0\u202f]\d+)*`;
const sign = String.raw`[A-Za-z]{0,3}\p{Sc}`;
const signFirst = new RegExp(
  String.raw`(${sign}|[A-Za-z]{1,3}\.?)\s?(${digits})(?:\s?([A-Z]{3})(?![\p{L}\p{N}]))?`,
  'u',
);
const signLast = new RegExp(
  String.raw`(\d{1,3}(?: \d{3})+(?:[.,]\d{1,3})?|${digits})\s?(${sign}|\p{L}{1,7})`,
  'u',
);

/**
 * The first amount of money: €12, 12 EUR, $4.50, 1.250,00, 1'250. Only currencies the ledger can
 * hold. A sign that several countries share means the home currency if that one uses it. "kr" with
 * any other home stays text, because guessing at a currency is worse than asking.
 *
 * A number without a currency counts only with `bare`, after a word such as "spent". Of several
 * numbers the first with a decimal mark is taken, else the first. Lengths and dates never are.
 */
export function findMoney(
  source: string,
  home: string,
  { bare = false }: { bare?: boolean } = {},
): Found<MoneyFound> | null {
  const text = plain(source);
  const read = (hit: RegExpExecArray, raw: string, currency: string | null) => {
    if (!currency) return null;
    try {
      const { minorUnits } = parseAmountInput(raw, currency);
      return cut(source, hit.index, hit.index + hit[0].length, { minorUnits, currency });
    } catch {
      // Too many decimals, or groups that do not add up.
      return null;
    }
  };
  const first = (pattern: RegExp, use: (hit: RegExpExecArray) => Found<MoneyFound> | null) => {
    for (const hit of hits(text, pattern, '/')) {
      const found = use(hit);
      if (found) return found;
    }
    return null;
  };
  const named = earliest([
    first(signFirst, (hit) => {
      const [all, mark = '', raw = '', code] = hit;
      const currency = currencyOf(mark, home, true);
      if (!code) return read(hit, raw, currency);
      const exact = currency && currencyOf(code, home, false);
      // "$12 CAD" says which dollar. "€12 BBQ" does not.
      if (exact) return read(hit, raw, exact);
      const end = all.length - code.length;
      hit[0] = all.slice(0, end).trimEnd();
      return read(hit, raw, currency);
    }),
    first(signLast, (hit) => read(hit, hit[1] ?? '', currencyOf(hit[2] ?? '', home, false, bare))),
  ]);
  if (named || !bare) return named;

  const usable = [...numbersIn(text)].flatMap((hit) => {
    const next = /^\s?(\p{L}+)/u.exec(text.slice(hit.index + hit[0].length))?.[1] ?? '';
    if (/^[A-Z]{3}$/.test(next) && foreign(next)) return [];
    // An unclear "50 kr" is not 50 of the home currency.
    if (shared.has(next.toLowerCase()) || (next && signs.has(next.toLowerCase()))) return [];
    const found = Object.hasOwn(ISO_4217_CURRENCIES, home) ? read(hit, hit[0], home) : null;
    return found ? [found] : [];
  });
  // "bought 2 books for 30": the first number counts things, the last one is the price.
  const priced = /\b(?:bought|got)\b/i.test(text)
    ? usable.find((f) => /\bfor\s+$/i.test(text.slice(0, f.start)) && atEnd(text, f.end))
    : undefined;
  return usable.find((f) => /[.,]\d{1,2}$/.test(f.text)) ?? priced ?? usable[0] ?? null;
}
