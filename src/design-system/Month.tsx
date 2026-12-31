import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  daysInMonth,
  formatLocalDate as formatDay,
  shiftMonth,
} from '@shared/dates/localDate';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Figure, kindKeys, Readout, Rows, type Told, useRove, useWidth } from './Figure';
import { clamp, type Kind, rows, weeks } from './geometry';
import { Action } from './Primitives';

export interface Entry {
  id: string;
  title: string;
  from: Day;
  /** The last day, for something that takes several. */
  to?: Day;
  /** Written before the title, such as "14:00". */
  at?: string;
  tone?: 1 | 2 | 3 | 4;
  kind?: Kind;
}
type Kinds = Partial<Record<Kind, string>>;
const covers = (e: Entry, day: Day) =>
  e.from <= day && (e.to && e.to > e.from ? e.to : e.from) >= day;
const many = (n: number) => (n ? `${n} ${n === 1 ? 'entry' : 'entries'}` : 'nothing');
const full = (day: Day) =>
  formatDay(day, undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const when = (e: Entry) =>
  e.to && e.to > e.from
    ? `${formatDay(e.from)} to ${formatDay(e.to)}`
    : [formatDay(e.from), e.at].filter(Boolean).join(', ');
const lines = 3;

/**
 * A month of dated things. Up to three titles a day, then "+4". Things of several days run as bars.
 * Where it is narrow, days hold small dots and the chosen day is written out below.
 */
export function Month({
  label,
  finding,
  need,
  table = true,
  month,
  entries,
  today,
  weekStart = 'monday',
  kinds = {},
  open,
  openEntry,
  turn,
  about,
}: Told & {
  /** "2026-06" */
  month: string;
  entries: Entry[];
  today?: Day;
  weekStart?: 'monday' | 'sunday';
  kinds?: Kinds;
  /** Enter on a day, or a click on it where titles are shown. */
  open?: (day: Day) => void;
  openEntry?: (id: string) => void;
  /** Called with the month to show when the arrows, Page Up or Page Down leave this one. */
  turn?: (month: string) => void;
  /**
   * What stands under the name of the chosen day in place of the plain list. With it the day is
   * always written out, beside the month where there is room. `null` leaves the day out, for a
   * small month to find one's way with: a press on a day then opens it at any width.
   */
  about?: ((day: Day) => ReactNode) | null;
}) {
  const { ref, width } = useWidth();
  const box = useRef<HTMLTableElement>(null);
  const [chosen, choose] = useState<Day>();
  const [moving, follow] = useState(false);
  const inside = (d: Day | undefined): d is Day => !!d?.startsWith(month);
  const active = inside(chosen) ? chosen : inside(today) ? today : assertLocalDate(`${month}-01`);
  const grid = weeks(month, weekStart);
  const beside = !!about && width >= 640;
  const narrow = (beside ? width * 0.6 : width) < 600;
  const listed = about === null ? false : !!about || narrow || !open;
  const ofDay = (day: Day) => entries.filter((e) => covers(e, day));
  const focus = (day: Day) =>
    box.current?.querySelector<HTMLElement>(`[data-day="${day}"]`)?.focus();
  // After turning the page the keyboard stays on the day it was going to.
  useEffect(() => {
    if (!moving) return;
    follow(false);
    focus(active);
  }, [month]);
  const go = (day: Day) => {
    if (day.startsWith(month)) {
      choose(day);
      focus(day);
    } else if (turn) {
      choose(day);
      follow(true);
      turn(day.slice(0, 7));
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const by = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const page = { PageUp: -1, PageDown: 1 }[e.key];
    const week = grid.find((w) => w.includes(active));
    if (by) go(add(active, by));
    else if (page) {
      const next = shiftMonth(month, page);
      const date = Math.min(Number(active.slice(8)), daysInMonth(next));
      go(assertLocalDate(`${next}-${String(date).padStart(2, '0')}`));
    } else if (e.key === 'Home') go(week?.find(inside) ?? active);
    else if (e.key === 'End') go(week?.findLast(inside) ?? active);
    else if ((e.key === 'Enter' || e.key === ' ') && (e.target as HTMLElement).dataset.day) {
      if (open) open(active);
      else choose(active);
    } else return;
    e.preventDefault();
  };
  const during = entries.filter((e) => grid.flat().some((d) => inside(d) && covers(e, d)));
  return (
    <Figure
      form="month"
      label={label}
      finding={finding}
      need={need}
      height={400}
      legend={kindKeys(kinds)}
      after={
        table && (
          <Rows
            label={label}
            head={['What', 'When']}
            rows={() =>
              [...during]
                .sort((a, b) => a.from.localeCompare(b.from))
                .map((e) => [e.title, when(e)])
            }
          />
        )
      }
    >
      <div ref={ref} className="month" data-narrow={narrow} data-beside={beside}>
        {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a table with cells to move through is the grid pattern */}
        <table role="grid" aria-label={label} ref={box} onKeyDown={onKeyDown}>
          <thead>
            <tr>
              {(grid[0] ?? []).map((d) => (
                <th key={d} scope="col">
                  <span className="sr-only">{formatDay(d, undefined, { weekday: 'long' })}</span>
                  <span aria-hidden="true">
                    {formatDay(d, undefined, { weekday: width < 420 ? 'narrow' : 'short' })}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((week) => {
              const placed = narrow ? [] : rows(entries, week);
              return (
                <tr key={week[0]}>
                  {week.map((day, col) => {
                    const all = ofDay(day);
                    const more = placed.filter(
                      (p) => p.lane >= lines && p.at <= col && p.at + p.span > col,
                    ).length;
                    // What is written in the cell speaks for itself. The rest is said here.
                    const drawn = placed.filter((p) => p.at === col && p.lane < lines);
                    const names = all
                      .filter((e) => !drawn.some((p) => p.item.id === e.id))
                      .slice(0, lines)
                      .map((e) => e.title);
                    return (
                      // biome-ignore lint/a11y/useKeyWithClickEvents: the grid handles Enter
                      // biome-ignore lint/a11y/useAriaPropsSupportedByRole: cells of a grid may be selected
                      <td
                        key={day}
                        data-day={day}
                        data-outside={!inside(day)}
                        data-today={day === today}
                        aria-current={day === today ? 'date' : undefined}
                        aria-selected={listed && day === active}
                        tabIndex={day === active ? 0 : -1}
                        onFocus={(e) => {
                          if (e.target === e.currentTarget && inside(day) && day !== chosen)
                            choose(day);
                        }}
                        onClick={() => {
                          if (!inside(day)) return go(day);
                          choose(day);
                          if (!narrow || about === null) open?.(day);
                        }}
                      >
                        <span className="sr-only">
                          {full(day)}, {many(all.length)} {names.join(', ')}
                        </span>
                        <span className="month-date" aria-hidden="true">
                          {Number(day.slice(8))}
                        </span>
                        {narrow ? (
                          <span className="month-dots">
                            {all.slice(0, lines).map((e) => (
                              <i key={e.id} data-tone={e.tone ?? 1} data-kind={e.kind ?? 'solid'} />
                            ))}
                          </span>
                        ) : (
                          <>
                            {drawn.map(({ item, lane, span, before, after }) => (
                              <button
                                key={item.id}
                                type="button"
                                tabIndex={-1}
                                className="month-entry"
                                data-long={span > 1 || before || after}
                                data-tone={item.tone ?? 1}
                                data-kind={item.kind ?? 'solid'}
                                data-before={before}
                                data-after={after}
                                title={[item.at, item.title].filter(Boolean).join(' ')}
                                style={{
                                  top: `${1.9 + lane * 1.45}rem`,
                                  width: `calc(${span * 100}% - 6px)`,
                                }}
                                onClick={(e) => {
                                  if (!openEntry) return;
                                  e.stopPropagation();
                                  openEntry(item.id);
                                }}
                              >
                                <span dir="auto">
                                  {item.at && <small>{item.at}</small>} {item.title}
                                </span>
                              </button>
                            ))}
                            {more > 0 && (
                              <span className="month-more" aria-hidden="true">
                                +{more}
                              </span>
                            )}
                          </>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        {listed && (
          <section className="month-day" aria-label={full(active)}>
            <h3>{full(active)}</h3>
            {about ? (
              about(active)
            ) : ofDay(active).length ? (
              <ul>
                {ofDay(active).map((e) => (
                  <li key={e.id} data-tone={e.tone ?? 1} data-kind={e.kind ?? 'solid'}>
                    <i />
                    {openEntry ? (
                      <button type="button" dir="auto" onClick={() => openEntry(e.id)}>
                        {e.title}
                      </button>
                    ) : (
                      <span dir="auto">{e.title}</span>
                    )}
                    <small>{e.to && e.to > e.from ? when(e) : e.at}</small>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="quiet">Nothing on this day.</p>
            )}
            {open && (
              <Action tone="ghost" onClick={() => open(active)}>
                Open this day
              </Action>
            )}
          </section>
        )}
      </div>
    </Figure>
  );
}

export interface Place {
  day: Day;
  slot: string;
  title: string;
  note?: string;
  kind?: Kind;
}
/**
 * A week as places at a table: a column for each day and a row for each part of it. Where it is
 * narrow it turns into a list of days. Enter or a press opens a place, taken or free.
 */
export function WeekPlaces({
  label,
  finding,
  need,
  table = true,
  days,
  slots,
  places,
  today,
  open,
  free = 'Not planned',
}: Told & {
  days: Day[];
  /** Such as breakfast, lunch and dinner. The `lead` one is set large. */
  slots: { id: string; label: string; lead?: boolean }[];
  places: Place[];
  today?: Day;
  open: (day: Day, slot: string) => void;
  /** Words for a place that is still free. */
  free?: string;
}) {
  const { ref, width } = useWidth();
  const narrow = width < 700;
  // Read across the way it is drawn: slots under each other, or days under each other.
  const cells = narrow
    ? days.flatMap((day) => slots.map((slot) => ({ day, slot })))
    : slots.flatMap((slot) => days.map((day) => ({ day, slot })));
  const across = narrow ? slots.length : days.length;
  const rove = useRove(
    cells.length,
    across,
    Math.max(0, today && !narrow ? days.indexOf(today) : 0),
  );
  const at = (day: Day, slot: string) => places.filter((p) => p.day === day && p.slot === slot);
  const button = (i: number) => {
    const here = cells[i];
    if (!here) return null;
    const { day, slot } = here;
    const held = at(day, slot.id);
    const { onPointerEnter: _, ...stop } = rove.stop(i);
    return (
      <button
        type="button"
        className="place"
        data-lead={!!slot.lead}
        data-free={!held.length}
        data-kind={held[0]?.kind ?? 'solid'}
        onClick={() => open(day, slot.id)}
        {...stop}
      >
        <span className="sr-only">
          {full(day)}, {slot.label}: {!held.length && free}
        </span>
        {held.length ? (
          held.map((p) => (
            <span key={p.title} dir="auto">
              {p.title}
              {p.note && <small>{p.note}</small>}
            </span>
          ))
        ) : (
          <span className="place-free" aria-hidden="true">
            +
          </span>
        )}
      </button>
    );
  };
  return (
    <Figure
      form="places"
      label={label}
      finding={finding}
      need={need}
      height={260}
      after={
        table && (
          <Rows
            label={label}
            head={['Day', ...slots.map((s) => s.label)]}
            rows={() =>
              days.map((d) => [
                formatDay(d),
                ...slots.map(
                  (s) =>
                    at(d, s.id)
                      .map((p) => p.title)
                      .join(', ') || '–',
                ),
              ])
            }
          />
        )
      }
    >
      <div ref={ref}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the places inside */}
        <div
          className="places-table"
          data-narrow={narrow}
          ref={rove.box}
          onKeyDown={rove.onKeyDown}
        >
          {narrow ? (
            days.map((day, d) => (
              <section key={day} data-today={day === today} aria-label={full(day)}>
                <h3>
                  {formatDay(day, undefined, { weekday: 'long' })}{' '}
                  <small>{formatDay(day, undefined, { day: 'numeric', month: 'short' })}</small>
                </h3>
                {slots.map((slot, s) => (
                  <div key={slot.id} className="place-line">
                    <span className="quiet">{slot.label}</span>
                    {button(d * slots.length + s)}
                  </div>
                ))}
              </section>
            ))
          ) : (
            <table>
              <thead>
                <tr>
                  <td />
                  {days.map((d) => (
                    <th key={d} scope="col" data-today={d === today}>
                      {formatDay(d, undefined, { weekday: 'short' })}{' '}
                      <strong>{Number(d.slice(8))}</strong>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slots.map((slot, s) => (
                  <tr key={slot.id}>
                    <th scope="row">{slot.label}</th>
                    {days.map((d, i) => (
                      <td key={d} data-today={d === today}>
                        {button(s * days.length + i)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Figure>
  );
}

export interface Service {
  id: string;
  title: string;
  day: Day;
  done?: boolean;
}
/** Twelve months of work done and due, to see full months and move something out of them. */
export function YearMonths({
  label,
  finding,
  need,
  table = true,
  from,
  entries,
  today,
  open,
  openEntry,
  words = { done: 'done', due: 'due' },
}: Told & {
  /** The first of the twelve months, "2026-01". */
  from: string;
  entries: Service[];
  today?: Day;
  open?: (month: string) => void;
  openEntry?: (id: string) => void;
  words?: { done: string; due: string };
}) {
  const { ref, width } = useWidth();
  const across = width < 480 ? 3 : width < 900 ? 4 : 6;
  const months = Array.from({ length: 12 }, (_, i) => {
    const month = shiftMonth(from, i);
    const all = entries
      .filter((e) => e.day.startsWith(month))
      .sort((a, b) => a.day.localeCompare(b.day));
    const day = assertLocalDate(`${month}-01`);
    const done = all.filter((e) => e.done).length;
    return {
      month,
      all,
      done,
      due: all.length - done,
      short: formatDay(day, undefined, { month: 'short' }),
      long: formatDay(day, undefined, { month: 'long', year: 'numeric' }),
    };
  });
  const rove = useRove(
    12,
    across,
    clamp(
      months.findIndex((m) => today?.startsWith(m.month)),
      0,
      11,
    ),
  );
  const count = (m: { done: number; due: number }) =>
    [m.done && `${m.done} ${words.done}`, m.due && `${m.due} ${words.due}`]
      .filter(Boolean)
      .join(', ') || 'nothing';
  const active = months[rove.at];
  const most = 12;
  return (
    <Figure
      form="year"
      label={label}
      finding={finding}
      need={need}
      height={240}
      legend={[
        { label: words.done, look: 'box', tone: 1 },
        { label: words.due, look: 'ring', tone: 1 },
      ]}
      after={
        table && (
          <Rows
            label={label}
            head={['Month', words.done, words.due, 'What']}
            rows={() =>
              months.map((m) => [m.long, m.done, m.due, m.all.map((e) => e.title).join(', ')])
            }
          />
        )
      }
    >
      <div ref={ref}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the months inside */}
        <div
          className="year"
          ref={rove.box}
          onKeyDown={rove.onKeyDown}
          style={{ gridTemplateColumns: `repeat(${across}, minmax(0, 1fr))` }}
        >
          {months.map((m, i) => {
            const { onPointerEnter: _, ...stop } = rove.stop(i);
            return (
              <button
                key={m.month}
                type="button"
                className="year-month"
                data-now={today?.startsWith(m.month)}
                aria-pressed={i === rove.at}
                onClick={() => {
                  rove.pick(i);
                  open?.(m.month);
                }}
                {...stop}
              >
                <span className="sr-only">
                  {m.long}: {count(m)}
                </span>
                <strong aria-hidden="true">{m.short}</strong>
                <span className="year-marks">
                  {m.all.slice(0, most).map((e) => (
                    <i key={e.id} data-done={!!e.done} />
                  ))}
                  {m.all.length > most && <small aria-hidden="true">+{m.all.length - most}</small>}
                </span>
                <small aria-hidden="true">{count(m)}</small>
              </button>
            );
          })}
        </div>
      </div>
      {active && (
        <Readout>
          <strong>{active.long}</strong>{' '}
          {active.all.length
            ? active.all.slice(0, 6).map((e, i) => (
                <span key={e.id}>
                  {i > 0 && ', '}
                  {openEntry ? (
                    <button
                      type="button"
                      className="word"
                      dir="auto"
                      onClick={() => openEntry(e.id)}
                    >
                      {e.title}
                    </button>
                  ) : (
                    e.title
                  )}
                </span>
              ))
            : 'Nothing planned.'}
          {active.all.length > 6 && ` and ${active.all.length - 6} more`}
        </Readout>
      )}
    </Figure>
  );
}
