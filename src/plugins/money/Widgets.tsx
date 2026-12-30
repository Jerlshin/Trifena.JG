import type { Item } from '@core/data/items';
import { cash } from '@core/ui/cash';
import { addDaysLocalDate as addDays } from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
import { Skeleton } from '../../design-system/Primitives';
import { type Bill, type Budget, flow, isKind } from './engine';
import { BudgetRow, dueLabel, PaySheet } from './Money';
import { useMoney } from './useMoney';

export function Cashflow() {
  const model = useMoney(1);
  const { spent, earned } = flow(model.live, model.home, model.table);
  if (!model.loaded) return <Skeleton shape="widget" label="Opening money…" />;
  return (
    <div className="widget stack cash-widget">
      <span className="eyebrow">Money</span>
      <h2>{model.space.circle ? 'Shared this month' : 'This month'}</h2>
      {model.wallets.length || model.entries.length ? (
        <>
          <div className="line">
            <span className="grow">
              <span className="block quiet">Spent</span>
              <strong className="amount">{cash(spent, model.home)}</strong>
            </span>
            <span>
              <span className="block quiet">Came in</span>
              <strong>{cash(earned, model.home)}</strong>
            </span>
          </div>
          {model.open.slice(0, 3).map((w) => (
            <span className="line quiet rule" key={w.id}>
              <span className="grow">{w.payload.title}</span>
              {cash(model.balances[w.id] ?? 0, w.payload.currency)}
            </span>
          ))}
        </>
      ) : (
        <p className="quiet">Add a wallet to see what comes in and goes out.</p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/money')}>
        Open money
      </button>
    </div>
  );
}
export function Plans() {
  const model = useMoney(1);
  const { repo, path } = model;
  const [plans, set] = useState<Item<Budget | Bill>[]>([]);
  const [paying, pay] = useState<Item<Bill>>();
  useEffect(() => {
    const kinds = ['budget', 'bill'];
    const found: Record<string, Item<Budget | Bill>[]> = {};
    const stops = kinds.map((kind) =>
      repo.watch<Item<Budget | Bill>>(
        path,
        { 'payload.kind': kind, deletedAt: null },
        (rows) => {
          found[kind] = rows;
          set(Object.values(found).flat());
        },
        8,
      ),
    );
    return () => {
      for (const stop of stops) stop();
    };
  }, [repo, path]);
  const budgets = plans.filter(isKind<Budget>('budget'));
  const due = plans
    .filter(isKind<Bill>('bill'))
    .filter((b) => b.payload.due <= addDays(model.today, 7))
    .sort((a, b) => a.payload.due.localeCompare(b.payload.due));
  if (!model.loaded) return <Skeleton shape="widget" label="Opening money…" />;
  return (
    <div className="widget stack cash-widget">
      <span className="eyebrow">Money</span>
      <h2>Budgets &amp; Bills</h2>
      {budgets.slice(0, 3).map((b) => (
        <BudgetRow key={b.id} model={model} budget={b.payload} />
      ))}
      {due.slice(0, 3).map((b) => (
        <div className="line rule" key={b.id}>
          <span className="grow">
            {b.payload.title}{' '}
            <span className="quiet">
              {cash(b.payload.amount, b.payload.currency)}, {dueLabel(b.payload.due, model.today)}
            </span>
          </span>
          {model.canAdd && (
            <button
              type="button"
              className="action"
              aria-label={`Pay ${b.payload.title}`}
              onClick={() => pay(b)}
            >
              Pay
            </button>
          )}
        </div>
      ))}
      {!budgets.length && !due.length && (
        <p className="quiet">No budgets yet, and nothing due this week.</p>
      )}
      {paying && <PaySheet model={model} bill={paying} close={() => pay(undefined)} />}
    </div>
  );
}
