import { audited } from '@core/data/audit';
import { type Change, revise } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import type { Query } from '@core/data/local';
import { keep } from '@core/data/save';
import { useListening, useRows } from '@core/data/useRows';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { FxTable } from '@shared/money/fx';
import { createMoney, type MoneyAmount } from '@shared/money/minorUnits';
import { useEffect, useMemo, useState } from 'react';
import { bookOf, categoriesOf } from './categories';
import {
  type Balances,
  type Base,
  type Bill,
  type Budget,
  correctionId,
  type Entry,
  entriesOf,
  isKind,
  type MonthDoc,
  nextDue,
  type Payday,
  type Posted,
  paymentId,
  posting,
  type Record_,
  reversal,
  reversalId,
  standing,
  unpaid,
  unused,
  type Wallet,
} from './engine';
import { cash, useCovered } from './figures';
import type { Desk } from './plan';
import { entryFrom } from './post';
import { loadRates } from './rates';

function useRates(model: Pick<ReturnType<typeof useItems>, 'repo' | 'uid'>) {
  const { repo, uid } = model;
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
/**
 * The ledger's months. The page follows all of them as one list, which this device keeps, so a
 * second visit asks only for what is new. A widget makes do with the current month until then.
 */
function useLedger(
  model: Pick<ReturnType<typeof useItems>, 'repo' | 'space'>,
  month: string,
  page: boolean,
) {
  const { repo, space } = model;
  const path = `${space.root}/ledgerMonths`;
  const query: Query =
    page || repo.holds(path) ? { path, whole: true } : { path, filter: { id: month }, size: 1 };
  useListening(repo, [query]);
  const { rows, whole } = repo.rows<MonthDoc>(query);
  const entries = useMemo(() => entriesOf(rows ?? []), [rows]);
  const live = useMemo(() => standing(entries), [entries]);
  return { months: rows ?? [], loaded: !!rows, full: whole, entries, live };
}
/** Records of the kinds a small view needs, all of them. A total from part of a list is wrong. */
function useKinds(model: ReturnType<typeof useItems<Record_>>, kinds: Record_['kind'][]) {
  const { repo, path, whole, items } = model;
  const queries = whole
    ? []
    : kinds.map((kind) => ({
        path,
        filter: { 'payload.kind': kind, deletedAt: null },
        size: 50,
      }));
  useListening(repo, queries);
  const pages = queries.map((q) => repo.rows<Item<Record_>>(q).rows);
  const seen = new Map(items.map((i) => [i.id, i]));
  for (const row of pages.flatMap((p) => p ?? [])) if (!row.deletedAt) seen.set(row.id, row);
  return {
    items: [...seen.values()],
    /** Everything of these kinds is here. */
    sure: pages.every((p) => p && p.length < 50),
  };
}
/** `page` holds the whole ledger. A widget names the kinds of records it cannot do without. */
export function useMoney(reach: 'page' | Record_['kind'][] = []) {
  const plain = useItems<Record_>('money');
  const { repo, space, uid, profile, people } = plain;
  const { root, circle } = space;
  useCovered();
  const page = reach === 'page';
  const today = getTodayLocalDate(profile.timezone);
  const month = today.slice(0, 7);
  const ledger = useLedger(plain, month, page);
  const { entries } = ledger;
  const { items, sure } = useKinds(
    plain,
    page ? [] : [...reach, ...(circle ? (['base'] as const) : [])],
  );
  const balances = useRows<Balances>(repo, `${root}/ledgerBalances`, {}, 1).rows?.[0]?.marks ?? {};
  const { table, asked } = useRates(plain);

  const byAge = [...items].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const rank = ({ payload, createdAt }: Item<Wallet>) =>
    `${payload.rank === undefined ? 1 : 0} ${String(payload.rank ?? 0).padStart(4, '0')} ${createdAt}`;
  const wallets = byAge
    .filter(isKind<Wallet>('wallet'))
    .sort((a, b) => (rank(a) < rank(b) ? -1 : 1));
  const open = wallets.filter((w) => !w.payload.archived);
  // Only an owner decides for everybody what a circle counts in. The first decision stays.
  const owners = people.filter((p) => p.role === 'owner').map((p) => p.uid);
  const agreed = byAge.filter(isKind<Base>('base')).find((b) => owners.includes(b.author));
  const oldest = byAge.find(isKind<Wallet>('wallet'));
  const home = circle
    ? (agreed?.payload.currency ??
      oldest?.payload.currency ??
      entries.at(-1)?.home ??
      profile.displayCurrency)
    : profile.displayCurrency;

  const { settings } = plain.context('money');
  // A forecast without known bills would promise too much, so it goes together with them.
  const feature = (key: string): boolean =>
    featureEnabled(settings, key, true) && (key !== 'runway' || feature('bills'));
  const book = useMemo(() => bookOf(categoriesOf(settings)), [settings]);
  const desk: Desk = { home, table, today, book };
  const { pushToast } = useShellStore.getState();

  const stamp = () => ({ by: uid, at: new Date().toISOString(), tz: profile.timezone });
  /** An entry never changes once posted, so nothing can compete with it. It counts right away. */
  function commit(id: string, entry: Entry, ...extra: Change[]) {
    repo.post([...posting(root, id, entry), ...extra]);
    return id;
  }
  /** Takes an entry back with its exact opposite. The bill it paid for is due again. */
  function undo(entry: Posted) {
    const { at } = stamp();
    const log = audited(root, uid, 'ledger.undo', entry.id, entry.title);
    const changes = [...posting(root, reversalId(entry.id), reversal(entry, uid, at)), log];
    const paid = items
      .filter(isKind<Bill | Payday>('bill', 'payday'))
      .find((b) => b.id === entry.bill);
    const payload = paid && plain.canEdit(paid) ? unpaid(paid.payload, entry) : null;
    if (paid && payload) save(revise(paid, { payload }), paid, changes);
    else repo.post(changes);
  }
  function save<T extends Record_>(item: Item<T>, before: Item<T> | undefined, extra: Change[]) {
    const result = keep(plain.context('money'), 'money', item, { before, extra });
    if (!result.ok) pushToast({ message: result.why, tone: 'warning' });
    return result.ok;
  }
  /**
   * Two commits in order: the opposite, then the right version. Both have a fixed identifier, so a
   * correction from a second device is refused instead of counting twice.
   */
  function correct(old: Posted, next: Entry) {
    const { at } = stamp();
    repo.post([
      ...posting(root, reversalId(old.id), reversal(old, uid, at)),
      audited(root, uid, 'ledger.correct', old.id, old.title),
    ]);
    return commit(correctionId(old.id), { ...next, ...(old.bill ? { bill: old.bill } : {}) });
  }
  /**
   * A balance that moves without anything being earned or spent. The wallet and the entry travel in
   * one commit, so neither exists without the other. Says what is wrong, or nothing.
   */
  function rebalance(
    item: Item<Wallet>,
    before: Item<Wallet> | undefined,
    kind: 'opening' | 'adjustment',
    title: string,
    units: number,
    id: string,
  ): string | undefined {
    const amount = createMoney(units, item.payload.currency);
    const entry =
      units === 0
        ? null
        : entryFrom(
            { kind, day: today, title, wallet: { id: item.id, currency: amount.currency }, amount },
            { home, table, stamp: stamp() },
          );
    if (units && !entry)
      return 'No exchange rate is known for this currency yet. Start at zero and check the balance later.';
    if (item === before) {
      if (entry) commit(unused(id, entries), entry);
      return undefined;
    }
    return keepWith(item, before, id, entry) ? undefined : 'This wallet could not be saved.';
  }
  /** A wallet and one entry in the same commit. */
  const keepWith = (
    item: Item<Wallet>,
    before: Item<Wallet> | undefined,
    id: string,
    entry: Entry | null,
  ) => save(item, before, entry ? posting(root, unused(id, entries), entry) : []);
  const openWallet = (payload: Wallet, opening: MoneyAmount) => {
    const item = makeItem<Wallet>(uid, payload, !plain.mine);
    return rebalance(
      item,
      undefined,
      'opening',
      'Opening balance',
      opening.minorUnits,
      `o_${item.id}`,
    );
  };
  /** Pays a bill, or notes that an income arrived. The entry and the next date go together. */
  function settle(item: Item<Bill | Payday>, entry: Entry) {
    const { due } = item.payload;
    const id = unused(paymentId(item.id, due), entries);
    const payload = { ...item.payload, paid: due, due: nextDue(item.payload) };
    return save(revise(item, { payload }), item, posting(root, id, { ...entry, bill: item.id }))
      ? id
      : undefined;
  }
  /** Says what was stored and offers a way back, for forms that close at once. */
  function tell(id: string, entry: Entry) {
    const wallet = wallets.find((w) => w.id === entry.wallet)?.payload.title;
    const paid = entry.foreign ?? entry;
    pushToast({
      message: [entry.title, cash(Math.abs(paid.amount), paid.currency), wallet]
        .filter(Boolean)
        .join(' · '),
      undoLabel: 'Undo',
      onUndo: () => undo({ ...entry, id }),
    });
  }
  /** One record with a fixed name, so a circle has one currency however often it is asked. */
  const agree = (payload: Base) =>
    void plain.save({ ...makeItem<Record_>(uid, payload, true), id: 'base' });
  return {
    ...plain,
    items,
    sure,
    ...ledger,
    today,
    month,
    balances,
    table,
    asked,
    home,
    agreed: !!agreed,
    book,
    desk,
    feature,
    wallets,
    open,
    budgets: byAge.filter(isKind<Budget>('budget', 'plan')),
    bills: byAge
      .filter(isKind<Bill>('bill'))
      .sort((a, b) => a.payload.due.localeCompare(b.payload.due)),
    paydays: byAge
      .filter(isKind<Payday>('payday'))
      .sort((a, b) => a.payload.due.localeCompare(b.payload.due)),
    stamp,
    commit,
    undo,
    correct,
    settle,
    rebalance,
    keepWith,
    openWallet,
    agree,
    tell,
    /** Undefined when the record was not complete enough to keep. The form then stays open. */
    add: (payload: Record_) => {
      const item = makeItem<Record_>(uid, payload, !plain.mine);
      return plain.save(item) && item;
    },
  };
}
export type Money = ReturnType<typeof useMoney>;
export const nameOf = (model: Money, uid: string) =>
  uid === model.uid ? 'You' : (model.people.find((p) => p.uid === uid)?.label ?? 'Former member');
export const walletOf = (model: Money, id: string) =>
  model.wallets.find((w) => w.id === id)?.payload.title ?? 'Closed wallet';
