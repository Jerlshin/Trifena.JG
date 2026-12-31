import { useSpace } from '@core/connections/Spaces';
import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { useMemo, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { type BodyMonth, type Patch, read, undoing } from './engine';
import {
  type Columns,
  type Field,
  fields,
  guess,
  inPounds,
  type Line,
  largest,
  linePatch,
  linesOf,
  most,
  type Order,
  openTable,
  orderOf,
  type Table,
  writeLines,
} from './file';
import { pathOf } from './marks';
import type { Feature } from './prefs';
import { clock, kilos, length } from './words';

type Months = ReadonlyMap<string, BodyMonth>;
interface Change {
  day: Day;
  patch: Patch;
  back: Patch;
}
const names = Object.keys(fields) as Field[];
const say = (l: Line) =>
  [
    l.kg100 === undefined ? '' : kilos(l.kg100),
    l.minutes === undefined
      ? ''
      : l.bed && l.up
        ? `${clock(l.bed)} to ${clock(l.up)}`
        : `${length(l.minutes)} of sleep`,
  ]
    .filter(Boolean)
    .join(' · ');
/** Weight and sleep from a CSV file. It is read here, shown first, and never sent anywhere. */
export default function Import({
  today,
  feature,
  close,
}: {
  today: Day;
  feature: (key: Feature) => boolean;
  close: () => void;
}) {
  const { repo, profile } = useSpace();
  const { uid } = profile;
  const [table, open] = useState<Table>();
  const [columns, match] = useState<Columns>({});
  const [order, sort] = useState<Order>('day');
  const [asked, ask] = useState(false);
  const [pounds, weigh] = useState(false);
  const [replace, prefer] = useState(false);
  const [problem, fail] = useState('');
  const [progress, step] = useState<number>();
  const [done, finish] = useState<{ changes: Change[]; months: Months; left: number }>();
  const [reverted, revert] = useState(false);
  const allowed = names.filter(
    (f) => f === 'day' || (f === 'weight' ? feature('measures') : feature('sleep')),
  );
  const used = useMemo(
    () => Object.fromEntries(Object.entries(columns).filter(([f]) => allowed.includes(f as Field))),
    [columns, allowed.join()],
  ) as Columns;
  const found = useMemo(
    () => table && linesOf(table, used, { order, pounds, today }),
    [table, used, order, pounds, today],
  );

  function learn(next: Table, cols: Columns) {
    match(cols);
    const at = cols.up ?? cols.day ?? cols.bed;
    const dates = at === undefined ? [] : next.rows.map((r) => r[at] ?? '');
    const sure = orderOf(dates);
    sort(sure ?? 'day');
    ask(!sure);
    weigh(cols.weight !== undefined && inPounds(next.header[cols.weight]));
  }
  async function load(file?: File) {
    fail('');
    if (!file) return;
    if (file.size > largest) return fail('This file is larger than 5 MB. Export a shorter period.');
    try {
      const next = openTable(await file.text());
      if (!next) return fail('No table was found. Save it as a CSV file with a line of names.');
      open(next);
      learn(next, guess(next));
    } catch {
      fail('This file could not be read.');
    }
  }
  /** Fills only what a day does not say yet, so the days have to be here first. */
  async function bring() {
    if (!found) return;
    fail('');
    step(0);
    const months = new Map<string, BodyMonth>();
    try {
      for (const id of new Set(found.days.map((l) => l.day.slice(0, 7)))) {
        const month = await repo.read<BodyMonth>(`${pathOf(uid)}/${id}`);
        if (month) months.set(id, month);
      }
    } catch {
      step(undefined);
      return fail(
        'The days that are here already could not be read. Try again once you are online.',
      );
    }
    const all = found.days.flatMap((line) => {
      const raw = months.get(line.day.slice(0, 7))?.marks[line.day];
      const patch = linePatch(line, read(raw), replace);
      return patch ? [{ day: line.day, patch, back: undoing(raw, patch) }] : [];
    });
    // The newest days first, when there are more than go in at once.
    const changes = all.slice(-most);
    await writeLines(repo, uid, changes, months, step);
    step(undefined);
    finish({ changes, months, left: all.length - changes.length });
  }
  async function takeBack() {
    if (!done) return;
    revert(true);
    const back = done.changes.map(({ day, back: patch }) => ({ day, patch }));
    await writeLines(repo, uid, back, done.months, () => {});
  }
  if (done) {
    const n = done.changes.length;
    return (
      <div className="stack" role="status">
        <p>
          <strong>
            {reverted
              ? 'Taken back. The days are as they were.'
              : n
                ? `${n} ${n === 1 ? 'day' : 'days'} filled in.`
                : 'Nothing new was in this file.'}
          </strong>
        </p>
        {done.left > 0 && !reverted && (
          <p className="quiet">
            {done.left} older days are left. Read the same file again and it goes on there.
          </p>
        )}
        <div className="sheet-actions">
          <Action tone="primary" onClick={close}>
            Done
          </Action>
          {n > 0 && !reverted && <Action onClick={() => void takeBack()}>Take all back</Action>}
        </div>
      </div>
    );
  }
  return (
    <div className="stack">
      <p className="quiet">
        Weight or sleep from an app or a scale, saved as a CSV file. It is read on this device and
        goes nowhere else.
      </p>
      <label className="field">
        CSV file
        <input
          type="file"
          accept=".csv,text/csv,text/plain"
          onChange={(e) => void load(e.target.files?.[0])}
        />
      </label>
      {problem && (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {table && found && (
        <>
          <div className="controls">
            {allowed.map((f) => (
              <label className="field" key={f}>
                {fields[f]}
                <select
                  value={columns[f] ?? ''}
                  onChange={(e) => {
                    const { [f]: _, ...rest } = columns;
                    learn(
                      table,
                      e.target.value === '' ? rest : { ...rest, [f]: Number(e.target.value) },
                    );
                  }}
                >
                  <option value="">Not in this file</option>
                  {table.header.map((h, i) => (
                    <option key={`${h} ${i}`} value={i}>
                      {h || `Column ${i + 1}`}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            {asked && (
              <label className="field">
                How dates are written
                <select value={order} onChange={(e) => sort(e.target.value as Order)}>
                  <option value="day">Day first, 31.12.2026</option>
                  <option value="month">Month first, 12/31/2026</option>
                </select>
              </label>
            )}
            {used.weight !== undefined && (
              <label className="field">
                Weight is in
                <select
                  value={pounds ? 'lb' : 'kg'}
                  onChange={(e) => weigh(e.target.value === 'lb')}
                >
                  <option value="kg">Kilograms</option>
                  <option value="lb">Pounds</option>
                </select>
              </label>
            )}
          </div>
          <p role="status">
            {found.days.length} {found.days.length === 1 ? 'day' : 'days'} found
            {found.unread > 0 && `, ${found.unread} lines without a day or a sensible number`}.
          </p>
          <ul className="entries">
            {found.days
              .slice(-10)
              .toReversed()
              .map((l) => (
                <li className="entry" key={l.day}>
                  <span className="entry-name">
                    <strong>{format(l.day, undefined, { dateStyle: 'medium' })}</strong>
                  </span>
                  <span className="entry-value">{say(l)}</span>
                </li>
              ))}
          </ul>
          {found.days.length > 10 && (
            <p className="quiet">The newest ten of {found.days.length} are shown.</p>
          )}
          <label className="check-line">
            <input type="checkbox" checked={replace} onChange={(e) => prefer(e.target.checked)} />
            <span>Replace what a day says already. Otherwise only gaps are filled.</span>
          </label>
          <div className="sheet-actions">
            <Action
              tone="primary"
              disabled={!found.days.length || progress !== undefined}
              onClick={() => void bring()}
            >
              {progress === undefined ? 'Fill in these days' : `${progress} days done…`}
            </Action>
          </div>
        </>
      )}
    </div>
  );
}
