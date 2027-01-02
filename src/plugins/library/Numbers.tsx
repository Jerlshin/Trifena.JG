import { useLog } from '@core/data/logs';
import { useAims } from '@core/facts/Facts';
import { Tip } from '@core/guide/Tip';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate,
} from '@shared/dates/localDate';
import { useMemo, useState } from 'react';
import { Bars, Columns } from '../../design-system/Charts';
import { Figure, Rows } from '../../design-system/Figure';
import {
  byWork,
  capital,
  count,
  dailyOf,
  dateWords,
  donesOf,
  type Entry,
  monthsOf,
  paceDays,
  paceOf,
  paceWords,
  ratings,
  starWords,
  unitsRead,
  unitWords,
} from './engine';
import type { Library } from './store';

const monthName = (i: number) =>
  formatLocalDate(`2000-${String(i + 1).padStart(2, '0')}-01` as Day, undefined, {
    month: 'short',
  });

/** What was read on each of the last ninety days, beside the usual amount. */
function PaceFigure({ model }: { model: Library }) {
  const { today, uid, past } = model;
  const reads = useMemo(
    () => [...past.values()].flatMap((p) => p.reads.filter((r) => r.by === uid)),
    [past, uid],
  );
  const first = add(today, 1 - paceDays);
  const recent = reads.filter((r) => r.day >= first && r.unit !== 'percent');
  const units = unitsRead(recent);
  const [chosen, choose] = useState('');
  const unit = units.includes(chosen) ? chosen : (units[0] ?? 'pages');
  const pace = paceOf(recent, unit, today);
  const daily = dailyOf(recent.filter((r) => r.unit === unit));
  const days = Array.from({ length: paceDays }, (_, i) => add(first, i));
  const missing = 3 - daily.size;
  return (
    <section className="stack" aria-label="Reading pace">
      <div className="line">
        <Tip about="library.pace" name="your pace" grow>
          <h2>Your pace</h2>
        </Tip>
        {units.length > 1 && (
          <label className="field">
            <span className="sr-only">Counted in</span>
            <select value={unit} onChange={(e) => choose(e.target.value)}>
              {units.map((u) => (
                <option key={u} value={u}>
                  {capital(u)}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Columns
        label={`${capital(unit)} a day, the last ${paceDays} days`}
        finding={pace && `${capital(paceWords(pace, unit))}.`}
        need={
          pace
            ? undefined
            : `${count(missing, 'more day')} with reading, and your pace appears here.`
        }
        by="Day"
        labels={days.map((d) => dateWords(d, today))}
        series={[
          { id: 'read', label: capital(unit), values: days.map((d) => daily.get(d) ?? 0), slot: 1 },
        ]}
        target={pace && { value: Math.round(pace.perDay), label: 'Usual on a day with reading' }}
        format={(n) => unitWords(n, unit)}
        axis={(n) => String(n)}
      />
    </section>
  );
}

function YearFigure({ model }: { model: Library }) {
  const { today, works, uid, years, mine } = model;
  const all = useAims('library', 'library.finished');
  const books = useAims('library', 'library.books_finished');
  // Only someone who read a work twice needs the older years as well.
  const twice = works.some(({ item }) => (item.payload.times ?? 0) > 1);
  const log = useLog<Entry>('library', twice ? 80 : years);
  const dones = useMemo(() => donesOf(works, byWork(log.marks), uid), [works, log.marks, uid]);
  const known = [...new Set(dones.map((d) => d.end.slice(0, 4)).filter(Boolean))].sort().reverse();
  const [chosen, choose] = useState('');
  const year = known.includes(chosen) ? chosen : (known[0] ?? today.slice(0, 4));
  const { works: byMonth, pages, undated } = monthsOf(dones, year);
  const sum = byMonth.reduce((n, v) => n + v, 0);
  const read = pages.reduce((n, v) => n + v, 0);
  // Months that lie ahead say nothing yet.
  const shown = year === today.slice(0, 4) ? Number(today.slice(5, 7)) : 12;
  // A goal is about now, and about one's own reading. One for books fits a year that holds only books.
  const now = mine && year === today.slice(0, 4);
  const only = dones.every((d) => d.book || d.end.slice(0, 4) !== year);
  const aim = now ? (all[0] ?? (only ? books[0] : undefined)) : undefined;
  const labels = byMonth.slice(0, shown).map((_, i) => monthName(i));
  const need = sum
    ? undefined
    : undated
      ? `${count(undated, 'work')} in ${year}, without a month.`
      : 'The first work you finish begins this year.';
  return (
    <section className="stack" aria-label="The year">
      <div className="line">
        <h2 className="grow">The year</h2>
        {known.length > 1 && (
          <label className="field">
            <span className="sr-only">Year</span>
            <select value={year} onChange={(e) => choose(e.target.value)}>
              {known.map((y) => (
                <option key={y}>{y}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <Columns
        label={`Works finished in ${year}`}
        finding={
          sum
            ? `${count(sum + undated, 'work')} finished${undated ? `, ${undated} of them without a month` : ''}.`
            : undefined
        }
        need={need}
        by="Month"
        labels={labels}
        series={[{ id: 'works', label: 'Works', values: byMonth.slice(0, shown), slot: 1 }]}
        target={
          aim && {
            value: aim.perMonth,
            label: `“${aim.label}” needs ${aim.perMonth.toLocaleString()} a month`,
          }
        }
        format={(n) => count(n, 'work')}
        axis={(n) => String(n)}
      />
      {read > 0 && (
        <Columns
          label={`Pages of the works finished in ${year}`}
          finding={`Together they have ${count(read, 'page')}.`}
          by="Month"
          labels={labels}
          series={[{ id: 'pages', label: 'Pages', values: pages.slice(0, shown), slot: 2 }]}
          format={(n) => count(n, 'page')}
          axis={(n) => n.toLocaleString()}
        />
      )}
    </section>
  );
}

const enough = 10;
function RatingFigure({ model }: { model: Library }) {
  const rows = ratings(model.works);
  const total = rows.reduce((n, r) => n + r.count, 0);
  const [best] = [...rows].filter((r) => r.count > 1).sort((a, b) => b.average - a.average);
  const label = 'How you rate, by format';
  return (
    <section className="stack" aria-label="Ratings">
      <h2>Your ratings</h2>
      <Figure
        form="bars"
        label={label}
        finding={
          best && total >= enough
            ? rows.length > 1
              ? `${plural(best.format)} please you most, with ${starWords(best.average)} stars.`
              : `${starWords(best.average)} stars on average.`
            : undefined
        }
        need={
          total < enough
            ? `${count(enough - total, 'more rating')}, and this shows how you rate each format.`
            : undefined
        }
        after={
          <Rows
            label={label}
            head={['Format', 'Average', 'Rated']}
            rows={() => rows.map((r) => [r.format, starWords(r.average), String(r.count)])}
          />
        }
      >
        <Bars
          rows={rows.map((r) => ({
            id: r.format,
            label: r.format,
            value: r.average,
            note: `${r.count} rated`,
          }))}
          format={(n) => `${starWords(n)} of 5`}
        />
      </Figure>
    </section>
  );
}
const plural = (format: string) => (format === 'Series' ? format : `${format}s`);

export function Numbers({ model }: { model: Library }) {
  return (
    <div className="stack library-numbers">
      {model.on('sessions') && <PaceFigure model={model} />}
      <YearFigure model={model} />
      <RatingFigure model={model} />
    </div>
  );
}
