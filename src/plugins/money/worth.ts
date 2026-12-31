import { base, type Change, change } from '@core/data/documents';
import type { Item } from '@core/data/item';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  type LocalDateString as Day,
  daysInMonth,
  shiftMonth,
} from '@shared/dates/localDate';
import { applyFx, type FxSnapshot } from '@shared/money/fx';
import { createMoney } from '@shared/money/minorUnits';
import type { BaseDocument } from '@shared/schemas/base';
import { legs, type Posted, type Wallet } from './engine';

/** How things stood when a month ended. */
export interface WorthMark {
  home: string;
  assets: number;
  /** What was owed, as a number above zero. */
  debts: number;
  fxDate: string;
  /** Every wallet in its own currency. */
  wallets: Record<string, number>;
  /** The rate of each other currency on that day, so a later look needs no guess. */
  rates?: Record<string, FxSnapshot>;
  /** Currencies left out of the sums because no rate of that month is known. */
  missing?: string[];
}
export interface WorthDoc extends BaseDocument {
  marks: Record<string, WorthMark>;
}
export interface Worth {
  assets: number;
  debts: number;
  net: number;
  missing: string[];
}
export type RateOf = (currency: string) => FxSnapshot | null | undefined;

export const endOf = (month: string) =>
  assertLocalDate(`${month}-${String(daysInMonth(month)).padStart(2, '0')}`);
/** What someone owes on a loan. Before debts were kept below zero, any balance on one was a debt. */
export const owed = ({ type, signed }: Wallet, balance: number) =>
  type !== 'Liability' || (signed && balance > 0) ? 0 : Math.abs(balance);

export function worthOf(
  wallets: Item<Wallet>[],
  balances: Record<string, number>,
  home: string,
  rateOf: RateOf,
): Worth {
  const worth: Worth = { assets: 0, debts: 0, net: 0, missing: [] };
  for (const { id, payload } of wallets) {
    const balance = balances[id] ?? 0;
    if (!balance) continue;
    const { currency } = payload;
    const rate = currency === home ? undefined : rateOf(currency);
    if (currency !== home && !rate) {
      if (!worth.missing.includes(currency)) worth.missing.push(currency);
      continue;
    }
    const amount = createMoney(balance, currency);
    const value = rate ? applyFx(amount, home, rate).minorUnits : balance;
    const debt = owed(payload, value);
    if (debt) worth.debts += debt;
    else worth.assets += value;
  }
  worth.net = worth.assets - worth.debts;
  return worth;
}
/** Every balance at the end of a day: what is there now, without everything posted since. */
export function balancesAt(balances: Record<string, number>, entries: Posted[], end: Day) {
  const then = { ...balances };
  for (const e of entries)
    if (e.day > end)
      for (const [wallet, value] of Object.entries(legs(e)))
        then[wallet] = (then[wallet] ?? 0) - value;
  return then;
}
/** One wallet on every seventh day up to today, for a line that shows how it moved. */
export function trail(balance: number, entries: Posted[], wallet: string, today: Day, points = 14) {
  const days = Array.from({ length: points }, (_, i) => addDays(today, (i + 1 - points) * 7));
  const then = days.map(() => balance);
  for (const e of entries) {
    // Entries stand newest first, so nothing older than the first day matters.
    if (e.day <= (days[0] ?? today)) break;
    const moved = legs(e)[wallet];
    if (moved)
      for (const [i, day] of days.entries()) if (e.day > day) then[i] = (then[i] ?? 0) - moved;
  }
  return then;
}
/** Rates that entries of a month were frozen with. The last one is the closest to its end. */
export function ratesSeen(entries: Posted[], month: string, home: string) {
  const seen: Record<string, FxSnapshot> = {};
  for (const e of entries.toReversed())
    if (e.day.startsWith(month) && e.home === home && e.currency !== home) seen[e.currency] = e.fx;
  return seen;
}
/** Months that have ended since the first entry, oldest first. */
export function endedMonths(entries: Posted[], today: Day, most = 60) {
  const first = entries.at(-1)?.day.slice(0, 7);
  const now = today.slice(0, 7);
  return Array.from({ length: most }, (_, i) => shiftMonth(now, i - most)).filter(
    (m) => first && m >= first,
  );
}
const same = (a: Record<string, number>, b: Record<string, number>) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => (a[k] ?? 0) === (b[k] ?? 0));
const filled = (balances: Record<string, number>, wallets: Item<Wallet>[]) =>
  Object.fromEntries(
    wallets.flatMap(({ id }) => (balances[id] ? [[id, balances[id]] as const] : [])),
  );

export interface MonthEnd extends Worth {
  month: string;
}
/** Net worth at each month end. Balances come from the ledger, and only the rates are remembered. */
export function history(
  wallets: Item<Wallet>[],
  balances: Record<string, number>,
  entries: Posted[],
  home: string,
  today: Day,
  marks: Record<string, WorthMark>,
): MonthEnd[] {
  return endedMonths(entries, today).map((month) => {
    const mark = marks[month];
    const seen = ratesSeen(entries, month, home);
    const rates = mark?.home === home ? { ...seen, ...mark.rates } : seen;
    return {
      month,
      ...worthOf(wallets, balancesAt(balances, entries, endOf(month)), home, (c) => rates[c]),
    };
  });
}
/**
 * Marks to write: a month that ended without one, or one whose balances changed because an older
 * entry was added later. `stored` gives the table kept for a day, if there is one.
 */
export async function missingMarks(
  wallets: Item<Wallet>[],
  balances: Record<string, number>,
  entries: Posted[],
  home: string,
  today: Day,
  marks: Record<string, WorthMark>,
  stored: (day: Day, currency: string) => Promise<FxSnapshot | null>,
): Promise<Record<string, WorthMark>> {
  const next: Record<string, WorthMark> = {};
  for (const month of endedMonths(entries, today)) {
    const end = endOf(month);
    const then = filled(balancesAt(balances, entries, end), wallets);
    const mark = marks[month];
    if (mark && (mark.home !== home || same(mark.wallets, then))) continue;
    const rates: Record<string, FxSnapshot> = {};
    const seen = ratesSeen(entries, month, home);
    const abroad = wallets.filter((w) => then[w.id] && w.payload.currency !== home);
    for (const code of new Set(abroad.map((w) => w.payload.currency))) {
      const rate = mark?.rates?.[code] ?? (await stored(end, code)) ?? seen[code];
      if (rate) rates[code] = rate;
    }
    const { assets, debts, missing } = worthOf(wallets, then, home, (c) => rates[c]);
    next[month] = {
      home,
      assets,
      debts,
      fxDate: end,
      wallets: then,
      ...(Object.keys(rates).length ? { rates } : {}),
      ...(missing.length ? { missing } : {}),
    };
  }
  return next;
}
/** A year that has no document yet is one write. In one that exists, only its new marks travel. */
export function markChanges(
  root: string,
  next: Record<string, WorthMark>,
  years: string[],
): Change[] {
  const path = `${root}/netWorthRollups`;
  const byYear = new Map<string, Record<string, WorthMark>>();
  for (const [month, mark] of Object.entries(next)) {
    const year = month.slice(0, 4);
    byYear.set(year, { ...byYear.get(year), [month]: mark });
  }
  return [...byYear].flatMap(([year, marks]) => {
    const doc = (some: Record<string, WorthMark>): WorthDoc => ({ ...base(year), marks: some });
    if (!years.includes(year)) return [change(path, doc(marks))];
    return Object.entries(marks).map(([month, mark]) => ({
      ...change(path, doc({ [month]: mark })),
      mergeKey: month,
    }));
  });
}
