import { revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { RecordFoot } from '@core/ui/Record';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { type ReactNode, useMemo, useState } from 'react';
import { Columns } from '../../design-system/Charts';
import { Meter, Stat } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { ComposeSheet, CurrencySelect, plainAmount, readAmount } from './Compose';
import { groups } from './categories';
import {
  annualBillCost,
  type Bill,
  type Budget,
  type Group,
  incomeCategories,
  likelyBills,
  nextDue,
  type Payday,
  type Record_,
  type Rhythm,
  rhythms,
} from './engine';
import { cash, short } from './figures';
import { budgetView, cancelBy, kindOf, prices, resumed } from './plan';
import type { Money } from './useMoney';

// ---- Budgets ----

const monthOf = (id: string) =>
  id.length === 4 ? id : format(assertLocalDate(`${id}-01`), undefined, { month: 'short' });
export function useBudget(model: Money, { payload, createdAt }: Item<Budget>) {
  const { desk, live } = model;
  const { home, table, today, book } = desk;
  return useMemo(
    () =>
      budgetView(payload, assertLocalDate(createdAt.slice(0, 10)), live, {
        home,
        table,
        today,
        book,
      }),
    [payload, createdAt, live, home, table, today, book],
  );
}
/** One budget in a few lines. Past the plan is said in words and never in the colour of errors. */
export function BudgetRow({ model, item }: { model: Money; item: Item<Budget> }) {
  const { currency, title, per } = item.payload;
  const v = useBudget(model, item);
  const period = per === 'Year' ? 'year' : 'month';
  return (
    <div className="stack tight">
      <Meter
        label={title}
        ratio={v.ratio}
        expected={v.expected}
        tone={v.tone === 'accent' ? 'accent' : 'warning'}
        detail={`${cash(v.spent, currency)} of ${cash(v.allowed, currency)}`}
      />
      <span className="quiet">
        {v.left >= 0
          ? `${cash(v.left, currency)} left this ${period}, about ${cash(v.perDay, currency)} a day`
          : `${cash(-v.left, currency)} past the plan this ${period}`}
        {v.carried > 0 && `, ${cash(v.carried, currency)} of it carried over`}
        {v.missing > 0 && `. ${v.missing} without an exchange rate left out`}
      </span>
    </div>
  );
}
/** A plan as an envelope: what is still in it leads, and where it stands follows. */
function Envelope({
  model,
  item,
  open,
}: {
  model: Money;
  item: Item<Budget>;
  open: (id: string) => void;
}) {
  const { title, currency, per, tag } = item.payload;
  const v = useBudget(model, item);
  const name = title.startsWith('#') ? title : title.toLowerCase();
  const over = v.left < 0;
  const quick = v.expected !== undefined && v.ratio > v.expected && !over;
  return (
    <section className="panel plan-envelope" data-trip={!!tag} aria-label={`${title} budget`}>
      <h2>{title}</h2>
      <p className="envelope-left">
        <strong className="amount">{cash(Math.abs(v.left), currency)}</strong>{' '}
        <span className="quiet">
          {over ? 'past the plan' : 'left'} this {per === 'Year' ? 'year' : 'month'}
        </span>
      </p>
      <Meter
        bare
        label={title}
        ratio={v.ratio}
        expected={v.expected}
        tone={v.tone === 'accent' ? 'accent' : 'warning'}
      />
      <p className="quiet">
        {cash(v.spent, currency)} of {cash(v.allowed, currency)}
        {!over && `, about ${cash(v.perDay, currency)} a day from here`}
        {v.carried > 0 && `. ${cash(v.carried, currency)} was carried over`}
        {v.missing > 0 && `. ${v.missing} without an exchange rate left out`}.
        {quick && ' A little ahead of an even pace.'}
      </p>
      <Action className="start" onClick={() => open(item.id)}>
        Open {name} budget
      </Action>
    </section>
  );
}
const everything = 'all';
function BudgetForm({
  model,
  item,
  done,
}: {
  model: Money;
  item?: Item<Budget>;
  done: () => void;
}) {
  const old = item?.payload;
  const [about, aim] = useState(
    old?.tag
      ? `tag:${old.tag}`
      : old?.group
        ? `group:${old.group}`
        : old?.category
          ? `category:${model.book.of(old.category).name}`
          : everything,
  );
  const [currency, code] = useState(old?.currency ?? model.home);
  const [text, set] = useState(old ? plainAmount(old.limit, old.currency) : '');
  const [per, span] = useState<'Month' | 'Year'>(old?.per ?? 'Month');
  const [carry, keep] = useState(!!old?.carry);
  const limit = readAmount(text, currency);
  const tags = useMemo(() => {
    const seen = new Set(model.live.flatMap((e) => (e.kind === 'expense' ? (e.tags ?? []) : [])));
    if (old?.tag) seen.add(old.tag);
    return [...seen].slice(0, 60);
  }, [model.live, old?.tag]);
  const names = new Set(model.book.list.map((c) => c.name));
  if (old?.category) names.add(model.book.of(old.category).name);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!limit || limit.minorUnits <= 0) return;
        const [kind, ...rest] = about.split(':');
        const which = rest.join(':');
        const plan: Omit<Budget, 'kind'> = {
          title:
            kind === 'tag'
              ? `#${which}`
              : kind === 'group'
                ? `${which} spending`
                : which || 'All spending',
          category: kind === 'category' ? which : '',
          currency,
          limit: limit.minorUnits,
          ...(kind === 'tag' ? { tag: which } : {}),
          ...(kind === 'group' ? { group: which as Group } : {}),
          ...(per === 'Year' ? { per } : {}),
          ...(carry ? { carry: true as const } : {}),
        };
        const payload: Budget = { ...plan, kind: kindOf(plan) };
        const kept = item ? model.edit(item, { ...item, payload }) : model.add(payload);
        if (kept) done();
      }}
    >
      <label className="field">
        For
        <select value={about} onChange={(e) => aim(e.target.value)}>
          <option value={everything}>All spending</option>
          <optgroup label="A group">
            {groups.map((g) => (
              <option key={g} value={`group:${g}`}>
                {g} spending
              </option>
            ))}
          </optgroup>
          <optgroup label="A category">
            {[...names].map((c) => (
              <option key={c} value={`category:${c}`}>
                {c}
              </option>
            ))}
          </optgroup>
          {tags.length > 0 && (
            <optgroup label="A trip or project">
              {tags.map((t) => (
                <option key={t} value={`tag:${t}`}>
                  #{t}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <Tabs values={['Month', 'Year'] as const} value={per} set={span} />
      <div className="split">
        <label className="field">
          {per === 'Year' ? 'Yearly amount' : 'Monthly amount'}
          <input inputMode="decimal" value={text} onChange={(e) => set(e.target.value)} />
        </label>
        <CurrencySelect value={currency} set={code} />
      </div>
      <label className="line">
        <input type="checkbox" checked={carry} onChange={(e) => keep(e.target.checked)} />
        <span className="grow">Carry over what is left to the next {per.toLowerCase()}</span>
      </label>
      <div className="form-end">
        <button type="submit" className="action primary" disabled={!limit || limit.minorUnits <= 0}>
          {item ? 'Save budget' : 'Add budget'}
        </button>
      </div>
    </form>
  );
}
export function BudgetSheet({
  model,
  item,
  close,
}: {
  model: Money;
  item: Item<Budget>;
  close: () => void;
}) {
  const [editing, edit] = useState(false);
  const v = useBudget(model, item);
  const { title, currency, per, limit } = item.payload;
  const kept = v.history.filter((h) => h.spent <= h.allowed).length;
  if (editing)
    return (
      <Sheet stowable title={`Edit ${title}`} close={() => edit(false)}>
        <BudgetForm model={model} item={item} done={() => edit(false)} />
      </Sheet>
    );
  return (
    <Sheet title={title} close={close}>
      <BudgetRow model={model} item={item} />
      <Columns
        label={`${title}, the last ${v.history.length} ${per === 'Year' ? 'years' : 'months'}`}
        finding={
          v.history.length > 1
            ? `Within the plan in ${kept} of the last ${v.history.length} ${per === 'Year' ? 'years' : 'months'}, this one included.`
            : undefined
        }
        by={per === 'Year' ? 'Year' : 'Month'}
        labels={v.history.map((h) => monthOf(h.id))}
        series={[{ id: 'spent', label: 'Spent', values: v.history.map((h) => h.spent), slot: 2 }]}
        target={{ value: v.history.map((h) => h.allowed), label: 'Plan' }}
        format={(n) => cash(n, currency)}
        axis={(n) => short(n, currency)}
      />
      <p className="quiet">
        Earlier periods are measured against today’s plan of {cash(limit, currency)}.
      </p>
      <RecordFoot
        model={model}
        item={item}
        plugin="money"
        sharing={false}
        edit={() => edit(true)}
        close={close}
      />
    </Sheet>
  );
}
export function Budgets({ model, open }: { model: Money; open: (id: string) => void }) {
  const [adding, add] = useState(false);
  return (
    <>
      {model.budgets.length ? (
        <div className="envelopes">
          {model.budgets.map((b) => (
            <Envelope key={b.id} model={model} item={b} open={open} />
          ))}
        </div>
      ) : (
        <Empty motif="acorn">
          A budget is a plan, not a verdict. Start with the one that matters most.
        </Empty>
      )}
      {model.canAdd && (
        <div>
          <Action tone="primary" onClick={() => add(true)}>
            New budget
          </Action>
        </div>
      )}
      {adding && (
        <Sheet stowable title="New budget" close={() => add(false)}>
          <BudgetForm model={model} done={() => add(false)} />
        </Sheet>
      )}
    </>
  );
}

// ---- Bills and income that repeats ----

type Due = Item<Bill | Payday>;
const isIncome = ({ payload }: Due) => payload.kind === 'payday';
export function dueLabel(due: Day, today: Day, income = false) {
  const days = diff(today, due);
  const word = income ? 'expected' : 'due';
  if (days === 0) return `${word} today`;
  if (days === 1) return `${word} tomorrow`;
  return days > 0 ? `${word} ${format(due)}` : `was ${word} ${format(due)}`;
}
const price = ({ payload }: Due) =>
  `${payload.about ? 'about ' : ''}${cash(payload.amount, payload.currency)}`;

export function PaySheet({ model, item, close }: { model: Money; item: Due; close: () => void }) {
  const { payload } = item;
  const income = isIncome(item);
  return (
    <ComposeSheet
      title={income ? `${payload.title} arrived` : `Pay ${payload.title}`}
      model={model}
      start={{ ...payload, income, about: payload.about }}
      post={(entry) => {
        const id = model.settle(item, entry);
        if (id) model.tell(id, { ...entry, bill: item.id });
        return id;
      }}
      done={close}
    />
  );
}
function BillForm({
  model,
  item,
  start,
  income = false,
  done,
}: {
  model: Money;
  item?: Due;
  start?: Partial<Bill>;
  income?: boolean;
  done: () => void;
}) {
  const old = item?.payload ?? start;
  const contract = item?.payload.kind === 'bill' ? item.payload.notice : undefined;
  const [title, name] = useState(old?.title ?? '');
  const [wallet, from] = useState(old?.wallet || (model.open[0]?.id ?? ''));
  const [currency, code] = useState(
    old?.currency ?? model.open.find((w) => w.id === wallet)?.payload.currency ?? model.home,
  );
  const [text, set] = useState(old?.amount ? plainAmount(old.amount, currency) : '');
  const [about, vary] = useState(!!old?.about);
  const [category, file] = useState(old?.category ?? (income ? 'Salary' : 'Subscriptions'));
  const [every, repeat] = useState<Rhythm>(old?.every ?? 'Monthly');
  const [due, date] = useState<string>(old?.due ?? model.today);
  const [notice, warn] = useState(contract ? String(contract) : '');
  const amount = readAmount(text, currency);
  const days = Number(notice || 0);
  const offered = income ? incomeCategories : model.book.list.map((c) => c.name);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!amount || !isValidLocalDate(due)) return;
        const shared = {
          title: title.trim(),
          category,
          currency,
          amount: amount.minorUnits,
          wallet,
          every,
          due,
          // Moving one date keeps the rhythm of a bill that falls on the 31st.
          anchor: item && item.payload.due === due ? item.payload.anchor : Number(due.slice(8)),
          active: item?.payload.active ?? true,
          ...(about ? { about: true as const } : {}),
          ...(item?.payload.paid ? { paid: item.payload.paid } : {}),
        };
        const payload: Record_ = income
          ? { kind: 'payday', ...shared }
          : {
              kind: 'bill',
              ...shared,
              ...(days > 0 ? { notice: days } : {}),
              ...(item?.payload.kind === 'bill' && item.payload.pausedUntil
                ? { pausedUntil: item.payload.pausedUntil }
                : {}),
            };
        const kept = item
          ? model.edit(item, { ...item, payload } as Item<Record_>)
          : model.add(payload);
        if (kept) done();
      }}
    >
      <label className="field">
        {income ? 'What comes in' : 'Bill name'}
        <input
          required
          maxLength={80}
          placeholder={income ? 'Salary' : 'Rent'}
          value={title}
          onChange={(e) => name(e.target.value)}
        />
      </label>
      <div className="amount-line">
        <label className="field">
          Amount
          <input inputMode="decimal" value={text} onChange={(e) => set(e.target.value)} />
        </label>
        <CurrencySelect value={currency} set={code} />
      </div>
      <label className="line">
        <input type="checkbox" checked={about} onChange={(e) => vary(e.target.checked)} />
        <span className="grow">The amount changes, this is about what it is</span>
      </label>
      <div className="split">
        <label className="field">
          {income ? 'Arrives in' : 'Paid from'}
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
          <select value={every} onChange={(e) => repeat(e.target.value as Rhythm)}>
            {Object.keys(rhythms).map((v) => (
              <option key={v}>{v}</option>
            ))}
          </select>
        </label>
        <label className="field">
          {income ? 'Next expected' : 'Next due'}
          <input type="date" value={due} onChange={(e) => date(e.target.value)} />
        </label>
        <label className="field">
          Category
          <select value={category} onChange={(e) => file(e.target.value)}>
            {[...new Set([...offered, category])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {!income && (
          <label className="field">
            Days of notice to cancel
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={366}
              placeholder="None"
              value={notice}
              onChange={(e) => warn(e.target.value)}
            />
          </label>
        )}
      </div>
      <div className="form-end">
        <button
          type="submit"
          className="action primary"
          disabled={
            !title.trim() ||
            !amount ||
            amount.minorUnits <= 0 ||
            !wallet ||
            !isValidLocalDate(due) ||
            !Number.isInteger(days) ||
            days < 0 ||
            days > 366
          }
        >
          {item ? 'Save changes' : income ? 'Save income' : 'Save bill'}
        </button>
      </div>
    </form>
  );
}
function Pause({ model, item, done }: { model: Money; item: Item<Bill>; done: () => void }) {
  const [until, date] = useState<string>(addDays(model.today, 30));
  const day = isValidLocalDate(until) ? resumed(item.payload, until) : null;
  return (
    <form
      className="stack tight"
      onSubmit={(e) => {
        e.preventDefault();
        if (!day || !isValidLocalDate(until)) return;
        const payload = { ...item.payload, due: day, pausedUntil: until };
        if (model.save(revise(item, { payload }))) done();
      }}
    >
      <label className="field">
        Paused until
        <input type="date" min={model.today} value={until} onChange={(e) => date(e.target.value)} />
      </label>
      {day && <p className="quiet">Next due {format(day)}.</p>}
      <button type="submit" className="action" disabled={!day}>
        Pause
      </button>
    </form>
  );
}
export function BillSheet({ model, item, close }: { model: Money; item: Due; close: () => void }) {
  const [doing, act] = useState<'edit' | 'pay' | 'pause'>();
  const { payload } = item;
  const income = isIncome(item);
  const editable = model.canEdit(item);
  const stop = () => act(undefined);
  const paid = useMemo(() => prices(model.live, item.id), [model.live, item.id]);
  const [first, last] = [paid[0], paid.at(-1)];
  if (doing === 'edit')
    return (
      <Sheet stowable title={`Edit ${payload.title}`} close={stop}>
        <BillForm model={model} item={item} income={income} done={stop} />
      </Sheet>
    );
  if (doing === 'pay') return <PaySheet model={model} item={item} close={stop} />;
  const yearly = payload.amount * rhythms[payload.every].yearly;
  const leave = payload.kind === 'bill' ? cancelBy(payload) : null;
  const paused =
    payload.kind === 'bill' && payload.pausedUntil && payload.pausedUntil > model.today
      ? payload.pausedUntil
      : undefined;
  return (
    <Sheet title={payload.title} close={close}>
      <strong className="hero">{price(item)}</strong>
      <dl className="facts">
        <dt>Repeats</dt>
        <dd>{payload.every.toLowerCase()}</dd>
        <dt>{income ? 'Expected' : 'Due'}</dt>
        <dd>{payload.active ? format(payload.due) : 'Stopped'}</dd>
        <dt>In a year</dt>
        <dd>
          {payload.about ? 'about ' : ''}
          {cash(yearly, payload.currency)}
        </dd>
        {leave && (
          <>
            <dt>Cancel by</dt>
            <dd>{leave >= model.today ? format(leave) : `Too late for ${format(payload.due)}`}</dd>
          </>
        )}
        {payload.paid && (
          <>
            <dt>{income ? 'Arrived for' : 'Paid for'}</dt>
            <dd>{format(payload.paid)}</dd>
          </>
        )}
      </dl>
      {paused && <p>Paused until {format(paused)}. Nothing is due before that.</p>}
      {paid.length > 1 && first && last && (
        <section className="stack tight" aria-label="Price over time">
          <h3 className="eyebrow">Price over time</h3>
          {first.currency === last.currency && last.amount !== first.amount && (
            <p>
              {cash(Math.abs(last.amount - first.amount), last.currency)}{' '}
              {last.amount > first.amount ? 'more' : 'less'} than on {format(first.day)}.
            </p>
          )}
          <ul className="stack tight">
            {paid.toReversed().map((p) => (
              <li className="line" key={p.day}>
                <span className="grow">since {format(p.day)}</span>
                <strong>{cash(p.amount, p.currency)}</strong>
              </li>
            ))}
          </ul>
        </section>
      )}
      {editable && (
        <div className="line">
          {payload.active && model.canAdd && model.open.length > 0 && (
            <Action tone="primary" onClick={() => act('pay')}>
              {income ? 'It arrived' : 'Pay'}
            </Action>
          )}
          {payload.active && (
            <Action
              onClick={() => void model.update(item, { due: nextDue(payload) }, 'Skipped once')}
            >
              Skip once
            </Action>
          )}
          {payload.kind === 'bill' &&
            payload.active &&
            (paused ? (
              <Action
                onClick={() => {
                  const { pausedUntil: _, ...rest } = payload;
                  void model.save(revise(item, { payload: rest as Bill }));
                }}
              >
                End the pause
              </Action>
            ) : (
              <Action onClick={() => act(doing === 'pause' ? undefined : 'pause')}>Pause</Action>
            ))}
          <Action onClick={() => void model.update(item, { active: !payload.active })}>
            {payload.active ? 'Stop' : 'Start again'}
          </Action>
        </div>
      )}
      {doing === 'pause' && payload.kind === 'bill' && (
        <Pause model={model} item={item as Item<Bill>} done={stop} />
      )}
      <RecordFoot
        model={model}
        item={item}
        plugin="money"
        sharing={false}
        edit={() => act('edit')}
        close={close}
      />
    </Sheet>
  );
}
export function DueRow({
  model,
  item,
  open,
  children,
}: {
  model: Money;
  item: Due;
  open: (id: string) => void;
  children?: ReactNode;
}) {
  const [paying, pay] = useState(false);
  const { payload } = item;
  const income = isIncome(item);
  const soon = payload.due <= addDays(model.today, 3);
  const leave = payload.kind === 'bill' ? cancelBy(payload) : null;
  const closing = leave && leave >= model.today && leave <= addDays(model.today, 14);
  return (
    <li className="entry">
      {payload.active && (
        <span className="due-leaf" data-soon={soon} aria-hidden="true">
          <strong>{Number(payload.due.slice(8))}</strong>
          {format(payload.due, undefined, { month: 'short' })}
        </span>
      )}
      <button type="button" className="entry-name" onClick={() => open(item.id)}>
        <strong>{payload.title}</strong>
        <small>
          {payload.active
            ? `${price(item)} ${payload.every.toLowerCase()} · ${dueLabel(payload.due, model.today, income)}`
            : `${price(item)} · stopped`}
          {closing && ` · cancel by ${format(leave)}`}
        </small>
      </button>
      {children}
      {payload.active && model.canAdd && model.canEdit(item) && model.open.length > 0 && (
        <Action
          tone={soon ? 'primary' : ''}
          aria-label={income ? `${payload.title} arrived` : `Pay ${payload.title}`}
          onClick={() => pay(true)}
        >
          {income ? 'Arrived' : 'Pay'}
        </Action>
      )}
      {paying && <PaySheet model={model} item={item} close={() => pay(false)} />}
    </li>
  );
}
export function Bills({ model, open }: { model: Money; open: (id: string) => void }) {
  const [adding, add] = useState<{ income: boolean; start?: Partial<Bill> }>();
  const { bills, paydays, home, table, live, today, book } = model;
  const all = useMemo(
    () => ({
      expense: likelyBills(
        live,
        [...bills].map((b) => b.payload),
      ),
      income: likelyBills(
        live,
        [...paydays].map((b) => b.payload),
        'income',
      ),
    }),
    [live, bills, paydays],
  );
  const annual = annualBillCost(
    bills.map((b) => b.payload),
    home,
    table,
  );
  const subscriptions = annualBillCost(
    bills.map((b) => b.payload).filter((b) => book.of(b.category).id === 'subscriptions'),
    home,
    table,
  );
  const suggest = (income: boolean) =>
    (income ? all.income : all.expense).map((e) => (
      <div className="line scope" key={e.id}>
        <span className="grow">
          {e.title} looks like a monthly {income ? 'income' : 'bill'} of about{' '}
          {cash(Math.abs(e.amount), e.currency)}.
        </span>
        <Action
          onClick={() => {
            let due = e.day;
            const anchor = Number(e.day.slice(8));
            while (due <= today) due = nextDue({ due, anchor, every: 'Monthly' });
            add({
              income,
              start: {
                title: e.title,
                category: e.category,
                currency: e.currency,
                amount: Math.abs(e.amount),
                wallet: e.wallet,
                due,
              },
            });
          }}
        >
          Track it
        </Action>
      </div>
    ));
  return (
    <>
      {annual > 0 && (
        <div className="stats">
          <Stat
            label="Bills in a year"
            value={cash(annual, home)}
            note={`about ${cash(Math.round(annual / 12), home)} a month`}
          />
          {subscriptions > 0 && (
            <Stat label="Subscriptions cost" value={cash(subscriptions, home)} note="a year" />
          )}
        </div>
      )}
      <section className="panel">
        <h2>Bills</h2>
        {bills.length ? (
          <ul className="entries">
            {bills.map((b) => (
              <DueRow key={b.id} model={model} item={b} open={open} />
            ))}
          </ul>
        ) : (
          <p className="quiet">Add rent, utilities or a subscription, and pay each with a tap.</p>
        )}
        {model.canAdd && suggest(false)}
        {model.canAdd && model.open.length > 0 && (
          <div>
            <Action tone="primary" onClick={() => add({ income: false })}>
              New bill
            </Action>
          </div>
        )}
      </section>
      <section className="panel">
        <h2>Income that repeats</h2>
        {paydays.length ? (
          <ul className="entries">
            {paydays.map((b) => (
              <DueRow key={b.id} model={model} item={b} open={open} />
            ))}
          </ul>
        ) : (
          <p className="quiet">
            With the day your money arrives, Money can say what is left until then.
          </p>
        )}
        {model.canAdd && suggest(true)}
        {model.canAdd && model.open.length > 0 && (
          <div>
            <Action onClick={() => add({ income: true })}>New income</Action>
          </div>
        )}
      </section>
      {adding && (
        <Sheet
          stowable
          title={adding.income ? 'New income' : 'New bill'}
          close={() => add(undefined)}
        >
          <BillForm
            model={model}
            income={adding.income}
            start={adding.start}
            done={() => add(undefined)}
          />
        </Sheet>
      )}
    </>
  );
}
