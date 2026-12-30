import { useList } from '@core/connections/Spaces';
import { audited } from '@core/data/audit';
import { type Change, collect, type Documents, revise } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import { forget } from '@core/plugins/live';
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

function useMonths(repo: Documents, root: string, last: string, count: number) {
  const [docs, set] = useState<Record<string, MonthDoc[]>>({});
  useEffect(() => {
    set({});
    const stops = Array.from({ length: count }, (_, i) => {
      const id = shiftMonth(last, -i);
      return repo.watch<MonthDoc>(
        `${root}/ledgerMonths`,
        { id },
        (rows) => set((old) => ({ ...old, [id]: rows })),
        1,
      );
    });
    return () => {
      for (const stop of stops) stop();
    };
  }, [repo, root, last, count]);
  return { months: Object.values(docs).flat(), loaded: Object.keys(docs).length >= count };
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

  async function commit(id: string, entry: Entry, ...extra: Change[]) {
    const status = useShellStore.getState();
    status.setSyncStatus('syncing');
    try {
      await repo.write([...posting(root, id, entry), ...extra]);
      forget();
      status.setSyncStatus(navigator.onLine ? 'synced' : 'offline');
    } catch (error) {
      status.setSyncStatus('error');
      throw error;
    }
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
