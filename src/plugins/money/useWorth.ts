import { useRows } from '@core/data/useRows';
import { whenIdle } from '@core/ui/idle';
import { snapshotRate } from '@shared/money/fx';
import { useEffect, useMemo } from 'react';
import { converted, fingerprint } from './engine';
import { storedRates } from './rates';
import type { Money } from './useMoney';
import {
  balancesAt,
  endedMonths,
  endOf,
  history,
  markChanges,
  missingMarks,
  type WorthDoc,
  type WorthMark,
  worthOf,
} from './worth';

const noted = (uid: string) => `trifena.money.worth.${uid}`;
const remember = (uid: string, text: string) => {
  try {
    localStorage.setItem(noted(uid), text);
  } catch {
    // The next visit looks again, which costs a read for each year.
  }
};
const remembered = (uid: string) => {
  try {
    return localStorage.getItem(noted(uid));
  } catch {
    return null;
  }
};
/** What there is and what is owed at today's rates, closed wallets with money in them included. */
export function worthNow({ wallets, open, balances, table, home }: Money) {
  const rateOf = (currency: string) => table && snapshotRate(table, currency, home);
  const ready = open.filter(({ payload }) => payload.type === 'Bank' || payload.type === 'Cash');
  const { net: liquid, missing: unknown } = worthOf(ready, balances, home, rateOf);
  const keep = ready.reduce(
    (sum, { payload }) => sum + (converted(payload.keep ?? 0, payload.currency, home, table) ?? 0),
    0,
  );
  return { ...worthOf(wallets, balances, home, rateOf), liquid, unknown, keep };
}
/**
 * Net worth at each month end. Balances come from the ledger. Only the rates of back then have to be
 * remembered, so the marks are asked for when a month has ended, an older entry was added, or this
 * device has never seen them. A circle has no place for them and works everything out live.
 */
export function useWorth(model: Money) {
  const { repo, space, uid, home, today, wallets, balances, entries, full, mine } = model;
  const path = `${space.root}/netWorthRollups`;
  const signature = useMemo(() => {
    if (!mine || !full) return '';
    const ends = endedMonths(entries, today).map((m) => [
      m,
      ...Object.entries(balancesAt(balances, entries, endOf(m)))
        .filter(([, v]) => v)
        .sort(([a], [b]) => (a < b ? -1 : 1)),
    ]);
    return fingerprint(home, JSON.stringify(ends));
  }, [mine, full, entries, balances, home, today]);
  const kept = mine ? repo.peek<WorthDoc>({ path, filter: {}, size: 10 }) : undefined;
  const ask = !!signature && (!kept || remembered(uid) !== signature);
  const { rows, settled } = useRows<WorthDoc>(repo, ask ? path : '', {}, 10);
  const docs = rows ?? kept;
  const marks = useMemo(
    () => Object.assign({}, ...(docs ?? []).map((d) => d.marks)) as Record<string, WorthMark>,
    [docs],
  );
  useEffect(() => {
    if (!ask || !settled || !rows) return;
    let live = true;
    const stop = whenIdle(() => {
      const stored = async (day: Parameters<typeof storedRates>[1], currency: string) => {
        const table = await storedRates(repo, day);
        return table && snapshotRate(table, currency, home);
      };
      void missingMarks(wallets, balances, entries, home, today, marks, stored).then((next) => {
        if (!live) return;
        const changes = markChanges(
          space.root,
          next,
          rows.map((d) => d.id),
        );
        // One year at a time, since each is a document of its own.
        for (const change of changes) repo.post([change]);
        remember(uid, signature);
      });
    });
    return () => {
      live = false;
      stop();
    };
  }, [ask, settled, rows, signature]);
  const ends = useMemo(
    () => (full ? history(wallets, balances, entries, home, today, marks) : []),
    [full, wallets, balances, entries, home, today, marks],
  );
  return { ends, now: worthNow(model) };
}
