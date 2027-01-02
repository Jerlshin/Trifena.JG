import { useSpace } from '@core/connections/Spaces';
import { useAims } from '@core/facts/Facts';
import { Tip } from '@core/guide/Tip';
import type { Aim, NormalizedTimeSeries as Series } from '@core/plugins/types';
import {
  addDaysLocalDate as addDays,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import type { Usual } from '@shared/stats';
import { useMemo, useState } from 'react';
import { Columns, Spark, Trend } from '../../design-system/Charts';
import { Stat } from '../../design-system/Figures';
import { Heat } from '../../design-system/Heat';
import { Action, Problem, Skeleton } from '../../design-system/Primitives';
import { Behind, type Source } from './Behind';
import {
  before,
  buckets,
  byWeekday,
  came,
  daily,
  daysOf,
  enoughForUsual,
  enoughWeekdays,
  rangeFor,
  type Span,
  shift,
  spans,
  usualOf,
} from './engine';
import type { Finder } from './find';
import { AsOf, Uncounted } from './Glance';
import { Compare, Measure, type Pair } from './Questions';
import { flat, numbersIn, seriesIn, useRooms } from './rooms';
import { usePrefs } from './store';
import { change, days as count, say, shortDay, stretch } from './words';

const month = 365.25 / 12;
interface PlotOf {
  series: Series;
  days: ReturnType<typeof daysOf>;
  usual: Usual | null;
  /** What it came to, as the room itself counts. */
  sum: number;
  open: (source: Source) => void;
}
/** A pinned measure with the goal that follows it. Only then is anybody asked for one. */
function Aimed(props: PlotOf) {
  const { pluginId, seriesId } = props.series;
  const whole = useAims(pluginId, seriesId);
  // Some rooms name a measure without their own name in front.
  const short = useAims(pluginId, seriesId.slice(pluginId.length + 1));
  return <Plot {...props} aim={whole[0] ?? short[0]} />;
}
/** One measure on its own scale, with the range that is usual for it where days are shown. */
function Plot({ series, days, usual, sum, open, aim }: PlotOf & { aim?: Aim }) {
  const { weekStart } = useSpace();
  const { labels, values } = buckets(series, days, weekStart);
  const byDay = labels.length === days.length;
  const Chart = series.aggregation === 'sum' ? Columns : Trend;
  const known = values.filter((v) => v !== null).length;
  const place = `${say(series, sum)} ${series.aggregation === 'sum' ? 'in all' : 'on average'}`;
  return (
    <Chart
      label={series.label}
      finding={`${series.label}: ${place}, from ${count(series.points.length)} with a note.`}
      need={known ? undefined : 'Nothing was noted in this stretch.'}
      by={byDay ? 'Date' : 'Week from'}
      labels={labels.map(shortDay)}
      series={[{ id: series.seriesId, label: series.label, values, slot: 'water' }]}
      // Behind columns a range would be a mark on every single day, so there it is one line.
      {...(aim && Chart === Columns
        ? {
            target: {
              value: (aim.perMonth / month) * (byDay ? 1 : 7),
              label: `“${aim.label}” needs ${aim.perMonth.toLocaleString()} a month`,
            },
          }
        : !byDay || !usual
          ? {}
          : Chart === Trend
            ? { band: { low: usual.low, high: usual.high }, bandLabel: 'Usual, twelve weeks' }
            : { target: { value: usual.mid, label: 'Usual middle' } })}
      format={(v) => say(series, v)}
      axis={(v) => say(series, v, true)}
      open={(i) => {
        const day = labels[i];
        if (day)
          open({
            room: series.pluginId,
            title: series.label,
            range: { startDate: day, endDate: byDay ? day : addDays(day, 6) },
          });
      }}
    />
  );
}
const weekdayName = (weekday: number, style: 'short' | 'long' = 'long') =>
  // 2023-01-01 was a Sunday.
  format(addDays('2023-01-01', weekday), undefined, { weekday: style });
function Pattern({ series, days }: { series: Series; days: ReturnType<typeof daysOf> }) {
  const { weekStart } = useSpace();
  const { rows, ready, stands } = byWeekday(series, days, weekStart);
  const least = Math.min(...rows.map((r) => r.n));
  return (
    <section className="chapter" aria-label="By weekday">
      <Tip about="analytics.weekday" name="weekdays">
        <h2>By weekday</h2>
      </Tip>
      <Columns
        label={`${series.label} by weekday`}
        by="Weekday"
        finding={
          stands
            ? `${weekdayName(stands.top.weekday)} is usually highest and ${weekdayName(stands.last.weekday)} lowest.`
            : 'No weekday stands apart from the others.'
        }
        need={
          ready
            ? undefined
            : `This needs ${enoughWeekdays} of each weekday. The fewest so far: ${least}.`
        }
        labels={rows.map((r) => weekdayName(r.weekday, 'short'))}
        series={[
          {
            id: series.seriesId,
            label: 'Middle value',
            values: rows.map((r) => r.mid),
            slot: 'water',
          },
        ]}
        band={rows.map((r) =>
          r.low === null || r.high === null ? null : { low: r.low, high: r.high },
        )}
        bandLabel="Middle half"
        format={(v) => say(series, v)}
        axis={(v) => say(series, v, true)}
      />
    </section>
  );
}
function Year({ series, open }: { series: Series; open: (source: Source) => void }) {
  const { profile } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const range = { startDate: addDays(today, -365), endDate: addDays(today, -1) };
  const id = series.seriesId;
  const { report } = useRooms(`year ${id} ${today}`, async (hand) => {
    const told = await seriesIn(hand, range, (room) => room.id === series.pluginId);
    return { ...told, value: flat(told).find((s) => s.seriesId === id) };
  });
  if (!report) return <Skeleton shape="widget" label="Reading the year…" />;
  const all = daysOf(range);
  const values = report.value ? daily(report.value, all) : [];
  const known = values.filter((v) => v !== null).sort((a, b) => a - b);
  // Five steps from its own range, without letting one extreme day pale the others.
  const top = known[Math.floor((known.length - 1) * 0.95)] || known.at(-1) || 1;
  const low = series.aggregation === 'sum' ? 0 : (known[0] ?? 0);
  const place = (v: number) =>
    top > low ? Math.max(0.01, Math.min(1, (v - low) / (top - low))) : 1;
  const noted = report.value?.points.length ?? 0;
  return (
    <>
      <Heat
        label={`${series.label} over a year`}
        finding={`${count(noted)} with a note in the last twelve months.`}
        need={noted ? undefined : 'Nothing was noted in the last twelve months.'}
        layout="year"
        steps={5}
        range={all}
        values={all.map((_, i) => {
          const v = values[i] ?? null;
          return v === null ? null : v === 0 && low === 0 ? 0 : place(v);
        })}
        say={(day) => {
          const v = values[all.indexOf(day)] ?? null;
          return v === null ? 'no entry' : say(series, v);
        }}
        onOpen={(day) =>
          open({
            room: series.pluginId,
            title: series.label,
            range: { startDate: day, endDate: day },
          })
        }
      />
      <Uncounted missing={report.missing} />
    </>
  );
}
export function Measures({
  finder,
  pair,
  choose,
}: {
  finder: Finder;
  pair: Pair;
  choose: (pair: Pair) => void;
}) {
  const { profile } = useSpace();
  const { prefs, has, canChange, change: prefer } = usePrefs();
  const today = getTodayLocalDate(profile.timezone);
  const [span, pick] = useState<Span>('30 days');
  const [from, begin] = useState<string>(addDays(today, -30));
  const [to, end] = useState<string>(addDays(today, -1));
  const [year, seeYear] = useState('');
  const [behind, open] = useState<Source>();
  const custom =
    isValidLocalDate(from) && isValidLocalDate(to) && from <= to && diff(from, to) <= 366
      ? { startDate: from, endDate: to }
      : undefined;
  // Today joins once it is over.
  const range = rangeFor(span, addDays(today, -1), custom);
  const days = useMemo(() => daysOf(range), [range.startDate, range.endDate]);
  const {
    report,
    busy,
    count: countThem,
  } = useRooms(`measures ${range.startDate} ${range.endDate}`, async (hand) => {
    const [series, earlier, numbers, figures] = await Promise.all([
      seriesIn(hand, range),
      seriesIn(hand, before(range)),
      numbersIn(hand, range),
      numbersIn(hand, before(range)),
    ]);
    return {
      value: {
        series: flat(series),
        earlier: flat(earlier),
        numbers: flat(numbers),
        earlierNumbers: flat(figures),
      },
      missing: [...new Set([...series.missing, ...numbers.missing])],
      asOf: series.asOf,
    };
  });
  const { series = [], earlier = [], numbers = [], earlierNumbers = [] } = report?.value ?? {};
  const pinned = (id: string) => prefs.pins.includes(id);
  const active =
    series.find((s) => s.seriesId === pair.a) ??
    series.find((s) => pinned(s.seriesId)) ??
    series[0];
  const second = active && series.find((s) => s.seriesId === pair.b && s !== active);
  const long = active && finder.series.find((s) => s.seriesId === active.seriesId);
  // What is usual is taken from the weeks before the last seven days, which are held against it.
  const usual = long ? usualOf(long, finder.days.slice(0, -7)) : null;
  const moved = long ? shift(long, finder.days.slice(-7), usual) : null;
  const shown = numbers
    .filter((n) => n.value)
    .sort((a, b) => Number(pinned(b.id)) - Number(pinned(a.id)));
  const still = numbers.filter((n) => !n.value);
  const Shown = active && pinned(active.seriesId) ? Aimed : Plot;
  return (
    <>
      <div className="stack">
        <fieldset className="filters">
          <legend className="sr-only">Period</legend>
          {spans.map((s) => (
            <Action key={s} aria-pressed={s === span} onClick={() => pick(s)}>
              {s}
            </Action>
          ))}
        </fieldset>
        {span === 'Custom' && (
          <div className="controls period">
            <label className="field">
              From
              <input type="date" max={today} value={from} onChange={(e) => begin(e.target.value)} />
            </label>
            <label className="field">
              To
              <input type="date" max={today} value={to} onChange={(e) => end(e.target.value)} />
            </label>
          </div>
        )}
        {span === 'Custom' && !custom && (
          <Problem>Choose a first and last day within one year.</Problem>
        )}
        <p className="quiet">
          {stretch(days[0] ?? today, days.at(-1) ?? today)}, beside{' '}
          {stretch(daysOf(before(range))[0] ?? today, addDays(days[0] ?? today, -1))}. Today is left
          out until it is over.
        </p>
      </div>
      {!report ? (
        <Skeleton label="Adding up your days…" shape="ledger" />
      ) : (
        <>
          <Uncounted missing={report.missing} count={busy ? undefined : countThem} />
          <AsOf at={report.asOf} today={today} />
          {shown.length > 0 && (
            <ul className="constellation">
              {shown.map((n, i) => {
                const own = series.find((s) => s.seriesId === n.id);
                const old = earlier.find((s) => s.seriesId === n.id);
                return (
                  <li
                    key={n.id}
                    // What someone pinned leads. Without a pin the first one does.
                    data-lead={pinned(n.id) || (!i && !shown.some((s) => pinned(s.id)))}
                  >
                    <button
                      type="button"
                      className="figure-open"
                      onClick={() => open({ room: n.pluginId, title: n.label, range })}
                    >
                      <Stat
                        label={pinned(n.id) ? `${n.label}, pinned` : n.label}
                        value={n.formattedValue}
                        note={
                          own && old
                            ? change(own, came(own, numbers), came(old, earlierNumbers))
                            : undefined
                        }
                      >
                        {own && own.points.length > 2 && (
                          <Spark
                            values={buckets(own, days).values}
                            label={`${n.label} over time`}
                          />
                        )}
                      </Stat>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {still.length > 0 && (
            <p className="quiet">
              Nothing in this stretch: {still.map((n) => n.label).join(', ')}.
            </p>
          )}
          {active ? (
            <section className="chapter explorer-folio" aria-label={active.label}>
              <div className="line">
                <h2 className="grow">{active.label}</h2>
                {canChange && (
                  <Action
                    aria-pressed={pinned(active.seriesId)}
                    onClick={() =>
                      prefer({
                        pins: pinned(active.seriesId)
                          ? prefs.pins.filter((p) => p !== active.seriesId)
                          : [...prefs.pins, active.seriesId].slice(-8),
                      })
                    }
                  >
                    {pinned(active.seriesId) ? 'Pinned' : 'Pin'}
                  </Action>
                )}
              </div>
              <div className="controls period">
                <Measure
                  label="Show"
                  value={active.seriesId}
                  set={(a) => choose({ ...pair, a })}
                  finder={{ series }}
                />
                <Measure
                  label="Compare with"
                  none="Nothing"
                  value={second?.seriesId ?? ''}
                  except={active.seriesId}
                  set={(b) => choose({ a: active.seriesId, b })}
                  finder={{ series }}
                />
              </div>
              {second ? (
                <Compare pair={{ a: active.seriesId, b: second.seriesId }} finder={finder} />
              ) : (
                <>
                  <Shown
                    series={active}
                    days={days}
                    usual={usual}
                    sum={came(active, numbers)}
                    open={open}
                  />
                  <p className="quiet">
                    {usual
                      ? `Usual for you: ${say(active, usual.low)} to ${say(active, usual.high)} a day.${
                          moved
                            ? ` The last seven days were ${moved} that.`
                            : ' The last seven days were within it, or close.'
                        }`
                      : `What is usual shows after ${enoughForUsual} days with a note.`}
                  </p>
                  {year === active.seriesId ? (
                    <Year series={active} open={open} />
                  ) : (
                    <Action className="start" onClick={() => seeYear(active.seriesId)}>
                      Show the year
                    </Action>
                  )}
                </>
              )}
            </section>
          ) : (
            !shown.length && <p className="quiet">Nothing was noted in this stretch.</p>
          )}
          {active && long && !second && has('patterns') && (
            <Pattern series={long} days={finder.days} />
          )}
        </>
      )}
      {behind && <Behind source={behind} close={() => open(undefined)} />}
    </>
  );
}
