import type { Item } from '@core/data/items';
import { addDaysLocalDate as addDays } from '@shared/dates/localDate';
import type { WidgetSize } from '@shared/schemas/base';
import { useMemo } from 'react';
import { Trend } from '../../design-system/Charts';
import { Crest } from '../../design-system/Crest';
import { Skeleton } from '../../design-system/Primitives';
import { flow } from './engine';
import { cash, short } from './figures';
import { Ahead, hasLiquid, useLeft } from './Overview';
import { BudgetRow, DueRow } from './Plans';
import { usualPace } from './plan';
import { type Money, useMoney } from './useMoney';
import { monthName, paceWords } from './words';

type Sized = { size?: WidgetSize };
/** Every size begins with the name of what it shows and the way into the room. */
const Head = ({ model, title }: { model: Money; title: string }) => (
  <Crest kicker="Money" title={title} door="Open money" go={() => model.navigate('/p/money')} />
);
function Left({ model }: { model: Money }) {
  const { left, words, unknown } = useLeft(model);
  return (
    <>
      <span className="quiet">{left.payday ? `Until ${left.payday}` : 'Until the month ends'}</span>
      <strong className="amount">{cash(left.left, model.home)}</strong>
      <span className="quiet">
        {words}
        {unknown.length > 0 && `. Without ${unknown.join(', ')}, no rate is known yet`}
      </span>
    </>
  );
}
function Spent({ model, chart }: { model: Money; chart: boolean }) {
  const { live, month, today, home, desk, table } = model;
  const { book } = desk;
  const pace = useMemo(
    () => usualPace(live, month, { home, table, today, book }),
    [live, month, home, table, today, book],
  );
  const spent = pace.now[pace.until - 1] ?? 0;
  if (!chart)
    return (
      <>
        <span className="quiet">Spent in {monthName(month)}</span>
        <strong className="amount">{cash(spent, home)}</strong>
      </>
    );
  const amount = cash(spent, home);
  return (
    <>
      <p className="money-now">
        <strong className="amount">{amount}</strong>
        <span className="quiet">{paceWords(pace, month, today, home).slice(amount.length)}</span>
      </p>
      <Trend
        label="Running total of spending"
        by="Day of the month"
        labels={pace.now.map((_, i) => String(i + 1))}
        series={[{ id: 'now', label: monthName(month), values: pace.now, slot: 'water' }]}
        band={pace.band ?? undefined}
        bandLabel="Usual"
        format={(v) => cash(v, home)}
        axis={(v) => short(v, home)}
        height={110}
        table={false}
      />
    </>
  );
}
function Balances({ model }: { model: Money }) {
  const { live, month, home, table, open, balances } = model;
  const { spent, earned, missing } = flow(
    live.filter((e) => e.day.startsWith(month)),
    home,
    table,
  );
  return (
    <>
      <div className="line">
        <span className="grow">
          <span className="under quiet">Spent in {monthName(month)}</span>
          <strong className="amount">{cash(spent, home)}</strong>
        </span>
        <span>
          <span className="under quiet">Came in</span>
          <strong>{cash(earned, home)}</strong>
        </span>
      </div>
      {missing > 0 && <span className="quiet">{missing} without an exchange rate left out.</span>}
      {open.slice(0, 5).map((w) => (
        <span className="line quiet rule" key={w.id}>
          <span className="grow">{w.payload.title}</span>
          {cash(balances[w.id] ?? 0, w.payload.currency)}
        </span>
      ))}
    </>
  );
}
/** One widget in five sizes: what is left, what was spent, the wallets, and the weeks ahead. */
export function Cashflow({ size = '2x1' }: Sized) {
  const model = useMoney(['wallet', 'bill', 'payday']);
  const { ready, loaded, sure, wallets, entries, space } = model;
  if (!ready || !loaded) return <Skeleton shape="widget" label="Opening money…" />;
  const known = model.feature('runway') && hasLiquid(model) && sure;
  return (
    <div className="widget stack">
      <Head
        model={model}
        title={space.circle ? 'Shared this month' : size[0] === '4' && known ? 'Ahead' : 'Now'}
      />
      {!wallets.length && !entries.length ? (
        <p className="quiet">Add a wallet to see what comes in and goes out.</p>
      ) : size === '1x1' ? (
        known ? (
          <Left model={model} />
        ) : (
          <Spent model={model} chart={false} />
        )
      ) : size === '2x2' ? (
        <Balances model={model} />
      ) : size[0] === '4' && known ? (
        <Ahead model={model} height={size === '4x1' ? 150 : 220} />
      ) : (
        <Spent model={model} chart />
      )}
    </div>
  );
}
export function Plans({ size = '2x1' }: Sized) {
  const model = useMoney(['wallet', 'budget', 'plan', 'bill', 'payday']);
  const { ready, loaded, today, navigate } = model;
  if (!ready || !loaded) return <Skeleton shape="widget" label="Opening money…" />;
  const most = size === '1x1' ? 1 : size === '2x1' || size === '4x1' ? 2 : 4;
  const budgets = model.feature('budgets') ? model.budgets : [];
  const due = (model.feature('bills') ? [...model.bills, ...model.paydays] : [])
    .filter((b) => b.payload.active && b.payload.due <= addDays(today, 7))
    .sort((a, b) => (a.payload.due < b.payload.due ? -1 : 1));
  const open = (id: string) => navigate(`/p/money/item/${id}`);
  return (
    <div className="widget stack">
      <Head model={model} title={budgets.length || !due.length ? 'Budgets and bills' : 'Bills'} />
      {due.length > 0 && (
        <ul className="entries">
          {due.slice(0, most).map((b) => (
            <DueRow key={b.id} model={model} item={b} open={open} />
          ))}
        </ul>
      )}
      {(size === '1x1' && due.length ? [] : budgets.slice(0, most)).map((b) => (
        <Plan key={b.id} model={model} item={b} />
      ))}
      {!budgets.length && !due.length && (
        <p className="quiet">No budgets yet, and nothing due this week.</p>
      )}
    </div>
  );
}
/** A budget for a year or one that carries over needs months this device may not have here. */
function Plan({ model, item }: { model: Money; item: Item<Money['budgets'][number]['payload']> }) {
  const { per, carry, title } = item.payload;
  if (!model.full && (per === 'Year' || carry))
    return <p className="quiet">{title} is worked out once Money was open on this device.</p>;
  return <BudgetRow model={model} item={item} />;
}
