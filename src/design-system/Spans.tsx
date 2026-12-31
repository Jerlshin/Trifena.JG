import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as formatDay,
} from '@shared/dates/localDate';
import type { CSSProperties } from 'react';
import {
  cut,
  Figure,
  type KeyEntry,
  kindKeys,
  Readout,
  Rows,
  type Told,
  useRove,
  useWidth,
} from './Figure';
import { bend, clamp, clock, dateTicks, type Kind, lasting, length, unwrap } from './geometry';

export interface Span<At> {
  id: string;
  label: string;
  /** Null when nothing was noted. The row stays, so a gap is seen as a gap. */
  from: At | null;
  /** Null runs on to the end of the axis. The same as `from` is a moment, drawn as a dot. */
  to: At | null;
  tone?: 1 | 2 | 3 | 4;
  kind?: Kind;
  /** Things on the bar, such as bookings, stops or doses. */
  marks?: { id: string; at: At; label: string; open?: () => void }[];
  /** Rows of one group stand together under its name. Keep them next to each other. */
  group?: string;
  /** Other words than the two ends. */
  words?: string;
  open?: () => void;
}
interface Shared extends Told {
  /** What solid, outlined and woven bars mean. Shown as a key. */
  kinds?: Partial<Record<Kind, string>>;
}
export type SpansProps = Shared &
  (
    | {
        /** Times of day in minutes since midnight. A bar may cross midnight and stays whole. */
        axis: 'minutes';
        rows: Span<number>[];
        /** The usual window, as a pale band behind every row. */
        usual?: { from: number; to: number; label?: string };
        /** A fixed axis, such as [0, 1440] for a whole day. Otherwise it fits the bars. */
        range?: [number, number];
      }
    | {
        axis: 'dates';
        rows: Span<Day>[];
        today: Day;
        range?: [Day, Day];
        /** Days ahead of today drawn to scale. What is later is pressed together after a break. */
        near?: number;
      }
  );
interface Line {
  row: Span<number> | Span<Day>;
  from: number | null;
  to: number | null;
  /** Too short to be a bar. */
  dot: boolean;
  words: string;
  marks: { id: string; at: number; label: string; words: string; open?: () => void }[];
}
interface Drawing {
  lines: Line[];
  ticks: { key: string; at: number; label: string }[];
  band?: { from: number; to: number; label: string };
  now?: number;
  fold?: number;
}
const part = (value: number, low: number, high: number) =>
  clamp((value - low) / (high - low || 1), 0, 1) * 100;

function nights(props: Extract<SpansProps, { axis: 'minutes' }>, width: number): Drawing {
  const known = props.rows.flatMap((r) =>
    r.from === null ? [] : [{ from: r.from, to: r.to ?? r.from }],
  );
  const { low, high, place } = unwrap(
    [
      ...known,
      ...(props.usual ? [props.usual] : []),
      ...props.rows.flatMap((r) => (r.marks ?? []).map((m) => ({ from: m.at, to: m.at }))),
    ],
    props.range,
  );
  const share = (m: number) => part(m, low, high);
  const hours = (high - low) / 60;
  const step = [1, 2, 3, 4, 6, 12].find((n) => hours / n <= width / 44) ?? 24;
  return {
    lines: props.rows.map((row) => {
      const from = row.from === null ? null : place(row.from);
      const to =
        from === null || row.from === null
          ? null
          : row.to === null
            ? high
            : from + lasting(row.from, row.to);
      return {
        row,
        from: from === null ? null : share(from),
        to: to === null ? null : share(to),
        dot: from !== null && from === to,
        words:
          row.words ??
          (from === null || to === null
            ? 'no entry'
            : row.to === null
              ? `from ${clock(from)}`
              : to === from
                ? clock(from)
                : `${clock(from)} to ${clock(to)}, ${length(to - from)}`),
        marks: (row.marks ?? []).map((m) => ({ ...m, at: share(place(m.at)), words: clock(m.at) })),
      };
    }),
    ticks: Array.from({ length: Math.floor(hours / step) + 1 }, (_, i) => {
      const minute = low + i * step * 60;
      return { key: String(minute), at: share(minute), label: clock(minute) };
    }),
    band: props.usual && {
      from: share(place(props.usual.from)),
      to: share(place(props.usual.from) + lasting(props.usual.from, props.usual.to)),
      label: `${props.usual.label ?? 'Usual window'}, ${clock(props.usual.from)} to ${clock(props.usual.to)}`,
    },
  };
}
function dates(props: Extract<SpansProps, { axis: 'dates' }>, width: number): Drawing {
  const { today, near } = props;
  const days = props.rows
    .flatMap((r) => [r.from, r.to, ...(r.marks ?? []).map((m) => m.at)])
    .filter((d) => d !== null)
    .concat(today)
    .sort();
  const [low, high] = props.range ?? [near ? today : (days[0] ?? today), days.at(-1) ?? today];
  const span = Math.max(1, diff(low, high) + 1);
  const knee = near ? diff(low, today) + near : undefined;
  // A day has a length of its own, so the axis ends when the last one does.
  const share = (d: Day, part = 0) => bend(diff(low, d) + part, span, knee) * 100;
  const wide = width / span > 9;
  const year = low.slice(0, 4) !== high.slice(0, 4);
  const say = (d: Day) =>
    formatDay(d, undefined, {
      day: 'numeric',
      month: 'short',
      ...(year ? { year: 'numeric' } : {}),
    });
  const all = dateTicks(low, high, width);
  let reach = -100;
  return {
    lines: props.rows.map((row) => ({
      row,
      from: row.from === null ? null : share(row.from),
      to: row.from === null ? null : row.to === null ? 100 : share(row.to, 1),
      dot: row.from !== null && row.from === row.to && !wide,
      words:
        row.words ??
        (row.from === null
          ? 'no dates'
          : row.to === null
            ? `from ${say(row.from)}`
            : row.to === row.from
              ? say(row.from)
              : `${say(row.from)} to ${say(row.to)}`),
      marks: (row.marks ?? []).map((m) => ({ ...m, at: share(m.at, 0.5), words: say(m.at) })),
    })),
    ticks: all.flatMap(({ day, label }) => {
      const at = share(day);
      // Where the axis is pressed together, names that would touch are left out.
      if (((at - reach) / 100) * width < 40) return [];
      reach = at;
      return [{ key: day, at, label }];
    }),
    now: today < low || today > high ? undefined : share(today, 0.5),
    fold: knee && knee < span ? bend(knee, span, knee) * 100 : undefined,
  };
}
/**
 * Bars on a time axis, one row each: nights across midnight, trips and goals over months, or the
 * way to a day far ahead. For a week with hours down the side use `WeekGrid`.
 */
export function Spans(props: SpansProps) {
  const { label, finding, need, table = true, kinds = {}, axis } = props;
  const { ref, width } = useWidth();
  const { lines, ticks, band, now, fold } =
    axis === 'minutes' ? nights(props, width) : dates(props, width);
  // Each row is a stop, and so is each thing on it.
  const stops = lines.flatMap((line) => [
    { line, mark: undefined, open: line.row.open },
    ...line.marks.map((mark) => ({ line, mark, open: mark.open })),
  ]);
  const heads = stops.flatMap((s, i) => (s.mark ? [] : [i]));
  const rove = useRove(stops.length);
  const active = stops[rove.at];
  /** Names are cut here only, so the value after them always has room. */
  const say = (stop: (typeof stops)[number] | undefined) => {
    if (!stop) return '';
    const name = cut(stop.line.row.label, 44);
    return stop.mark
      ? `${name}: ${cut(stop.mark.label, 44)}, ${stop.mark.words}`
      : `${name}: ${stop.line.words}`;
  };
  const legend: KeyEntry[] = [
    ...kindKeys(kinds),
    ...(band ? [{ label: band.label, look: 'band' as const }] : []),
    ...(fold ? [{ label: 'From here on, time is pressed together', look: 'fold' as const }] : []),
  ];
  const lean = (at: number): CSSProperties => ({
    left: `${at}%`,
    transform: `translateX(-${at}%)`,
  });
  /** The line for today would run through this name. */
  const crossed = (t: { at: number; label: string }) => {
    if (now === undefined) return false;
    const wide = t.label.length * 6.4;
    const start = (t.at / 100) * (width - wide);
    const line = (now / 100) * width;
    return line > start - 3 && line < start + wide + 3;
  };
  let stop = -1;
  return (
    <Figure
      form="spans"
      label={label}
      finding={finding}
      need={
        need ??
        (lines.some((l) => l.from !== null || l.marks.length)
          ? undefined
          : 'Nothing on this line yet.')
      }
      height={64 + lines.length * 24}
      legend={legend}
      after={
        table && (
          <Rows
            label={label}
            head={['Name', 'When', ...(lines.some((l) => l.marks.length) ? ['On it'] : [])]}
            rows={() =>
              lines.map((l) => [
                l.row.label,
                l.words,
                ...(lines.some((o) => o.marks.length)
                  ? [l.marks.map((m) => `${m.label}, ${m.words}`).join('; ')]
                  : []),
              ])
            }
          />
        )
      }
    >
      <div className="spans" data-axis={axis}>
        <div className="spans-grid" aria-hidden="true">
          <div className="spans-scale" ref={ref}>
            {band && (
              <i
                className="spans-usual"
                style={{ left: `${band.from}%`, width: `${band.to - band.from}%` }}
              />
            )}
            {ticks.map((t) => (
              <i key={t.key} className="spans-line" style={{ left: `${t.at}%` }} />
            ))}
            {ticks.map((t) =>
              crossed(t) ? null : (
                <span key={t.key} style={lean(t.at)}>
                  {t.label}
                </span>
              ),
            )}
            {fold !== undefined && <i className="spans-fold" style={{ left: `${fold}%` }} />}
            {now !== undefined && <b className="spans-now" style={{ left: `${now}%` }} />}
            {now !== undefined && (
              <strong className="spans-today" style={lean(now)}>
                Today
              </strong>
            )}
          </div>
        </div>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the buttons inside */}
        <div
          className="spans-rows"
          ref={rove.box}
          onKeyDown={(e) => {
            const turn = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (!turn || e.altKey || e.ctrlKey || e.metaKey) return rove.onKeyDown(e);
            e.preventDefault();
            const here = heads.findLastIndex((h) => h <= rove.at);
            rove.go(heads[clamp(here + turn, 0, heads.length - 1)] ?? 0);
          }}
        >
          {lines.map((l, i) => {
            const { row } = l;
            stop++;
            const index = stop;
            const group =
              row.group && row.group !== lines[i - 1]?.row.group ? row.group : undefined;
            return (
              <div key={row.id} className="span-group">
                {group && (
                  <p className="span-heading" dir="auto">
                    {group}
                  </p>
                )}
                <div className="span-row" data-active={rove.touched && index === rove.at}>
                  <button
                    type="button"
                    className="span-hit"
                    aria-label={`${row.label}: ${l.words}`}
                    onClick={() => {
                      rove.pick(index);
                      row.open?.();
                    }}
                    {...rove.stop(index)}
                  />
                  <span className="span-name" dir="auto" title={row.label}>
                    {row.label}
                  </span>
                  <span className="span-track">
                    {l.from !== null && l.to !== null && (
                      <i
                        className={l.dot ? 'span-dot drawn' : 'span-bar drawn'}
                        data-tone={row.tone ?? 'water'}
                        data-kind={row.kind ?? 'solid'}
                        data-open={row.to === null}
                        style={{
                          left: `${l.from}%`,
                          width: l.dot ? undefined : `${l.to - l.from}%`,
                          // At the far end a dot leans back inside.
                          marginLeft: l.dot ? `${-0.75 * (l.from / 100)}rem` : undefined,
                        }}
                      />
                    )}
                    {l.marks.map((m, k) => {
                      // Several things on one day lean on each other instead of hiding each other.
                      const behind = l.marks.slice(0, k).filter((o) => o.at === m.at).length;
                      stop++;
                      const place = stop;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          className="span-mark"
                          style={{ left: `calc(${m.at}% + ${behind * 0.7}rem)` }}
                          aria-label={`${m.label}, ${m.words}`}
                          onClick={() => {
                            rove.pick(place);
                            m.open?.();
                          }}
                          {...rove.stop(place)}
                        />
                      );
                    })}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Readout>{say(active)}</Readout>
    </Figure>
  );
}
