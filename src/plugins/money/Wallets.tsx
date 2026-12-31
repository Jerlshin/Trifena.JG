import { revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { useShellStore } from '@core/state/shellStore';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { createMoney } from '@shared/money/minorUnits';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  Banknote,
  Check,
  CreditCard,
  HandCoins,
  Landmark,
  type LucideIcon,
  Pencil,
  PiggyBank,
  Sprout,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Spark } from '../../design-system/Charts';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { Compose, NewWallet, plainAmount, readAmount, TypeSelect, typeLabel } from './Compose';
import {
  type Audit,
  audit,
  converted,
  fingerprint,
  type MonthDoc,
  type Posted,
  type Wallet,
} from './engine';
import { cash, covered, percent } from './figures';
import { entryFrom } from './post';
import type { Money } from './useMoney';
import { owed, trail } from './worth';

type Card = { model: Money; item: Item<Wallet> };

/** What was borrowed at most, so a loan can show how far it has come. */
function borrowed(entries: Posted[], id: string) {
  let balance = 0;
  let most = 0;
  for (const e of entries.toReversed()) {
    if (e.wallet === id) balance += e.amount;
    if (e.toWallet === id) balance += e.toAmount ?? 0;
    most = Math.min(most, balance);
  }
  return -most;
}
/** Posts one adjustment, and only when someone pressed a button that says so. */
function Owing({ model, item }: Card) {
  const { currency } = item.payload;
  const balance = model.balances[item.id] ?? 0;
  const [error, fail] = useState('');
  function answer(owing: boolean) {
    const payload = { ...item.payload, signed: true as const };
    const problem = model.rebalance(
      revise(item, { payload }),
      item,
      'adjustment',
      'Corrected to an amount owed',
      owing ? -2 * balance : 0,
      `x_${fingerprint('owed', item.id)}`,
    );
    fail(problem ?? '');
  }
  return (
    <div className="scope stack tight">
      <p>
        Do you owe {cash(balance, currency)} here, or do you have it? Until you say so it counts as
        money owed, and paying it back would make it grow.
      </p>
      <div className="line">
        <Action tone="primary" onClick={() => answer(true)}>
          I owe it
        </Action>
        <Action onClick={() => answer(false)}>I have it</Action>
      </div>
      <p className="quiet">
        “I owe it” posts one adjustment to {cash(-balance, currency)}. Nothing else changes.
      </p>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
function BalanceCheck({ model, item, done }: Card & { done: () => void }) {
  const { currency, type } = item.payload;
  const loan = type === 'Liability';
  const balance = model.balances[item.id] ?? 0;
  const [text, set] = useState('');
  const [error, fail] = useState('');
  const read = readAmount(text.replace(/^\s*[-−]/, ''), currency);
  const actual = read && (loan || /^\s*[-−]/.test(text) ? -read.minorUnits || 0 : read.minorUnits);
  const change = actual === null ? 0 : actual - balance;
  return (
    <form
      className="stack tight"
      onSubmit={(e) => {
        e.preventDefault();
        const problem = model.rebalance(
          item,
          item,
          'adjustment',
          'Balance check',
          change,
          crypto.randomUUID(),
        );
        if (problem) fail(problem);
        else done();
      }}
    >
      <label className="field">
        {loan ? 'What is left to pay' : 'What the bank says'}
        <input inputMode="decimal" value={text} onChange={(e) => set(e.target.value)} />
      </label>
      <p className="quiet" aria-live="polite">
        {actual === null
          ? 'Enter the balance you can see right now.'
          : change === 0
            ? 'It matches. Nothing to post.'
            : `Posts an adjustment of ${cash(change, currency)}.`}
      </p>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="action primary" disabled={!change}>
        Post adjustment
      </button>
    </form>
  );
}
/** Closing asks where the money goes, so none of it disappears without a word. */
function Close({ model, item, done }: Card & { done: () => void }) {
  const { currency, title } = item.payload;
  const balance = model.balances[item.id] ?? 0;
  const others = model.open.filter((w) => w.id !== item.id);
  const [to, move] = useState(others[0]?.id ?? '');
  const [error, fail] = useState('');
  const target = others.find((w) => w.id === to);
  const payload = { ...item.payload, archived: true, closedOn: model.today };
  const closed = revise(item, { payload });
  const id = `x_${fingerprint('close', item.id, item.revision)}`;
  function finish() {
    if (!balance || !target) {
      const problem = model.rebalance(closed, item, 'adjustment', `Closed ${title}`, -balance, id);
      if (problem) return fail(problem);
      return done();
    }
    // Money leaves the one that has it. What is owed is taken over by the other.
    const [from, into] = balance > 0 ? [item, target] : [target, item];
    const entry = entryFrom(
      {
        kind: 'transfer',
        day: model.today,
        title: `Closed ${title}`,
        wallet: { id: from.id, currency: from.payload.currency },
        to: { id: into.id, currency: into.payload.currency },
        amount: createMoney(-Math.abs(balance), currency),
      },
      { home: model.home, table: model.table, stamp: model.stamp() },
    );
    if (!entry) return fail('No exchange rate is known between these two yet.');
    // The rate rounds. The wallet that closes has to end at exactly nothing.
    const exact =
      balance < 0 && entry.toAmount !== -balance ? { ...entry, toAmount: -balance } : entry;
    if (model.keepWith(closed, item, id, exact)) done();
    else fail('This wallet could not be closed.');
  }
  return (
    <div className="stack">
      {balance ? (
        <>
          <p>
            {balance > 0
              ? `${cash(balance, currency)} is still in here. Where does it go?`
              : `${cash(-balance, currency)} is still to be paid. What happens to it?`}
          </p>
          <label className="field">
            {balance > 0 ? 'Move it to' : 'Paid from'}
            <select value={to} onChange={(e) => move(e.target.value)}>
              {others.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.payload.title} · {w.payload.currency}
                </option>
              ))}
              <option value="">
                {balance > 0 ? 'Nowhere, it is no longer there' : 'Nobody, it was let go'}
              </option>
            </select>
          </label>
          <p className="quiet">
            {target
              ? `Posts one transfer, then ${title} closes at zero.`
              : `Posts one adjustment of ${cash(-balance, currency)}. Net worth changes by that much.`}
          </p>
        </>
      ) : (
        <p>
          {title} is empty. Its entries stay in the ledger, and you can open it again at any time.
        </p>
      )}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      <Action tone="primary" onClick={finish}>
        Close {title}
      </Action>
    </div>
  );
}
export function WalletForm({ model, item, done }: Card & { done: () => void }) {
  const [title, name] = useState(item.payload.title);
  const [type, kind] = useState(item.payload.type);
  const [keep, stay] = useState(
    item.payload.keep ? plainAmount(item.payload.keep, item.payload.currency) : '',
  );
  const { currency } = item.payload;
  const loan = type === 'Liability';
  const ready = type === 'Bank' || type === 'Cash';
  const least = keep.trim() ? readAmount(keep, currency) : createMoney(0, currency);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!least) return;
        const { keep: _, ...rest } = item.payload;
        const payload: Wallet = {
          ...rest,
          title: title.trim(),
          type,
          ...(ready && least.minorUnits > 0 ? { keep: least.minorUnits } : {}),
        };
        if (model.edit(item, { ...item, payload })) done();
      }}
    >
      <label className="field">
        Wallet name
        <input required maxLength={60} value={title} onChange={(e) => name(e.target.value)} />
      </label>
      {/* What is owed is kept below zero, so a wallet cannot turn into a loan or back. */}
      {!loan && item.payload.type !== 'Liability' && (
        <TypeSelect value={type} set={kind} loans={false} />
      )}
      {ready && (
        <label className="field">
          Always keep at least, in {currency}
          <input
            inputMode="decimal"
            placeholder="0"
            value={keep}
            onChange={(e) => stay(e.target.value)}
          />
          <span className="quiet">This much is left out of “left until payday”.</span>
        </label>
      )}
      <button type="submit" className="action primary" disabled={!title.trim() || !least}>
        Save wallet
      </button>
    </form>
  );
}
const marks: Record<Wallet['type'], LucideIcon> = {
  Bank: Landmark,
  Cash: Banknote,
  Card: CreditCard,
  Savings: PiggyBank,
  Investment: Sprout,
  Liability: HandCoins,
};
/** What there is, by currency, or by wallet where one currency is all there is. */
function Holdings({ model }: { model: Money }) {
  const { open, balances, home, table } = model;
  const { parts, sum } = useMemo(() => {
    const mixed = new Set(open.map((w) => w.payload.currency)).size > 1;
    const all = new Map<string, { own: number; currency: string; value: number }>();
    for (const { id, payload } of open) {
      const balance = balances[id] ?? 0;
      const value = converted(balance, payload.currency, home, table);
      if (balance <= 0 || value === null || owed(payload, balance)) continue;
      const name = mixed ? payload.currency : payload.title;
      const old = all.get(name);
      all.set(name, {
        currency: payload.currency,
        own: (old?.own ?? 0) + balance,
        value: (old?.value ?? 0) + value,
      });
    }
    const sorted = [...all].sort(([, a], [, b]) => b.value - a.value);
    return { parts: sorted, sum: sorted.reduce((n, [, p]) => n + p.value, 0) };
  }, [open, balances, home, table]);
  if (parts.length < 2 || covered()) return null;
  return (
    <section className="holdings" aria-label="What you have, by share">
      <div className="holdings-bar" aria-hidden="true">
        {parts.map(([name, p], i) => (
          <i
            key={name}
            data-tone={(i % 4) + 1}
            style={{ flexGrow: Math.max(p.value / sum, 0.01) }}
          />
        ))}
      </div>
      <ul>
        {parts.map(([name, p], i) => (
          <li key={name}>
            <i data-tone={(i % 4) + 1} aria-hidden="true" />
            <strong>{name}</strong>
            <span>{percent(p.value, sum)}</span>
            <span className="quiet">{cash(p.own, p.currency)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
function WalletCard({ model, item }: Card) {
  const { title, currency, type, archived, signed, closedOn } = item.payload;
  const balance = model.balances[item.id] ?? 0;
  const [doing, act] = useState<'check' | 'edit' | 'close' | 'pay'>();
  const loan = type === 'Liability';
  const doubtful = loan && !signed && balance > 0;
  const left = owed(item.payload, balance);
  const most = loan && model.full ? borrowed(model.entries, item.id) : 0;
  const stop = () => act(undefined);
  const editable = model.canEdit(item);
  const Mark = marks[type];
  const abroad =
    currency === model.home ? null : converted(balance, currency, model.home, model.table);
  const moved = useMemo(
    () => (archived || loan ? [] : trail(balance, model.entries, item.id, model.today)),
    [archived, loan, balance, model.entries, item.id, model.today],
  );
  return (
    <section className="wallet stack" data-type={type} aria-label={title}>
      <div className="wallet-head">
        <span className="entry-mark" aria-hidden="true">
          <Mark size={18} />
        </span>
        <div className="grow">
          <h2>{title}</h2>
          <span className="quiet">
            {typeLabel(type)} · {currency}
          </span>
        </div>
        {editable && !archived && (
          <span className="wallet-tools">
            <Action
              tone="ghost"
              aria-label={`Edit ${title}`}
              title="Edit"
              onClick={() => act('edit')}
            >
              <Pencil size={16} aria-hidden="true" />
            </Action>
            <Action
              tone="ghost"
              aria-label={`Close ${title}`}
              title="Close this wallet"
              onClick={() => act('close')}
            >
              <Archive size={16} aria-hidden="true" />
            </Action>
          </span>
        )}
      </div>
      <div className="wallet-figure">
        <span>
          <strong className="amount">{cash(balance, currency)}</strong>
          {abroad !== null && (
            <span className="quiet under">{cash(abroad, model.home)} at today’s rate</span>
          )}
        </span>
        {!covered() && new Set(moved).size > 1 && (
          <Spark values={moved} label={`${title} over the last three months`} />
        )}
      </div>
      {loan && !doubtful && !archived && (
        <>
          {most > 0 && !covered() && (
            <Meter
              label="Paid back"
              ratio={(most - left) / most}
              detail={`${cash(most - left, currency)} of ${cash(most, currency)}`}
            />
          )}
          <p className="quiet">
            {left ? `${cash(left, currency)} left to pay` : 'Paid off. Nothing is owed here.'}
          </p>
        </>
      )}
      {item.payload.keep !== undefined && !archived && (
        <p className="quiet">At least {cash(item.payload.keep, currency)} should stay here.</p>
      )}
      {archived && (
        <p className="quiet">
          Closed{closedOn ? ` on ${format(closedOn)}` : ''}
          {balance ? '. It still holds a balance, which counts in your net worth.' : ''}
        </p>
      )}
      {doubtful && editable && !archived && <Owing model={model} item={item} />}
      {doing === 'check' && <BalanceCheck model={model} item={item} done={stop} />}
      {editable && (
        <div className="line">
          {archived ? (
            <Action
              onClick={() => {
                const { closedOn: _, ...rest } = item.payload;
                void model.save(revise(item, { payload: { ...rest, archived: false } }));
              }}
            >
              Open again
            </Action>
          ) : (
            <>
              {loan && left > 0 && !doubtful && model.open.length > 1 && (
                <Action tone="primary" onClick={() => act('pay')}>
                  Pay back
                </Action>
              )}
              {!doubtful && (
                <Action onClick={() => act(doing === 'check' ? undefined : 'check')}>
                  {doing === 'check' ? 'Cancel' : 'Check balance'}
                </Action>
              )}
            </>
          )}
        </div>
      )}
      {doing === 'edit' && (
        <Sheet stowable title={`Edit ${title}`} close={stop}>
          <WalletForm model={model} item={item} done={stop} />
        </Sheet>
      )}
      {doing === 'close' && (
        <Sheet title={`Close ${title}`} close={stop}>
          <Close model={model} item={item} done={stop} />
        </Sheet>
      )}
      {doing === 'pay' && (
        <Sheet stowable title={`Pay back ${title}`} close={stop}>
          <Compose model={model} into={item.id} done={stop} />
        </Sheet>
      )}
    </section>
  );
}
/** Buttons rather than dragging, so it works with one thumb and with a keyboard. */
function Arrange({ model, done }: { model: Money; done: () => void }) {
  const list = model.open.filter((w) => model.canEdit(w));
  function shift(index: number, by: number) {
    const next = [...list];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(index + by, 0, moved);
    next.forEach((w, rank) => {
      if (w.payload.rank !== rank) void model.update(w, { rank });
    });
  }
  return (
    <section className="panel" aria-label="Order of wallets">
      <ol className="entries">
        {list.map((w, i) => (
          <li className="entry" key={w.id}>
            <span className="entry-name">
              <strong>{w.payload.title}</strong>
            </span>
            <Action
              aria-label={`Move ${w.payload.title} up`}
              disabled={i === 0}
              onClick={() => shift(i, -1)}
            >
              <ArrowUp size={16} aria-hidden="true" />
            </Action>
            <Action
              aria-label={`Move ${w.payload.title} down`}
              disabled={i === list.length - 1}
              onClick={() => shift(i, 1)}
            >
              <ArrowDown size={16} aria-hidden="true" />
            </Action>
          </li>
        ))}
      </ol>
      <Action tone="primary" onClick={done}>
        Done
      </Action>
    </section>
  );
}
function Books({ model }: { model: Money }) {
  const [report, set] = useState<Audit>();
  const [busy, wait] = useState(false);
  const name = (id: string) =>
    model.wallets.find((w) => w.id === id)?.payload ?? { title: id, currency: model.home };
  return (
    <section className="panel">
      <h2>Check the books</h2>
      <p className="quiet">
        Adds up every entry ever posted and compares the result with each balance.
      </p>
      <div className="line">
        <Action
          disabled={busy}
          onClick={() => {
            wait(true);
            void model.repo
              .all<MonthDoc>(`${model.space.root}/ledgerMonths`, 0)
              .then((months) => set(audit(months, model.balances)))
              .catch(() =>
                useShellStore.getState().pushToast({ message: 'Reconnect to check the books.' }),
              )
              .finally(() => wait(false));
          }}
        >
          {busy ? 'Adding up…' : 'Check now'}
        </Action>
      </div>
      {report && (
        <div role="status" className="books-report" data-ok={report.ok}>
          <strong className="books-word">
            {report.ok && <Check size={18} aria-hidden="true" />}
            {report.ok
              ? `Everything matches across ${report.entries} entries.`
              : 'Something does not add up.'}
          </strong>
          {report.wallets.map((w) => {
            const wallet = name(w.id);
            return (
              <span className="books-row" key={w.id}>
                <span className="grow">{wallet.title}</span>
                {w.computed !== w.recorded && (
                  <span className="quiet">shown as {cash(w.recorded, wallet.currency)}</span>
                )}
                <strong>{cash(w.computed, wallet.currency)}</strong>
                {w.computed === w.recorded && <Check size={16} aria-hidden="true" />}
              </span>
            );
          })}
          {report.unfair.length > 0 && (
            <span>{report.unfair.length} splits do not add up to their total.</span>
          )}
        </div>
      )}
    </section>
  );
}
export function Wallets({ model }: { model: Money }) {
  const [adding, add] = useState(false);
  const [sorting, sort] = useState(false);
  const closed = model.wallets.filter((w) => w.payload.archived);
  return (
    <>
      {sorting ? (
        <Arrange model={model} done={() => sort(false)} />
      ) : (
        <>
          <Holdings model={model} />
          <div className="purse">
            {model.open.map((w) => (
              <WalletCard key={w.id} model={model} item={w} />
            ))}
          </div>
        </>
      )}
      {model.canAdd && !sorting && (
        <div className="line">
          <Action tone="primary" onClick={() => add(true)}>
            New wallet
          </Action>
          {model.open.length > 1 && <Action onClick={() => sort(true)}>Change the order</Action>}
        </div>
      )}
      <Books model={model} />
      {closed.length > 0 && (
        <details>
          <summary>Closed wallets</summary>
          <div className="purse">
            {closed.map((w) => (
              <WalletCard key={w.id} model={model} item={w} />
            ))}
          </div>
        </details>
      )}
      {adding && (
        <Sheet stowable title="New wallet" close={() => add(false)}>
          <NewWallet model={model} done={() => add(false)} />
        </Sheet>
      )}
    </>
  );
}
