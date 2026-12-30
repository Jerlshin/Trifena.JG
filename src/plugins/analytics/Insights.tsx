import { Columns, Spark, Trend } from '@core/charts/Charts';
import { useSpace } from '@core/connections/Spaces';
import type { NormalizedTimeSeries } from '@core/plugins/types';
import { cash, cashShort } from '@core/ui/cash';
import { Stat } from '@core/ui/Figures';
import { Empty, Tabs } from '@core/ui/Surface';
import {
  addDaysLocalDate as addDays,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { useMemo, useState } from 'react';
import {
  before,
  buckets,
  compare,
  daysOf,
  digestWeek,
  enoughDays,
  type Link,
  rangeFor,
  type Span,
  spans,
  total,
} from './engine';
import { CopyDigest, DigestLines, useDigest } from './Glance';
import { providers, type Report, useReport } from './useSeries';

function show(series: NormalizedTimeSeries, value: number, short = false) {
  if (series.currency)
    return short ? cashShort(value, series.currency) : cash(Math.round(value), series.currency);
  return value.toLocaleString(undefined, { maximumFractionDigits: 1 });
}
function change(now: number, earlier: number) {
  if (!earlier) return now ? 'New in this stretch' : undefined;
  const percent = Math.round(((now - earlier) * 100) / Math.abs(earlier));
  if (percent === 0) return 'Same as the stretch before';
  return `${Math.abs(percent)}% ${percent > 0 ? 'more' : 'less'} than before`;
}
function Tiles({ report, days }: { report: Report; days: ReturnType<typeof daysOf> }) {
  return (
    <div className="stats">
      {report.numbers.map((n) => {
        const series = report.series.find((s) => s.seriesId === n.id);
        const earlier = report.earlier.find((s) => s.seriesId === n.id);
        return (
          <Stat
            key={n.id}
            label={n.label}
            value={n.formattedValue}
            note={series && earlier ? change(total(series), total(earlier)) : undefined}
          >
            {series && days.length > 1 && (
              <Spark values={buckets(series, days).values} label={`${n.label} over time`} />
            )}
          </Stat>
        );
      })}
    </div>
  );
}
function sentence({ a, b, lag, r, more, less, days }: Link) {
  const when = lag ? 'the day after' : 'on days';
  const middle = lag
    ? `${b.label} ${r > 0 ? 'runs higher' : 'runs lower'} ${when} more ${a.label.toLowerCase()}`
    : `${b.label} ${r > 0 ? 'is higher' : 'is lower'} ${when} with more ${a.label.toLowerCase()}`;
  return {
    title: middle,
    detail: `${show(b, more)} on average, against ${show(b, less)} otherwise. ${days} days compared.`,
  };
}
function Links({ report, days }: { report: Report; days: ReturnType<typeof daysOf> }) {
  const found = useMemo(() => compare(report.series, days), [report, days]);
  return (
    <section className="panel">
      <h2>What moves together</h2>
      {found.links.map((link) => {
        const { title, detail } = sentence(link);
        return (
          <div className="rule stack tight" key={title}>
            <strong>{title}</strong>
            <span className="quiet">
              {detail} A {link.strength} link, between {link.low.toFixed(2)} and{' '}
              {link.high.toFixed(2)} on a scale from −1 to 1.
            </span>
          </div>
        );
      })}
      <p className="quiet">
        {found.links.length
          ? 'These moved together. That does not show that one causes the other.'
          : found.compared
            ? `Compared ${found.compared} ways, and nothing stood out beyond chance.`
            : `Comparing needs at least ${enoughDays} days recorded in two modules. Nothing is guessed before then.`}
        {found.waiting > 0 &&
          found.compared > 0 &&
          ` ${found.waiting} more ${found.waiting === 1 ? 'pair needs' : 'pairs need'} more days.`}
      </p>
      <details>
        <summary>How this is worked out</summary>
        <p className="quiet">
          Days are ranked, so one unusual day cannot create a pattern. Neighbouring days count for
          less, because they resemble each other. The more pairs are tried, the more certain each
          one has to be before it appears here. It all happens on this device.
        </p>
      </details>
    </section>
  );
}
function Week() {
  const { profile } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const latest = digestWeek(today);
  const [start, set] = useState(latest.start);
  const { snapshot, busy } = useDigest(start, start < latest.start || latest.final);
  return (
    <section className="panel">
      <div className="line">
        <button
          type="button"
          className="action"
          aria-label="Earlier week"
          onClick={() => set(addDays(start, -7))}
        >
          ←
        </button>
        <h2 className="grow text-center">
          {format(start, undefined, { month: 'short', day: 'numeric' })} to{' '}
          {format(addDays(start, 6), undefined, { month: 'short', day: 'numeric' })}
        </h2>
        <button
          type="button"
          className="action"
          aria-label="Later week"
          disabled={start >= latest.start}
          onClick={() => set(addDays(start, 7))}
        >
          →
        </button>
      </div>
      {snapshot ? (
        <>
          <DigestLines snapshot={snapshot} />
          <CopyDigest snapshot={snapshot} />
        </>
      ) : (
        <p className="quiet">{busy || snapshot === undefined ? 'Writing…' : 'Not available.'}</p>
      )}
    </section>
  );
}
export default function Insights() {
  const session = useSpace();
  const today = getTodayLocalDate(session.profile.timezone);
  const [view, look] = useState<'Overview' | 'Weekly digest'>('Overview');
  const [span, choose] = useState<Span>('30 days');
  const [from, begin] = useState<string>(addDays(today, -29));
  const [to, end] = useState<string>(today);
  const custom =
    isValidLocalDate(from) && isValidLocalDate(to) && from <= to && diff(from, to) <= 366
      ? { startDate: from, endDate: to }
      : undefined;
  const range = rangeFor(span, today, custom);
  const report = useReport(range);
  const days = useMemo(
    () => daysOf({ startDate: range.startDate, endDate: range.endDate }),
    [range.startDate, range.endDate],
  );
  const [chosen, pick] = useState('');
  const series = report?.series.find((s) => s.seriesId === chosen) ?? report?.series[0];
  const chart = series && buckets(series, days);
  const weekly = days.length > 31;
  const Plot = series?.aggregation === 'sum' ? Columns : Trend;
  const modules = providers(session);
  return (
    <div className="page">
      <span className="eyebrow">{session.space.title}</span>
      <h1>Insights</h1>
      {session.mine && (
        <Tabs values={['Overview', 'Weekly digest'] as const} value={view} set={look} />
      )}
      {view === 'Weekly digest' && session.mine ? (
        <Week />
      ) : !modules.length ? (
        <Empty>
          Insights reads the modules you turn on.
          <button type="button" className="action" onClick={() => session.navigate('/plugins')}>
            Choose modules
          </button>
        </Empty>
      ) : (
        <>
          <Tabs values={spans} value={span} set={choose} />
          {span === 'Custom' && (
            <div className="split">
              <label className="field">
                From
                <input
                  type="date"
                  max={today}
                  value={from}
                  onChange={(e) => begin(e.target.value)}
                />
              </label>
              <label className="field">
                To
                <input type="date" max={today} value={to} onChange={(e) => end(e.target.value)} />
              </label>
              {!custom && <p role="alert">Choose a first and last day within one year.</p>}
            </div>
          )}
          {!report ? (
            <p className="quiet" role="status">
              Adding up {modules.map((p) => p.displayName).join(', ')}…
            </p>
          ) : (
            <>
              {report.missing.length > 0 && (
                <p className="scope">
                  {report.missing.join(', ')} could not be read just now. Everything else is
                  current.
                </p>
              )}
              <Tiles report={report} days={days} />
              {series && chart && (
                <section className="panel">
                  <div className="chips">
                    {report.series.map((s) => (
                      <button
                        type="button"
                        className="action"
                        key={s.seriesId}
                        aria-pressed={s === series}
                        onClick={() => pick(s.seriesId)}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                  <h2>
                    {series.label} {weekly ? 'by week' : 'by day'}
                  </h2>
                  <Plot
                    label={series.label}
                    labels={chart.labels.map((d) =>
                      format(d, undefined, { month: 'short', day: 'numeric' }),
                    )}
                    series={[
                      { id: series.seriesId, label: series.label, values: chart.values, slot: 1 },
                    ]}
                    format={(v) => show(series, v)}
                    axis={(v) => show(series, v, true)}
                  />
                </section>
              )}
              <Links report={report} days={days} />
            </>
          )}
          <p className="quiet">
            Compared with{' '}
            {format(daysOf(before(range))[0] ?? today, undefined, {
              month: 'short',
              day: 'numeric',
            })}{' '}
            to{' '}
            {format(addDays(days[0] ?? today, -1), undefined, { month: 'short', day: 'numeric' })}.
            Worked out on this device from the modules you can open.
          </p>
        </>
      )}
    </div>
  );
}
