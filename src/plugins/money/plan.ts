import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  daysInMonth,
  diffDaysLocalDate as diff,
  shiftMonth,
} from '@shared/dates/localDate';
import type { FxTable } from '@shared/money/fx';
import { apportion, type Usual, usual } from '@shared/stats';
import type { Book } from './categories';
import {
  type Bill,
  type Budget,
  converted,
  flow,
  type Group,
  nextDue,
  type Payday,
  type Posted,
  pace,
  spendingByDay,
  valueIn,
} from './engine';

/** What every calculation here needs to know. Entries are the standing ones, newest first. */
export interface Desk {
  home: string;
  table: FxTable | null;
  today: Day;
  book: Book;
}
const firstOf = (month: string) => assertLocalDate(`${month}-01`);
const lastOf = (month: string) =>
  assertLocalDate(`${month}-${String(daysInMonth(month)).padStart(2, '0')}`);
const between = (entries: Posted[], from: Day, to: Day) =>
  entries.filter((e) => e.day >= from && e.day <= to);
/** Whole units, since a middle value may lie between two amounts. */
const whole = (u: Usual | null): Usual | null =>
  u && { low: Math.round(u.low), mid: Math.round(u.mid), high: Math.round(u.high), n: u.n };

// ---- The month as a statement ----

export interface Statement {
  opening: number;
  income: number;
  /** What was spent, by group. */
  spent: Record<Group, number>;
  saved: number;
  /** Opening balances and balance checks, which are neither earned nor spent. */
  counted: number;
  /** Paid by people themselves in a circle, so no shared wallet moved. */
  outside: number;
  closing: number;
  estimated: boolean;
  /** Entries without a rate. They are named instead of being left out quietly. */
  missing: number;
  rows: Record<Group | 'income' | 'counted', Posted[]>;
}
/** A bill is a fixed cost whatever its category says. */
export const groupOf = (e: Posted, book: Book): Group =>
  e.bill ? 'Fixed' : book.of(e.category).group;
/**
 * Every line is made of the amounts frozen in the entries, so opening and closing always meet. A
 * wallet in another currency counts at the rate of each entry here, not at today's.
 */
export function statement(entries: Posted[], month: string, { home, table, book }: Desk) {
  const s: Statement = {
    opening: 0,
    income: 0,
    spent: { Fixed: 0, Everyday: 0, Occasional: 0 },
    saved: 0,
    counted: 0,
    outside: 0,
    closing: 0,
    estimated: false,
    missing: 0,
    rows: { Fixed: [], Everyday: [], Occasional: [], income: [], counted: [] },
  };
  const [from, to] = [firstOf(month), lastOf(month)];
  for (const e of entries) {
    // Moving money between wallets changes neither what came in nor what is there.
    if (e.day > to || e.kind === 'transfer' || (e.kind === 'settlement' && !e.wallet)) continue;
    const now = e.day >= from;
    const v = valueIn(e, home, table);
    if (!v) {
      if (now) s.missing++;
      continue;
    }
    if (!now) {
      if (e.wallet) s.opening += v.value;
      continue;
    }
    s.estimated ||= v.estimated;
    if (!e.wallet) s.outside += v.value;
    if (e.kind === 'income') {
      s.income += v.value;
      s.rows.income.push(e);
    } else if (e.kind === 'expense') {
      const group = groupOf(e, book);
      s.spent[group] -= v.value;
      s.rows[group].push(e);
    } else {
      s.counted += v.value;
      s.rows.counted.push(e);
    }
  }
  const { Fixed, Everyday, Occasional } = s.spent;
  s.saved = s.income - Fixed - Everyday - Occasional;
  s.closing = s.opening + s.saved + s.counted - s.outside;
  return s;
}

// ---- How this month compares ----

const running = (entries: Posted[], month: string, { home, table }: Desk) => {
  const daily = spendingByDay(
    entries.filter((e) => e.day.startsWith(month)),
    home,
    table,
  );
  let total = 0;
  return Array.from({ length: 31 }, (_, i) => {
    total += daily.get(`${month}-${String(i + 1).padStart(2, '0')}`) ?? 0;
    return total;
  });
};
/** The running total of a month, day by day, next to the middle half of the six before it. */
export function usualPace(entries: Posted[], month: string, desk: Desk) {
  const { today } = desk;
  const length = daysInMonth(month);
  const until = today.startsWith(month) ? Number(today.slice(8)) : length;
  const first = entries.at(-1)?.day.slice(0, 7) ?? month;
  const before = Array.from({ length: 6 }, (_, i) => shiftMonth(month, -i - 1)).filter(
    (m) => m >= first,
  );
  const totals = before.map((m) => running(entries, m, desk));
  const range = Array.from({ length }, (_, i) => whole(usual(totals.map((t) => t[i] ?? 0))));
  return {
    now: running(entries, month, desk)
      .slice(0, length)
      .map((v, i) => (i < until ? v : null)),
    /** Two months are no habit yet. */
    band: before.length >= 3 ? range : null,
    last: totals[0]?.slice(0, length) ?? null,
    until,
    months: before.length,
  };
}
/** The usual month of each category, for the tick beside its bar. */
export function usualByCategory(entries: Posted[], month: string, desk: Desk) {
  const first = entries.at(-1)?.day.slice(0, 7) ?? month;
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, -i - 1)).filter(
    (m) => m >= first,
  );
  const result = new Map<string, number>();
  if (months.length < 3) return result;
  const values = new Map<string, number[]>();
  months.forEach((m, i) => {
    for (const e of entries) {
      if (e.kind !== 'expense' || !e.day.startsWith(m)) continue;
      const v = valueIn(e, desk.home, desk.table);
      if (!v) continue;
      const { name } = desk.book.of(e.category);
      const row = values.get(name) ?? months.map(() => 0);
      row[i] = (row[i] ?? 0) - v.value;
      values.set(name, row);
    }
  });
  for (const [name, row] of values) result.set(name, whole(usual(row))?.mid ?? 0);
  return result;
}

// ---- Budgets ----

export interface Period {
  /** "2026-12" or "2026". */
  id: string;
  from: Day;
  to: Day;
}
export function periodOf(per: Budget['per'], day: Day): Period {
  const year = day.slice(0, 4);
  if (per === 'Year')
    return {
      id: year,
      from: assertLocalDate(`${year}-01-01`),
      to: assertLocalDate(`${year}-12-31`),
    };
  const month = day.slice(0, 7);
  return { id: month, from: firstOf(month), to: lastOf(month) };
}
/** Which entries a budget is about: a tag, a group, a category, or everything. */
export function covers(budget: Budget, e: Posted, book: Book) {
  if (e.kind !== 'expense') return false;
  const { tag, group, category } = budget;
  if (tag) return !!e.tags?.some((t) => t.trim().toLowerCase() === tag.trim().toLowerCase());
  if (group) return groupOf(e, book) === group;
  return !category || book.of(e.category).id === book.of(category).id;
}
export interface BudgetView extends ReturnType<typeof pace> {
  spent: number;
  /** What was left over before and is added to this period. */
  carried: number;
  /** The limit with what was carried over. */
  allowed: number;
  history: { id: string; spent: number; allowed: number }[];
  missing: number;
}
/** This period of a budget and up to five before it. Earlier ones are measured with today's limit. */
export function budgetView(
  budget: Budget,
  since: Day,
  entries: Posted[],
  { table, today, book }: Desk,
): BudgetView {
  const mine = entries.filter((e) => covers(budget, e, book));
  const now = periodOf(budget.per, today);
  const start = periodOf(budget.per, since < today ? since : today);
  const all: Period[] = [now];
  // Ten years are more than any budget needs, and an odd date must not run on forever.
  while (all.length < 120 && (all[0]?.from ?? '') > start.from)
    all.unshift(periodOf(budget.per, add(all[0]?.from ?? today, -1)));
  let carried = 0;
  let missing = 0;
  const rows = all.map(({ id, from, to }) => {
    const { spent, missing: unknown } = flow(between(mine, from, to), budget.currency, table);
    const allowed = budget.limit + carried;
    // What went over takes from what was carried, and never turns into a debt to oneself.
    if (budget.carry) carried = Math.max(0, allowed - spent);
    if (id === now.id) missing = unknown;
    return { id, spent, allowed };
  });
  const { spent, allowed } = rows.at(-1) ?? { spent: 0, allowed: budget.limit };
  // Months before the budget existed still say what is usual.
  const earlier: BudgetView['history'] = [];
  for (let p = all[0] ?? now; earlier.length + rows.length < 6; ) {
    p = periodOf(budget.per, add(p.from, -1));
    if (p.to < (entries.at(-1)?.day ?? today)) break;
    const { spent: then } = flow(between(mine, p.from, p.to), budget.currency, table);
    earlier.unshift({ id: p.id, spent: then, allowed: budget.limit });
  }
  const length = diff(now.from, now.to) + 1;
  return {
    ...pace(allowed, spent, today, length, diff(now.from, today) + 1),
    spent,
    carried: allowed - budget.limit,
    allowed,
    history: [...earlier, ...rows].slice(-6),
    missing,
  };
}
/** A budget that an earlier app would show with the wrong meaning gets a kind it leaves out. */
export const kindOf = ({ tag, group, per, carry }: Omit<Budget, 'kind'>): Budget['kind'] =>
  tag || group || carry || per === 'Year' ? 'plan' : 'budget';

// ---- What is ahead ----

export interface Step {
  id: string;
  title: string;
  day: Day;
  /** In the home currency. Below zero when money leaves. */
  amount: number;
  about: boolean;
  /** Its day has passed, and nobody said that it was paid. */
  late: boolean;
}
export interface Ahead {
  steps: Step[];
  /** Income that should be here already. It does not count until someone says it arrived. */
  waiting: Step[];
  /** Bills and income left out because no rate is known for their currency. */
  missing: string[];
}
type Due = { id: string; payload: Bill | Payday };
/** Every date up to a day on which a bill or an income falls. Something overdue counts once, today. */
export function datesOf(payload: Bill | Payday, today: Day, to: Day): Day[] {
  if (!payload.active) return [];
  const days: Day[] = [];
  for (let day = payload.due; day <= to && days.length < 400; ) {
    if (day >= today || day === payload.due) days.push(day);
    day = nextDue({ ...payload, due: day });
  }
  return days;
}
export function ahead(records: Due[], to: Day, { home, table, today }: Desk): Ahead {
  const result: Ahead = { steps: [], waiting: [], missing: [] };
  for (const { id, payload } of records) {
    const comes = payload.kind === 'payday';
    const value = converted(payload.amount, payload.currency, home, table);
    const days = datesOf(payload, today, to);
    if (!days.length) continue;
    if (value === null) {
      result.missing.push(payload.title);
      continue;
    }
    for (const due of days) {
      const late = due < today;
      (comes && late ? result.waiting : result.steps).push({
        id,
        title: payload.title,
        day: late && !comes ? today : due,
        amount: comes ? value : -value,
        about: !!payload.about,
        late,
      });
    }
  }
  // Of two on one day the bill comes first, so the lowest point is never too high.
  result.steps.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : a.amount - b.amount));
  return result;
}

export interface Left {
  /** Below zero when it will not reach. */
  left: number;
  liquid: number;
  bills: Step[];
  due: number;
  keep: number;
  /** The day new money comes, or the first of next month when no income is planned. */
  until: Day;
  payday?: string;
  /** Its own date, which may have passed. */
  expected?: Day;
  days: number;
  perDay: number;
  missing: string[];
}
/** Liquid money, minus the bills before the next income, minus what should stay. */
export function untilPayday(liquid: number, keep: number, records: Due[], desk: Desk): Left {
  const { today } = desk;
  const income = records
    .filter((r) => r.payload.kind === 'payday' && r.payload.active)
    .sort((a, b) => (a.payload.due < b.payload.due ? -1 : 1))[0]?.payload;
  // An income that is due but not here yet is what someone waits for, not the one after it.
  const [until = today] = income
    ? [income.due, today].sort().reverse()
    : [firstOf(shiftMonth(today.slice(0, 7), 1))];
  const { steps, missing } = ahead(records, add(until, -1), desk);
  const bills = steps.filter((s) => s.amount < 0);
  const due = bills.reduce((sum, s) => sum - s.amount, 0);
  const left = liquid - due - keep;
  const days = Math.max(1, diff(today, until));
  return {
    left,
    liquid,
    bills,
    due,
    keep,
    until,
    payday: income?.title,
    expected: income?.due,
    days,
    perDay: left > 0 ? Math.floor(left / days) : 0,
    missing,
  };
}

/** What a week costs without bills, over up to thirteen whole weeks that ended yesterday. */
export function everyday(entries: Posted[], { home, table, today }: Desk): Usual | null {
  const spending = entries.filter((e) => e.kind === 'expense');
  const first = spending.at(-1)?.day;
  const count = first ? Math.min(13, Math.floor(diff(first, today) / 7)) : 0;
  // Less than six weeks say more about those weeks than about someone's life.
  if (count < 6) return null;
  const loose = spending.filter((e) => !e.bill && e.wallet);
  const weeks = Array.from({ length: count }, (_, i) =>
    Math.max(
      0,
      flow(between(loose, add(today, -7 * (i + 1)), add(today, -7 * i - 1)), home, table).spent,
    ),
  );
  return whole(usual(weeks));
}
export interface RunwayView {
  points: { day: Day; low: number; mid: number; high: number }[];
  steps: Step[];
  waiting: Step[];
  lowest: { day: Day; low: number; mid: number; high: number };
  /** Null when there are too few weeks to say what is usual. Then only known dates count. */
  weekly: Usual | null;
  missing: string[];
}
const sevenths = [1, 1, 1, 1, 1, 1, 1];
/** Ninety days ahead. Known dates make the steps, and what a week usually costs makes the range. */
export function runway(
  liquid: number,
  records: Due[],
  entries: Posted[],
  desk: Desk,
  length = 90,
): RunwayView {
  const { today } = desk;
  const { steps, waiting, missing } = ahead(records, add(today, length), desk);
  const weekly = everyday(entries, desk);
  // Seven days add up to the week exactly, however it divides.
  const daily = (week = 0) => apportion(week, sevenths);
  const [low, mid, high] = [daily(weekly?.low), daily(weekly?.mid), daily(weekly?.high)];
  const byDay = new Map<Day, number>();
  for (const s of steps) byDay.set(s.day, (byDay.get(s.day) ?? 0) + s.amount);
  let known = liquid;
  const spent = { low: 0, mid: 0, high: 0 };
  const points = Array.from({ length: length + 1 }, (_, i) => {
    const day = add(today, i);
    known += byDay.get(day) ?? 0;
    if (i > 0) {
      const at = (i - 1) % 7;
      spent.low += low[at] ?? 0;
      spent.mid += mid[at] ?? 0;
      spent.high += high[at] ?? 0;
    }
    // Spending much leaves little, so the ends change places.
    return { day, low: known - spent.high, mid: known - spent.mid, high: known - spent.low };
  });
  const start = { day: today, low: liquid, mid: liquid, high: liquid };
  const lowest = points.reduce((a, b) => (b.mid < a.mid ? b : a), points[0] ?? start);
  return { points, steps, waiting, lowest, weekly, missing };
}

/** How long liquid money lasts, in tenths of a month, at a middle month of the last six. */
export function cover(liquid: number, entries: Posted[], desk: Desk) {
  const now = desk.today.slice(0, 7);
  const first = entries
    .filter((e) => e.kind === 'expense')
    .at(-1)
    ?.day.slice(0, 7);
  if (!first) return null;
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(now, -i - 1)).filter(
    // The first month is seldom a whole one.
    (m) => m > first,
  );
  if (months.length < 3) return null;
  const spent = months.map(
    (m) =>
      flow(
        entries.filter((e) => e.day.startsWith(m)),
        desk.home,
        desk.table,
      ).spent,
  );
  const typical = whole(usual(spent))?.mid ?? 0;
  if (typical <= 0) return null;
  return { typical, tenths: Math.max(0, Math.floor((liquid * 10) / typical)), n: months.length };
}

// ---- Bills over time ----

/** What a bill cost each time the price changed, oldest first. */
export function prices(entries: Posted[], bill: string) {
  const paid = entries.filter((e) => e.bill === bill && e.kind === 'expense').toReversed();
  return paid
    .map((e) => ({
      day: e.day,
      amount: Math.abs(e.foreign?.amount ?? e.amount),
      currency: e.foreign?.currency ?? e.currency,
    }))
    .filter(
      (p, i, all) =>
        p.amount !== all[i - 1]?.amount || p.currency !== all[i - 1]?.currency || i === 0,
    );
}
/** The last day to cancel a contract before it renews. */
export const cancelBy = ({ due, notice }: Pick<Bill, 'due' | 'notice'>): Day | null =>
  notice ? add(due, -notice) : null;
/** Paused until a day: the first date of its own rhythm from then on. */
export function resumed(bill: Bill, until: Day): Day {
  let { due } = bill;
  for (let i = 0; due < until && i < 1200; i++) due = nextDue({ ...bill, due });
  return due;
}
