import { parseCsv } from '@shared/csv';
import { formatLocalDate as format, isValidLocalDate } from '@shared/dates/localDate';
import { createMoney } from '@shared/money/minorUnits';
import { type ReactNode, useMemo, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  allowance,
  type DateOrder,
  type Layout,
  type Line,
  layoutOf,
  limits,
  orders,
  readStatement,
} from './bank';
import type { Posted } from './engine';
import { cash } from './figures';
import { guess, momentOf } from './guess';
import { entryFrom } from './post';
import type { Money } from './useMoney';

const most = 2_000_000;
/** Banks still write files in the encoding of the nineties. Umlauts must survive that. */
async function textOf(file: File) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
const states: Record<Line['state'], string> = {
  new: '',
  known: 'Already here',
  undone: 'You took this back once',
  similar: 'Looks like',
  unread: '',
};
const example: Record<DateOrder, string> = {
  day: 'Day first, 31.12.2026',
  month: 'Month first, 12/31/2026',
  year: 'Year first, 2026-12-31',
};
const pause = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Which column holds what. Everything found by itself can be changed here. */
function Columns({
  rows,
  layout,
  set,
}: {
  rows: string[][];
  layout: Layout;
  set: (next: Layout) => void;
}) {
  const header = rows[layout.skip - 1];
  const first = rows[layout.skip] ?? [];
  const width = Math.max(...rows.slice(layout.skip, layout.skip + 20).map((r) => r.length));
  const options = Array.from({ length: width }, (_, i) => (
    <option key={i} value={i}>
      {header?.[i]?.trim() || `Column ${i + 1}`} · {(first[i] ?? '').slice(0, 24) || 'empty'}
    </option>
  ));
  const choose = (label: string, value: number | undefined, change: (at: number) => Layout) => (
    <label className="field">
      {label}
      <select value={value ?? -1} onChange={(e) => set(change(Number(e.target.value)))}>
        {value === undefined || label.startsWith('Money in') ? (
          <option value={-1}>The same column, with a sign</option>
        ) : null}
        {options}
      </select>
    </label>
  );
  const dates = rows.slice(layout.skip).map((r) => r[layout.date] ?? '');
  const possible = orders(dates.filter((d) => /\d/.test(d)));
  return (
    <>
      <div className="split">
        {choose('Date', layout.date, (date) => ({
          ...layout,
          date,
          order: orders(rows.slice(layout.skip).map((r) => r[date] ?? ''))[0] ?? layout.order,
        }))}
        {choose('What it was', layout.text, (text) => ({ ...layout, text }))}
        {choose(layout.credit === undefined ? 'Amount' : 'Money out', layout.amount, (amount) => ({
          ...layout,
          amount,
        }))}
        {choose('Money in', layout.credit, (at) => {
          const { credit: _, ...rest } = layout;
          return at < 0 ? rest : { ...rest, credit: at };
        })}
      </div>
      <div className="split">
        <label className="field">
          How dates are written
          <select
            value={layout.order}
            onChange={(e) => set({ ...layout, order: e.target.value as DateOrder })}
          >
            {(['day', 'month', 'year'] as const).map((o) => (
              <option key={o} value={o}>
                {example[o]}
              </option>
            ))}
          </select>
          {possible.length > 1 && (
            <span className="quiet">
              Both ways fit these dates. Please compare the first row with your statement.
            </span>
          )}
        </label>
        <label className="field">
          Decimal mark
          <select
            value={layout.mark}
            onChange={(e) => set({ ...layout, mark: e.target.value as Layout['mark'] })}
          >
            <option value=",">Comma, 12,50</option>
            <option value=".">Point, 12.50</option>
          </select>
        </label>
      </div>
      {layout.credit === undefined && (
        <label className="line">
          <input
            type="checkbox"
            checked={layout.flipped}
            onChange={(e) => set({ ...layout, flipped: e.target.checked })}
          />
          <span className="grow">Spending is written without a minus sign</span>
        </label>
      )}
    </>
  );
}
/**
 * Reads a statement on this device. Nothing is written before the person has seen every row, and
 * the file itself goes nowhere.
 */
export default function Import({ model, close }: { model: Money; close: () => void }) {
  const { open, entries, live, uid, today, home, table, profile, book } = model;
  // Statements come from banks, so the account in use is the first guess.
  const banks = open.filter((w) => w.payload.type === 'Bank');
  const used = live.find((e) => banks.some((w) => w.id === e.wallet))?.wallet;
  const [wallet, into] = useState(used ?? banks[0]?.id ?? open[0]?.id ?? '');
  const [rows, read] = useState<string[][]>();
  const [layout, set] = useState<Layout>();
  const [picked, pick] = useState<Record<number, boolean>>({});
  const [problem, fail] = useState('');
  const [size, more] = useState(60);
  const [progress, step] = useState<number>();
  const [done, finish] = useState<Posted[]>();
  const [reverted, revert] = useState(false);
  const purse = open.find((w) => w.id === wallet);
  const currency = purse?.payload.currency ?? home;
  const lines = useMemo(
    () =>
      rows && layout && !done ? readStatement(rows, layout, { id: wallet, currency }, entries) : [],
    [rows, layout, wallet, currency, entries, done],
  );
  const left = allowance(entries, uid, today, (at) => momentOf(at, profile.timezone)?.day ?? '');
  const usable = (l: Line) => l.state !== 'known' && l.state !== 'unread';
  const wanted = (l: Line) => usable(l) && (picked[l.at] ?? l.state === 'new');
  const chosen = lines.filter(wanted);
  const now = chosen.slice(0, left);
  const count = (state: Line['state']) => lines.filter((l) => l.state === state).length;

  async function load(file?: File) {
    fail('');
    if (!file) return;
    if (file.size > most) return fail('This file is larger than a statement should be.');
    try {
      const found = parseCsv(await textOf(file));
      const plan = layoutOf(found);
      if (!plan)
        return fail(
          'No table with dates and amounts was found. Export the statement as CSV and try again.',
        );
      pick({});
      set(plan);
      read(found);
    } catch {
      fail('This file could not be read.');
    }
  }
  /** One commit for each entry, as the ledger's rules demand. A short breath keeps the page awake. */
  async function post() {
    fail('');
    const posted: Posted[] = [];
    const known = live.filter((e) => !e.bill);
    step(0);
    for (const line of now) {
      if (!line.day || !line.amount) continue;
      const kind = line.amount > 0 ? 'income' : 'expense';
      const { category } = guess(known, [wallet], {
        title: line.text,
        kind,
        at: new Date().toISOString(),
        tz: profile.timezone,
      });
      const sure = category && book.of(category).name;
      const entry = entryFrom(
        {
          kind,
          day: line.day,
          title: line.text,
          category: sure ?? 'Other',
          wallet: { id: wallet, currency },
          amount: createMoney(line.amount, currency),
        },
        { home, table, stamp: model.stamp() },
      );
      if (!entry) {
        fail(`No exchange rate from ${currency} to ${home} is known yet, so the rest has to wait.`);
        break;
      }
      model.commit(line.id, entry);
      posted.push({ ...entry, id: line.id });
      if (posted.length % 10 === 0) {
        step(posted.length);
        await pause();
      }
    }
    step(undefined);
    finish(posted);
  }
  const say = (n: number, words: string) => (n ? `${n} ${words}` : '');
  if (done) {
    const added = done.reduce((sum, e) => sum + e.amount, 0);
    return (
      <div className="stack" role="status">
        <p>
          <strong>
            {reverted
              ? `${done.length} entries taken back.`
              : `${done.length} ${done.length === 1 ? 'entry' : 'entries'} added to ${purse?.payload.title ?? 'the wallet'}, ${cash(added, currency)} together.`}
          </strong>
        </p>
        {!reverted && chosen.length > done.length && !problem && (
          <p className="quiet">
            {chosen.length - done.length} are left for another time. Reading the same file again
            goes on where this stopped.
          </p>
        )}
        {problem && <p className="problem">{problem}</p>}
        {!reverted && (
          <p className="quiet">
            Compare the balance with your bank next: {cash(model.balances[wallet] ?? 0, currency)}{' '}
            is what the wallet holds now. If it differs, “Check balance” sets it right.
          </p>
        )}
        <div className="sheet-actions">
          <Action tone="primary" onClick={close}>
            Done
          </Action>
          {!reverted && done.length > 0 && (
            <Action
              onClick={() => {
                for (const e of done) model.undo(e);
                revert(true);
              }}
            >
              Take all of them back
            </Action>
          )}
        </div>
      </div>
    );
  }
  let table_: ReactNode = null;
  if (rows && layout)
    table_ = (
      <>
        <Columns rows={rows} layout={layout} set={set} />
        <p role="status">
          {[
            say(count('new'), 'new'),
            say(count('known'), 'already here'),
            say(count('similar'), 'that look like an entry you made'),
            say(count('undone'), 'you took back once'),
            say(count('unread'), 'that cannot be read'),
          ]
            .filter(Boolean)
            .join(', ') || 'No rows with a date and an amount.'}
        </p>
        <ul className="entries">
          {lines.slice(0, size).map((l) => (
            <li className="entry" key={l.at}>
              <label className="entry-name line">
                <input
                  type="checkbox"
                  checked={wanted(l)}
                  disabled={!usable(l)}
                  onChange={(e) => pick({ ...picked, [l.at]: e.target.checked })}
                />
                <span className="grow">
                  <strong>{l.text}</strong>
                  <small className="under">
                    {[
                      l.day && isValidLocalDate(l.day)
                        ? format(l.day, undefined, { dateStyle: 'medium' })
                        : '',
                      l.state === 'similar'
                        ? `${states.similar} “${l.why}”`
                        : states[l.state] || l.why,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
              </label>
              <span className="amount">{l.amount === null ? '—' : cash(l.amount, currency)}</span>
            </li>
          ))}
        </ul>
        {lines.length > size && (
          <Action onClick={() => more(size + 200)}>Show {lines.length - size} more rows</Action>
        )}
        {chosen.length > left && (
          <p className="quiet">
            {left
              ? `Up to ${left} go in now, at most ${limits.run} at once and ${limits.day} a day. The rest can follow later.`
              : `${limits.day} entries came in today, which is the most for one day. Please go on tomorrow.`}
          </p>
        )}
        <div className="sheet-actions">
          <Action
            tone="primary"
            disabled={!now.length || progress !== undefined || !purse}
            onClick={() => void post()}
          >
            {progress === undefined
              ? `Add ${now.length} ${now.length === 1 ? 'entry' : 'entries'}`
              : `Adding ${progress} of ${now.length}…`}
          </Action>
        </div>
      </>
    );
  return (
    <div className="stack accounts">
      <p className="quiet">
        Your bank’s website can save a statement as a CSV file. It is read on this device and goes
        nowhere else.
      </p>
      <label className="field">
        Into
        <select value={wallet} onChange={(e) => into(e.target.value)}>
          {open.map((w) => (
            <option key={w.id} value={w.id}>
              {w.payload.title} · {w.payload.currency}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        CSV file
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={(e) => void load(e.target.files?.[0])}
        />
      </label>
      {!model.full && (
        <p className="quiet">
          Older entries are still on their way. What is already here can be told apart once they
          arrived.
        </p>
      )}
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {model.full && table_}
    </div>
  );
}
