import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { getCurrencyMeta, ISO_4217_CURRENCIES, parseMajorToMinor } from '@shared/money/minorUnits';
import { fingerprint, legs, type Posted, unused } from './engine';

/** At most this many entries at once and per person and day. Each one is three writes. */
export const limits = { run: 200, day: 500 };

export type DateOrder = 'day' | 'month' | 'year';
export interface Layout {
  /** Rows above the table, its header line included. */
  skip: number;
  date: number;
  text: number;
  /** One column with signs, or two: money out and money in. */
  amount: number;
  credit?: number;
  currency?: number;
  order: DateOrder;
  /** What separates decimals. */
  mark: ',' | '.';
  /** Some cards write what was spent as a positive number. */
  flipped: boolean;
}

const dated = /^\s*(\d{1,4})[./\- ](\d{1,2})[./\- ](\d{1,4})(?:[T\s]+\d{1,2}:\d{2}.*)?$/;
const plainDay = /^\s*(\d{4})(\d{2})(\d{2})\s*$/;
/** The numbers of a date as they are written, before anyone knows which is the month. */
function pieces(text: string): [number, number, number] | null {
  const hit = dated.exec(text) ?? plainDay.exec(text);
  return hit ? [Number(hit[1]), Number(hit[2]), Number(hit[3])] : null;
}
export function readDay(text: string, order: DateOrder): Day | null {
  const found = pieces(text);
  if (!found) return null;
  const [a, b, c] = found;
  // A year of four digits in front says it by itself.
  const [year, month, day] = a > 31 ? [a, b, c] : order === 'month' ? [c, a, b] : [c, b, a];
  if (order === 'year' && a <= 31) return null;
  const full = year < 100 ? 2000 + year : year;
  const iso = `${full}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  return isValidLocalDate(iso) ? iso : null;
}
/** Which orders fit every date in the column. When two do, the person decides. */
export function orders(values: string[]): DateOrder[] {
  const dates = values.filter((v) => v.trim());
  if (!dates.length) return [];
  if (dates.every((v) => (pieces(v)?.[0] ?? 0) > 31)) return ['year'];
  return (['day', 'month'] as const).filter((order) => dates.every((v) => readDay(v, order)));
}

/** "-1.234,56", "1,234.56-", "(12.50)", "12,50 S" and the like, in minor units with their sign. */
export function readFigure(text: string, currency: string, mark: ',' | '.'): number | null {
  const cleaned = text.replace(/[\s\u00a0\u202f'’]/g, '').replace(/\u2212/g, '-');
  const hit = /^([^\d,.()+-]*)([(+-]?)([^\d,.()+-]*)([\d.,]+)([)+-]?)([A-Za-z\p{Sc}]*)$/u.exec(
    cleaned,
  );
  if (!hit) return null;
  const [, , before = '', , digits = '', after = '', unit = ''] = hit;
  if ((before === '(') !== (after === ')')) return null;
  const other = mark === ',' ? '.' : ',';
  const grouped = digits.replaceAll(other, '');
  // A separator of thousands stands before three digits, or it means something else.
  const [whole = '', part, more] = digits.split(mark);
  if (
    more !== undefined ||
    (whole.includes(other) && !/^\d{1,3}(?:[.,]\d{2,3})*[.,]\d{3}$/.test(whole))
  )
    return null;
  if (part?.includes(other)) return null;
  const { exponent } = getCurrencyMeta(currency);
  // Zeros beyond what the currency has say nothing.
  const [left = '0', right = ''] = grouped.split(mark);
  const trimmed = right.length > exponent ? right.replace(/0+$/, '').padEnd(exponent, '0') : right;
  try {
    const { minorUnits } = parseMajorToMinor(
      trimmed ? `${left || '0'}.${trimmed}` : left || '0',
      currency,
    );
    // German banks write S for what leaves and H for what arrives. Others write DR and CR.
    const out = before === '-' || before === '(' || after === '-' || /^(?:S|DR?|DB)$/i.test(unit);
    return minorUnits === 0 ? 0 : out ? -minorUnits : minorUnits;
  } catch {
    return null;
  }
}
/** The decimal mark a column of amounts uses. */
export function markOf(values: string[]): ',' | '.' {
  let comma = 0;
  let point = 0;
  for (const value of values) {
    const last = /([.,])(\d+)\D*$/.exec(value.trim());
    if (!last) continue;
    // Three digits after a single mark are thousands more often than not.
    const sure = last[2]?.length !== 3 || /[.,].*[.,]/.test(value);
    if (last[1] === ',') comma += sure ? 2 : 0;
    else point += sure ? 2 : 0;
  }
  return comma > point ? ',' : '.';
}

const figure = /^[\s\p{Sc}A-Za-z()+\-\u2212]*\d[\d.,'’\s\u00a0\u202f]*[\s\p{Sc}A-Za-z()+-]*$/u;
const looksLikeAmount = (text: string) => figure.test(text) && !pieces(text);
const heads = {
  date: /date|datum|buchung|valuta|fecha|data|tag\b/i,
  text: /desc|text|payee|merchant|name|verwendung|empf|zahlung|memo|detail|narrat|reference|purpose|concept|libell/i,
  amount: /amount|betrag|value|sum|umsatz|importe|montant|total/i,
  out: /debit|paid out|withdraw|out\b|soll|belast|ausgang|lastschrift/i,
  in: /credit|paid in|deposit|in\b|haben|gutschrift|eingang/i,
  balance: /balance|saldo|kontostand/i,
  currency: /currency|w[äa]hrung|ccy|divisa/i,
};
/**
 * How a statement is laid out, as a first proposal. The person sees it next to the rows and can
 * change every part of it.
 */
export function layoutOf(rows: string[][]): Layout | null {
  // Most rows with a date are as wide as the table. A line above it may hold a date as well.
  const widths = new Map<number, number>();
  for (const row of rows)
    if (row.length > 1 && row.some((cell) => pieces(cell)))
      widths.set(row.length, (widths.get(row.length) ?? 0) + 1);
  const [width = 0] = [...widths].sort((a, b) => b[1] - a[1])[0] ?? [];
  const first = rows.findIndex((row) => row.length === width && row.some((cell) => pieces(cell)));
  if (first < 0) return null;
  const body = rows.slice(first, first + 60).filter((row) => row.length >= width - 1);
  const header = (rows[first - 1]?.length ?? 0) >= width - 1 ? (rows[first - 1] ?? []) : [];
  const column = (i: number) => body.map((row) => row[i] ?? '');
  const share = (i: number, test: (cell: string) => boolean) => {
    const cells = column(i).filter((c) => c.trim());
    return cells.length ? cells.filter(test).length / cells.length : 0;
  };
  const all = Array.from({ length: width }, (_, i) => i);
  const named = (i: number, pattern: RegExp) => pattern.test(header[i] ?? '');
  const date =
    all.find((i) => share(i, (c) => !!pieces(c)) > 0.7 && named(i, heads.date)) ??
    all.find((i) => share(i, (c) => !!pieces(c)) > 0.7);
  if (date === undefined) return null;
  const numeric = all.filter(
    (i) =>
      share(i, looksLikeAmount) > 0.9 && !pieces(column(i)[0] ?? '') && !named(i, heads.balance),
  );
  const out = numeric.find((i) => named(i, heads.out));
  const into = numeric.find((i) => i !== out && named(i, heads.in));
  const pair = out !== undefined && into !== undefined;
  const amount = pair
    ? out
    : (numeric.find((i) => named(i, heads.amount)) ??
      numeric.find((i) => column(i).some((c) => /[-\u2212(]/.test(c))) ??
      numeric[0]);
  if (amount === undefined) return null;
  const letters = (i: number) =>
    column(i).reduce((sum, c) => sum + c.replace(/[^\p{L}]/gu, '').length, 0);
  const texts = all.filter(
    (i) => i !== date && i !== amount && i !== into && !pieces(column(i)[0] ?? ''),
  );
  const text =
    texts.filter((i) => named(i, heads.text)).sort((a, b) => letters(b) - letters(a))[0] ??
    texts.sort((a, b) => letters(b) - letters(a))[0] ??
    date;
  const currency = all.find(
    (i) => i !== text && share(i, (c) => c.trim().toUpperCase() in ISO_4217_CURRENCIES) > 0.9,
  );
  const figures = [...column(amount), ...(pair ? column(into) : [])];
  const fits = orders(column(date));
  return {
    skip: first,
    date,
    text,
    amount,
    ...(pair ? { credit: into } : {}),
    ...(currency === undefined ? {} : { currency }),
    order: fits[0] ?? 'day',
    mark: markOf(figures),
    flipped: false,
  };
}

export interface Line {
  /** Its place in the file, for the list on screen. */
  at: number;
  day: Day | null;
  text: string;
  /** Minor units of the wallet's currency, below zero when money left. */
  amount: number | null;
  id: string;
  state: 'new' | 'known' | 'undone' | 'similar' | 'unread';
  /** Why it cannot be read, or the title of the entry it looks like. */
  why?: string;
}
/**
 * Reads every row and says what would happen to it. An identifier is made from what the row says and
 * how many equal rows came before it, so the same file adds nothing twice and two equal coffees stay
 * two.
 */
export function readStatement(
  rows: string[][],
  layout: Layout,
  wallet: { id: string; currency: string },
  entries: Posted[],
): Line[] {
  const known = new Map(entries.map((e) => [e.id, e]));
  const undone = new Set(entries.map((e) => e.reverses).filter(Boolean));
  const here = entries.filter(
    (e) => !e.reverses && !undone.has(e.id) && legs(e)[wallet.id] !== undefined,
  );
  const twins = new Map<string, number>();
  const matched = new Set<string>();
  const taken = entries.filter((e) => e.reverses?.startsWith('i_'));
  return rows.slice(layout.skip).flatMap((row, i): Line[] => {
    const cell = (at?: number) => (at === undefined ? '' : (row[at] ?? '')).trim();
    const units = (at?: number) => readFigure(cell(at), wallet.currency, layout.mark);
    const day = readDay(cell(layout.date), layout.order);
    const text = cell(layout.text).replace(/\s+/g, ' ').slice(0, 140);
    let amount: number | null;
    if (layout.credit === undefined) amount = units(layout.amount);
    else {
      const [out, into] = [units(layout.amount), units(layout.credit)];
      amount = into ? Math.abs(into) : out ? -Math.abs(out) : (out ?? into);
    }
    if (amount && layout.flipped) amount = -amount;
    const line = { at: layout.skip + i, day, text: text || 'Bank entry', amount };
    const currency = cell(layout.currency).toUpperCase();
    // Totals and notes under the table have neither a date nor an amount.
    if (!day && amount === null) return [];
    const why = !day
      ? 'The date cannot be read.'
      : amount === null
        ? 'The amount cannot be read.'
        : amount === 0
          ? 'Nothing was paid.'
          : currency && currency !== wallet.currency
            ? `This is in ${currency}, the wallet is in ${wallet.currency}.`
            : '';
    if (why || !day || !amount) return [{ ...line, id: '', state: 'unread', why }];
    const twin = JSON.stringify([day, amount, text]);
    const place = twins.get(twin) ?? 0;
    twins.set(twin, place + 1);
    const id = `i_${fingerprint(wallet.id, day, amount, text, place)}`;
    const next = unused(id, taken);
    if (known.has(next)) return [{ ...line, id: next, state: 'known' }];
    if (next !== id) return [{ ...line, id: next, state: 'undone' }];
    const like = here.find(
      (e) =>
        !matched.has(e.id) &&
        !e.id.startsWith('i_') &&
        legs(e)[wallet.id] === amount &&
        Math.abs(diff(e.day, day)) <= 3,
    );
    if (like) {
      matched.add(like.id);
      return [{ ...line, id: next, state: 'similar', why: like.title }];
    }
    return [{ ...line, id: next, state: 'new' }];
  });
}
/** How many more entries this person may bring in today. The ledger itself keeps count. */
export function allowance(
  entries: Posted[],
  by: string,
  today: string,
  dayOf: (at: string) => string,
) {
  const spent = entries.filter(
    (e) => e.id.startsWith('i_') && e.by === by && dayOf(e.at) === today,
  ).length;
  return Math.max(0, Math.min(limits.run, limits.day - spent));
}
