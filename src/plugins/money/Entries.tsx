import { useSpace } from '@core/connections/Spaces';
import { parseEntityUri } from '@core/links/types';
import { loadable } from '@core/ui/loadable';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { describeRate } from '@shared/money/fx';
import { ArrowDownLeft, ArrowLeftRight, Scale } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Ledger } from '../../design-system/Ledger';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import { ComposeSheet } from './Compose';
import { flow, type Posted } from './engine';
import { cash } from './figures';
import { CategoryIcon } from './icons';
import { noteOf } from './post';
import { finder } from './search';
import { type Money, nameOf, walletOf } from './useMoney';

const Import = loadable(() => import('./Import'));

export function amountOf(e: Posted) {
  if (e.kind === 'transfer') return cash(Math.abs(e.amount), e.currency);
  return `${e.amount > 0 && e.kind !== 'opening' ? '+' : ''}${cash(e.amount, e.currency)}`;
}
const kindOf = (e: Posted) =>
  e.reverses
    ? 'undone'
    : e.kind === 'expense'
      ? e.amount > 0
        ? 'refund'
        : ''
      : e.kind === 'adjustment'
        ? 'balance check'
        : e.kind;

/** What kind of entry it is, at a glance. The words beside it say the same. */
export function EntryMark({ model, entry: { kind, category } }: { model: Money; entry: Posted }) {
  return (
    <span className="entry-mark" data-kind={kind} aria-hidden="true">
      {kind === 'transfer' || kind === 'settlement' ? (
        <ArrowLeftRight size={16} />
      ) : kind === 'income' ? (
        <ArrowDownLeft size={16} />
      ) : kind === 'expense' ? (
        <CategoryIcon name={model.book.of(category).icon} size={16} />
      ) : (
        <Scale size={16} />
      )}
    </span>
  );
}
/** The first entry of each day carries its date, and what the day came to when it holds several. */
function daysIn(rows: Posted[], { home, table }: Money) {
  const days = new Map<string, Posted[]>();
  for (const e of rows) days.set(e.day, [...(days.get(e.day) ?? []), e]);
  return new Map(
    [...days.values()].flatMap((all) => {
      const [first] = all;
      if (!first) return [];
      const { spent } = flow(all, home, table);
      return [[first.id, all.length > 1 && spent > 0 ? spent : 0] as const];
    }),
  );
}

/** Opens the record another room handed over, if this person may go there. */
function Source({ label, uri }: { label: string; uri: string }) {
  const { jump, space } = useSpace();
  const target = parseEntityUri(uri);
  if (!target || target.spaceRoot !== space.root) return <p className="quiet">From {label}</p>;
  return (
    <p>
      <Action tone="ghost" onClick={() => jump(target)}>
        From {label}
      </Action>
    </p>
  );
}
export function Detail({
  model,
  entry,
  close,
}: {
  model: Money;
  entry: Posted;
  close: () => void;
}) {
  const [editing, edit] = useState(false);
  const undone = model.entries.some((e) => e.reverses === entry.id);
  const allowed =
    !undone &&
    !entry.reverses &&
    (entry.by === model.uid ? model.canAdd : model.scope === 'full_edit');
  const fixable = allowed && ['expense', 'income', 'transfer'].includes(entry.kind);
  const { text, from } = noteOf(entry.note);
  const filed = entry.category && model.book.of(entry.category).name;
  if (editing)
    return <ComposeSheet title="Correct this entry" model={model} prior={entry} done={close} />;
  return (
    <Sheet stowable title={entry.title} close={close}>
      <strong className="hero">{amountOf(entry)}</strong>
      <p className="quiet">
        {[format(entry.day, undefined, { dateStyle: 'full' }), filed, kindOf(entry)]
          .filter(Boolean)
          .join(' · ')}
      </p>
      <p>
        {entry.toWallet
          ? `${walletOf(model, entry.wallet)} to ${walletOf(model, entry.toWallet)}, arriving as ${cash(entry.toAmount ?? 0, entry.toCurrency ?? entry.currency)}`
          : entry.wallet
            ? walletOf(model, entry.wallet)
            : `Paid by ${nameOf(model, entry.split?.paidBy ?? entry.by)}`}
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
              <span className="grow">{nameOf(model, uid)}</span>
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
      {text && <p className="pre">{text}</p>}
      {from && <Source {...from} />}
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
        Recorded by {nameOf(model, entry.by)}
        {undone && ' · This entry was undone. Both records stay in the ledger.'}
        {entry.reverses && ' · This record undoes an earlier one.'}
      </p>
      {allowed && (
        <div className="sheet-actions">
          {fixable && (
            <Action tone="primary" onClick={() => edit(true)}>
              Correct
            </Action>
          )}
          <Action
            onClick={() => {
              model.undo(entry);
              close();
            }}
          >
            Undo entry
          </Action>
        </div>
      )}
    </Sheet>
  );
}
export function Entries({
  model,
  rows,
  open,
  caption,
}: {
  model: Money;
  rows: Posted[];
  open: (e: Posted) => void;
  caption: string;
}) {
  const undone = useMemo(
    () => new Set(model.entries.map((e) => e.reverses).filter(Boolean)),
    [model.entries],
  );
  const heads = useMemo(() => daysIn(rows, model), [rows, model.home, model.table]);
  const struck = (e: Posted) => (undone.has(e.id) || e.reverses ? 'struck' : '');
  return (
    <div className="by-day">
      <Ledger
        caption={caption}
        rows={rows}
        rowKey={(e) => e.id}
        columns={[
          {
            label: 'Date',
            cell: (e) => {
              const spent = heads.get(e.id);
              return spent === undefined ? (
                <time className="sr-only" dateTime={e.day}>
                  {format(e.day)}
                </time>
              ) : (
                <span className="day-head">
                  <time dateTime={e.day}>{format(e.day)}</time>
                  {spent > 0 && <small>{cash(spent, model.home)} spent</small>}
                </span>
              );
            },
          },
          {
            label: 'Entry',
            role: 'lead',
            cell: (e) => (
              <span className="entry-lead">
                <EntryMark model={model} entry={e} />
                <button type="button" className={struck(e)} onClick={() => open(e)}>
                  {e.title}
                </button>
              </span>
            ),
          },
          {
            label: 'Category',
            cell: (e) => {
              const filed = e.category && model.book.of(e.category).name;
              return [filed !== e.title && filed, kindOf(e)].filter(Boolean).join(' · ') || '—';
            },
          },
          {
            label: 'Wallet',
            cell: (e) => (e.wallet ? walletOf(model, e.wallet) : e.split ? 'Split' : '—'),
          },
          {
            label: 'Amount',
            role: 'figure',
            cell: (e) => (
              <strong className={struck(e)} data-in={e.amount > 0 && e.kind !== 'transfer'}>
                {amountOf(e)}
              </strong>
            ),
          },
        ]}
      />
    </div>
  );
}
export function Activity({
  model,
  open,
  filter,
  search,
}: {
  model: Money;
  open: (e: Posted) => void;
  /** Kept by the page, so coming back from an entry or another tab finds the same list. */
  filter: { text: string; wallet: string };
  search: (next: { text: string; wallet: string }) => void;
}) {
  const [size, more] = useState(40);
  const [importing, bring] = useState(false);
  const { entries, wallets, book } = model;
  const { text, wallet } = filter;
  const fits = finder(text, {
    wallet: (id) => walletOf(model, id),
    person: (uid) => nameOf(model, uid),
    category: (name) => book.of(name).name,
  });
  const rows = entries.filter(
    (e) => (!wallet || e.wallet === wallet || e.toWallet === wallet) && fits(e),
  );
  const shown = rows.slice(0, size);
  const narrow = !!text.trim() || !!wallet;
  return (
    <>
      <div className="split">
        <label className="field">
          Search every entry
          <input
            className="input"
            type="search"
            placeholder="coffee, #lisbon, >50, 12.50"
            value={text}
            onChange={(e) => search({ text: e.target.value, wallet })}
          />
        </label>
        <label className="field">
          Wallet
          <select
            className="input"
            value={wallet}
            onChange={(e) => search({ text, wallet: e.target.value })}
          >
            <option value="">Every wallet</option>
            {wallets.map((w) => (
              <option key={w.id} value={w.id}>
                {w.payload.title}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p className="quiet" role="status">
        {model.full ? '' : 'Older entries are still on their way. '}
        {narrow &&
          `${rows.length} ${rows.length === 1 ? 'entry fits' : 'entries fit'}${model.full ? ', all years included' : ' so far'}.`}
      </p>
      {shown.length ? (
        <div className="stack">
          <Entries model={model} rows={shown} open={open} caption="Transaction activity" />
          {rows.length > size && (
            <Action onClick={() => more(size + 80)}>Show older entries</Action>
          )}
        </div>
      ) : (
        <Empty motif="acorn">
          {entries.length ? (
            <>
              <p>No entries match that.</p>
              <Action onClick={() => search({ text: '', wallet: '' })}>Show all entries</Action>
            </>
          ) : (
            'Your ledger starts with one entry.'
          )}
        </Empty>
      )}
      {model.feature('import') && model.canAdd && model.open.length > 0 && (
        <p>
          <Action onClick={() => bring(true)}>Bring in a bank statement</Action>
        </p>
      )}
      {importing && (
        <Sheet title="Bring in a bank statement" close={() => bring(false)}>
          <Import
            model={model}
            close={() => bring(false)}
            waiting={<Skeleton shape="ledger" label="Opening the reader…" />}
          />
        </Sheet>
      )}
    </>
  );
}
