import { Tip } from '@core/guide/Tip';
import type { HandoffDraft } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { applyFx, sameCurrency, snapshotRate } from '@shared/money/fx';
import { createMoney } from '@shared/money/minorUnits';
import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import { nets, type Payment, settlementId, simplify } from './engine';
import { cash } from './figures';
import { type Money, nameOf } from './useMoney';

const Face = ({ name }: { name: string }) => (
  <span className="owes-who">
    <b>{[...name][0]?.toLocaleUpperCase()}</b>
    {name}
  </span>
);
/**
 * Who owes whom, over everything that was ever shared. An expense from two years ago still counts,
 * so nothing is offered for payment before the whole ledger is here.
 */
export function Splits({ model }: { model: Money }) {
  const [problem, fail] = useState('');
  const [paid, note] = useState<{ payment: Payment; currency: string }>();
  const { entries, uid, home, table, space, full } = model;
  if (!full)
    return (
      <section className="panel">
        <h2>To settle up</h2>
        <Skeleton shape="ledger" label="Adding up the full history…" />
      </section>
    );
  const ledger = nets(entries);
  const person = (id: string) => nameOf(model, id);
  const open = Object.keys(ledger)
    .map((currency) => ({ currency, payments: simplify(ledger[currency] ?? {}) }))
    .filter((c) => c.payments.length);
  function settle(p: Payment, currency: string, clears?: Record<string, number>) {
    const fx =
      currency === home ? sameCurrency(model.today) : table && snapshotRate(table, currency, home);
    if (!fx) return fail('No exchange rate is known yet. Try again in a moment.');
    fail('');
    const amount = createMoney(-p.amount, currency);
    model.commit(settlementId(entries, p, currency, clears), {
      ...model.stamp(),
      kind: 'settlement',
      day: model.today,
      title: `${person(p.from)} paid ${p.to === uid ? 'you' : person(p.to)}`,
      category: '',
      wallet: '',
      currency,
      amount: -p.amount,
      home,
      homeAmount: applyFx(amount, home, fx).minorUnits,
      fx,
      split: { paidBy: p.from, shares: { [p.to]: p.amount } },
      ...(clears ? { clears } : {}),
    });
    note(p.from === uid || p.to === uid ? { payment: p, currency } : undefined);
  }
  /** Into the person's own space, where only they see it, and only after they saved it there. */
  function keepOwn({ payment: { from, to, amount }, currency }: NonNullable<typeof paid>) {
    const other = person(from === uid ? to : from);
    const draft: HandoffDraft = {
      title: space.title.replace(/ · Circle$/, ''),
      body: from === uid ? `Paid back to ${other}` : `${other} paid me back`,
      // Below zero is money that came in, which lowers what the shared cost took.
      minorUnits: from === uid ? amount : -amount,
      currency,
      day: model.today,
    };
    note(undefined);
    model.select(`users/${uid}`);
    useShellStore.getState().setQuickCaptureOpen(true, 'money', draft);
  }
  const pair = new Set(open.flatMap((c) => c.payments.flatMap((p) => [p.from, p.to])));
  const [a, b] = [...pair];
  let combined: { payment: Payment; clears: Record<string, number> } | undefined;
  if (open.length > 1 && pair.size === 2 && a && b && table) {
    let total = 0;
    let sure = true;
    const clears: Record<string, number> = {};
    for (const { currency } of open) {
      const owed = -(ledger[currency]?.[a] ?? 0);
      const rate =
        currency === home ? sameCurrency(model.today) : snapshotRate(table, currency, home);
      if (rate) total += applyFx(createMoney(owed, currency), home, rate).minorUnits;
      else sure = false;
      clears[currency] = owed;
    }
    const flip = total < 0;
    // Without a rate for one of them the sum would clear a debt that nobody paid.
    if (sure && total !== 0)
      combined = {
        payment: { from: flip ? b : a, to: flip ? a : b, amount: Math.abs(total) },
        clears: flip
          ? Object.fromEntries(Object.entries(clears).map(([c, v]) => [c, v === 0 ? 0 : -v]))
          : clears,
      };
  }
  const sentence = (p: Payment, currency: string) =>
    `${person(p.from)} ${p.from === uid ? 'owe' : 'owes'} ${p.to === uid ? 'you' : person(p.to)} ${cash(p.amount, currency)}`;
  return (
    <div className="stack">
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {paid && (
        <div className="line scope" role="status">
          <span className="grow">
            Settled. In your own ledger only you would see it. Nothing is there until you save it.
          </span>
          <Action onClick={() => keepOwn(paid)}>Add this to my own ledger</Action>
          <Action tone="ghost" onClick={() => note(undefined)}>
            Not now
          </Action>
        </div>
      )}
      {open.length ? (
        <section className="panel">
          <Tip about="money.splits" name="settling up">
            <h2>To settle up</h2>
          </Tip>
          <p className="quiet">
            The fewest payments that bring everyone back to even, over the full history.
          </p>
          <ul className="settling">
            {open.flatMap(({ currency, payments }) =>
              payments.map((p) => (
                <li className="settle" key={`${currency}${p.from}${p.to}`}>
                  <span className="sr-only">{sentence(p, currency)}</span>
                  <span className="owes" aria-hidden="true">
                    <Face name={person(p.from)} />
                    <span className="owes-way">
                      <strong className="amount">{cash(p.amount, currency)}</strong>
                      <i />
                      <ArrowRight size={18} />
                    </span>
                    <Face name={person(p.to)} />
                  </span>
                  {model.canAdd && (
                    <Action
                      aria-label={`Mark paid: ${sentence(p, currency)}`}
                      onClick={() => settle(p, currency)}
                    >
                      Mark paid
                    </Action>
                  )}
                </li>
              )),
            )}
          </ul>
          {combined && model.canAdd && (
            <div className="line scope">
              <span className="grow">
                Or settle everything at once, at today’s rates. {sentence(combined.payment, home)}
              </span>
              <Action onClick={() => combined && settle(combined.payment, home, combined.clears)}>
                Settle in {home}
              </Action>
            </div>
          )}
        </section>
      ) : (
        <Empty motif="acorn">All settled. Nobody owes anybody.</Empty>
      )}
    </div>
  );
}
