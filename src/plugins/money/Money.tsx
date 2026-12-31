import type { Item } from '@core/data/items';
import { useRoomVerbs } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { cash, cashShort } from '@core/ui/cash';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  daysInMonth,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  isValidLocalDate,
  shiftMonth,
} from '@shared/dates/localDate';
import { applyFx, describeRate, sameCurrency, snapshotRate } from '@shared/money/fx';
import { createMoney } from '@shared/money/minorUnits';
import { useMemo, useState } from 'react';
import { Bars, Columns, Trend } from '../../design-system/Charts';
import { Meter, Stat } from '../../design-system/Figures';
import { Ledger } from '../../design-system/Ledger';
import { Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { Compose, ComposeSheet, CurrencySelect, NewWallet, readAmount } from './Compose';
import {
  type Audit,
  annualBillCost,
  audit,
  type Bill,
  type Budget,
  byCategory,
  byTag,
  expenseCategories,
  flow,
  likelyBills,
  type MonthDoc,
  nets,
  type Payment,
  type Posted,
  pace,
  type Record_,
  simplify,
  spendingByDay,
  type Wallet,
} from './engine';
import { explain, type Money as Model, useMoney } from './useMoney';

const monthName = (month: string, options: Intl.DateTimeFormatOptions = { month: 'long' }) =>
  format(assertLocalDate(`${month}-01`), undefined, options);

function useWorth(model: Model) {
  const { open, balances, table, home } = model;
  let assets = 0;
  let liabilities = 0;
  let liquid = 0;
  let missing = 0;
  for (const w of open) {
    const amount = createMoney(balances[w.id] ?? 0, w.payload.currency);
    const rate =
      w.payload.currency === home
        ? undefined
        : table && snapshotRate(table, w.payload.currency, home);
    if (rate === null) {
      missing++;
      continue;
    }
    const homeVal = rate ? applyFx(amount, home, rate).minorUnits : amount.minorUnits;
    if (w.payload.type === 'Liability') liabilities += Math.abs(homeVal);
    else assets += homeVal;
    if (w.payload.type === 'Bank' || w.payload.type === 'Cash') liquid += homeVal;
  }
  return { total: assets - liabilities, assets, liabilities, liquid, missing };
}
function Overview({ model }: { model: Model }) {
  const { home, month, today, table, live } = model;
  const [at, pick] = useState(month);
  const [span, period] = useState<'6 months' | '12 months'>('6 months');
  const worth = useWorth(model);
  const count = span === '6 months' ? 6 : 12;
  const months = Array.from({ length: count }, (_, i) => shiftMonth(month, i + 1 - count));
  const inMonth = (m: string) => live.filter((e) => e.day.startsWith(m));
  const flows = months.map((m) => flow(inMonth(m), home, table));
  const chosen = flow(inMonth(at), home, table);
  const categories = byCategory(inMonth(at), home, table);
  const before = shiftMonth(at, -1);
  const running = (m: string, until: number) => {
    const daily = spendingByDay(inMonth(m), home, table);
    let total = 0;
    return Array.from({ length: Math.max(daysInMonth(at), daysInMonth(before)) }, (_, i) => {
      total += daily.get(`${m}-${String(i + 1).padStart(2, '0')}`) ?? 0;
      return i < until ? total : null;
    });
  };
  const soFar = running(at, at === month ? Number(today.slice(8)) : daysInMonth(at));
  const saved = chosen.earned - chosen.spent;
  const approximate = chosen.estimated || flows.some((f) => f.estimated);
  const ctx = model.context('money');
  const showRunway = featureEnabled(ctx.settings, 'runway', true);
  const showEnvelopes = featureEnabled(ctx.settings, 'envelopes', true);
  const upcoming30d = model.bills
    .filter((b) => b.payload.active && b.payload.due <= addDays(today, 30))
    .reduce((sum, b) => {
      const amt = createMoney(b.payload.amount, b.payload.currency);
      if (b.payload.currency === home) return sum + amt.minorUnits;
      const r = table && snapshotRate(table, b.payload.currency, home);
      return r ? sum + applyFx(amt, home, r).minorUnits : sum;
    }, 0);
  const envelopes = byTag(live, home, table);
  return (
    <>
      <div className="statement">
        <label className="field grow">
          Statement month
          <select value={at} onChange={(e) => pick(e.target.value)}>
            {[...months].reverse().map((m) => (
              <option key={m} value={m}>
                {monthName(m, { month: 'long', year: 'numeric' })}
              </option>
            ))}
          </select>
        </label>
      </div>
      <section className="balance stack">
        {model.open.length > 0 && (
          <>
            <span className="quiet">Net worth across active wallets, at today’s rates</span>
            <strong className="hero">{cash(worth.total, home)}</strong>
            {worth.liabilities > 0 && (
              <span className="quiet">
                Assets {cash(worth.assets, home)} · Liabilities {cash(worth.liabilities, home)}
              </span>
            )}
          </>
        )}
        {worth.missing > 0 && (
          <span className="quiet">
            {worth.missing} wallets are left out until exchange rates load.
          </span>
        )}
        <div className="stats">
          <Stat label={`Spent in ${monthName(at)}`} value={cash(chosen.spent, home)} />
          <Stat label="Came in" value={cash(chosen.earned, home)} />
          <Stat
            label={saved < 0 ? 'More out than in' : 'Kept'}
            value={cash(Math.abs(saved), home)}
            note={
              chosen.earned > 0 && saved >= 0
                ? `${Math.round((saved * 100) / chosen.earned)}% of what came in`
                : undefined
            }
          />
          {showRunway && worth.liquid > 0 && (
            <Stat
              label="After bills · 30 days"
              value={cash(Math.max(0, worth.liquid - upcoming30d), home)}
              note={
                upcoming30d > 0
                  ? `After ${cash(upcoming30d, home)} in upcoming bills`
                  : 'No bills due in the next 30 days'
              }
            />
          )}
        </div>
      </section>
      {showEnvelopes && envelopes.length > 0 && (
        <section className="panel">
          <h2>Trip &amp; Event Envelopes</h2>
          <p className="quiet">Tagged spending grouped across the last 12 months.</p>
          <Bars
            rows={envelopes.slice(0, 6).map(([tag, info]) => ({
              id: tag,
              label: `#${tag}`,
              value: info.spent,
              note: `${info.count} ${info.count === 1 ? 'entry' : 'entries'}`,
            }))}
            format={(v) => cash(v, home)}
          />
        </section>
      )}
      <section className="panel">
        <div className="line">
          <h2 className="grow">In and out</h2>
          <Tabs
            values={['6 months', '12 months'] as const}
            value={span}
            set={(next) => {
              period(next);
              if (next === '6 months' && at < shiftMonth(month, -5)) pick(month);
            }}
          />
        </div>
        <Columns
          label="Money in and out by month"
          labels={months.map((m) => monthName(m, { month: 'short' }))}
          series={[
            { id: 'in', label: 'Came in', values: flows.map((f) => f.earned), slot: 1 },
            { id: 'out', label: 'Spent', values: flows.map((f) => f.spent), slot: 2 },
          ]}
          format={(v) => cash(v, home)}
          axis={(v) => cashShort(v, home)}
        />
        {approximate && (
          <p className="quiet">
            Some entries were recorded against another home currency. They are shown at today’s rate
            and stay unchanged in the ledger.
          </p>
        )}
      </section>
      <div className="split">
        <section className="panel">
          <h2>Pace</h2>
          <p className="quiet">Running total, next to {monthName(before)}</p>
          <Trend
            label="Running spending total"
            labels={soFar.map((_, i) => String(i + 1))}
            series={[
              { id: 'now', label: monthName(at), values: soFar, slot: 2 },
              { id: 'before', label: monthName(before), values: running(before, 31), slot: 3 },
            ]}
            format={(v) => cash(v, home)}
            axis={(v) => cashShort(v, home)}
          />
        </section>
        <section className="panel">
          <h2>Where it went</h2>
          {categories.length ? (
            <Bars
              rows={categories.slice(0, 8).map(([label, value]) => ({
                id: label,
                label,
                value,
                note: `${Math.round((value * 100) / Math.max(1, chosen.spent))}% of spending`,
              }))}
              format={(v) => cash(v, home)}
            />
          ) : (
            <p className="quiet">Nothing spent in {monthName(at)}.</p>
          )}
        </section>
      </div>
    </>
  );
}
function amountOf(e: Posted) {
  if (e.kind === 'transfer') return cash(Math.abs(e.amount), e.currency);
  return `${e.amount > 0 && e.kind !== 'opening' ? '+' : ''}${cash(e.amount, e.currency)}`;
}
function Detail({ model, entry, close }: { model: Model; entry: Posted; close: () => void }) {
  const [editing, edit] = useState(false);
  const [error, fail] = useState('');
  const undone = model.entries.some((e) => e.reverses === entry.id);
  const wallet = (id: string) =>
    model.wallets.find((w) => w.id === id)?.payload.title ?? 'Archived wallet';
  const person = (uid: string) =>
    uid === model.uid ? 'You' : (model.people.find((p) => p.uid === uid)?.label ?? 'Former member');
  const allowed =
    !undone &&
    !entry.reverses &&
    (entry.by === model.uid ? model.canAdd : model.scope === 'full_edit');
  const fixable = allowed && ['expense', 'income', 'transfer'].includes(entry.kind) && !entry.bill;
  if (editing)
    return <ComposeSheet title="Correct this entry" model={model} prior={entry} done={close} />;
  return (
    <Sheet stowable title={entry.title} close={close}>
      <strong className="hero">{amountOf(entry)}</strong>
      <p className="quiet">
        {format(entry.day, undefined, { dateStyle: 'full' })}
        {entry.category && ` · ${entry.category}`}
      </p>
      <p>
        {entry.toWallet
          ? `${wallet(entry.wallet)} to ${wallet(entry.toWallet)}, arriving as ${cash(entry.toAmount ?? 0, entry.toCurrency ?? entry.currency)}`
          : entry.wallet
            ? wallet(entry.wallet)
            : `Paid by ${person(entry.split?.paidBy ?? entry.by)}`}
      </p>
      {entry.foreign && (
        <p className="quiet">
          {cash(Math.abs(entry.foreign.amount), entry.foreign.currency)} on the receipt ·{' '}
          {describeRate(entry.foreign.fx, entry.foreign.currency, entry.currency)}
        </p>
      )}
      {entry.split && !entry.clears && entry.kind !== 'settlement' && (
        <ul className="stack tight">
          {Object.entries(entry.split.shares).map(([uid, share]) => (
            <li className="line" key={uid}>
              <span className="grow">{person(uid)}</span>
              <strong>{cash(share, entry.currency)}</strong>
            </li>
          ))}
        </ul>
      )}
      {entry.currency !== entry.home && (
        <p className="quiet">
          {cash(entry.homeAmount, entry.home)} at the rate frozen that day ·{' '}
          {describeRate(entry.fx, entry.currency, entry.home)} · {entry.fx.fxSource},{' '}
          {entry.fx.fxDate}
        </p>
      )}
      {entry.note && <p className="pre">{entry.note}</p>}
      {entry.tags && entry.tags.length > 0 && (
        <div className="chips">
          {entry.tags.map((t) => (
            <span key={t} className="pill">
              #{t}
            </span>
          ))}
        </div>
      )}
      <p className="quiet">
        Recorded by {person(entry.by)}
        {undone && ' · This entry was undone. Both records stay in the ledger.'}
        {entry.reverses && ' · This record undoes an earlier one.'}
      </p>
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      {allowed && (
        <div className="line">
          {fixable && (
            <button type="button" className="action primary grow" onClick={() => edit(true)}>
              Correct
            </button>
          )}
          <button
            type="button"
            className="action grow"
            onClick={() => void model.undo(entry).then(close, (reason) => fail(explain(reason)))}
          >
            Undo entry
          </button>
        </div>
      )}
    </Sheet>
  );
}
function Activity({ model, open }: { model: Model; open: (e: Posted) => void }) {
  const [query, search] = useState('');
  const [wallet, only] = useState('');
  const [size, more] = useState(40);
  const undone = useMemo(
    () => new Set(model.entries.map((e) => e.reverses).filter(Boolean)),
    [model.entries],
  );
  const text = query.trim().toLowerCase();
  const rows = model.entries.filter(
    (e) =>
      (!wallet || e.wallet === wallet || e.toWallet === wallet) &&
      (!text || `${e.title} ${e.category} ${e.kind}`.toLowerCase().includes(text)),
  );
  const shown = rows.slice(0, size);

  return (
    <>
      <div className="split">
        <input
          className="input"
          type="search"
          aria-label="Search entries"
          placeholder="Search the last twelve months"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
        <select
          className="input"
          aria-label="Wallet"
          value={wallet}
          onChange={(e) => only(e.target.value)}
        >
          <option value="">Every wallet</option>
          {model.wallets.map((w) => (
            <option key={w.id} value={w.id}>
              {w.payload.title}
            </option>
          ))}
        </select>
      </div>
      {shown.length ? (
        <div className="stack">
          <Ledger
            caption="Transaction activity"
            rows={shown}
            rowKey={(e) => e.id}
            columns={[
              { label: 'Date', cell: (e) => <time dateTime={e.day}>{format(e.day)}</time> },
              {
                label: 'Entry',
                role: 'lead',
                cell: (e) => (
                  <button
                    type="button"
                    className={undone.has(e.id) ? 'struck' : ''}
                    onClick={() => open(e)}
                  >
                    {e.title}
                  </button>
                ),
              },
              {
                label: 'Category',
                cell: (e) =>
                  [
                    e.category && e.category !== e.title ? e.category : '',
                    e.kind === 'expense' ? '' : e.kind,
                  ]
                    .filter(Boolean)
                    .join(' · ') || '—',
              },
              {
                label: 'Wallet',
                cell: (e) =>
                  model.wallets.find((w) => w.id === e.wallet)?.payload.title ??
                  (e.split ? 'Split' : '—'),
              },
              {
                label: 'Amount',
                role: 'figure',
                cell: (e) => (
                  <strong className={undone.has(e.id) ? 'struck' : ''}>{amountOf(e)}</strong>
                ),
              },
            ]}
          />
          {rows.length > size && (
            <button type="button" className="action" onClick={() => more(size + 40)}>
              Show older entries
            </button>
          )}
        </div>
      ) : (
        <Empty>
          {model.entries.length ? 'No entries match that.' : 'Your ledger starts with one entry.'}
        </Empty>
      )}
    </>
  );
}
function WalletCard({ model, item }: { model: Model; item: Item<Wallet> }) {
  const { title, currency, type, archived } = item.payload;
  const balance = model.balances[item.id] ?? 0;
  const [text, set] = useState<string>();
  const [error, fail] = useState('');
  const actual = text === undefined ? null : readAmount(text.replace(/^-/, ''), currency);
  const signed = actual && (text?.startsWith('-') ? -actual.minorUnits : actual.minorUnits);
  const rate = model.table && snapshotRate(model.table, currency, model.home);
  const change = signed === null ? 0 : signed - balance;
  async function adjust() {
    if (!rate && currency !== model.home) {
      fail('Exchange rates have not loaded yet. Try again in a moment.');
      return;
    }
    const fx = rate ?? sameCurrency(model.today);
    const amount = createMoney(change, currency);
    try {
      await model.commit(crypto.randomUUID(), {
        ...model.stamp(),
        kind: 'adjustment',
        day: model.today,
        title: 'Balance check',
        category: '',
        wallet: item.id,
        currency,
        amount: change,
        home: model.home,
        homeAmount: applyFx(amount, model.home, fx).minorUnits,
        fx,
      });
      set(undefined);
      fail('');
    } catch (reason) {
      fail(explain(reason));
    }
  }
  return (
    <section className="wallet stack">
      <div className="line">
        <h2 className="grow">{title}</h2>
        <span className="quiet">
          {type} · {currency}
        </span>
      </div>
      <strong className="amount">{cash(balance, currency)}</strong>
      {text !== undefined && (
        <form
          className="stack tight"
          onSubmit={(e) => {
            e.preventDefault();
            void adjust();
          }}
        >
          <label className="field">
            What the bank says
            <input inputMode="decimal" value={text} onChange={(e) => set(e.target.value)} />
          </label>
          <p className="quiet" aria-live="polite">
            {signed === null
              ? 'Enter the balance you can see right now.'
              : change === 0
                ? 'It matches. Nothing to post.'
                : `Posts an adjustment of ${cash(change, currency)}.`}
          </p>
          <button type="submit" className="action primary" disabled={!change}>
            Post adjustment
          </button>
        </form>
      )}
      {error && (
        <p className="problem" role="alert">
          {error}
        </p>
      )}
      {model.canEdit(item) && (
        <div className="line">
          {!archived && (
            <button
              type="button"
              className="action"
              onClick={() => set(text === undefined ? '' : undefined)}
            >
              {text === undefined ? 'Check balance' : 'Cancel'}
            </button>
          )}
          <button
            type="button"
            className="action"
            onClick={() => void model.update(item, { archived: !archived } as Partial<Record_>)}
          >
            {archived ? 'Bring back' : 'Archive'}
          </button>
        </div>
      )}
    </section>
  );
}
function Books({ model }: { model: Model }) {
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
      <button
        type="button"
        className="action"
        disabled={busy}
        onClick={() => {
          wait(true);
          void model
            .history()
            .then((months) => set(audit(months, model.balances)))
            .catch(() =>
              useShellStore.getState().pushToast({ message: 'Reconnect to check the books.' }),
            )
            .finally(() => wait(false));
        }}
      >
        {busy ? 'Adding up…' : 'Check now'}
      </button>
      {report && (
        <div role="status" className="stack tight">
          <strong>
            {report.ok
              ? `Everything matches across ${report.entries} entries.`
              : 'Something does not add up.'}
          </strong>
          {report.wallets.map((w) => {
            const wallet = name(w.id);
            return (
              <span className="line quiet" key={w.id}>
                <span className="grow">{wallet.title}</span>
                {cash(w.computed, wallet.currency)}
                {w.computed !== w.recorded && ` · shown as ${cash(w.recorded, wallet.currency)}`}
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
function Wallets({ model }: { model: Model }) {
  const [adding, add] = useState(false);
  return (
    <>
      <div className="split">
        {model.wallets
          .filter((w) => !w.payload.archived)
          .map((w) => (
            <WalletCard key={w.id} model={model} item={w} />
          ))}
      </div>
      {model.canAdd && (
        <button type="button" className="action primary" onClick={() => add(true)}>
          New wallet
        </button>
      )}
      <Books model={model} />
      {model.wallets.some((w) => w.payload.archived) && (
        <details>
          <summary>Archived wallets</summary>
          <div className="split">
            {model.wallets
              .filter((w) => w.payload.archived)
              .map((w) => (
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
export function BudgetRow({ model, budget }: { model: Model; budget: Budget }) {
  const { category, currency, limit, title } = budget;
  const month = model.live.filter((e) => e.day.startsWith(model.month));
  const spent = category
    ? (byCategory(month, currency, model.table).find(([c]) => c === category)?.[1] ?? 0)
    : flow(month, currency, model.table).spent;
  const p = pace(limit, spent, model.today);
  return (
    <div className="stack tight">
      <Meter
        label={title}
        ratio={p.ratio}
        expected={p.expected}
        tone={p.tone}
        detail={`${cash(spent, currency)} of ${cash(limit, currency)}`}
      />
      <span className="quiet">
        {p.left >= 0
          ? `${cash(p.left, currency)} left, about ${cash(p.perDay, currency)} a day`
          : `${cash(-p.left, currency)} past the plan. A new month starts soon.`}
      </span>
    </div>
  );
}
function Budgets({ model }: { model: Model }) {
  const [category, file] = useState('');
  const [text, set] = useState('');
  const [currency, code] = useState(model.home);
  const limit = readAmount(text, currency);
  return (
    <>
      {model.budgets.length ? (
        <div className="split">
          {model.budgets.map((b) => (
            <section className="panel" key={b.id}>
              <BudgetRow model={model} budget={b.payload} />
              {model.canEdit(b) && (
                <button type="button" className="action" onClick={() => model.trash(b)}>
                  Remove {b.payload.title.toLowerCase()} budget
                </button>
              )}
            </section>
          ))}
        </div>
      ) : (
        <Empty>A budget is a plan, not a verdict. Start with the one that matters most.</Empty>
      )}
      {model.canAdd && (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            if (!limit) return;
            void model.add({
              kind: 'budget',
              title: category || 'All spending',
              category,
              currency,
              limit: limit.minorUnits,
            }).saved;
            set('');
          }}
        >
          <h2>New monthly budget</h2>
          <div className="split">
            <label className="field">
              For
              <select value={category} onChange={(e) => file(e.target.value)}>
                <option value="">All spending</option>
                {expenseCategories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label className="field">
              Monthly amount
              <input inputMode="decimal" value={text} onChange={(e) => set(e.target.value)} />
            </label>
            <CurrencySelect value={currency} set={code} />
          </div>
          <button
            type="submit"
            className="action primary"
            disabled={!limit || limit.minorUnits <= 0}
          >
            Add budget
          </button>
        </form>
      )}
    </>
  );
}
export function dueLabel(due: Bill['due'], today: Bill['due']) {
  const days = diff(today, due);
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  return days > 0 ? `due ${format(due)}` : `was due ${format(due)}`;
}
export function PaySheet({
  model,
  bill,
  close,
}: {
  model: Model;
  bill: Item<Bill>;
  close: () => void;
}) {
  return (
    <ComposeSheet
      title={`Pay ${bill.payload.title}`}
      model={model}
      start={bill.payload}
      post={(entry) => model.pay(bill, entry)}
      done={close}
    />
  );
}
function BillForm({ model, done }: { model: Model; done: () => void }) {
  const [title, name] = useState('');
  const [text, set] = useState('');
  const [wallet, from] = useState(model.open[0]?.id ?? '');
  const [category, file] = useState('Subscriptions');
  const [every, repeat] = useState<Bill['every']>('Monthly');
  const [due, date] = useState<string>(model.today);
  const currency = model.open.find((w) => w.id === wallet)?.payload.currency ?? model.home;
  const amount = readAmount(text, currency);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!amount || !isValidLocalDate(due)) return;
        void model
          .add({
            kind: 'bill',
            title: title.trim(),
            category,
            currency,
            amount: amount.minorUnits,
            wallet,
            every,
            due,
            anchor: Number(due.slice(8)),
            active: true,
          })
          .saved.then(done);
      }}
    >
      <label className="field">
        Bill name
        <input
          required
          maxLength={80}
          placeholder="Rent"
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <div className="split">
        <label className="field">
          Amount in {currency}
          <input inputMode="decimal" value={text} onChange={(e) => set(e.target.value)} />
        </label>
        <label className="field">
          Paid from
          <select value={wallet} onChange={(e) => from(e.target.value)}>
            {model.open.map((w) => (
              <option key={w.id} value={w.id}>
                {w.payload.title}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Repeats
          <select value={every} onChange={(e) => repeat(e.target.value as Bill['every'])}>
            {['Weekly', 'Monthly', 'Yearly'].map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Next due
          <input type="date" value={due} onChange={(e) => date(e.target.value)} />
        </label>
        <label className="field">
          Category
          <select value={category} onChange={(e) => file(e.target.value)}>
            {expenseCategories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <button
        type="submit"
        className="action primary"
        disabled={!title.trim() || !amount || amount.minorUnits <= 0 || !wallet}
      >
        Save bill
      </button>
    </form>
  );
}
function Bills({ model }: { model: Model }) {
  const [adding, add] = useState(false);
  const [paying, pay] = useState<Item<Bill>>();
  const suggestions = likelyBills(
    model.entries,
    model.bills.map((b) => b.payload),
  );
  const annual = annualBillCost(
    model.bills.map((b) => b.payload),
    model.home,
    model.table,
  );
  return (
    <>
      {model.bills.length > 0 && annual > 0 && (
        <div className="stats">
          <Stat label="Estimated monthly fixed" value={cash(Math.round(annual / 12), model.home)} />
          <Stat label="Annualized bills & subscriptions" value={cash(annual, model.home)} />
        </div>
      )}
      {model.bills.length ? (
        <div className="panel">
          {model.bills.map((b) => (
            <div className="line rule" key={b.id}>
              <span className="grow">
                <strong>{b.payload.title}</strong>
                <span className="under quiet">
                  {cash(b.payload.amount, b.payload.currency)} {b.payload.every.toLowerCase()} ·{' '}
                  {dueLabel(b.payload.due, model.today)}
                </span>
              </span>
              {model.canEdit(b) && (
                <>
                  <button
                    type="button"
                    className={
                      b.payload.due <= addDays(model.today, 3) ? 'action primary' : 'action'
                    }
                    aria-label={`Pay ${b.payload.title}`}
                    onClick={() => pay(b)}
                  >
                    Pay
                  </button>
                  <button
                    type="button"
                    className="action"
                    aria-label={`Remove ${b.payload.title}`}
                    onClick={() => model.trash(b)}
                  >
                    Remove
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
      ) : (
        <Empty>Add rent, utilities or a subscription, and pay each one with a tap.</Empty>
      )}
      {model.canAdd &&
        suggestions.map((e) => (
          <div className="line scope" key={e.id}>
            <span className="grow">
              {e.title} looks like a monthly bill of about {cash(Math.abs(e.amount), e.currency)}.
            </span>
            <button
              type="button"
              className="action"
              onClick={() => {
                const day = Number(e.day.slice(8));
                let due = e.day;
                while (due <= model.today) {
                  const next = shiftMonth(due.slice(0, 7), 1);
                  due = assertLocalDate(
                    `${next}-${String(Math.min(day, daysInMonth(next))).padStart(2, '0')}`,
                  );
                }
                void model.add({
                  kind: 'bill',
                  title: e.title,
                  category: e.category,
                  currency: e.currency,
                  amount: Math.abs(e.amount),
                  wallet: e.wallet,
                  every: 'Monthly',
                  due,
                  anchor: day,
                  active: true,
                }).saved;
              }}
            >
              Track it
            </button>
          </div>
        ))}
      {model.canAdd && model.open.length > 0 && (
        <button type="button" className="action primary" onClick={() => add(true)}>
          New bill
        </button>
      )}
      {adding && (
        <Sheet stowable title="New bill" close={() => add(false)}>
          <BillForm model={model} done={() => add(false)} />
        </Sheet>
      )}
      {paying && <PaySheet model={model} bill={paying} close={() => pay(undefined)} />}
    </>
  );
}
function Splits({ model }: { model: Model }) {
  const [older, load] = useState<MonthDoc[] | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [problem, fail] = useState('');
  const { history, months, people, uid, home, table } = model;
  // O(1) extra reads by default: computes immediately from live 12 months; older years load lazily on tap!
  const fresh = new Set(months.map((m) => m.id));
  const all = [...(older ?? []).filter((m) => !fresh.has(m.id)), ...months];
  const ledger = nets(all.flatMap((m) => Object.entries(m.marks).map(([id, e]) => ({ ...e, id }))));
  const person = (id: string) =>
    id === uid ? 'You' : (people.find((p) => p.uid === id)?.label ?? 'Former member');
  const currencies = Object.keys(ledger)
    .map((currency) => ({ currency, payments: simplify(ledger[currency] ?? {}) }))
    .filter((c) => c.payments.length);
  const loadArchive = () => {
    setLoadingOlder(true);
    fail('');
    void history().then(
      (docs) => {
        load(docs);
        setLoadingOlder(false);
      },
      () => {
        fail('Reconnect to load earlier years.');
        setLoadingOlder(false);
      },
    );
  };
  async function settle(p: Payment, currency: string, clears?: Record<string, number>) {
    const fx = currency === home ? null : table && snapshotRate(table, currency, home);
    if (!fx && currency !== home) {
      fail('Exchange rates have not loaded yet.');
      return;
    }
    const amount = createMoney(-p.amount, currency);
    const rate = fx ?? sameCurrency(model.today);
    try {
      await model.commit(crypto.randomUUID(), {
        ...model.stamp(),
        kind: 'settlement',
        day: model.today,
        title: `${person(p.from)} paid ${person(p.to) === 'You' ? 'you' : person(p.to)}`,
        category: '',
        wallet: '',
        currency,
        amount: -p.amount,
        home,
        homeAmount: applyFx(amount, home, rate).minorUnits,
        fx: rate,
        split: { paidBy: p.from, shares: { [p.to]: p.amount } },
        ...(clears ? { clears } : {}),
      });
    } catch (reason) {
      useShellStore.getState().pushToast({ message: explain(reason) });
    }
  }
  const pair = new Set(currencies.flatMap((c) => c.payments.flatMap((p) => [p.from, p.to])));
  const [a, b] = [...pair];
  let combined: { payment: Payment; clears: Record<string, number> } | undefined;
  if (currencies.length > 1 && pair.size === 2 && a && b && table) {
    let total = 0;
    const clears: Record<string, number> = {};
    for (const { currency } of currencies) {
      const owed = -(ledger[currency]?.[a] ?? 0);
      const rate = snapshotRate(table, currency, home);
      if (rate) total += applyFx(createMoney(owed, currency), home, rate).minorUnits;
      clears[currency] = owed;
    }
    const flip = total < 0;
    if (total !== 0)
      combined = {
        payment: { from: flip ? b : a, to: flip ? a : b, amount: Math.abs(total) },
        clears: flip
          ? Object.fromEntries(Object.entries(clears).map(([c, v]) => [c, v === 0 ? 0 : -v]))
          : clears,
      };
  }
  const canSettle = model.canAdd;
  const sentence = (p: Payment, currency: string) =>
    `${person(p.from)} ${p.from === uid ? 'owe' : 'owes'} ${p.to === uid ? 'you' : person(p.to)} ${cash(p.amount, currency)}`;
  return (
    <div className="stack">
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {currencies.length ? (
        <section className="panel">
          <h2>To settle up</h2>
          <p className="quiet">The fewest payments that bring everyone back to even.</p>
          {currencies.flatMap(({ currency, payments }) =>
            payments.map((p) => (
              <div className="line rule" key={`${currency}${p.from}${p.to}`}>
                <span className="grow">{sentence(p, currency)}</span>
                {canSettle && (
                  <button
                    type="button"
                    className="action"
                    aria-label={`Mark paid: ${sentence(p, currency)}`}
                    onClick={() => void settle(p, currency)}
                  >
                    Mark paid
                  </button>
                )}
              </div>
            )),
          )}
          {combined && canSettle && (
            <div className="line scope">
              <span className="grow">
                Or settle everything at once, at today’s rates. {sentence(combined.payment, home)}
              </span>
              <button
                type="button"
                className="action"
                onClick={() => void (combined && settle(combined.payment, home, combined.clears))}
              >
                Settle in {home}
              </button>
            </div>
          )}
        </section>
      ) : (
        <Empty>All settled. Nobody owes anybody.</Empty>
      )}
      {older === null && (
        <button
          type="button"
          className="action ghost"
          disabled={loadingOlder}
          onClick={loadArchive}
        >
          {loadingOlder ? 'Checking earlier years…' : 'Include splits older than 12 months'}
        </button>
      )}
    </div>
  );
}
export default function Money() {
  const model = useMoney(12);
  const circle = !!model.space.circle;
  const ctx = model.context('money');
  const showBudgets = featureEnabled(ctx.settings, 'budgets', true);
  const showBills = featureEnabled(ctx.settings, 'bills', true);
  const tabs = [
    ...(circle ? (['Splits'] as const) : []),
    'Overview',
    'Activity',
    'Wallets',
    ...(showBudgets ? (['Budgets'] as const) : []),
    ...(showBills ? (['Bills'] as const) : []),
  ] as const;
  type MoneyTab = (typeof tabs)[number];
  const [tab, view] = useState<MoneyTab>(circle ? 'Splits' : 'Overview');
  const [current, open] = useState<Posted>();
  const [adding, add] = useState(false);
  const empty = model.ready && !model.wallets.length && !model.entries.length;

  useRoomVerbs(
    empty && !circle
      ? [
          model.canAdd && [
            'First wallet',
            () => document.querySelector<HTMLInputElement>('#workspace .accounts input')?.focus(),
          ],
        ]
      : [
          model.canAdd && (circle || model.open.length > 0) && ['Quick expense', () => add(true)],
          circle && ['Splits', () => view('Splits')],
          !circle && ['Reconcile', () => view('Wallets')],
          ['Activity', () => view('Activity')],
          showBills && ['Bills', () => view('Bills')],
          showBudgets && ['Budgets', () => view('Budgets')],
          ['Overview', () => view('Overview')],
        ],
  );
  return (
    <div className="page money showcase">
      <Heading title="Money" kicker={`${model.space.title} · ${model.home}`}>
        <ModuleMenu pluginId="money" />
        {model.canAdd && (circle || model.open.length > 0) && (
          <button type="button" className="action primary" onClick={() => add(true)}>
            New entry
          </button>
        )}
      </Heading>
      <div className="page-stock">
        {!model.ready || !model.loaded ? (
          <Skeleton shape="ledger" label="Opening the ledger…" />
        ) : empty && !circle ? (
          <section className="wallet-start">
            <div className="stack">
              <div className="passbook" aria-hidden="true" />
              <h2>Start with one wallet</h2>
              <p className="quiet">
                A bank account, the cash in your pocket, a travel card. Each keeps its own currency.
                Only you can see this space, and it can never be shared.
              </p>
            </div>
            <NewWallet model={model} />
          </section>
        ) : (
          <>
            <Tabs values={tabs} value={tab} set={view} />
            <div className="statement-body stack" key={tab} data-view={tab}>
              {tab === 'Overview' && <Overview model={model} />}
              {tab === 'Splits' && <Splits model={model} />}
              {tab === 'Activity' && <Activity model={model} open={open} />}
              {tab === 'Wallets' && <Wallets model={model} />}
              {tab === 'Budgets' && <Budgets model={model} />}
              {tab === 'Bills' && <Bills model={model} />}
            </div>
          </>
        )}
      </div>
      {adding && (
        <Sheet stowable title="New entry" close={() => add(false)}>
          <Compose model={model} done={() => add(false)} />
        </Sheet>
      )}
      {current && (
        <Detail
          key={current.id}
          model={model}
          entry={model.entries.find((e) => e.id === current.id) ?? current}
          close={() => open(undefined)}
        />
      )}
    </div>
  );
}
