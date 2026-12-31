import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as formatDay,
} from '@shared/dates/localDate';
import {
  type DragEvent,
  type FocusEvent,
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Figure, kindKeys, Rows, type Told, useWidth } from './Figure';
import {
  clamp,
  clock,
  type Kind,
  lanes,
  lasting,
  length,
  pieces,
  rows,
  snap,
  type Timed,
} from './geometry';
import { Action } from './Primitives';

export interface Block extends Timed {
  title: string;
  tone?: 1 | 2 | 3 | 4;
  kind?: Kind;
  /** A second line where there is room, such as a place. */
  note?: string;
  /** Opens, but cannot be moved, such as something that belongs to another room. */
  fixed?: boolean;
}
export interface AllDay {
  id: string;
  title: string;
  from: Day;
  to?: Day;
  tone?: 1 | 2 | 3 | 4;
  /** `outline` is a fine line with its name, for things from other rooms. */
  kind?: Kind;
}
/** What is being placed. Nothing is saved until it is put down. */
interface Held {
  id?: string;
  day: Day;
  from: number;
  to: number;
  by: 'pointer' | 'keys';
}
const slot = 30;
const hour = 60;
const whole = 1440;
const least = 15;
const tall = 1.5;
const rem = (minutes: number) => `${((minutes / slot) * tall).toFixed(4)}rem`;

export interface WeekGridProps extends Told {
  /**
   * One to seven days in a row. Where it is narrow three of them stand side by side, with
   * all of them to choose from above.
   */
  days: Day[];
  blocks: Block[];
  allDay?: AllDay[];
  today?: Day;
  /** Minutes since midnight, for the line across today. */
  now?: number;
  /** Hours always shown. Earlier and later ones appear when something is there. */
  hours?: [number, number];
  /** What solid, outlined and woven blocks mean. Shown as a key. */
  kinds?: Partial<Record<Kind, string>>;
  open?: (id: string) => void;
  /** `to` may pass 1440 when it ends on the next day. */
  create?: (day: Day, from: number, to: number) => void;
  move?: (id: string, day: Day, from: number, to: number) => void;
  /**
   * What is being dragged here from outside the grid, such as a task to plan. It is drawn at its
   * length where it would land. Offer the same by keyboard next to where the drag begins.
   */
  arriving?: { title: string; minutes: number; place: (day: Day, from: number) => void };
}
/**
 * Up to seven days side by side with the hours down the side. Things at the same time stand next to
 * each other.
 *
 * Pointer: drag over free hours to create, drag a block to move it, pull its lower edge to change
 * its length. Everything lands on a quarter of an hour. On a touch screen a tap creates or opens,
 * so that a finger can still scroll the page.
 *
 * Keyboard: arrows move between half hours, Enter creates there or steps into a block. Shift with
 * up or down changes the length, saved when Shift is released. On a block, Enter opens it. Space
 * picks it up, arrows carry it, Space or Enter puts it down, Escape puts it back.
 */
export function WeekGrid(props: WeekGridProps) {
  const { days, today } = props;
  const { ref, width } = useWidth();
  const [chosen, start] = useState<number>();
  const count = width < 560 ? Math.min(3, days.length) : days.length;
  const last = days.length - count;
  const first = clamp(chosen ?? Math.max(0, today ? days.indexOf(today) : 0), 0, last);
  const strip = last > 0 && (
    <fieldset className="week-days" aria-label="Days shown">
      {days.map((d, i) => (
        <button
          key={d}
          type="button"
          aria-pressed={i >= first && i < first + count}
          data-today={d === today}
          onClick={() => start(clamp(i, 0, last))}
        >
          <span className="sr-only">{spoken(d)}</span>
          <span aria-hidden="true">{formatDay(d, undefined, { weekday: 'short' })}</span>
          <strong className="week-pick" aria-hidden="true">
            {Number(d.slice(8))}
          </strong>
        </button>
      ))}
    </fieldset>
  );
  return (
    <Figure
      form="week"
      label={props.label}
      finding={props.finding}
      need={props.need}
      height={400}
      legend={kindKeys(props.kinds)}
      after={
        props.table !== false && (
          <Rows
            label={props.label}
            head={['What', 'Day', 'Time']}
            rows={() => [
              ...(props.allDay ?? []).map((a) => [
                a.title,
                a.to && a.to > a.from
                  ? `${formatDay(a.from)} to ${formatDay(a.to)}`
                  : formatDay(a.from),
                'all day',
              ]),
              ...[...props.blocks]
                .sort((a, b) => a.day.localeCompare(b.day) || a.from - b.from)
                .map((b) => [b.title, formatDay(b.day), when(b)]),
            ]}
          />
        )
      }
    >
      <div ref={ref}>
        {strip}
        <Grid
          {...props}
          days={days.slice(first, first + count)}
          column={(width - 52) / count}
          turn={(by) => {
            if (first + by < 0 || first + by > last) return false;
            start(first + by);
            return true;
          }}
        />
      </div>
    </Figure>
  );
}
const spoken = (d: Day) =>
  formatDay(d, undefined, { weekday: 'long', day: 'numeric', month: 'long' });
const when = (h: { from: number; to: number }) =>
  `${clock(h.from)} to ${clock(h.from + lasting(h.from, h.to))}, ${length(lasting(h.from, h.to))}`;
/** `turn` shows one day further, and says whether there was one. */
function Grid({
  label,
  days,
  blocks,
  allDay = [],
  today,
  now,
  hours = [6, 23],
  open,
  create,
  move,
  arriving,
  turn,
  column,
}: WeekGridProps & {
  turn: (by: 1 | -1) => boolean;
  /** Pixels one day has, to know what fits into a block. */
  column: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLTableSectionElement>(null);
  const press = useRef<{ x: number; y: number; start: Held; grab: number; edge: boolean } | null>(
    null,
  );
  const moved = useRef(false);
  /** What takes the focus once the grid is drawn anew. */
  const follow = useRef<{ cell?: string; block?: string }>({});
  const [held, hold] = useState<Held>();
  const [every, show] = useState(false);
  const [spot, set] = useState<{ row: number; col: number }>();
  const [said, tell] = useState('');
  const first = days[0];
  const inside = (b: Timed) => pieces([b], days);
  const shown = held?.id
    ? blocks.map((b) => (b.id === held.id ? { ...b, ...held, id: b.id } : b))
    : blocks;
  const drafted: Block[] =
    held && !held.id
      ? [...shown, { ...held, id: '', title: arriving?.title ?? 'New', kind: 'outline' }]
      : shown;
  const cuts = pieces(drafted, days);

  // The hours come from what is saved, not from what is in the hand, so the grid never jumps.
  const settled = blocks.flatMap(inside);
  const from = every
    ? 0
    : Math.min(hours[0] * hour, ...settled.map((p) => Math.floor(p.from / hour) * hour));
  const to = every
    ? whole
    : Math.max(hours[1] * hour, ...settled.map((p) => Math.ceil(p.to / hour) * hour));
  const count = (to - from) / slot;
  const minutes = Array.from({ length: count }, (_, i) => from + i * slot);
  const over = rows(allDay, days);
  const depth = Math.max(0, ...over.map((o) => o.lane + 1));
  const lead = depth ? -1 : 0;
  const start = {
    row: clamp(Math.floor(((now ?? 540) - from) / slot), 0, Math.max(0, count - 1)),
    col: Math.max(0, today ? days.indexOf(today) : 0),
  };
  const at = {
    row: clamp(spot?.row ?? start.row, lead, count - 1),
    col: clamp(spot?.col ?? start.col, 0, days.length - 1),
  };
  const columns = days.map((day) =>
    lanes(
      cuts.filter((p) => p.day === day),
      25,
    ),
  );
  const names = days.map(spoken);
  const place = (h: Held) => `${names[days.indexOf(h.day)] ?? formatDay(h.day)}, ${when(h)}`;

  const named = (key: 'block' | 'long', id: string) =>
    [...(box.current?.querySelectorAll<HTMLElement>(`[data-${key}]`) ?? [])].find(
      (n) => n.dataset[key] === id && n.dataset.head !== 'false',
    );
  const blockAt = (id: string) => named('block', id);
  const focusCell = (row: number, col: number) => {
    set({ row, col });
    box.current?.querySelector<HTMLElement>(`[data-cell="${row} ${col}"]`)?.focus();
  };
  const heldId = held?.by === 'keys' ? held.id : undefined;
  // A block that changes its cell is drawn anew there, so the focus has to follow it.
  useLayoutEffect(() => {
    const { cell, block = heldId } = follow.current;
    follow.current = {};
    const node = cell
      ? box.current?.querySelector<HTMLElement>(`[data-cell="${cell}"]`)
      : block && blockAt(block);
    if (node && document.activeElement !== node) node.focus();
  });
  useEffect(() => {
    if (held?.by !== 'pointer') return;
    const cancel = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      press.current = null;
      hold(undefined);
    };
    window.addEventListener('keydown', cancel);
    return () => window.removeEventListener('keydown', cancel);
  }, [held]);

  function commit(h: Held) {
    hold(undefined);
    if (h.by === 'keys') follow.current = { block: h.id };
    if (!h.id) {
      create?.(h.day, h.from, h.from + lasting(h.from, h.to));
      return;
    }
    const was = blocks.find((b) => b.id === h.id);
    const end = h.from + lasting(h.from, h.to);
    if (!was) return;
    if (was.day === h.day && was.from === h.from && was.from + lasting(was.from, was.to) === end)
      return;
    move?.(h.id, h.day, h.from, end);
    tell(`${was.title} is now on ${place(h)}`);
  }
  function minuteAt(e: { clientX: number; clientY: number }) {
    const cells = body.current?.querySelector('td')?.getBoundingClientRect();
    const area = body.current?.getBoundingClientRect();
    if (!cells || !area || !first) return 0;
    const col = clamp(Math.floor((e.clientX - cells.left) / cells.width), 0, days.length - 1);
    const down = clamp((e.clientY - area.top) / (area.height || 1), 0, 1);
    return col * whole + from + down * (to - from);
  }
  const absolute = (h: { day: Day; from: number }) =>
    first ? diff(first, h.day) * whole + h.from : 0;
  function drag(e: PointerEvent) {
    const p = press.current;
    if (!p || !first) return;
    if (!moved.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 5) return;
    if (!moved.current) {
      moved.current = true;
      body.current?.setPointerCapture(e.pointerId);
    }
    const here = minuteAt(e);
    const begun = absolute(p.start);
    const span = lasting(p.start.from, p.start.to);
    if (p.edge) {
      const end = clamp(snap(here - begun), least, whole);
      hold({ ...p.start, to: p.start.from + end });
    } else if (p.start.id) {
      const next = clamp(snap(here - p.grab), 0, days.length * whole - least);
      const day = add(first, Math.floor(next / whole));
      hold({ ...p.start, day, from: next % whole, to: (next % whole) + span });
    } else {
      // Drawing upward works as well as downward, and never leaves the day it began in.
      const other = clamp(snap(here - begun), -p.start.from, whole - p.start.from);
      hold({
        ...p.start,
        from: p.start.from + Math.min(0, other),
        to: p.start.from + Math.max(other, other < 0 ? 0 : least),
      });
    }
  }
  /** Where something from outside would land. It never begins past the last quarter of a day. */
  function arrive(e: DragEvent) {
    if (!arriving || !first) return;
    e.preventDefault();
    const at = clamp(snap(minuteAt(e)), 0, days.length * whole - least);
    const next = { day: add(first, Math.floor(at / whole)), from: at % whole };
    if (held?.day === next.day && held.from === next.from) return;
    hold({ ...next, to: next.from + Math.max(least, arriving.minutes), by: 'pointer' });
  }
  function drop() {
    if (press.current && moved.current && held) commit(held);
    press.current = null;
  }
  /** Changes the length in steps of a quarter of an hour, starting from what is in the hand. */
  function stretch(h: Held, by: number) {
    const next = { ...h, to: h.from + clamp(lasting(h.from, h.to) + by, least, whole) };
    hold(next);
    // What is in the hand stays in sight, even when it leaves the usual hours.
    if (next.to > to) show(true);
    tell(when(next));
  }
  function onBlockKey(e: KeyboardEvent, b: Block) {
    const arrow = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -1, ArrowRight: 1 }[e.key];
    const upright = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    const free = !!move && !b.fixed;
    const mine: Held =
      held?.id === b.id ? held : { id: b.id, day: b.day, from: b.from, to: b.to, by: 'keys' };
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === ' ' && free) {
      stop();
      if (held?.id === b.id) return commit(held);
      hold(mine);
      tell(`${b.title} picked up. Arrows carry it, Space puts it down, Escape puts it back.`);
    } else if (e.key === 'Enter' && held?.id === b.id) {
      stop();
      commit(held);
    } else if (e.key === 'Escape') {
      stop();
      if (held) {
        const home = blocks.find((o) => o.id === b.id) ?? b;
        hold(undefined);
        follow.current = { block: b.id };
        tell(`${b.title} is back on ${formatDay(home.day)}, ${clock(home.from)}`);
      } else {
        const row = Math.max(0, Math.floor((b.from - from) / slot));
        focusCell(row, Math.max(0, days.indexOf(b.day)));
      }
    } else if (arrow && e.shiftKey && upright && free) {
      stop();
      stretch(mine, arrow * least);
    } else if (arrow && held?.id === b.id && !e.shiftKey && first) {
      stop();
      const next = absolute(held) + arrow * (upright ? least : whole);
      if ((next < 0 || next >= days.length * whole) && !turn(next < 0 ? -1 : 1)) return;
      const carried = {
        ...held,
        day: add(first, Math.floor(next / whole)),
        from: next % whole,
        to: (next % whole) + lasting(held.from, held.to),
      };
      hold(carried);
      if (carried.from < from || carried.to > to) show(true);
      tell(place(carried));
    }
  }
  function onGridKey(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const day = days[at.col];
    const upright = e.key === 'ArrowUp' || e.key === 'ArrowDown';
    if (e.shiftKey && upright && create && day && at.row >= 0 && e.target === cellAt(at)) {
      e.preventDefault();
      const begin = from + at.row * slot;
      const mine: Held =
        held && !held.id ? held : { day, from: begin, to: begin + hour, by: 'keys' };
      return stretch(mine, e.key === 'ArrowDown' ? least : -least);
    }
    if (e.shiftKey) return;
    const step: Record<string, [number, number]> = {
      ArrowUp: [at.row - 1, at.col],
      ArrowDown: [at.row + 1, at.col],
      ArrowLeft: [at.row, at.col - 1],
      ArrowRight: [at.row, at.col + 1],
      Home: [at.row, 0],
      End: [at.row, days.length - 1],
      PageUp: [at.row - 6, at.col],
      PageDown: [at.row + 6, at.col],
    };
    const next = step[e.key];
    if (next) {
      e.preventDefault();
      hold(undefined);
      if (next[1] < 0 || next[1] >= days.length) {
        // The next day takes the place of this one, and the keyboard goes with it.
        if (turn(next[1] < 0 ? -1 : 1)) follow.current = { cell: `${at.row} ${at.col}` };
        return;
      }
      return focusCell(clamp(next[0], lead, count - 1), clamp(next[1], 0, days.length - 1));
    }
    if (e.key === 'Escape' && held) {
      e.preventDefault();
      e.stopPropagation();
      return hold(undefined);
    }
    if (e.key !== 'Enter' || e.target !== cellAt(at)) return;
    e.preventDefault();
    if (held && !held.id) return commit(held);
    const across = over.find((o) => o.at <= at.col && o.at + o.span > at.col);
    if (at.row < 0) return across && named('long', across.item.id)?.focus();
    const here = day && during(day, from + at.row * slot)[0];
    if (here) return blockAt(here.block.id)?.focus();
    if (day && at.row >= 0) make(day, from + at.row * slot);
  }
  const during = (day: Day, minute: number) =>
    cuts.filter(
      (p) => p.day === day && p.from < minute + slot && Math.max(p.to, p.from + 1) > minute,
    );
  /** What goes on here without beginning here. What begins here speaks for itself. */
  const within = (day: Day, minute: number) => {
    const here = during(day, minute);
    return here.length
      ? here
          .filter((p) => p.from < minute)
          .map((p) => p.block.title)
          .join(', ')
      : 'free';
  };
  const cellAt = ({ row, col }: { row: number; col: number }) =>
    box.current?.querySelector<HTMLElement>(`[data-cell="${row} ${col}"]`);
  const reachable = (p: { from: number; to: number }) => {
    const minute = from + at.row * slot;
    return at.row >= 0 && p.from < minute + slot && Math.max(p.to, p.from + 1) > minute;
  };
  const make = (day: Day, begin: number) => create?.(day, begin, begin + hour);

  const cell = (row: number, col: number) => ({
    'data-cell': `${row} ${col}`,
    tabIndex: at.row === row && at.col === col ? 0 : -1,
    onFocus: (e: FocusEvent) => {
      if (e.target === e.currentTarget && (at.row !== row || at.col !== col)) set({ row, col });
    },
  });
  return (
    <>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: keys belong to the grid inside */}
      <div
        className="week"
        ref={box}
        data-held={held ? (held.id ? 'block' : 'new') : undefined}
        data-days={days.length}
        onKeyDown={onGridKey}
        onKeyUp={(e) => {
          // One save for the whole gesture. A new block still waits for Enter.
          if (e.key === 'Shift' && held?.id && held.by === 'keys') commit(held);
        }}
        onBlur={(e) => {
          const next = e.relatedTarget;
          if (held?.by === 'keys' && next instanceof Node && !e.currentTarget.contains(next))
            hold(undefined);
        }}
      >
        {/* biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: a table with cells to move through is the grid pattern */}
        <table role="grid" aria-label={label}>
          <colgroup>
            <col className="week-side" />
            {days.map((d) => (
              <col key={d} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <td />
              {days.map((d, col) => (
                <th key={d} scope="col" data-today={d === today}>
                  <span className="sr-only">{names[col]}</span>
                  <span aria-hidden="true">{formatDay(d, undefined, { weekday: 'short' })}</span>
                  <strong className="week-date" aria-hidden="true">
                    {Number(d.slice(8))}
                  </strong>
                </th>
              ))}
            </tr>
            {depth > 0 && (
              <tr className="week-over">
                <th scope="row">
                  <span className="week-hour">All day</span>
                </th>
                {days.map((d, col) => (
                  <td key={d} {...cell(-1, col)} style={{ height: `${depth * 1.6 + 0.4}rem` }}>
                    <span className="sr-only">
                      {names[col]}, all day{' '}
                      {over
                        .filter((o) => o.at < col && o.at + o.span > col)
                        .map((o) => o.item.title)
                        .join(', ')}
                      {!over.some((o) => o.at <= col && o.at + o.span > col) && 'nothing'}
                    </span>
                    {over
                      .filter((o) => o.at === col)
                      .map(({ item, lane, span, before, after }) => (
                        <button
                          key={item.id}
                          type="button"
                          className="week-long"
                          data-long={item.id}
                          tabIndex={at.row < 0 && col <= at.col && col + span > at.col ? 0 : -1}
                          data-tone={item.tone ?? 1}
                          data-kind={item.kind ?? 'solid'}
                          data-before={before}
                          data-after={after}
                          title={item.title}
                          style={{
                            top: `${lane * 1.6 + 0.2}rem`,
                            width: `calc(${span * 100}% - 4px)`,
                          }}
                          onClick={() => open?.(item.id)}
                        >
                          <span dir="auto">{item.title}</span>
                        </button>
                      ))}
                  </td>
                ))}
              </tr>
            )}
          </thead>
          {/* biome-ignore lint/a11y/useKeyWithClickEvents: Enter on a cell does the same */}
          <tbody
            ref={body}
            onPointerDown={(e) => {
              moved.current = false;
              if (e.button || e.pointerType === 'touch') return;
              const target = e.target as HTMLElement;
              const id = target.closest<HTMLElement>('[data-block]')?.dataset.block;
              const block = blocks.find((b) => b.id === id);
              const here = minuteAt(e);
              if (block) {
                if (!move || block.fixed) return;
                press.current = {
                  x: e.clientX,
                  y: e.clientY,
                  start: {
                    id: block.id,
                    day: block.day,
                    from: block.from,
                    to: block.to,
                    by: 'pointer',
                  },
                  grab: here - absolute(block),
                  edge: !!target.closest('.week-edge'),
                };
              } else if (create && first) {
                const begin = Math.floor(here / least) * least;
                const day = add(first, Math.floor(begin / whole));
                press.current = {
                  x: e.clientX,
                  y: e.clientY,
                  start: { day, from: begin % whole, to: (begin % whole) + least, by: 'pointer' },
                  grab: 0,
                  edge: false,
                };
              }
            }}
            onDragEnter={arrive}
            onDragOver={arrive}
            onDragLeave={(e) => {
              const next = e.relatedTarget;
              if (arriving && !(next instanceof Node && e.currentTarget.contains(next)))
                hold(undefined);
            }}
            onDrop={(e) => {
              if (!arriving || !held) return;
              e.preventDefault();
              hold(undefined);
              arriving.place(held.day, held.from);
            }}
            onPointerMove={drag}
            onPointerUp={drop}
            onPointerCancel={() => {
              press.current = null;
              hold(undefined);
            }}
            onClick={(e) => {
              // The click that ends a drag is not a click.
              if (moved.current) {
                moved.current = false;
                return;
              }
              const target = e.target as HTMLElement;
              const id = target.closest<HTMLElement>('[data-block]')?.dataset.block;
              if (id) return open?.(id);
              const [row, col] = (target.closest<HTMLElement>('[data-cell]')?.dataset.cell ?? '')
                .split(' ')
                .map(Number);
              const day = days[col ?? -1];
              if (day && row !== undefined) {
                set({ row, col: col ?? 0 });
                make(day, from + row * slot);
              }
            }}
          >
            {minutes.map((minute, row) => (
              <tr key={minute} data-half={minute % hour !== 0}>
                <th scope="row">
                  <span className={minute % hour ? 'sr-only' : 'week-hour'}>{clock(minute)}</span>
                </th>
                {days.map((day, col) => {
                  const here = (columns[col] ?? []).filter(
                    (p) => p.from >= minute && p.from < minute + slot,
                  );
                  const line =
                    day === today && now !== undefined && now >= minute && now < minute + slot;
                  return (
                    <td key={day} {...cell(row, col)} data-today={day === today}>
                      <span className="sr-only">
                        {names[col]}, {clock(minute)} {within(day, minute)}
                      </span>
                      {line && (
                        <i
                          className="week-now"
                          style={{ top: rem(now - minute) }}
                          aria-hidden="true"
                        />
                      )}
                      {here.map(({ block, head, tail, lane, of, ...p }) => {
                        // Too slim for a word across, so the title runs down it, as on a spine.
                        const slim = column / of < 42;
                        const inHand = held && (held.id ?? '') === block.id;
                        const long = Math.max(25, Math.min(p.to, to) - p.from);
                        const second = long >= 75 && !slim;
                        const third = !!block.note && long >= 105 && !slim;
                        // 0.8 px a minute, and as many lines of the title as that leaves.
                        const lines =
                          (long * 0.8 - 8 - (second ? 14 : 0) - (third ? 14 : 0)) / 14.4;
                        const times = `${clock(block.from)}–${clock(block.from + lasting(block.from, block.to))}`;
                        // Side by side, only the start fits on a line. The name and the tip say both.
                        const brief = column / of < 80 ? clock(block.from) : times;
                        return (
                          <button
                            key={`${block.id} ${head}`}
                            type="button"
                            className="week-block"
                            data-block={block.id}
                            data-head={head}
                            // Tab leads from the chosen half hour through everything in it.
                            tabIndex={col === at.col && reachable(p) ? 0 : -1}
                            data-tone={block.tone ?? 1}
                            data-kind={block.kind ?? 'solid'}
                            data-held={!!inHand}
                            data-fixed={!move || !!block.fixed}
                            data-room={slim ? 'slim' : long < 45 ? 'line' : 'full'}
                            title={`${block.title}, ${times}`}
                            style={{
                              top: rem(p.from - minute),
                              height: `calc(${rem(long)} - 2px)`,
                              left: `calc(${(lane / of) * 100}% + 1px)`,
                              width: `calc(${100 / of}% - 3px)`,
                            }}
                            onKeyDown={(e) => onBlockKey(e, block)}
                            onKeyUp={(e) => {
                              // Space carries here, so it must not press the button as well.
                              if (e.key === ' ' && move && !block.fixed) e.preventDefault();
                            }}
                          >
                            {inHand && !slim && <small aria-hidden="true">{times}</small>}
                            <strong
                              dir="auto"
                              style={{ WebkitLineClamp: Math.max(1, Math.floor(lines)) }}
                            >
                              {block.title}
                            </strong>
                            <span className="sr-only">
                              , {names[col]}, {when(block)}
                              {block.note && `, ${block.note}`}
                            </span>
                            {!inHand && second && <small aria-hidden="true">{brief}</small>}
                            {!inHand && third && (
                              <small dir="auto" aria-hidden="true">
                                {block.note}
                              </small>
                            )}
                            {tail && move && !block.fixed && block.id && (
                              <span className="week-edge" aria-hidden="true" />
                            )}
                          </button>
                        );
                      })}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="sr-only" aria-live="polite">
          {said}
        </p>
      </div>
      {(every || from > 0 || to < whole) && (
        <div className="line quiet">
          <Action tone="ghost" aria-pressed={every} onClick={() => show(!every)}>
            {every ? 'Show the usual hours' : 'Show all 24 hours'}
          </Action>
        </div>
      )}
    </>
  );
}
