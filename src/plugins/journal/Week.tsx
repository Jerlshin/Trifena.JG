import { useSpace } from '@core/connections/Spaces';
import type { Item } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { type DigestLine, weeklyReport } from '@core/insights/digest';
import {
  addDaysLocalDate as addDays,
  type LocalDateString as Day,
  formatLocalDate as format,
  getWeekStartLocalDate as weekOf,
} from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
import { Skeleton } from '../../design-system/Primitives';
import { describe, Turn, useMonth } from './Calendar';
import { Copies, useOne } from './Day';
import { blankWeek, copiesOf, hasWords, type Marks, type WeekPage, weekQuestions } from './engine';
import { pathIn } from './page';

function WeekForm({ item, path, marks }: { item: Item<WeekPage>; path: string; marks: Marks }) {
  const { row, status, patch, flush } = useDraft<WeekPage>(item, path, { place: 'your journal' });
  const { answers, day } = row.payload;
  const copies = copiesOf(marks[day]);
  return (
    <section
      className="stack"
      aria-label="Your reflections"
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void flush();
      }}
    >
      {copies.length > 0 && <Copies ids={copies} page={row.payload} path={path} patch={patch} />}
      {weekQuestions.map((question, i) => (
        <label className="field reflection" key={question}>
          {question}
          <textarea
            maxLength={6000}
            value={answers[i] ?? ''}
            onChange={(e) =>
              patch({
                answers: weekQuestions.map((_, j) =>
                  j === i ? e.target.value : (answers[j] ?? ''),
                ),
              })
            }
          />
        </label>
      ))}
      {row.payload.body && <p className="record-text">{row.payload.body}</p>}
      <p className="quiet" role="status">
        {status === 'Saved' && !row.revision ? 'Private to you' : status}
      </p>
    </section>
  );
}
interface Report {
  lines: DigestLine[];
  missing: string[];
}
/** What the other rooms say about the week, from what this device holds. No list is fetched for it. */
function useReport(start: Day) {
  const { configs, registry, context } = useSpace();
  const [report, set] = useState<Report>();
  useEffect(() => {
    let live = true;
    set(undefined);
    const careful = (id: string) => ({ ...context(id), thrifty: true });
    const others = configs.filter((c) => c.pluginId !== 'journal');
    void weeklyReport({ configs: others, registry, context: careful }, start).then((found) => {
      if (live) set(found);
    });
    return () => {
      live = false;
    };
    // Gathers once for each week shown, not on every render of the session.
  }, [start]);
  return report;
}
export function Week({
  start,
  today,
  set,
  open,
}: {
  start: Day;
  today: Day;
  set: (start: Day) => void;
  open: (day: Day) => void;
}) {
  const { profile, registry, weekStart } = useSpace();
  const { uid } = profile;
  const report = useReport(start);
  const path = pathIn(`users/${uid}`);
  const own = useOne<Item<WeekPage>>(path, `w_${start}`);
  // Written while the week began on the other day. It is the same week, so it is shown and kept.
  const other = addDays(start, weekStart === 'sunday' ? 1 : -1);
  const absent = own.ready && (!own.doc || !!own.doc.deletedAt);
  const older = useOne<Item<WeekPage>>(absent ? path : '', `w_${other}`);
  const doc = [own.doc, older.doc].find((d) => d && !d.deletedAt);
  const ready = own.ready && (!absent || older.ready);
  const days = Array.from({ length: 7 }, (_, i) => addDays(start, i));
  const early = useMonth(start.slice(0, 7));
  const late = useMonth(addDays(start, 6).slice(0, 7));
  const marks = { ...early, ...late };
  const short = { month: 'short', day: 'numeric' } as const;
  return (
    <>
      <Turn
        title={`${format(start, undefined, short)} to ${format(addDays(start, 6), undefined, short)}`}
        backLabel="Week before"
        nextLabel="Week after"
        back={() => set(addDays(start, -7))}
        next={start < weekOf(today, weekStart) ? () => set(addDays(start, 7)) : undefined}
      />
      <ul className="journal-week" aria-label="Days of this week">
        {days.map((d) => (
          <li key={d}>
            <button
              type="button"
              disabled={d > today}
              aria-label={`${format(d, undefined, { weekday: 'short', ...short })}, ${describe(marks[d])}`}
              onClick={() => open(d)}
            >
              <span className="thread-stone" aria-hidden="true">
                <i
                  className="mood-ink"
                  data-mood={marks[d]?.mood || undefined}
                  data-energy={marks[d]?.energy || undefined}
                  data-blank={!marks[d]?.mood && !marks[d]?.energy && !hasWords(marks[d])}
                />
              </span>
              <small>{format(d, undefined, { weekday: 'short' })}</small>
            </button>
          </li>
        ))}
      </ul>
      <div className="spread">
        {ready ? (
          <WeekForm
            key={doc?.id ?? start}
            path={path}
            item={doc ?? blankWeek(uid, start)}
            marks={marks}
          />
        ) : (
          <Skeleton label="Opening your week…" shape="reading" />
        )}
        <section className="leaf stack" aria-label="What happened">
          <h2 className="eyebrow">What happened</h2>
          {!report ? (
            <p className="quiet" role="status">
              Gathering your week…
            </p>
          ) : (
            <>
              {report.lines.map((l) => (
                <div key={l.pluginId}>
                  <strong>{l.headline}</strong>
                  {l.highlights.map((h) => (
                    <p className="quiet" key={h}>
                      {h}
                    </p>
                  ))}
                </div>
              ))}
              {!report.lines.length && !report.missing.length && (
                <p className="quiet">Nothing in your other rooms this week.</p>
              )}
              {report.missing.length > 0 && (
                <p className="quiet">
                  Not on this device yet:{' '}
                  {report.missing.map((id) => registry.getById(id)?.displayName ?? id).join(', ')}.
                  Opening a room brings its records here.
                </p>
              )}
            </>
          )}
        </section>
      </div>
    </>
  );
}
