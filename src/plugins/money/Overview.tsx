import type { Item } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import {
  addDaysLocalDate as addDays,
  daysInMonth,
  formatLocalDate as format,
  shiftMonth,
} from '@shared/dates/localDate';
import { type ReactNode, useMemo, useState } from 'react';
import { Bars, Columns, Trend } from '../../design-system/Charts';
import { Stat } from '../../design-system/Figures';
import { Gauge } from '../../design-system/Gauge';
import { Ledger } from '../../design-system/Ledger';
import { Action } from '../../design-system/Primitives';
import { Runway } from '../../design-system/Runway';
import { Sheet, Tabs } from '../../design-system/Surface';
import { Entries, EntryMark } from './Entries';
import { byCategory, byTag, flow, type Posted } from './engine';
import { cash, covered, percent, short } from './figures';
import { BudgetRow, DueRow } from './Plans';
import {
  cover,
  type Desk,
  type RunwayView,
  runway,
  statement,
  untilPayday,
  usualByCategory,
  usualPace,
} from './plan';
import type { Money } from './useMoney';
import { useWorth, worthNow } from './useWorth';
import { leftSource, leftWords, monthName, monthsOf, paceWords, runwayWords } from './words';

/** One line of figures that others are made of, and the entries behind it. */
type Behind = { title: string; rows: Posted[] };
type Show = (behind: Behind) => void;

function useDesk({ desk }: Money): Desk {
  const { home, table, today, book } = desk;
  return useMemo(() => ({ home, table, today, book }), [home, table, today, book]);
}
export function useLeft(model: Money) {
  const { bills, paydays, home, today } = model;
  const { liquid, keep, unknown } = worthNow(model);
  const left = untilPayday(liquid, keep, [...bills, ...paydays], model.desk);
  return { left, liquid, unknown, words: leftWords(left, home, today) };
}
export const hasLiquid = (model: Money) =>
  model.open.some((w) => w.payload.type === 'Bank' || w.payload.type === 'Cash');

function Lead({ model }: { model: Money }) {
  const { home, live, month, table } = model;
  const { left, unknown } = useLeft(model);
  const worth = worthNow(model);
  const { spent, earned } = useMemo(
    () =>
      flow(
        live.filter((e) => e.day.startsWith(month)),
        home,
        table,
      ),
    [live, month, home, table],
  );
  const payday = model.feature('runway') && hasLiquid(model);
  const waiting = [...new Set([...unknown, ...worth.missing])];
  return (
    <section className="balance stack">
      {payday ? (
        <>
          <span className="quiet">
            {left.payday ? `Left until ${left.payday}` : 'Left until the end of the month'}
          </span>
          <strong className="hero">{cash(left.left, home)}</strong>
          <p>{leftWords(left, home, model.today)}</p>
          <p className="quiet">{leftSource(left, home)}</p>
        </>
      ) : model.wallets.length ? (
        <>
          <span className="quiet">Net worth, at today’s rates</span>
          <strong className="hero">{cash(worth.net, home)}</strong>
        </>
      ) : (
        <>
          <span className="quiet">Spent together in {monthName(month)}</span>
          <strong className="hero">{cash(spent, home)}</strong>
        </>
      )}
      {waiting.length > 0 && (
        <p className="quiet">
          {waiting.join(', ')} {waiting.length === 1 ? 'is' : 'are'} left out until an exchange rate
          is known.
        </p>
      )}
      <div className="stats">
        {payday && (
          <Stat
            label="Net worth"
            value={cash(worth.net, home)}
            note={
              worth.debts > 0
                ? `${cash(worth.assets, home)} minus ${cash(worth.debts, home)} owed`
                : undefined
            }
          />
        )}
        <Stat label={`Spent in ${monthName(month)}`} value={cash(spent, home)} />
        <Stat label="Came in" value={cash(earned, home)} />
      </div>
    </section>
  );
}

function Statement({
  model,
  at,
  pick,
  show,
}: {
  model: Money;
  at: string;
  pick: (month: string) => void;
  show: Show;
}) {
  const { live, home, month, full } = model;
  const desk = useDesk(model);
  const s = useMemo(() => statement(live, at, desk), [live, at, desk]);
  const first = live.at(-1)?.day.slice(0, 7) ?? month;
  const months: string[] = [];
  for (let m = month; m >= first && months.length < 60; m = shiftMonth(m, -1)) months.push(m);
  if (!months.includes(at)) months.push(at);
  const name = monthName(at);
  const spent = (label: string, group: keyof typeof s.spent) => ({
    id: group,
    label,
    value: -s.spent[group],
    share: s.spent[group],
    rows: s.rows[group],
  });
  const lines: {
    id: string;
    label: string;
    value: number;
    share?: number;
    rows?: Posted[];
    total?: boolean;
  }[] = [
    { id: 'opening', label: 'Opening balance', value: s.opening, total: true },
    { id: 'income', label: 'Money in', value: s.income, share: s.income, rows: s.rows.income },
    spent('Fixed costs', 'Fixed'),
    spent('Everyday', 'Everyday'),
    spent('Occasional', 'Occasional'),
    {
      id: 'saved',
      label: s.saved < 0 ? 'More out than in' : 'Saved',
      value: s.saved,
      share: Math.abs(s.saved),
      total: true,
    },
    ...(s.rows.counted.length
      ? [
          {
            id: 'counted',
            label: 'New balances and checks',
            value: s.counted,
            rows: s.rows.counted,
          },
        ]
      : []),
    ...(s.outside
      ? [{ id: 'outside', label: 'Paid by people themselves', value: -s.outside }]
      : []),
    { id: 'closing', label: 'Closing balance', value: s.closing, total: true },
  ];
  // Wallets in other currencies move with their rate, which is neither earned nor spent.
  const worth = worthNow(model);
  const moved =
    full && at === month && !s.missing && !worth.missing.length && worth.net !== s.closing;
  const most = Math.max(1, s.income, ...Object.values(s.spent), Math.abs(s.saved));
  return (
    <section className="panel month-statement">
      <div className="line">
        <Tip about="money.month" name="the month" grow>
          <h2>The month</h2>
        </Tip>
        <label className="line">
          <span className="sr-only">Statement month</span>
          <select className="input" value={at} onChange={(e) => pick(e.target.value)}>
            {months.map((m) => (
              <option key={m} value={m}>
                {monthName(m, { month: 'long', year: 'numeric' })}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Ledger
        caption={`Statement for ${monthName(at, { month: 'long', year: 'numeric' })}`}
        rows={lines}
        rowKey={(l) => l.id}
        columns={[
          {
            label: 'Line',
            role: 'lead',
            cell: (l) =>
              l.rows?.length ? (
                <button
                  type="button"
                  className={l.id in s.spent ? 'of-month' : ''}
                  onClick={() => show({ title: `${l.label}, ${name}`, rows: l.rows ?? [] })}
                >
                  {l.label}
                </button>
              ) : (
                <span className={l.total ? 'sum' : l.id in s.spent ? 'of-month' : ''}>
                  {l.label}
                </span>
              ),
          },
          {
            label: 'Share of money in',
            cell: (l) =>
              !l.share || covered() ? null : (
                <span className="share">
                  <i
                    data-kind={l.id === 'income' || l.id === 'saved' ? 'in' : 'out'}
                    style={{ width: `${Math.max(0, (l.share * 100) / most)}%` }}
                  />
                  <span className="quiet">
                    {s.income > 0 && l.id !== 'income' ? percent(l.share, s.income) : ''}
                  </span>
                </span>
              ),
          },
          {
            label: 'Amount',
            role: 'figure',
            cell: (l) => <strong className={l.total ? 'sum' : ''}>{cash(l.value, home)}</strong>,
          },
        ]}
      />
      {(s.missing > 0 || s.estimated || !full || moved) && (
        <p className="quiet">
          {[
            moved &&
              `Every entry counts at the rate of its day. At today’s rates everything together is ${cash(worth.net, home)}.`,
            !full && 'Older entries are still on their way, so the opening balance may change.',
            s.missing > 0 &&
              `${s.missing} ${s.missing === 1 ? 'entry is' : 'entries are'} left out, because no exchange rate is known for ${s.missing === 1 ? 'it' : 'them'}.`,
            s.estimated &&
              'Some entries were recorded in another home currency and are shown at today’s rate.',
          ]
            .filter(Boolean)
            .join(' ')}
        </p>
      )}
    </section>
  );
}
function Pace({ model, at }: { model: Money; at: string }) {
  const { live, home, today } = model;
  const desk = useDesk(model);
  const pace = useMemo(() => usualPace(live, at, desk), [live, at, desk]);
  const before = shiftMonth(at, -1);
  return (
    <section className="panel">
      <h2>Pace</h2>
      <Trend
        label="Running total of spending"
        finding={paceWords(pace, at, today, home)}
        by="Day of the month"
        labels={pace.now.map((_, i) => String(i + 1))}
        series={[
          { id: 'now', label: monthName(at), values: pace.now, slot: 'water' },
          ...(pace.last && !pace.band
            ? [
                {
                  id: 'before',
                  label: monthName(before),
                  values: pace.last.slice(0, daysInMonth(at)),
                  slot: 3 as const,
                  woven: true,
                },
              ]
            : []),
        ]}
        band={pace.band ?? undefined}
        bandLabel={`Usual, last ${pace.months} months`}
        format={(v) => cash(v, home)}
        axis={(v) => short(v, home)}
      />
    </section>
  );
}
function Where({ model, at, show }: { model: Money; at: string; show: Show }) {
  const { live, home, table, book } = model;
  const desk = useDesk(model);
  const { rows, total } = useMemo(() => {
    const inMonth = live.filter((e) => e.kind === 'expense' && e.day.startsWith(at));
    const totals = byCategory(inMonth, home, table, (name) => book.of(name).name);
    const usual = usualByCategory(live, at, desk);
    const of = (name: string) => inMonth.filter((e) => book.of(e.category).name === name);
    const top = totals.slice(0, 8);
    const rest = totals.slice(8);
    const value = rest.reduce((sum, [, v]) => sum + v, 0);
    const names = new Set(rest.map(([name]) => name));
    return {
      total: totals.reduce((sum, [, v]) => sum + v, 0),
      rows: [
        ...top.map(([name, v]) => ({ name, value: v, usual: usual.get(name), rows: of(name) })),
        ...(rest.length
          ? [
              {
                name: `${rest.length} more`,
                value,
                usual: undefined,
                rows: inMonth.filter((e) => names.has(book.of(e.category).name)),
              },
            ]
          : []),
      ],
    };
  }, [live, at, home, table, book, desk]);
  return (
    <section className="panel">
      <h2>Where it went</h2>
      {rows.length ? (
        <Bars
          rows={rows.map((r) => ({
            id: r.name,
            label: r.name,
            value: r.value,
            note: percent(r.value, total),
            ...(r.usual ? { mark: { value: r.usual, label: 'A usual month' } } : {}),
            open: () => show({ title: `${r.name}, ${monthName(at)}`, rows: r.rows }),
          }))}
          format={(v) => cash(v, home)}
        />
      ) : (
        <p className="quiet">Nothing spent in {monthName(at)}.</p>
      )}
    </section>
  );
}

/** Days on which something changes, and one a week in between for the slow part. */
export function runwayPoints({ points, steps, lowest }: RunwayView) {
  const named = new Map<string, string[]>();
  for (const s of steps) named.set(s.day, [...(named.get(s.day) ?? []), s.title]);
  return points
    .filter(
      (p, i) => i % 7 === 0 || i === points.length - 1 || named.has(p.day) || p.day === lowest.day,
    )
    .map((p) => ({
      day: p.day,
      value: p.mid,
      ...(p.low < p.high ? { low: p.low, high: p.high } : {}),
      ...(named.has(p.day) ? { label: named.get(p.day)?.join(', ') } : {}),
    }));
}
export function Ahead({ model, height }: { model: Money; height?: number }) {
  const { live, bills, paydays, home, today, full } = model;
  const desk = useDesk(model);
  const { liquid, keep } = worthNow(model);
  const view = useMemo(
    () => runway(liquid, [...bills, ...paydays], live, desk),
    [liquid, bills, paydays, live, desk],
  );
  return (
    <>
      <Runway
        label="Bank and cash over the next 90 days"
        finding={runwayWords(view, home, today)}
        points={runwayPoints(view)}
        today={today}
        format={(v) => cash(v, home)}
        axis={(v) => short(v, home)}
        floor={keep > 0 ? { value: keep, label: `Keep ${cash(keep, home)}` } : undefined}
        {...(height ? { height } : {})}
      />
      <p className="quiet">
        {[
          !view.weekly &&
            (full
              ? 'What everyday life costs joins in after six weeks of entries.'
              : 'What everyday life costs joins in once the whole ledger is on this device.'),
          view.missing.length > 0 && `No exchange rate is known for ${view.missing.join(', ')}.`,
          view.waiting.length > 0 &&
            `${view.waiting.map((w) => w.title).join(', ')} should be here already and counts once it is.`,
        ]
          .filter(Boolean)
          .join(' ')}
      </p>
    </>
  );
}
const reach = [0, 10, 20, 30, 60, 90, 120];
function Cover({ model }: { model: Money }) {
  const { live, home, configs, updateModuleSettings, mine } = model;
  const desk = useDesk(model);
  const { liquid } = worthNow(model);
  const result = useMemo(() => cover(liquid, live, desk), [liquid, live, desk]);
  const settings = configs.find((c) => c.pluginId === 'money')?.settings ?? {};
  const kept = (settings as { cover?: unknown }).cover;
  const mark = typeof kept === 'number' && reach.includes(kept) ? kept : 0;
  return (
    <div className="stack cover-gauge">
      <Gauge
        label="How long bank and cash would last"
        finding={
          result
            ? `${monthsOf(result.tenths)} at a typical month of ${cash(result.typical, home)}.`
            : undefined
        }
        need={
          result
            ? undefined
            : 'This shows after three whole months of entries, when a typical month is known.'
        }
        value={result ? Math.min(120, result.tenths) : null}
        format={(v) => (v >= 120 ? '12 months or more' : monthsOf(v))}
        min={0}
        max={120}
        target={mark ? { value: mark, label: 'Your mark' } : undefined}
      />
      {mine && updateModuleSettings && (
        <label className="field">
          Your own mark
          <select
            value={mark}
            onChange={(e) =>
              void updateModuleSettings('money', { ...settings, cover: Number(e.target.value) })
            }
          >
            {reach.map((v) => (
              <option key={v} value={v}>
                {v ? monthsOf(v) : 'None'}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}
function Worth({
  model,
  worth: { ends, now },
}: {
  model: Money;
  worth: ReturnType<typeof useWorth>;
}) {
  const { home, month, full } = model;
  const [span, set] = useState<'A year' | 'All'>('A year');
  const all = [...ends, { month, ...now }];
  const shown = span === 'A year' ? all.slice(-13) : all;
  const debts = shown.some((m) => m.debts > 0);
  const before = all.at(-2);
  const change = before && !before.missing.length ? now.net - before.net : null;
  const labels = shown.map((m, i) =>
    i === shown.length - 1 ? 'Now' : monthName(m.month, { month: 'short', year: '2-digit' }),
  );
  return (
    <div className="stack">
      {all.length > 13 && <Tabs values={['A year', 'All'] as const} value={span} set={set} />}
      <Trend
        label="Net worth at each month end"
        need={
          !full
            ? 'Adding up the full history…'
            : ends.length
              ? undefined
              : 'This draws a line once your first month has ended.'
        }
        finding={[
          `${cash(now.net, home)} now`,
          change === null || !before
            ? ''
            : change === 0
              ? `the same as at the end of ${monthName(before.month)}`
              : `${cash(Math.abs(change), home)} ${change > 0 ? 'more' : 'less'} than at the end of ${monthName(before.month)}`,
        ]
          .filter(Boolean)
          .join(', ')
          .concat('.')}
        by="Month end"
        labels={labels}
        series={[
          { id: 'net', label: 'Net worth', values: shown.map((m) => m.net), slot: 'water' },
          ...(debts
            ? [
                {
                  id: 'assets',
                  label: 'What you have',
                  values: shown.map((m) => m.assets),
                  slot: 1 as const,
                },
                {
                  id: 'debts',
                  label: 'What you owe',
                  values: shown.map((m) => (m.debts ? -m.debts : 0)),
                  slot: 2 as const,
                  woven: true,
                },
              ]
            : []),
        ]}
        notes={shown.flatMap((m, index) =>
          m.missing.length
            ? [
                {
                  index,
                  kind: 'open' as const,
                  label: `Without ${m.missing.join(', ')}: no rate is known for that month`,
                },
              ]
            : [],
        )}
        format={(v) => cash(v, home)}
        axis={(v) => short(v, home)}
        height={220}
      />
    </div>
  );
}
function Trips({ model, find }: { model: Money; find: (text: string) => void }) {
  const { live, home, table, budgets } = model;
  const rows = useMemo(() => byTag(live, home, table), [live, home, table]);
  if (!rows.length) return null;
  const planned = new Map(
    budgets
      .map((b) => b.payload)
      .filter((b) => b.tag && b.currency === home)
      .map((b) => [b.tag?.toLowerCase(), b.limit]),
  );
  return (
    <section className="panel">
      <Tip about="money.trips" name="trips and projects">
        <h2>Trips and projects</h2>
      </Tip>
      <p className="quiet">What carries the same tag, over all years.</p>
      <Bars
        rows={rows.slice(0, 8).map(([tag, info]) => {
          const plan = planned.get(tag);
          return {
            id: tag,
            label: `#${tag}`,
            value: Math.max(0, info.spent),
            note: `${info.count} ${info.count === 1 ? 'entry' : 'entries'}`,
            ...(plan ? { mark: { value: plan, label: 'Plan' } } : {}),
            open: () => find(`#${tag}`),
          };
        })}
        format={(v) => cash(v, home)}
      />
    </section>
  );
}
function InOut({ model }: { model: Money }) {
  const { live, home, table, month } = model;
  const [span, set] = useState<'6 months' | '12 months'>('6 months');
  const count = span === '6 months' ? 6 : 12;
  const months = Array.from({ length: count }, (_, i) => shiftMonth(month, i + 1 - count));
  const flows = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => shiftMonth(month, i + 1 - count)).map((m) =>
        flow(
          live.filter((e) => e.day.startsWith(m)),
          home,
          table,
        ),
      ),
    [live, home, table, month, count],
  );
  const ended = flows.slice(0, -1);
  const kept = ended.filter((f) => f.earned > f.spent).length;
  return (
    <div className="stack">
      <Tabs values={['6 months', '12 months'] as const} value={span} set={set} />
      <Columns
        label="Money in and out by month"
        finding={`More came in than went out in ${kept} of the last ${ended.length} whole months.`}
        by="Month"
        labels={months.map((m) => monthName(m, { month: 'short' }))}
        series={[
          { id: 'in', label: 'Came in', values: flows.map((f) => f.earned), slot: 1 },
          { id: 'out', label: 'Spent', values: flows.map((f) => f.spent), slot: 2, woven: true },
        ]}
        format={(v) => cash(v, home)}
        axis={(v) => short(v, home)}
        height={220}
      />
    </div>
  );
}
const lenses = ['The next 90 days', 'Net worth', 'In and out', 'Months of cover'] as const;
type Lens = (typeof lenses)[number];
/** Four questions that reach past this month. One is answered at a time, over the whole width. */
function Longer({ model }: { model: Money }) {
  // Month ends are noted whenever Money is open, also while another question is in front.
  const worth = useWorth(model);
  const [wish, look] = useState<Lens>(lenses[0]);
  const liquid = hasLiquid(model);
  const offered = lenses.filter(
    (l) =>
      (l !== 'The next 90 days' || (model.feature('runway') && liquid)) &&
      (l !== 'Months of cover' || (model.feature('cover') && liquid)),
  );
  const lens = offered.includes(wish) ? wish : (offered[0] ?? 'Net worth');
  return (
    <section className="panel" aria-label="The longer view">
      <div className="longer-head">
        <Tip about="money.ahead" name="the longer view">
          <h2>The longer view</h2>
        </Tip>
        <Tabs values={offered} value={lens} set={look} />
      </div>
      {lens === 'The next 90 days' && <Ahead model={model} height={240} />}
      {lens === 'Net worth' && <Worth model={model} worth={worth} />}
      {lens === 'In and out' && <InOut model={model} />}
      {lens === 'Months of cover' && <Cover model={model} />}
    </section>
  );
}
export function Overview({
  model,
  open,
  openEntry,
  go,
  find,
  children,
}: {
  model: Money;
  open: (id: string) => void;
  openEntry: (e: Posted) => void;
  go: (tab: 'Activity' | 'Budgets' | 'Bills') => void;
  find: (text: string) => void;
  children?: ReactNode;
}) {
  const { month, today, live, bills, paydays, budgets } = model;
  const [at, pick] = useState(month);
  const [behind, show] = useState<Behind>();
  const next = model.feature('bills')
    ? [...bills, ...paydays]
        .filter((b) => b.payload.active && b.payload.due <= addDays(today, 14))
        .sort((a, b) => (a.payload.due < b.payload.due ? -1 : 1))
    : [];
  const plans = model.feature('budgets') ? budgets : [];
  return (
    <>
      <Lead model={model} />
      {children}
      <div className="money-desk">
        <aside className="money-side" aria-label="Lately and next">
          {next.length > 0 && (
            <section className="panel">
              <h2>Next</h2>
              <ul className="entries">
                {next.slice(0, 4).map((b) => (
                  <DueRow key={b.id} model={model} item={b} open={open} />
                ))}
              </ul>
              {next.length > 4 && (
                <Action tone="ghost" onClick={() => go('Bills')}>
                  {next.length - 4} more
                </Action>
              )}
            </section>
          )}
          <section className="panel">
            <h2>Lately</h2>
            {live.length ? (
              <>
                <ul className="entries">
                  {live.slice(0, 5).map((e) => (
                    <li className="entry" key={e.id}>
                      <EntryMark model={model} entry={e} />
                      <button type="button" className="entry-name" onClick={() => openEntry(e)}>
                        <strong>{e.title}</strong>
                        <small>{format(e.day)}</small>
                      </button>
                      <strong>
                        {e.amount > 0 && e.kind !== 'transfer' && e.kind !== 'opening' && '+'}
                        {cash(e.foreign?.amount ?? e.amount, e.foreign?.currency ?? e.currency)}
                      </strong>
                    </li>
                  ))}
                </ul>
                <Action tone="ghost" onClick={() => go('Activity')}>
                  All entries
                </Action>
              </>
            ) : (
              <p className="quiet">Your ledger starts with one entry.</p>
            )}
          </section>
          {plans.length > 0 && (
            <section className="panel budget-list">
              <Tip about="money.budgets" name="budgets">
                <h2>Budgets</h2>
              </Tip>
              {plans.slice(0, 5).map((b: Item<(typeof budgets)[number]['payload']>) => (
                <button type="button" className="plan-row" key={b.id} onClick={() => open(b.id)}>
                  <BudgetRow model={model} item={b} />
                </button>
              ))}
              {plans.length > 5 && (
                <Action tone="ghost" onClick={() => go('Budgets')}>
                  All {plans.length} budgets
                </Action>
              )}
            </section>
          )}
        </aside>
        <div className="money-main">
          <Statement model={model} at={at} pick={pick} show={show} />
          <div className="split month-close">
            <div className="stack">
              <Pace model={model} at={at} />
              {model.feature('envelopes') && <Trips model={model} find={find} />}
            </div>
            <Where model={model} at={at} show={show} />
          </div>
        </div>
      </div>
      <Longer model={model} />
      {behind && (
        <Sheet title={behind.title} close={() => show(undefined)}>
          <Entries
            model={model}
            rows={behind.rows}
            caption={behind.title}
            open={(e) => {
              show(undefined);
              openEntry(e);
            }}
          />
        </Sheet>
      )}
    </>
  );
}
