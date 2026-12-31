import { useSpace } from '@core/connections/Spaces';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import type { NormalizedTimeSeries } from '@core/plugins/types';
import { resolveLifeAreas } from '@core/taxonomy/areas';
import { cash, cashShort } from '@core/ui/cash';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import {
  addDaysLocalDate as addDays,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Bars, Columns, type Series, Spark, Trend } from '../../design-system/Charts';
import { Stat } from '../../design-system/Figures';
import { Action, Heading, Problem, Skeleton } from '../../design-system/Primitives';
import { Empty, Tabs } from '../../design-system/Surface';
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
  const number = value.toLocaleString(undefined, { maximumFractionDigits: 1 });
  return short || !series.unit ? number : `${number} ${series.unit}`;
}
function change(now: number, earlier: number) {
  if (!earlier) return now ? 'New in this stretch' : undefined;
  const percent = Math.round(((now - earlier) * 100) / Math.abs(earlier));
  if (percent === 0) return 'Same as the stretch before';
  return `${Math.abs(percent)}% ${percent > 0 ? 'more' : 'less'} than before`;
}
function Numbers({ report, days }: { report: Report; days: ReturnType<typeof daysOf> }) {
  // A nought is worth a mention, not a tile of its own.
  const still = report.numbers.filter((n) => !n.value);
  return (
    <div className="stack">
      <div className="stats">
        {report.numbers
          .filter((n) => n.value)
          .map((n) => {
            const series = report.series.find((s) => s.seriesId === n.id);
            const earlier = report.earlier.find((s) => s.seriesId === n.id);
            return (
              <Stat
                key={n.id}
                label={n.label}
                value={n.formattedValue}
                note={series && earlier ? change(total(series), total(earlier)) : undefined}
              >
                {series && series.points.length > 2 && days.length > 1 && (
                  <Spark values={buckets(series, days).values} label={`${n.label} over time`} />
                )}
              </Stat>
            );
          })}
      </div>
      {still.length > 0 && (
        <p className="quiet">Nothing in this stretch: {still.map((n) => n.label).join(', ')}.</p>
      )}
    </div>
  );
}
const shortDay = (d: Parameters<typeof format>[0]) =>
  format(d, undefined, { month: 'short', day: 'numeric' });
/**
 * One measure on its own scale. Two of them are stacked over the same dates, never drawn on one
 * axis, because hours and money have no shared unit.
 */
function Plot({
  series,
  slot,
  days,
}: {
  series: NormalizedTimeSeries;
  slot: Series['slot'];
  days: ReturnType<typeof daysOf>;
}) {
  const { labels, values } = buckets(series, days);
  const Chart = series.aggregation === 'sum' ? Columns : Trend;
  return (
    <Chart
      label={series.label}
      labels={labels.map(shortDay)}
      series={[{ id: series.seriesId, label: series.label, values, slot }]}
      format={(v) => show(series, v)}
      axis={(v) => show(series, v, true)}
    />
  );
}
/** A measure keeps its colour whatever it is shown beside. */
const slotOf = (report: Report, id: string) =>
  ((report.series.findIndex((s) => s.seriesId === id) % 4) + 1) as Series['slot'];

function sentence({ a, b, lag, r, more, less, days }: Link) {
  const first = a.label.toLowerCase();
  return {
    title: lag
      ? `${b.label} ${r > 0 ? 'runs higher' : 'runs lower'} the day after more ${first}`
      : `${b.label} ${r > 0 ? 'is higher' : 'is lower'} on days with more ${first}`,
    detail: `${show(b, more)} on average, against ${show(b, less)} otherwise. ${days} days compared.`,
  };
}
function Links({ report, days }: { report: Report; days: ReturnType<typeof daysOf> }) {
  const found = useMemo(() => compare(report.series, days), [report, days]);
  const [selected, select] = useState('');
  return (
    <section className="chapter">
      <h2>What moves together</h2>
      {found.links.map((link) => {
        const { title, detail } = sentence(link);
        const key = `${link.a.seriesId}:${link.b.seriesId}`;
        const open = selected === key;
        return (
          <div className="observation" key={title}>
            <div className="line">
              <p className="lead grow">{title}</p>
              <Action
                aria-expanded={open}
                aria-label={`${open ? 'Hide the days' : 'See the days'}: ${title}`}
                onClick={() => select(open ? '' : key)}
              >
                {open ? 'Hide the days' : 'See the days'}
              </Action>
            </div>
            <p className="quiet">
              {detail} A {link.strength} link, between {link.low.toFixed(2)} and{' '}
              {link.high.toFixed(2)} on a scale from −1 to 1.
            </p>
            {open &&
              [link.a, link.b].map((s) => (
                <div key={s.seriesId} className="stack tight">
                  <h3 className="eyebrow">{s.label}</h3>
                  <Plot series={s} slot={slotOf(report, s.seriesId)} days={days} />
                </div>
              ))}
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
      <details className="disclosure">
        <summary>How this is worked out</summary>
        <p>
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
    <article className="weekly-letter">
      <header className="line">
        <Action tone="ghost" aria-label="Earlier week" onClick={() => set(addDays(start, -7))}>
          <ArrowLeft size={18} aria-hidden="true" />
        </Action>
        <h2 className="grow">
          {shortDay(start)} to {shortDay(addDays(start, 6))}
        </h2>
        <Action
          tone="ghost"
          aria-label="Later week"
          disabled={start >= latest.start}
          onClick={() => set(addDays(start, 7))}
        >
          <ArrowRight size={18} aria-hidden="true" />
        </Action>
      </header>
      {snapshot ? (
        <>
          <DigestLines snapshot={snapshot} />
          <CopyDigest snapshot={snapshot} />
        </>
      ) : busy || snapshot === undefined ? (
        <Skeleton label="Writing your digest…" shape="reading" />
      ) : (
        <p className="quiet">This week’s digest is not available right now.</p>
      )}
    </article>
  );
}

function Explorer({ report, days }: { report: Report; days: ReturnType<typeof daysOf> }) {
  const [chosen, pick] = useState('');
  const [beside, compareWith] = useState('');
  const series = report.series.find((s) => s.seriesId === chosen) ?? report.series[0];
  if (!series) return null;
  const second = report.series.find((s) => s.seriesId === beside && s !== series);
  return (
    <section className="chapter explorer-folio">
      <h2>
        {series.label} {days.length > 31 ? 'by week' : 'by day'}
      </h2>
      {report.series.length > 1 && (
        <div className="controls period">
          <label className="field">
            Show
            <select value={series.seriesId} onChange={(e) => pick(e.target.value)}>
              {report.series.map((s) => (
                <option key={s.seriesId} value={s.seriesId}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Compare with
            <select value={second ? beside : ''} onChange={(e) => compareWith(e.target.value)}>
              <option value="">Nothing</option>
              {report.series
                .filter((s) => s !== series)
                .map((s) => (
                  <option key={s.seriesId} value={s.seriesId}>
                    {s.label}
                  </option>
                ))}
            </select>
          </label>
        </div>
      )}
      <Plot series={series} slot={slotOf(report, series.seriesId)} days={days} />
      {second && (
        <>
          <h3 className="eyebrow">{second.label}, over the same dates on its own scale</h3>
          <Plot series={second} slot={slotOf(report, second.seriesId)} days={days} />
        </>
      )}
    </section>
  );
}
function Balance({ report }: { report: Report }) {
  const { preferences, registry } = useSpace();
  const areas = resolveLifeAreas(preferences.lifeAreas);
  const scores = new Map<string, number>();
  for (const s of report.series) {
    const area = registry.getById(s.pluginId)?.defaultAreaId ?? 'growth';
    scores.set(area, (scores.get(area) ?? 0) + s.points.filter((p) => p.value > 0).length);
  }
  const rows = areas
    .map(({ id, label }) => ({ id, label, value: scores.get(id) ?? 0 }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value);
  if (!rows.length) return null;
  return (
    <section className="chapter">
      <h2>Where your days went</h2>
      <p className="quiet">
        Days with something recorded, by life area. One day can count for several areas.
      </p>
      <Bars rows={rows} format={(v) => `${v} ${v === 1 ? 'day' : 'days'}`} />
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
  const modules = providers(session);

  useRoomVerbs([
    ...turns(['7 days', '30 days', '90 days', 'This year'] as const, (v) => {
      look('Overview');
      choose(v);
    }),
    session.mine && ['Digest', () => look('Weekly digest')],
  ]);
  return (
    <div className="page broad showcase insights">
      <Heading title="Insights" kicker={`${session.space.title} · ${format(today)}`}>
        <ModuleMenu pluginId="analytics" />
      </Heading>
      <div className="page-stock">
        {session.mine && (
          <Tabs values={['Overview', 'Weekly digest'] as const} value={view} set={look} />
        )}
        {view === 'Weekly digest' && session.mine ? (
          <Week />
        ) : !modules.length ? (
          <Empty motif="boat">
            <h2>Nothing to compare yet.</h2>
            <p>Insights reads the modules you turn on, quietly on this device.</p>
            <Action tone="primary" onClick={() => session.navigate('/plugins')}>
              Choose modules
            </Action>
          </Empty>
        ) : (
          <>
            <div className="stack">
              <fieldset className="filters">
                <legend className="sr-only">Period</legend>
                {spans.map((s) => (
                  <Action key={s} aria-pressed={s === span} onClick={() => choose(s)}>
                    {s}
                  </Action>
                ))}
              </fieldset>
              {span === 'Custom' && (
                <div className="controls period">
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
                    <input
                      type="date"
                      max={today}
                      value={to}
                      onChange={(e) => end(e.target.value)}
                    />
                  </label>
                </div>
              )}
              {span === 'Custom' && !custom && (
                <Problem>Choose a first and last day within one year.</Problem>
              )}
              <p className="quiet">
                Compared with {shortDay(daysOf(before(range))[0] ?? today)} to{' '}
                {shortDay(addDays(days[0] ?? today, -1))}. Worked out on this device from the
                modules you can open.
              </p>
            </div>
            {!report ? (
              <Skeleton
                label={`Adding up ${modules.map((p) => p.displayName).join(', ')}…`}
                shape="ledger"
              />
            ) : (
              <>
                {report.missing.length > 0 && (
                  <Problem>
                    {report.missing.join(', ')} could not be read just now. Everything else is
                    current.
                  </Problem>
                )}
                <Numbers report={report} days={days} />
                <Explorer report={report} days={days} />
                <Links report={report} days={days} />
                <Balance report={report} />
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
