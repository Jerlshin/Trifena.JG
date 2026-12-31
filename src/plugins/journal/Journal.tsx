import { useList, useSpace } from '@core/connections/Spaces';
import { collect } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { type DigestLine, weeklyDigest } from '@core/insights/digest';
import { useRoomVerbs } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Prose } from '@core/ui/Prose';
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
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Tabs } from '../../design-system/Surface';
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
function describe(mark: { mood: number; energy: number } | undefined) {
  if (!mark?.mood && !mark?.energy) return 'no check-in';
  return [
    mark.mood && `mood ${moods[mark.mood - 1]?.toLowerCase()}`,
    mark.energy && `energy ${energies[mark.energy - 1]?.toLowerCase()}`,
  ]
    .filter(Boolean)
    .join(', ');
}
/** Back, a title, and forward. The title is spoken again whenever it changes. */
function Turn({
  title,
  back,
  next,
  backLabel,
  nextLabel,
}: {
  title: ReactNode;
  back: () => void;
  next?: () => void;
  backLabel: string;
  nextLabel: string;
}) {
  return (
    <div className="line turn">
      <Action tone="ghost" aria-label={backLabel} onClick={back}>
        <ArrowLeft size={18} aria-hidden="true" />
      </Action>
      <h2 className="grow" aria-live="polite">
        {title}
      </h2>
      <Action tone="ghost" aria-label={nextLabel} disabled={!next} onClick={next}>
        <ArrowRight size={18} aria-hidden="true" />
      </Action>
    </div>
  );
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
    <section className="leaf plain calendar-card" aria-label="Journal calendar">
      <Turn
        title={monthTitle(month)}
        backLabel="Previous month"
        nextLabel="Next month"
        back={() => show(shiftMonth(month, -1))}
        {...(month < today.slice(0, 7) ? { next: () => show(shiftMonth(month, 1)) } : {})}
      />
      <div className="month-page">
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
            <i className="dot mood-ink" data-mood={marks[d]?.mood || undefined} />
          </button>
        ))}
      </div>
      <p className="quiet">A deeper dot is a brighter day.</p>
    </section>
  );
}
/** Costs three reads, and only when the page is open. */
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
    <section className="record-block" key={label}>
      <h2 className="eyebrow">{label}</h2>
      <p className="memory">{page.line || format(page.day)}</p>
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
      className="spread"
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void flush();
      }}
    >
      <section className="stack" aria-label="Your reflections">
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
        <p className="quiet" role="status">
          {status === 'Saved' && !row.revision ? 'Private to you' : status}
        </p>
      </section>
      <section className="leaf">
        <h3 className="eyebrow">What happened</h3>
        {lines === null ? (
          <p className="quiet">Gathering your week…</p>
        ) : lines.length ? (
          lines.map((l) => (
            <div key={l.pluginId}>
              <strong>{l.headline}</strong>
              {l.highlights.map((h) => (
                <p className="quiet" key={h}>
                  {h}
                </p>
              ))}
            </div>
          ))
        ) : (
          <p className="quiet">A quiet week in your other modules. That counts too.</p>
        )}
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
      <Turn
        title={`${format(start, undefined, { month: 'short', day: 'numeric' })} to ${format(addDays(start, 6), undefined, { month: 'short', day: 'numeric' })}`}
        backLabel="Week before"
        nextLabel="Week after"
        back={() => set(addDays(start, -7))}
        {...(start < latest ? { next: () => set(addDays(start, 7)) } : {})}
      />
      {ready ? (
        <WeekForm key={start} path={path} item={doc ?? blankWeek(uid, start)} lines={lines} />
      ) : (
        <Skeleton label="Opening your week…" shape="reading" />
      )}
    </>
  );
}
/** 365 days with one tab stop. Arrows move by a day, or by a month, and Enter opens the page. */
function YearMap({
  year,
  marks,
  today,
  open,
}: {
  year: number;
  marks: Moods['marks'];
  today: LocalDateString;
  open: (d: LocalDateString) => void;
}) {
  const map = useRef<HTMLFieldSetElement>(null);
  const last = `${year}-12-31` < today ? assertLocalDate(`${year}-12-31`) : today;
  const [at, look] = useState(last);
  const day = at.startsWith(String(year)) ? at : last;
  const [near, hover] = useState<LocalDateString>();
  const counts = moods.map(
    (m, i) => `${Object.values(marks).filter((d) => d.mood === i + 1).length} ${m.toLowerCase()}`,
  );
  function move(e: KeyboardEvent) {
    const step = {
      ArrowLeft: () => addDays(day, -1),
      ArrowRight: () => addDays(day, 1),
      ArrowUp: () => addMonths(day, -1),
      ArrowDown: () => addMonths(day, 1),
    }[e.key];
    if (!step) return;
    e.preventDefault();
    const next = step();
    if (!next.startsWith(String(year)) || next > last) return;
    look(next);
    map.current?.querySelector<HTMLElement>(`[data-day="${next}"]`)?.focus();
  }
  return (
    <>
      <fieldset
        ref={map}
        className="year-map"
        aria-label={`Moods in ${year}: ${counts.join(', ')}`}
        onKeyDown={move}
        onPointerLeave={() => hover(undefined)}
      >
        {Array.from({ length: 12 }, (_, m) => {
          const id = `${year}-${String(m + 1).padStart(2, '0')}`;
          return (
            <div key={id}>
              <span aria-hidden="true">
                {format(assertLocalDate(`${id}-01`), undefined, { month: 'narrow' })}
              </span>
              {Array.from({ length: daysInMonth(id) }, (_, d) => {
                const date = assertLocalDate(`${id}-${String(d + 1).padStart(2, '0')}`);
                return (
                  <button
                    type="button"
                    key={date}
                    data-day={date}
                    className="mood-ink"
                    data-mood={marks[date]?.mood || undefined}
                    tabIndex={date === day ? 0 : -1}
                    disabled={date > today}
                    aria-label={`Open ${format(date)}, ${describe(marks[date])}`}
                    onFocus={() => look(date)}
                    onPointerEnter={() => hover(date)}
                    onClick={() => open(date)}
                  />
                );
              })}
            </div>
          );
        })}
      </fieldset>
      <p className="quiet" aria-hidden="true">
        {format(near ?? day, undefined, { dateStyle: 'full' })}, {describe(marks[near ?? day])}
      </p>
    </>
  );
}
function Page({ page, open }: { page: Entry; open: (d: LocalDateString) => void }) {
  return (
    <article className="kept-page">
      <div className="line">
        <h2 className="grow">
          {page.kind === 'week'
            ? `Week of ${format(page.day)}`
            : format(page.day, undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
        </h2>
        {page.kind === 'day' && (
          <Action aria-label={`Open ${format(page.day)}`} onClick={() => open(page.day)}>
            Open
          </Action>
        )}
      </div>
      {page.kind === 'day' ? (
        <>
          <p className="quiet">{describe(page)}</p>
          {page.line && <p className="lead">{page.line}</p>}
          {page.gratitude.some(Boolean) && (
            <p className="quiet">Grateful for {page.gratitude.filter(Boolean).join(', ')}</p>
          )}
        </>
      ) : (
        page.answers.map(
          (a, i) =>
            a && (
              <div key={weekQuestions[i]}>
                <h3 className="eyebrow">{weekQuestions[i]}</h3>
                <p className="record-text">{a}</p>
              </div>
            ),
        )
      )}
      {page.body && <Prose body={page.body} />}
    </article>
  );
}
function Year({ today, open }: { today: LocalDateString; open: (d: LocalDateString) => void }) {
  const { repo, profile } = useSpace();
  const uid = profile.uid;
  const thisYear = Number(today.slice(0, 4));
  const [year, set] = useState(thisYear);
  const [marks, load] = useState<Moods['marks']>({});
  const [month, choose] = useState('');
  const [pages, read] = useState<Entry[]>();
  useEffect(() => {
    let live = true;
    load({});
    void Promise.all(
      Array.from({ length: 12 }, (_, i) =>
        repo
          .read<Moods>(
            `users/${uid}/journalRollups/${year}-${String(i + 1).padStart(2, '0')}`,
            300_000,
          )
          .catch(() => null),
      ),
    ).then((docs) => {
      if (live) load(Object.assign({}, ...docs.map((d) => d?.marks)));
    });
    return () => {
      live = false;
    };
  }, [repo, uid, year]);
  const count = Object.values(marks).filter((m) => m.mood > 0).length;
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
      <section className="chapter year-folio" aria-label="Year of moods">
        <Turn
          title={year}
          backLabel="Previous year"
          nextLabel="Next year"
          back={() => set(year - 1)}
          {...(year < thisYear ? { next: () => set(year + 1) } : {})}
        />
        <YearMap year={year} marks={marks} today={today} open={open} />
        <div className="line mood-scale-key">
          <p className="quiet grow">
            {count} {count === 1 ? 'day' : 'days'} with a mood, from pale for rough to deep for
            bright.
          </p>
          <span className="line quiet" aria-hidden="true">
            <span>Rough</span>
            {[1, 2, 3, 4, 5].map((m) => (
              <i key={m} className="dot mood-ink" data-mood={m} />
            ))}
            <span>Bright</span>
          </span>
        </div>
      </section>
      <section className="chapter month-reader">
        <h2>Read a month</h2>
        <select
          className="input"
          aria-label="Read a month"
          value={month}
          onChange={(e) => void readMonth(e.target.value)}
        >
          <option value="">Choose a month</option>
          {Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`)
            .filter((m) => m <= today.slice(0, 7))
            .map((m) => (
              <option key={m} value={m}>
                {monthTitle(m)}
              </option>
            ))}
        </select>
        {month &&
          (pages === undefined ? (
            <Skeleton label={`Opening ${monthTitle(month)}…`} shape="reading" />
          ) : pages.length ? (
            pages.map((p) => <Page key={p.title + p.kind} page={p} open={open} />)
          ) : (
            <Empty motif="quill">
              <h2>A quiet month.</h2>
              <p>No pages in {monthTitle(month)}.</p>
            </Empty>
          ))}
      </section>
    </>
  );
}
export default function Journal() {
  const { mine, space, profile, context } = useSpace();
  const today = getTodayLocalDate(profile.timezone);
  const [tab, view] = useState<'Day' | 'Week' | 'Year'>('Day');
  const [day, set] = useState(today);
  const showOnThisDay = featureEnabled(context('journal').settings, 'onThisDay', true);

  useRoomVerbs(
    mine
      ? [
          [
            'Check in',
            () => {
              set(today);
              view('Day');
            },
          ],
          ['Reflect', () => view('Week')],
          ['Year map', () => view('Year')],
        ]
      : [],
  );
  if (space.circle) return <Questions />;
  if (!mine)
    return (
      <Empty motif="quill">
        <h1>Journals are private</h1>
        <p>No one can open another person’s pages.</p>
      </Empty>
    );
  const title = {
    Day:
      day === today
        ? 'How is today?'
        : format(day, undefined, { weekday: 'long', month: 'long', day: 'numeric' }),
    Week: 'Looking back',
    Year: 'Your year',
  }[tab];
  return (
    <div className="page broad showcase">
      <Heading title={title} kicker={`Private to you · ${format(day)}`}>
        <ModuleMenu pluginId="journal" />
      </Heading>
      <div className="page-stock">
        <Tabs values={['Day', 'Week', 'Year'] as const} value={tab} set={view} />
        {tab === 'Day' && (
          <div className="spread daybook">
            <CheckIn key={day} day={day} />
            <aside className="stack">
              <Calendar day={day} set={set} />
              {day === today && showOnThisDay && <Before today={today} />}
            </aside>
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
    </div>
  );
}
