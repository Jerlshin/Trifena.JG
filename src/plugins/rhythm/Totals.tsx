import { useRows } from '@core/data/useRows';
import { Tip } from '@core/guide/Tip';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
  getWeekStartLocalDate,
} from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { Heading } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import type { Model } from './useTime';

interface Counts extends BaseDocument {
  actor: string;
  day: Day;
  done: number;
  total: number;
}
/** The page of someone who may see totals only: how many entries, week by week, and nothing else. */
export function TotalsPage({ model }: { model: Model }) {
  const { space, people, today, weekStart, repo } = model;
  const owner = space.circle
    ? people.find((p) => p.role === 'owner')?.uid
    : space.root.split('/')[1];
  const first = add(getWeekStartLocalDate(today, weekStart), -21);
  const { rows = [], settled } = useRows<Counts>(
    repo,
    owner ? `${space.root}/modules/rhythm/summaries` : '',
    {},
    30,
    `${owner}_${add(first, -1)}`,
  );
  const mine = rows.filter((r) => r.actor === owner && r.day >= first && r.day <= today);
  const weeks = [21, 14, 7, 0].map((back) => {
    const start = add(getWeekStartLocalDate(today, weekStart), -back);
    const days = mine.filter((r) => r.day >= start && r.day <= add(start, 6));
    return { start, days: days.length, entries: days.reduce((n, r) => n + r.done, 0) };
  });
  const latest = [...mine].sort((a, b) => a.day.localeCompare(b.day)).at(-1);
  return (
    <div className="page broad showcase">
      <Heading
        room="rhythm"
        title="Time"
        kicker={`${space.title} · Shared totals`}
        tip={<Tip about="rhythm.totals" name="these totals" />}
      />
      <div className="page-stock">
        {latest ? (
          <section className="leaf" aria-label="Entries by week">
            <div className="table-scroll">
              <table>
                <caption>Entries that fell on counted days, by week</caption>
                <thead>
                  <tr>
                    <th scope="col">Week from</th>
                    <th scope="col">Entries</th>
                    <th scope="col">Days counted</th>
                  </tr>
                </thead>
                <tbody>
                  {weeks.map((w) => (
                    <tr key={w.start}>
                      <th scope="row">{format(w.start)}</th>
                      <td>{w.days ? w.entries : '–'}</td>
                      <td>{w.days}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              {latest.total} {latest.total === 1 ? 'entry' : 'entries'} in all on{' '}
              {format(latest.day)}.
            </p>
            <p className="quiet">
              A day is counted when something was changed in Time on it. Titles, times and places
              are not shared with you.
            </p>
          </section>
        ) : (
          <Empty motif="boat">
            <h2>{settled ? 'No totals yet.' : 'Asking for totals…'}</h2>
            <p>Only the number of entries is shared with you here, never what they are.</p>
          </Empty>
        )}
      </div>
    </div>
  );
}
