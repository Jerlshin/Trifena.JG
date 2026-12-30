import { Bars, Columns, Spark, Trend } from '@core/charts/Charts';
import { useSpace } from '@core/connections/Spaces';
import type { NormalizedTimeSeries } from '@core/plugins/types';
import { resolveLifeAreas } from '@core/taxonomy/areas';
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
  const [selected, setSelected] = useState<string | null>(null);
  const activeLink = found.links.find((l) => `${l.a.seriesId}:${l.b.seriesId}` === selected);

  function normalizeForOverlay(values: (number | null)[]) {
    const nums = values.filter((v): v is number => v !== null);
    const min = Math.min(...nums);
    const max = Math.max(...nums);
    const span = max - min || 1;
    return values.map((v) => (v === null ? null : Math.round(((v - min) / span) * 100)));
  }

  return (
    <section className="panel">
      <h2>What moves together</h2>
      {found.links.map((link) => {
        const { title, detail } = sentence(link);
        const key = `${link.a.seriesId}:${link.b.seriesId}`;
        const isOpen = selected === key;
        return (
          <div className="rule stack tight" key={title}>
            <div className="line">
              <strong className="grow">{title}</strong>
              <button
                type="button"
                className="action tonal"
                aria-pressed={isOpen}
                onClick={() => setSelected(isOpen ? null : key)}
              >
                {isOpen ? 'Hide visual proof' : 'See visual proof'}
              </button>
            </div>
            <span className="quiet">
              {detail} A {link.strength} link, between {link.low.toFixed(2)} and{' '}
              {link.high.toFixed(2)} on a scale from −1 to 1.
            </span>
          </div>
        );
      })}
      {activeLink && (
        <div className="stack tight">
          <span className="eyebrow">
            Normalized overlay (0–100 scale): {activeLink.a.label} vs. {activeLink.b.label}
          </span>
          <Trend
            label={`${activeLink.a.label} vs ${activeLink.b.label}`}
            labels={buckets(activeLink.a, days).labels.map((d) =>
              format(d, undefined, { month: 'short', day: 'numeric' }),
            )}
            series={[
              {
                id: activeLink.a.seriesId,
                label: activeLink.a.label,
                values: normalizeForOverlay(buckets(activeLink.a, days).values),
                slot: 1,
              },
              {
                id: activeLink.b.seriesId,
                label: activeLink.b.label,
                values: normalizeForOverlay(buckets(activeLink.b, days).values),
                slot: 2,
              },
            ]}
            format={(v) => `${Math.round(v)}/100`}
            axis={(v) => `${Math.round(v)}`}
          />
        </div>
      )}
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
  const [compareId, setCompareId] = useState('');
  const series = report?.series.find((s) => s.seriesId === chosen) ?? report?.series[0];
  const secondSeries = report?.series.find((s) => s.seriesId === compareId && s !== series);
  const chart = series && buckets(series, days);
  const secondChart = secondSeries && buckets(secondSeries, days);
  const weekly = days.length > 31;
  const Plot = secondSeries ? Trend : series?.aggregation === 'sum' ? Columns : Trend;
  const modules = providers(session);
  const lifeAreas = resolveLifeAreas(session.preferences.lifeAreas);
  const areaRows = useMemo(() => {
    if (!report) return [];
    const scores = new Map<string, number>();
    for (const s of report.series) {
      const manifest = session.registry.getById(s.pluginId);
      const areaId = manifest?.defaultAreaId ?? 'growth';
      const activeDays = s.points.filter((p) => p.value > 0).length;
      scores.set(areaId, (scores.get(areaId) ?? 0) + activeDays);
    }
    return lifeAreas
      .map((area) => ({
        id: area.id,
        label: area.label,
        value: scores.get(area.id) ?? 0,
      }))
      .filter((r) => r.value > 0)
      .sort((a, b) => b.value - a.value);
  }, [report, lifeAreas, session.registry]);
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
                  <div className="line">
                    <h2 className="grow">
                      {series.label} {weekly ? 'by week' : 'by day'}
                    </h2>
                    {report.series.length > 1 && (
                      <select
                        className="input"
                        aria-label="Compare with another metric"
                        value={compareId}
                        onChange={(e) => setCompareId(e.target.value)}
                      >
                        <option value="">Overlay comparison…</option>
                        {report.series
                          .filter((s) => s.seriesId !== series.seriesId)
                          .map((s) => (
                            <option key={s.seriesId} value={s.seriesId}>
                              vs. {s.label}
                            </option>
                          ))}
                      </select>
                    )}
                  </div>
                  <Plot
                    label={series.label}
                    labels={chart.labels.map((d) =>
                      format(d, undefined, { month: 'short', day: 'numeric' }),
                    )}
                    series={[
                      { id: series.seriesId, label: series.label, values: chart.values, slot: 1 },
                      ...(secondSeries && secondChart
                        ? [
                            {
                              id: secondSeries.seriesId,
                              label: secondSeries.label,
                              values: secondChart.values,
                              slot: 2 as const,
                            },
                          ]
                        : []),
                    ]}
                    format={(v) => show(series, v)}
                    axis={(v) => show(series, v, true)}
                  />
                </section>
              )}
              {areaRows.length > 0 && (
                <section className="panel">
                  <h2>Life-Area Balance</h2>
                  <p className="quiet">Active days logged across your life areas in this window.</p>
                  <Bars
                    rows={areaRows.map((r) => ({
                      ...r,
                      note: `${r.value} active ${r.value === 1 ? 'signal' : 'signals'}`,
                    }))}
                    format={(v) => `${v}d`}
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
