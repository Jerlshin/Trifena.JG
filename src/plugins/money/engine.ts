import { base, type Change, change } from '@core/data/documents';
import type { Item } from '@core/data/items';
import {
  addDaysLocalDate as addDays,
  addMonthsLocalDate as addMonths,
  type LocalDateString as Day,
  daysInMonth,
  diffDaysLocalDate as diff,
} from '@shared/dates/localDate';
import { applyFx, type FxSnapshot, type FxTable, snapshotRate } from '@shared/money/fx';
import { allocateSplit, createMoney } from '@shared/money/minorUnits';
import type { BaseDocument } from '@shared/schemas/base';

export const walletTypes = ['Bank', 'Cash', 'Card', 'Savings', 'Investment', 'Liability'] as const;
export const expenseCategories = [
  'Groceries',
  'Eating out',
  'Home',
  'Transport',
  'Health',
  'Fun',
  'Travel',
  'Subscriptions',
  'Learning',
  'Gifts',
  'Giving',
  'Other',
];
export const incomeCategories = ['Salary', 'Freelance', 'Gift', 'Refund', 'Interest', 'Other'];

export interface Wallet {
  kind: 'wallet';
  title: string;
  type: (typeof walletTypes)[number];
  currency: string;
  archived: boolean;
}
export interface Budget {
  kind: 'budget';
  title: string;
  /** Empty covers all spending. */
  category: string;
  currency: string;
  limit: number;
}
export interface Bill {
  kind: 'bill';
  title: string;
  category: string;
  currency: string;
  amount: number;
  wallet: string;
  every: 'Weekly' | 'Monthly' | 'Yearly';
  due: Day;
  anchor: number;
  active: boolean;
}
export type Record_ = Wallet | Budget | Bill;
export type Kind = 'expense' | 'income' | 'transfer' | 'opening' | 'adjustment' | 'settlement';

/**
 * One posted fact. Amounts are signed integers in the wallet's currency: money leaving is negative.
 * Nothing here is ever edited. A correction posts the exact opposite, then the right version.
 */
export interface Entry {
  kind: Kind;
  day: Day;
  tz: string;
  at: string;
  by: string;
  title: string;
  category: string;
  /** Empty when a person paid with their own money instead of a shared wallet. */
  wallet: string;
  amount: number;
  currency: string;
  toWallet?: string;
  toAmount?: number;
  toCurrency?: string;
  home: string;
  homeAmount: number;
  fx: FxSnapshot;
  /** What the receipt said, when it was in another currency than the wallet. */
  foreign?: { currency: string; amount: number; fx: FxSnapshot };
  /** Shares are positive and sum exactly to the amount. */
  split?: { paidBy: string; shares: Record<string, number> };
  /** A single payment that clears debts in several currencies. */
  clears?: Record<string, number>;
  /** Optional memo/note attached to this transaction. */
  note?: string;
  /** Optional tags (e.g. `#lisbon-2026`) powering automatic Trip & Event spending envelopes. */
  tags?: string[];
  bill?: string;
  reverses?: string;
}
export type Posted = Entry & { id: string };
export interface MonthDoc extends BaseDocument {
  year: string;
  last: string;
  marks: Record<string, Entry>;
}
export interface Balances extends BaseDocument {
  last: string;
  marks: Record<string, number>;
}

export function legs(e: Entry): Record<string, number> {
  return {
    ...(e.wallet ? { [e.wallet]: e.amount } : {}),
    ...(e.toWallet ? { [e.toWallet]: e.toAmount ?? 0 } : {}),
  };
}
/** The entry, its month and the wallet balances change together or not at all. */
export function posting(root: string, id: string, entry: Entry): Change[] {
  const month = entry.day.slice(0, 7);
  const stamp = { ...base(id), createdAt: entry.at, updatedAt: entry.at };
  const rollup: MonthDoc = {
    ...base(month),
    year: month.slice(0, 4),
    last: id,
    marks: { [id]: entry },
  };
  const changes: Change[] = [
    change(`${root}/transactions`, { ...stamp, author: entry.by, month, entry } as BaseDocument),
    { ...change(`${root}/ledgerMonths`, rollup), mergeKey: id },
  ];
  if (entry.wallet) {
    const balances: Balances = { ...base('current'), last: id, marks: {} };
    changes.push({ ...change(`${root}/ledgerBalances`, balances), add: legs(entry) });
  }
  return changes;
}
/** One fixed identifier per entry, so two devices can never reverse the same thing twice. */
export const reversalId = (id: string) => `r_${id}`;
export function reversal(e: Posted, by: string, at: string): Entry {
  const { id, ...entry } = e;
  return {
    ...entry,
    by,
    at,
    title: `Undo · ${e.title}`.slice(0, 140),
    amount: -e.amount,
    homeAmount: e.homeAmount === 0 ? 0 : -e.homeAmount,
    ...(e.toAmount === undefined ? {} : { toAmount: -e.toAmount }),
    ...(e.foreign ? { foreign: { ...e.foreign, amount: -e.foreign.amount } } : {}),
    reverses: id,
  };
}
export function entriesOf(months: MonthDoc[]): Posted[] {
  const seen = new Map<string, Posted>();
  for (const m of months)
    for (const [id, e] of Object.entries(m.marks ?? {})) seen.set(id, { ...e, id });
  return [...seen.values()].sort((a, b) =>
    a.day === b.day ? b.at.localeCompare(a.at) : b.day.localeCompare(a.day),
  );
}
/** What still counts: neither undone entries nor the reversals that undid them. */
export function standing(entries: Posted[]) {
  const undone = new Set(entries.map((e) => e.reverses).filter(Boolean));
  return entries.filter((e) => !e.reverses && !undone.has(e.id));
}

/**
 * Value in the currency on screen. Uses the amount or the rate frozen on the day. Only an entry
 * recorded against a different home currency falls back to a current rate, and is marked as such.
 */
export function valueIn(e: Entry, currency: string, table: FxTable | null) {
  if (e.currency === currency) return { value: e.amount, estimated: false };
  if (e.home === currency) return { value: e.homeAmount, estimated: false };
  const rate = table && snapshotRate(table, e.currency, currency);
  if (!rate) return null;
  return {
    value: applyFx(createMoney(e.amount, e.currency), currency, rate).minorUnits,
    estimated: true,
  };
}
export interface Flow {
  spent: number;
  earned: number;
  estimated: boolean;
  missing: number;
}
export function flow(entries: Posted[], currency: string, table: FxTable | null): Flow {
  const total: Flow = { spent: 0, earned: 0, estimated: false, missing: 0 };
  for (const e of entries) {
    if (e.kind !== 'expense' && e.kind !== 'income') continue;
    const v = valueIn(e, currency, table);
    if (!v) {
      total.missing++;
      continue;
    }
    total.estimated ||= v.estimated;
    if (e.kind === 'expense') total.spent -= v.value;
    else total.earned += v.value;
  }
  return total;
}
export function byCategory(entries: Posted[], currency: string, table: FxTable | null) {
  const totals = new Map<string, number>();
  for (const e of entries) {
    if (e.kind !== 'expense') continue;
    const v = valueIn(e, currency, table);
    if (v) totals.set(e.category, (totals.get(e.category) ?? 0) - v.value);
  }
  return [...totals].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
}
export function byTag(entries: Posted[], currency: string, table: FxTable | null) {
  const totals = new Map<string, { spent: number; count: number }>();
  for (const e of entries) {
    if (e.kind !== 'expense' || !e.tags?.length) continue;
    const v = valueIn(e, currency, table);
    if (!v) continue;
    for (const raw of e.tags) {
      const tag = raw.trim().toLowerCase();
      if (!tag) continue;
      const cur = totals.get(tag) ?? { spent: 0, count: 0 };
      totals.set(tag, { spent: cur.spent - v.value, count: cur.count + 1 });
    }
  }
  return [...totals.entries()].sort((a, b) => b[1].spent - a[1].spent);
}

/** Annualized cost of active recurring bills in home currency. */
export function annualBillCost(bills: Bill[], home: string, table: FxTable | null): number {
  let total = 0;
  for (const b of bills) {
    if (!b.active) continue;
    const mult = b.every === 'Weekly' ? 52 : b.every === 'Monthly' ? 12 : 1;
    const amt = createMoney(b.amount * mult, b.currency);
    if (b.currency === home) total += amt.minorUnits;
    else {
      const rate = table && snapshotRate(table, b.currency, home);
      if (rate) total += applyFx(amt, home, rate).minorUnits;
    }
  }
  return total;
}

export function spendingByDay(entries: Posted[], currency: string, table: FxTable | null) {
  const totals = new Map<string, number>();
  for (const e of entries) {
    if (e.kind !== 'expense') continue;
    const v = valueIn(e, currency, table);
    if (v) totals.set(e.day, (totals.get(e.day) ?? 0) - v.value);
  }
  return totals;
}

export function pace(limit: number, spent: number, today: Day) {
  const length = daysInMonth(today.slice(0, 7));
  const day = Number(today.slice(8));
  const ratio = limit > 0 ? spent / limit : 0;
  const expected = day / length;
  const left = limit - spent;
  const perDay = Math.floor(Math.max(0, left) / (length - day + 1));
  const tone: 'accent' | 'warning' | 'danger' =
    ratio >= 1 ? 'danger' : ratio >= 0.8 && ratio > expected ? 'warning' : 'accent';
  return { ratio, expected, left, perDay, tone };
}

export function nextDue(bill: Pick<Bill, 'due' | 'every' | 'anchor'>): Day {
  if (bill.every === 'Weekly') return addDays(bill.due, 7);
  return addMonths(bill.due, bill.every === 'Monthly' ? 1 : 12, bill.anchor);
}
/** The same bill on the same date always has one identifier, so it cannot be paid twice. */
export const paymentId = (bill: string, due: Day) => `b_${bill}_${due}`;
/** Charges that arrive about a month apart for about the same amount, not yet tracked as a bill. */
export function likelyBills(entries: Posted[], bills: Bill[]) {
  const groups = new Map<string, Posted[]>();
  for (const e of standing(entries)) {
    if (e.kind !== 'expense' || e.bill || !e.wallet) continue;
    const key = `${e.title.trim().toLowerCase()} ${e.currency}`;
    groups.set(key, [...(groups.get(key) ?? []), e]);
  }
  const known = new Set(bills.map((b) => `${b.title.trim().toLowerCase()} ${b.currency}`));
  return [...groups]
    .filter(([key, rows]) => {
      if (known.has(key) || rows.length < 3) return false;
      const last = rows.slice(0, 3);
      const amounts = last.map((e) => Math.abs(e.amount));
      const steady = Math.max(...amounts) * 10 <= Math.min(...amounts) * 11;
      return (
        steady &&
        last.every((e, i) => {
          const older = last[i + 1];
          return !older || (diff(older.day, e.day) >= 26 && diff(older.day, e.day) <= 35);
        })
      );
    })
    .map(([, rows]) => rows[0])
    .filter((e) => e !== undefined);
}

export type Method = 'Equal' | 'Shares' | 'Percent' | 'Exact';
/** Splits a positive total. Whatever the method, the parts sum to it exactly or this returns null. */
export function shareOut(
  total: number,
  currency: string,
  people: string[],
  method: Method,
  inputs: Record<string, number>,
): Record<string, number> | null {
  if (!people.length || total <= 0) return null;
  const weights = people.map((uid) => (method === 'Equal' ? 1 : (inputs[uid] ?? 0)));
  if (weights.some((w) => !Number.isSafeInteger(w) || w < 0)) return null;
  const all = weights.reduce((a, b) => a + b, 0);
  if (all <= 0 || (method === 'Percent' && all !== 100) || (method === 'Exact' && all !== total))
    return null;
  const parts = allocateSplit(createMoney(total, currency), weights);
  return Object.fromEntries(
    people.map((uid, i) => [uid, parts[i]?.minorUnits ?? 0]).filter(([, v]) => v !== 0),
  );
}
export function fairSplit(e: Entry) {
  if (!e.split || e.clears) return true;
  const total = Object.values(e.split.shares).reduce((a, b) => a + b, 0);
  return total === Math.abs(e.amount);
}
/** currency -> person -> net. Positive means the circle owes them. */
export type Nets = Record<string, Record<string, number>>;
export function nets(entries: Posted[]): Nets {
  const result: Nets = {};
  const add = (currency: string, uid: string, value: number) => {
    result[currency] ??= {};
    const row = result[currency];
    row[uid] = (row[uid] ?? 0) + value;
  };
  for (const e of standing(entries)) {
    if (!e.split || !fairSplit(e)) continue;
    const { paidBy, shares } = e.split;
    if (e.clears) {
      const to = Object.keys(shares)[0];
      if (!to) continue;
      for (const [currency, value] of Object.entries(e.clears)) {
        add(currency, paidBy, value);
        add(currency, to, -value);
      }
      continue;
    }
    add(e.currency, paidBy, Math.abs(e.amount));
    for (const [uid, share] of Object.entries(shares)) add(e.currency, uid, -share);
  }
  return result;
}
export interface Payment {
  from: string;
  to: string;
  amount: number;
}
/** Matches equal and opposite balances first, then largest to largest: at most n - 1 payments. */
export function simplify(row: Record<string, number>): Payment[] {
  const open = Object.entries(row)
    .filter(([, v]) => v !== 0)
    .map(([uid, value]) => ({ uid, value }))
    .sort((a, b) => a.uid.localeCompare(b.uid));
  const payments: Payment[] = [];
  const settle = (from: { uid: string; value: number }, to: { uid: string; value: number }) => {
    const amount = Math.min(-from.value, to.value);
    from.value += amount;
    to.value -= amount;
    payments.push({ from: from.uid, to: to.uid, amount });
  };
  for (const from of open)
    if (from.value < 0) {
      const match = open.find((to) => to.value > 0 && to.value === -from.value);
      if (match) settle(from, match);
    }
  for (;;) {
    const from = open.reduce((a, b) => (b.value < a.value ? b : a), { uid: '', value: 0 });
    const to = open.reduce((a, b) => (b.value > a.value ? b : a), { uid: '', value: 0 });
    if (from.value >= 0 || to.value <= 0) return payments;
    settle(from, to);
  }
}

export interface Audit {
  entries: number;
  wallets: { id: string; recorded: number; computed: number }[];
  unfair: string[];
  ok: boolean;
}
/** Rebuilds every balance from the ledger and compares it with what the app shows. */
export function audit(months: MonthDoc[], recorded: Record<string, number>): Audit {
  const entries = entriesOf(months);
  const computed: Record<string, number> = {};
  for (const e of entries)
    for (const [wallet, value] of Object.entries(legs(e)))
      computed[wallet] = (computed[wallet] ?? 0) + value;
  const wallets = [...new Set([...Object.keys(recorded), ...Object.keys(computed)])].map((id) => ({
    id,
    recorded: recorded[id] ?? 0,
    computed: computed[id] ?? 0,
  }));
  const unfair = entries.filter((e) => !fairSplit(e)).map((e) => e.id);
  return {
    entries: entries.length,
    wallets,
    unfair,
    ok: !unfair.length && wallets.every((w) => w.recorded === w.computed),
  };
}
export const isKind =
  <T extends Record_>(kind: T['kind']) =>
  (item: Item<Record_>): item is Item<T> =>
    item.payload.kind === kind;
