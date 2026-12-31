import { Movable, Sort } from '@core/ui/Sort';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Shelf } from '../../design-system/Shelf';
import { Rating } from './Ending';
import {
  count,
  formatOf,
  formats,
  lengthWords,
  loanWords,
  placed,
  placeWords,
  type Shelved,
  shelfNames,
  yearOf,
} from './engine';
import { endWords, spineOf } from './spine';
import { type Library, shelve, tell } from './store';

const undated = 'Without a year';

/** What was finished, a year at a time, as spines on a board. */
export function FinishedShelf({
  model,
  rows,
  open,
  arrived,
}: {
  model: Library;
  /** In the order chosen above the shelf. */
  rows: Shelved[];
  open: (id: string) => void;
  /** A work that was finished a moment ago slides into its place. */
  arrived: boolean;
}) {
  const { today } = model;
  const [chosen, choose] = useState('');
  const of = (s: Shelved) => yearOf(s.now) || undated;
  const years = [...new Set(rows.map(of))].sort((a, b) =>
    a === undated ? 1 : b === undated ? -1 : b.localeCompare(a),
  );
  const every = 'All years';
  const year = chosen === every || years.includes(chosen) ? chosen : (years[0] ?? undated);
  const shown = year === every ? rows : rows.filter((s) => of(s) === year);
  const pages = shown.reduce(
    (n, { item: { payload: p } }) => n + (p.unit === 'pages' ? p.total : 0),
    0,
  );
  const kinds = new Set(shown.map((s) => formatOf(s.item.payload)));
  const what = kinds.size === 1 && kinds.has('Book') ? 'book' : 'work';
  return (
    <section className="shelf-room" aria-label="Finished">
      {years.length > 1 && (
        <label className="field shelf-year">
          Year
          <select value={year} onChange={(e) => choose(e.target.value)}>
            {years.map((y) => (
              <option key={y}>{y}</option>
            ))}
            <option>{every}</option>
          </select>
        </label>
      )}
      <div className="finished-shelf" data-arrived={arrived}>
        <Shelf
          label={year === every ? 'Finished' : `Finished, ${year.toLocaleLowerCase()}`}
          finding={`${count(shown.length, what)}${pages ? ` with ${count(pages, 'page')} together` : ''}.`}
          phone="Shelf"
          spines={(year === every
            ? [...shown].sort((a, b) => years.indexOf(of(a)) - years.indexOf(of(b)))
            : shown
          ).map((s) => ({
            ...spineOf(s, today),
            ...(year === every ? { group: of(s) } : {}),
          }))}
          open={open}
        />
      </div>
    </section>
  );
}

/** A work seen from its spine: thickness by length, height and colour by format, as on the shelf. */
function Mark({ work }: { work: Shelved['item']['payload'] }) {
  const tone = (Math.max(0, formats.indexOf(formatOf(work))) % 4) + 1;
  const thick = work.unit === 'pages' && work.total ? Math.min(1, work.total / 900) : 0.3;
  return (
    <i
      className="mini-spine"
      data-tone={tone}
      style={{ width: `${(0.5 + thick * 0.75).toFixed(2)}rem` }}
      aria-hidden="true"
    />
  );
}

/** One work in a list. */
export function WorkRow({
  model,
  shelved: { item, now },
  open,
  current,
  shelf = false,
  children,
}: {
  model: Library;
  shelved: Shelved;
  open: (id: string) => void;
  current: boolean;
  /** Says which shelf it stands on, in a list from all of them. */
  shelf?: boolean;
  children?: React.ReactNode;
}) {
  const p = item.payload;
  const { today } = model;
  const loan = model.on('borrowed') && now.status !== 'Finished' && loanWords(p, today);
  return (
    <>
      <Mark work={p} />
      <button
        type="button"
        className="entry-name"
        data-work={item.id}
        aria-current={current ? 'true' : undefined}
        onClick={() => open(item.id)}
      >
        <strong dir="auto">{p.title}</strong>
        <small>
          {[
            p.creator,
            formatOf(p),
            lengthWords(p),
            shelf &&
              (now.status === 'Finished'
                ? endWords(now, today)
                : now.status === 'In Progress'
                  ? placeWords({ ...p, ...now }, now.progress)
                  : shelfNames[now.status]),
          ]
            .filter(Boolean)
            .join(' · ')}{' '}
          <Rating value={now.rating} />
        </small>
        {now.status === 'Want' && !shelf && (p.why || p.by) && (
          <small>
            {[p.by && `${p.by.label} recommended it`, p.why].filter(Boolean).join(' · ')}
          </small>
        )}
        {loan && <small>{loan}</small>}
        {(p.tags.length > 0 || (model.on('moods') && p.mood)) && (
          <span className="work-tags">
            {model.on('moods') && p.mood && <span>{p.mood}</span>}
            {p.tags.slice(0, 3).map((t) => (
              <span key={t}>#{t}</span>
            ))}
          </span>
        )}
      </button>
      {children}
    </>
  );
}

/** What comes next, in the reader's own order. The first one is the next one. */
export function WantList({
  model,
  rows,
  open,
  here,
  own,
}: {
  model: Library;
  rows: Shelved[];
  open: (id: string) => void;
  here?: string;
  /** The rows stand in the order someone gave them, so they can be moved. */
  own: boolean;
}) {
  const movable = own && rows.length > 1 && rows.every((s) => model.canEdit(s.item));
  function drop(from: number, to: number) {
    const items = rows.map((s) => s.item);
    for (const [id, rank] of placed(items, from, to)) {
      const item = items.find((i) => i.id === id);
      if (item) void model.update(item, { rank });
    }
  }
  const pages = rows.flatMap(({ item: { payload: p } }) =>
    p.unit === 'pages' && p.total ? [p.total] : [],
  );
  const long = pages.reduce((n, v) => n + v, 0);
  return (
    <section className="stack tight" aria-label="Want">
      <p className="quiet">
        {[
          count(rows.length, 'work'),
          long > 0 &&
            `${count(long, 'page')}${pages.length < rows.length ? ' where the length is known' : ''}`,
        ]
          .filter(Boolean)
          .join(', ')}
        {movable && '. Drag them into your order.'}
      </p>
      <Sort ids={rows.map((s) => s.item.id)} drop={drop}>
        {rows.map((s) => {
          const { id, payload } = s.item;
          return (
            <Movable
              key={id}
              id={id}
              label={payload.title}
              className="entry work-row"
              enabled={movable}
            >
              <WorkRow model={model} shelved={s} open={open} current={id === here}>
                {model.canEdit(s.item) && (
                  <Action
                    aria-label={`Start ${payload.title}`}
                    onClick={() => void tell(shelve(model.ctx, s.item, 'In Progress'))}
                  >
                    Start
                  </Action>
                )}
              </WorkRow>
            </Movable>
          );
        })}
      </Sort>
    </section>
  );
}

const many = 60;
export function WorkList({
  model,
  rows,
  open,
  here,
  label,
  shelf = false,
}: {
  model: Library;
  rows: Shelved[];
  open: (id: string) => void;
  here?: string;
  label: string;
  shelf?: boolean;
}) {
  const [all, showAll] = useState(false);
  return (
    <section className="stack tight" aria-label={label}>
      <div className="entries">
        {(all ? rows : rows.slice(0, many)).map((s) => (
          <div className="entry work-row" key={s.item.id}>
            <WorkRow
              model={model}
              shelved={s}
              open={open}
              current={s.item.id === here}
              shelf={shelf}
            >
              {s.now.status === 'Shelved' && !shelf && model.canEdit(s.item) && (
                <Action
                  aria-label={`Take up again: ${s.item.payload.title}`}
                  onClick={() => void tell(shelve(model.ctx, s.item, 'In Progress'))}
                >
                  Take up again
                </Action>
              )}
            </WorkRow>
          </div>
        ))}
      </div>
      {rows.length > many && !all && (
        <Action className="start" onClick={() => showAll(true)}>
          All {rows.length}
        </Action>
      )}
    </section>
  );
}
