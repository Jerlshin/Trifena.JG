import { useList, useSpace } from '@core/connections/Spaces';
import { collect } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { type DigestLine, weeklyDigest } from '@core/insights/digest';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Prose } from '@core/ui/Prose';
import { Empty, Tabs } from '@core/ui/Surface';
import {
  addDaysLocalDate as addDays,
  addMonthsLocalDate as addMonths,
  assertLocalDate,
  daysInMonth,
  formatLocalDate as format,
  getTodayLocalDate,
  type LocalDateString,
  getWeekStartLocalDate as monday,
  shiftMonth,
} from '@shared/dates/localDate';
import { useEffect, useState } from 'react';
import { CheckIn, useOne } from './CheckIn';
import {
  blankWeek,
  type DayPage,
  type Entry,
  energies,
  type Moods,
  moods,
  type WeekPage,
  weekQuestions,
} from './engine';
import Questions from './Questions';

const monthTitle = (month: string) =>
  format(assertLocalDate(`${month}-01`), undefined, { month: 'long', year: 'numeric' });
const shade = (mood: number) =>
  mood ? `color-mix(in srgb, var(--accent) ${mood * 18}%, var(--bg-surface-subtle))` : undefined;
function describe(mark: { mood: number; energy: number } | undefined) {
  if (!mark?.mood && !mark?.energy) return 'no check-in';
  return [
    mark.mood && `mood ${moods[mark.mood - 1]?.toLowerCase()}`,
    mark.energy && `energy ${energies[mark.energy - 1]?.toLowerCase()}`,
  ]
    .filter(Boolean)
    .join(', ');
}
function Calendar({ day, set }: { day: LocalDateString; set: (d: LocalDateString) => void }) {
  const { repo, profile, weekStart } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const [month, show] = useState(day.slice(0, 7));
  const marks =
    useList<Moods>(repo, `users/${profile.uid}/journalRollups`, { id: month }, 1)[0]?.marks ?? {};
  const first = assertLocalDate(`${month}-01`);
  const lead = Array.from({ length: 7 }, (_, i) => addDays(monday(first, weekStart), i));
  const blanks = lead.filter((d) => d < first);
  const dates = Array.from({ length: daysInMonth(month) }, (_, i) => addDays(first, i));
  return (
    <section className="panel" aria-label="Journal calendar">
      <div className="line">
        <button
          type="button"
          className="action"
          aria-label="Previous month"
          onClick={() => show(shiftMonth(month, -1))}
        >
          ←
        </button>
        <h2 className="grow text-center" aria-live="polite">
          {monthTitle(month)}
        </h2>
        <button
          type="button"
          className="action"
          aria-label="Next month"
          disabled={month >= today.slice(0, 7)}
          onClick={() => show(shiftMonth(month, 1))}
        >
          →
        </button>
      </div>
      <div className="month">
        {lead.map((d) => (
          <span className="quiet" key={d} aria-hidden="true">
            {format(d, undefined, { weekday: 'narrow' })}
          </span>
        ))}
        {blanks.map((d) => (
          <span key={d} />
        ))}
        {dates.map((d) => (
          <button
            type="button"
            key={d}
            disabled={d > today}
            aria-pressed={d === day}
            aria-label={`${format(d, undefined, { dateStyle: 'full' })}, ${describe(marks[d])}`}
            onClick={() => set(d)}
          >
            {Number(d.slice(8))}
            <i className="dot" style={{ background: shade(marks[d]?.mood ?? 0) }} />
          </button>
        ))}
      </div>
      <p className="quiet">A deeper dot is a brighter day.</p>
    </section>
  );
}
/** Costs two reads, and only when the page is open. */
function Before({ today }: { today: LocalDateString }) {
  const { repo, profile } = useSpace();
  const [pages, set] = useState<{ label: string; page: DayPage }[]>([]);
  const uid = profile.uid;
  useEffect(() => {
    let live = true;
    const dates = [
      ['A month ago', addMonths(today, -1)],
      ['Six months ago', addMonths(today, -6)],
      ['A year ago', addMonths(today, -12)],
    ] as const;
    void Promise.all(
      dates.map(async ([label, day]) => {
        const item = await repo
          .read<Item<DayPage>>(`users/${uid}/modules/journal/items/${day}`)
          .catch(() => null);
        const page = item && !item.deletedAt ? item.payload : null;
        return page && (page.line || page.body) ? { label, page } : null;
      }),
    ).then((rows) => {
      if (live) set(rows.filter((r) => r !== null));
    });
    return () => {
      live = false;
    };
  }, [repo, uid, today]);
  return pages.map(({ label, page }) => (
    <section className="panel" key={label}>
      <span className="eyebrow">{label}</span>
      <strong>{page.line || format(page.day)}</strong>
      {page.body && <Prose brief body={page.body.slice(0, 600)} />}
    </section>
  ));
}
function WeekForm({
  item,
  path,
  lines,
}: {
  item: Item<WeekPage>;
  path: string;
  lines: DigestLine[] | null;
}) {
  const { row, status, patch, flush } = useDraft<WeekPage>(item, path, { place: 'your journal' });
  const { answers } = row.payload;
  return (
    <div
      className="stack"
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void flush();
      }}
    >
      <section className="panel">
        <h2>What happened</h2>
        {lines === null ? (
          <p className="quiet">Gathering your week…</p>
        ) : lines.length ? (
          lines.map((l) => (
            <div key={l.pluginId} className="rule">
              <strong>{l.headline}</strong>
              {l.highlights.map((h) => (
                <span className="block quiet" key={h}>
                  {h}
                </span>
              ))}
            </div>
          ))
        ) : (
          <p className="quiet">A quiet week in your other modules. That counts too.</p>
        )}
      </section>
      <section className="panel">
        {weekQuestions.map((question, i) => (
          <label className="field" key={question}>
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
        <p className="quiet" role="status">
          {status === 'Saved' && !row.revision ? 'Private to you' : status}
        </p>
      </section>
    </div>
  );
}
function Week({ today }: { today: LocalDateString }) {
  const session = useSpace();
  const uid = session.profile.uid;
  const [start, set] = useState(monday(today));
  const [lines, gather] = useState<DigestLine[] | null>(null);
  const latest = monday(today);
  const path = `users/${uid}/modules/journal/items`;
  const { ready, doc } = useOne<Item<WeekPage>>(path, `w_${start}`);
  // Gathers once per week shown, not on every render of the session.
  useEffect(() => {
    let live = true;
    gather(null);
    void weeklyDigest(session, start).then((rows) => {
      if (live) gather(rows);
    });
    return () => {
      live = false;
    };
  }, [start]);
  return (
    <>
      <div className="line">
        <button
          type="button"
          className="action"
          aria-label="Week before"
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
          aria-label="Week after"
          disabled={start >= latest}
          onClick={() => set(addDays(start, 7))}
        >
          →
        </button>
      </div>
      {ready && (
        <WeekForm key={start} path={path} item={doc ?? blankWeek(uid, start)} lines={lines} />
      )}
    </>
  );
}
function Year({ today, open }: { today: LocalDateString; open: (d: LocalDateString) => void }) {
  const { repo, profile } = useSpace();
  const uid = profile.uid;
  const [year, set] = useState(Number(today.slice(0, 4)));
  const [marks, load] = useState<Moods['marks']>({});
  const [month, choose] = useState('');
  const [pages, read] = useState<Entry[]>();
  useEffect(() => {
    let live = true;
    load({});
    void Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        repo
          .read<Moods>(`users/${uid}/journalRollups/${year}-${String(i + 1).padStart(2, '0')}`)
          .catch(() => null),
      ),
    ).then((docs) => {
      if (live) load(Object.assign({}, ...docs.map((d) => d?.marks)));
    });
    return () => {
      live = false;
    };
  }, [repo, uid, year]);
  const days = Object.values(marks).filter((m) => m.mood > 0);
  async function readMonth(value: string) {
    choose(value);
    read(undefined);
    if (!value) return;
    const rows = await collect<Item<Entry>>(repo, `users/${uid}/modules/journal/items`, {
      'payload.month': value,
      deletedAt: null,
    }).catch(() => []);
    read(rows.map((r) => r.payload).sort((a, b) => a.day.localeCompare(b.day)));
  }
  return (
    <>
      <section className="panel">
        <div className="line">
          <button
            type="button"
            className="action"
            aria-label="Previous year"
            onClick={() => set(year - 1)}
          >
            ←
          </button>
          <h2 className="grow text-center">{year}</h2>
          <button
            type="button"
            className="action"
            aria-label="Next year"
            disabled={year >= Number(today.slice(0, 4))}
            onClick={() => set(year + 1)}
          >
            →
          </button>
        </div>
        <section
          className="year"
          aria-label={`Moods in ${year}: ${moods.map((m, i) => `${days.filter((d) => d.mood === i + 1).length} ${m.toLowerCase()}`).join(', ')}`}
        >
          {Array.from({ length: 12 }, (_, m) => {
            const id = `${year}-${String(m + 1).padStart(2, '0')}`;
            return (
              <div key={id}>
                <span className="quiet">
                  {format(assertLocalDate(`${id}-01`), undefined, { month: 'narrow' })}
                </span>
                {Array.from({ length: daysInMonth(id) }, (_, d) => {
                  const dayStr = assertLocalDate(`${id}-${String(d + 1).padStart(2, '0')}`);
                  const mark = marks[dayStr];
                  const future = dayStr > today;
                  return (
                    <button
                      type="button"
                      key={dayStr}
                      disabled={future}
                      title={`${format(dayStr)} · ${describe(mark)}`}
                      aria-label={`Open ${format(dayStr)}, ${describe(mark)}`}
                      onClick={() => open(dayStr)}
                      style={{
                        aspectRatio: '1',
                        borderRadius: 'var(--tick)',
                        padding: 0,
                        minHeight: 0,
                        minWidth: 0,
                        cursor: future ? 'default' : 'pointer',
                        background: shade(mark?.mood ?? 0) ?? 'var(--bg-surface-subtle)',
                      }}
                    />
                  );
                })}
              </div>
            );
          })}
        </section>
        <p className="quiet">
          {days.length} {days.length === 1 ? 'day' : 'days'} with a mood, from pale for rough to
          deep for bright.
        </p>
      </section>
      <label className="field">
        Read a month
        <select value={month} onChange={(e) => void readMonth(e.target.value)}>
          <option value="">Choose a month</option>
          {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
            .filter((m) => m <= today.slice(0, 7))
            .map((m) => (
              <option key={m} value={m}>
                {monthTitle(m)}
              </option>
            ))}
        </select>
      </label>
      {month &&
        (pages === undefined ? (
          <p className="quiet">Opening {monthTitle(month)}…</p>
        ) : pages.length ? (
          pages.map((p) => (
            <article className="panel" key={p.title + p.kind}>
              <div className="line">
                <h2 className="grow">
                  {p.kind === 'week' ? `Week of ${format(p.day)}` : format(p.day)}
                </h2>
                {p.kind === 'day' && (
                  <button type="button" className="action" onClick={() => open(p.day)}>
                    Open
                  </button>
                )}
              </div>
              {p.kind === 'day' ? (
                <>
                  <span className="quiet">{describe(p)}</span>
                  {p.line && <strong>{p.line}</strong>}
                  {p.gratitude.some(Boolean) && (
                    <span className="quiet">
                      Grateful for {p.gratitude.filter(Boolean).join(', ')}
                    </span>
                  )}
                </>
              ) : (
                p.answers.map(
                  (a, i) =>
                    a && (
                      <div key={weekQuestions[i]}>
                        <span className="quiet">{weekQuestions[i]}</span>
                        <p className="whitespace-pre-wrap">{a}</p>
                      </div>
                    ),
                )
              )}
              {p.body && <Prose body={p.body} />}
            </article>
          ))
        ) : (
          <Empty>No pages in {monthTitle(month)}.</Empty>
        ))}
    </>
  );
}
export default function Journal() {
  const { mine, space, profile, context } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const [tab, view] = useState<'Day' | 'Week' | 'Year'>('Day');
  const [day, set] = useState(today);
  const showOnThisDay = featureEnabled(context('journal').settings, 'onThisDay', true);
  if (space.circle) return <Questions />;
  if (!mine) return <Empty>Journals are private. No one can open another person’s pages.</Empty>;
  return (
    <div className="page">
      <span className="eyebrow">Private to you</span>
      <div className="line">
        <h1 className="grow">
          {tab === 'Day'
            ? day === today
              ? 'How is today?'
              : format(day, undefined, { weekday: 'long', month: 'long', day: 'numeric' })
            : tab === 'Week'
              ? 'Looking back'
              : 'Your year'}
        </h1>
        <ModuleMenu pluginId="journal" />
      </div>
      <Tabs values={['Day', 'Week', 'Year'] as const} value={tab} set={view} />
      {tab === 'Day' && (
        <div className="notebooks wide">
          <div className="stack">
            <section className="panel">
              <CheckIn key={day} day={day} />
            </section>
            {day === today && showOnThisDay && <Before today={today} />}
          </div>
          <Calendar day={day} set={set} />
        </div>
      )}
      {tab === 'Week' && <Week today={today} />}
      {tab === 'Year' && (
        <Year
          today={today}
          open={(d) => {
            set(d);
            view('Day');
          }}
        />
      )}
    </div>
  );
}
