import { useList } from '@core/connections/Spaces';
import { audited } from '@core/data/audit';
import { type Change, collect, type Documents, revise } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import type { LocalDocuments } from '@core/data/local';
import { useRows } from '@core/data/useRows';
import { useShellStore } from '@core/state/shellStore';
import { getTodayLocalDate, shiftMonth } from '@shared/dates/localDate';
import type { FxTable } from '@shared/money/fx';
import { useEffect, useState } from 'react';
import {
  type Balances,
  type Bill,
  type Budget,
  type Entry,
  entriesOf,
  isKind,
  type MonthDoc,
  nextDue,
  type Posted,
  paymentId,
  posting,
  type Record_,
  reversal,
  reversalId,
  standing,
  type Wallet,
} from './engine';
import { loadRates } from './rates';

/** One list for the whole stretch. A listener per month would cost a read for every empty one. */
function useMonths(repo: LocalDocuments, root: string, last: string, count: number) {
  const { rows } = useRows<MonthDoc>(
    repo,
    `${root}/ledgerMonths`,
    count === 1 ? { id: last } : {},
    count,
    count === 1 ? undefined : shiftMonth(last, -count),
  );
  return { months: (rows ?? []).filter((m) => m.id <= last), loaded: !!rows };
}
export function useRates(repo: Documents, uid: string) {
  const [table, set] = useState<FxTable | null>(null);
  const [asked, done] = useState(false);
  const online = useShellStore((s) => s.isOnline);
  useEffect(() => {
    let live = true;
    void loadRates(repo, uid).then((t) => {
      if (!live) return;
      if (t) set(t);
      done(true);
    });
    return () => {
      live = false;
    };
  }, [repo, uid, online]);
  return { table, asked };
}
export function useMoney(count = 1) {
  const model = useItems<Record_>('money');
  const { repo, space, uid, profile } = model;
  const { root } = space;
  const today = getTodayLocalDate(profile.timezone);
  const month = today.slice(0, 7);
  const { months, loaded } = useMonths(repo, root, month, count);
  const balances = useList<Balances>(repo, `${root}/ledgerBalances`, {}, 1)[0]?.marks ?? {};
  const { table, asked } = useRates(repo, uid);
  const byAge = [...model.items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const wallets = byAge.filter(isKind<Wallet>('wallet'));
  const open = wallets.filter((w) => !w.payload.archived);
  // A circle keeps one shared base so everybody sees the same totals.
  const home = space.circle
    ? (wallets[0]?.payload.currency ?? profile.displayCurrency)
    : profile.displayCurrency;
  const entries = entriesOf(months);

  /** An entry never changes once posted, so nothing can compete with it. It counts right away. */
  async function commit(id: string, entry: Entry, ...extra: Change[]) {
    repo.post([...posting(root, id, entry), ...extra]);
  }
  const stamp = () => ({ by: uid, at: new Date().toISOString(), tz: profile.timezone });
  async function undo(entry: Posted) {
    const { at } = stamp();
    await commit(
      reversalId(entry.id),
      reversal(entry, uid, at),
      audited(root, uid, 'ledger.undo', entry.id, entry.title),
    );
  }
  /** Both postings enter the device queue in order, so a correction survives going offline. */
  async function correct(old: Posted, next: Entry) {
    const first = undo(old);
    const second = commit(crypto.randomUUID(), next);
    await Promise.all([first, second]);
  }
  async function pay(bill: Item<Bill>, entry: Entry) {
    await commit(paymentId(bill.id, bill.payload.due), { ...entry, bill: bill.id });
    await model.update(bill, { due: nextDue(bill.payload) } as Partial<Record_>);
  }
  return {
    ...model,
    today,
    month,
    months,
    loaded,
    entries,
    live: standing(entries),
    balances,
    table,
    asked,
    home,
    wallets,
    open,
    budgets: byAge.filter(isKind<Budget>('budget')),
    bills: byAge
      .filter(isKind<Bill>('bill'))
      .sort((a, b) => a.payload.due.localeCompare(b.payload.due)),
    stamp,
    commit,
    undo,
    correct,
    pay,
    add: (payload: Record_) => {
      const item = makeItem<Record_>(uid, payload, !model.mine);
      return { item, saved: model.save(item) };
    },
    revise: (item: Item<Record_>, payload: Record_) => model.save(revise(item, { payload })),
    history: () => collect<MonthDoc>(repo, `${root}/ledgerMonths`),
  };
}
export type Money = ReturnType<typeof useMoney>;
export function explain(error: unknown) {
  if (error instanceof RangeError) return 'That amount is not valid for this currency.';
  return 'This could not be posted. It may already exist, or your access may have changed.';
}
