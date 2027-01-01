import { download } from '@core/backup/download';
import { useSpace } from '@core/connections/Spaces';
import { collect } from '@core/data/documents';
import type { Item } from '@core/data/items';
import type { NormalizedTimeSeriesPoint } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { Prose } from '@core/ui/Prose';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
  listDaysLocalDate as listDays,
  getWeekStartLocalDate as weekOf,
} from '@shared/dates/localDate';
import { useEffect, useMemo, useState } from 'react';
import { Bars, Trend } from '../../design-system/Charts';
import { Heat } from '../../design-system/Heat';
import { Action, Skeleton } from '../../design-system/Primitives';
import { Scatter } from '../../design-system/Scatter';
import { Empty } from '../../design-system/Surface';
import { describe, monthTitle, Turn } from './Calendar';
import {
  clockWords,
  type Entry,
  energies,
  feelingDays,
  groupNames,
  groups,
  hasPage,
  hasWords,
  type Marks,
  type Moods,
  momentsOf,
  moods,
  patience,
  plane,
  weekQuestions,
  weeksOf,
  wordsOf,
  writtenDays,
  wroteWords,
} from './engine';
import { pathIn } from './page';

const dayTitle = (day: Day) =>
  format(day, undefined, { weekday: 'long', month: 'long', day: 'numeric' });
/** One page to read, not to write on. */
function Kept({ page, open }: { page: Entry; open: (d: Day) => void }) {
  return (
    <article className="kept-page">
      <div className="line">
        <h2 className="grow">
          {page.kind === 'week' ? `Week of ${format(page.day)}` : dayTitle(page.day)}
        </h2>
        {page.kind === 'day' && (
          <Action aria-label={`Open ${format(page.day)}`} onClick={() => open(page.day)}>
            Open
          </Action>
        )}
      </div>
      {page.conflictOf && <p className="quiet">A second version of this page.</p>}
      {page.kind === 'day' ? (
        <>
          {momentsOf(page).map((m) => (
            <div key={m.id}>
              <p className="quiet">
                {[clockWords(m.at), describe(m), m.feelings?.join(', ')]
                  .filter((part) => part && part !== 'no page')
                  .join(' · ')}
              </p>
              {m.text && (
                <p className="lead pre" dir="auto">
                  {m.text}
                </p>
              )}
            </div>
          ))}
          {page.answers?.map(
            (a) =>
              a.text.trim() && (
                <div key={a.id}>
                  <h3 className="eyebrow">{a.question}</h3>
                  <p className="record-text">{a.text}</p>
                </div>
              ),
          )}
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
function Days({ days, open }: { days: Day[]; open: (d: Day) => void }) {
  return (
    <div className="chips">
      {days.map((d) => (
        <Action key={d} onClick={() => open(d)}>
          {format(d, undefined, { month: 'short', day: 'numeric' })}
        </Action>
      ))}
    </div>
  );
}
const named = (names: readonly string[]) => (v: number) =>
  Number.isInteger(v)
    ? (names[v - 1] ?? '')
    : v.toLocaleString(undefined, { maximumFractionDigits: 1 });
const enough = 7;
const pattern = 21;
function Patterns({ marks, last, open }: { marks: Marks; last: Day; open: (d: Day) => void }) {
  const { weekStart } = useSpace();
  const [word, choose] = useState('');
  const { rated, corners, finding } = useMemo(() => plane(marks), [marks]);
  const weeks = useMemo(
    () =>
      weeksOf(
        marks,
        (d) => weekOf(d, weekStart),
        (d) => addDays(d, 7),
      ),
    [marks, weekStart],
  );
  const words = useMemo(() => feelingDays(marks), [marks]);
  const moody = Object.values(marks).filter((m) => m.mood).length;
  if (moody < enough) return <p className="quiet">{patience(moody, enough)}</p>;
  const recent = addDays(last, -30);
  const [widest] = [...weeks].sort((a, b) => b.high - b.low - (a.high - a.low));
  const [top] = words;
  const found = words.find((w) => w.word === word);
  return (
    <>
      {rated >= enough && (
        <section className="chapter stack">
          <Scatter
            label="Mood and energy"
            finding={finding}
            points={Object.entries(marks).flatMap(([day, m]) =>
              m.mood && m.energy
                ? [
                    {
                      id: day,
                      x: m.mood,
                      y: m.energy,
                      label: format(day as Day),
                      recent: day > recent,
                    },
                  ]
                : [],
            )}
            x={{ label: 'Mood', format: named(moods), min: 0.5, max: 5.5 }}
            y={{ label: 'Energy', format: named(energies), min: 0.5, max: 5.5 }}
            quadrants={[groupNames.tense, groupNames.bright, groupNames.low, groupNames.calm]}
            recentLabel="Last 30 days"
            open={(id) => open(id as Day)}
          />
          <div className="stack">
            {groups.map((g) =>
              corners[g].length ? (
                <details className="disclosure" key={g}>
                  <summary>
                    {groupNames[g]} · {corners[g].length}
                  </summary>
                  <Days days={[...corners[g]].reverse()} open={open} />
                </details>
              ) : null,
            )}
          </div>
        </section>
      )}
      {moody < pattern ? (
        <p className="quiet">{patience(moody, pattern)}</p>
      ) : (
        <>
          <section className="chapter">
            <Trend
              label="Weeks"
              finding={
                widest && widest.high > widest.low
                  ? `The widest week began on ${format(widest.start)}: from ${moods[widest.low - 1]?.toLowerCase()} to ${moods[widest.high - 1]?.toLowerCase()}.`
                  : 'Every week stayed at one mood.'
              }
              by="Week"
              labels={weeks.map((w) =>
                format(w.start, undefined, { month: 'short', day: 'numeric' }),
              )}
              series={[
                { id: 'mood', label: 'Average mood', slot: 1, values: weeks.map((w) => w.average) },
              ]}
              band={weeks.map((w) => (w.days ? { low: w.low, high: w.high } : null))}
              bandLabel="Lowest to highest"
              format={named(moods)}
              open={(i) => weeks[i] && open(weeks[i].start)}
            />
          </section>
          {top && (
            <section className="chapter stack">
              <h2>Feelings</h2>
              <p className="finding">
                Chosen most often: {top.word}, on {top.days.length}{' '}
                {top.days.length === 1 ? 'day' : 'days'}.
              </p>
              <Bars
                rows={words.slice(0, 10).map((w) => ({
                  id: w.word,
                  label: w.word,
                  value: w.days.length,
                  open: () => choose(word === w.word ? '' : w.word),
                }))}
                format={(n) => `${n} ${n === 1 ? 'day' : 'days'}`}
              />
              {found && (
                <section aria-label={`Days with ${found.word}`} className="stack tight">
                  <h3 className="eyebrow">{found.word}</h3>
                  <Days days={found.days} open={open} />
                </section>
              )}
            </section>
          )}
          <Sleep marks={marks} last={last} />
        </>
      )}
    </>
  );
}
/** Only here, only in one's own space, and only when Body is on. Read when it is opened. */
function Sleep({ marks, last }: { marks: Marks; last: Day }) {
  const { mine, configs } = useSpace();
  const [open, show] = useState(false);
  if (!mine || !configs.some((c) => c.pluginId === 'body' && c.enabled)) return null;
  return (
    <details className="disclosure" onToggle={(e) => show(e.currentTarget.open)}>
      <summary>Sleep beside mood</summary>
      {open && <SleepLines marks={marks} last={last} />}
    </details>
  );
}
function SleepLines({ marks, last }: { marks: Marks; last: Day }) {
  const { registry, context } = useSpace();
  const [nights, set] = useState<NormalizedTimeSeriesPoint[]>();
  const from = [addDays(last, -59), `${last.slice(0, 4)}-01-01` as Day].sort()[1] as Day;
  useEffect(() => {
    let live = true;
    const source = registry.getById('body')?.analyticsProvider;
    void Promise.resolve(
      source?.getTimeSeries(context('body'), { startDate: from, endDate: last }) ?? [],
    ).then(
      (all) => live && set(all.find((s) => s.seriesId === 'body.sleep')?.points ?? []),
      () => live && set([]),
    );
    return () => {
      live = false;
    };
  }, [from, last]);
  if (!nights) return <Skeleton label="Looking for your nights…" shape="reading" />;
  const days = listDays(from, last);
  const slept = new Map(nights.map((n) => [n.date as string, n.value]));
  const hours = (v: number) => `${v.toLocaleString(undefined, { maximumFractionDigits: 1 })} h`;
  const both = days.filter((d) => slept.has(d) && marks[d]?.mood).length;
  return (
    <Trend
      label="Sleep beside mood"
      finding="Not a cause. Just side by side."
      need={both < enough ? 'There are too few days with both a night and a mood here.' : undefined}
      labels={days.map((d) => format(d, undefined, { month: 'short', day: 'numeric' }))}
      scales="own"
      format={hours}
      series={[
        {
          id: 'sleep',
          label: 'Sleep',
          slot: 3,
          values: days.map((d) => slept.get(d) ?? null),
          format: hours,
        },
        {
          id: 'mood',
          label: 'Mood',
          slot: 1,
          values: days.map((d) => marks[d]?.mood || null),
          format: named(moods),
        },
      ]}
    />
  );
}
/** What a full or a pale square means, and how many days there were of each. No mood ranks first. */
function MoodKey({ days, marks }: { days: Day[]; marks: Marks }) {
  const counts = moods.map((_, i) => days.filter((d) => marks[d]?.mood === i + 1).length);
  return (
    <div className="mood-key">
      <ul>
        {moods.map((name, i) => (
          <li key={name}>
            <i className="mood-ink" data-mood={i + 1} aria-hidden="true" />
            <span>{name}</span>
            <small>
              {counts[i]} {counts[i] === 1 ? 'day' : 'days'}
            </small>
          </li>
        ))}
      </ul>
      <p className="quiet">The fuller a square, the brighter the mood.</p>
    </div>
  );
}
/** The pages of some months, oldest first. */
async function pagesOf(repo: Parameters<typeof collect>[0], uid: string, months: string[]) {
  const rows = await Promise.all(
    months.map((m) =>
      collect<Item<Entry>>(repo, pathIn(`users/${uid}`), { 'payload.month': m, deletedAt: null }),
    ),
  );
  return rows.flat().sort((a, b) => a.payload.day.localeCompare(b.payload.day));
}
export function Year({
  year,
  today,
  set,
  open,
}: {
  year: number;
  today: Day;
  set: (year: number) => void;
  open: (d: Day) => void;
}) {
  const { repo, profile } = useSpace();
  const { uid, displayName, timezone } = profile;
  const [marks, load] = useState<Marks>();
  const [month, choose] = useState('');
  const [pages, read] = useState<Entry[] | 'failed'>();
  const [binding, bind] = useState(false);
  const thisYear = Number(today.slice(0, 4));
  const last = year < thisYear ? assertLocalDate(`${year}-12-31`) : today;
  const months = Array.from(
    { length: Number(last.slice(5, 7)) },
    (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`,
  );
  const wanted = months.join();
  useEffect(() => {
    let live = true;
    load(undefined);
    choose('');
    void Promise.all(
      wanted
        .split(',')
        .map((m) =>
          repo.read<Moods>(`users/${uid}/journalRollups/${m}`, 300_000).catch(() => null),
        ),
    ).then((docs) => {
      if (live) load(Object.assign({}, ...docs.map((d) => d?.marks)));
    });
    return () => {
      live = false;
    };
  }, [repo, uid, wanted]);
  const range = useMemo(() => listDays(assertLocalDate(`${year}-01-01`), last), [year, last]);
  async function readMonth(value: string) {
    choose(value);
    read(undefined);
    if (!value) return;
    const rows = await pagesOf(repo, uid, [value]).catch(() => undefined);
    read(rows?.map((r) => r.payload) ?? 'failed');
  }
  /** One file to open and print. It is made here and goes nowhere. */
  async function book() {
    bind(true);
    try {
      const used = [...new Set(Object.keys(marks ?? {}).map((d) => d.slice(0, 7)))];
      const [rows, { buildPrintableLifeBookHtml }] = await Promise.all([
        pagesOf(repo, uid, used),
        import('@core/backup/sovereignExport'),
      ]);
      const items = rows
        .filter((r) => wordsOf(r.payload) || r.payload.kind === 'day')
        .map((r) => ({
          ...r,
          payload: {
            title:
              r.payload.kind === 'week'
                ? `Week of ${format(r.payload.day)}`
                : dayTitle(r.payload.day),
            day: r.payload.day,
            body: [
              describe(marks?.[r.payload.day]).replace(/(, )?written|no page/, ''),
              wordsOf(r.payload),
            ]
              .filter((part, i) => part && (i || r.payload.kind === 'day'))
              .join('\n\n'),
          },
        }));
      const archive = {
        exportedAt: new Date().toISOString(),
        data: { profile: { displayName, timezone }, plugins: { journal: { records: { items } } } },
      } as unknown as Parameters<typeof buildPrintableLifeBookHtml>[0];
      download(
        `trifena-journal-${year}.html`,
        buildPrintableLifeBookHtml(archive),
        'text/html;charset=utf-8',
      );
      useShellStore
        .getState()
        .pushToast({ message: `Your pages of ${year} are in one file. Open it to print.` });
    } catch {
      useShellStore.getState().pushToast({
        message: 'The book needs a connection to gather its pages.',
        tone: 'warning',
      });
    } finally {
      bind(false);
    }
  }
  const has = !!marks && Object.values(marks).some(hasPage);
  return (
    <>
      <section className="chapter year-folio" aria-label="Year of moods">
        <Turn
          title={year}
          backLabel="Previous year"
          nextLabel="Next year"
          back={() => set(year - 1)}
          next={year < thisYear ? () => set(year + 1) : undefined}
        />
        {marks ? (
          <div className="year-tapestry">
            <Heat
              label={`Your days in ${year}`}
              finding={wroteWords(writtenDays(marks, `${year}-01-01`, last), String(year))}
              layout="year"
              steps={5}
              range={range}
              values={range.map((d) => (marks[d]?.mood ? (marks[d]?.mood ?? 0) / 5 : null))}
              marks={range.filter((d) => hasWords(marks[d]))}
              keys={{ marks: 'Written' }}
              say={(d) => describe({ ...marks[d], w: false })}
              onOpen={open}
            />
            <MoodKey days={range} marks={marks} />
          </div>
        ) : (
          <Skeleton label="Opening your year…" shape="reading" />
        )}
      </section>
      {marks && has && <Patterns marks={marks} last={last} open={open} />}
      <section className="chapter month-reader stack">
        <div className="chapter-line">
          <h2>Read a month</h2>
          {has && (
            <Action disabled={binding} onClick={() => void book()}>
              {binding ? 'Gathering pages…' : `Book of ${year}`}
            </Action>
          )}
        </div>
        <select
          className="input"
          aria-label="Read a month"
          value={month}
          onChange={(e) => void readMonth(e.target.value)}
        >
          <option value="">Choose a month</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {monthTitle(m)}
            </option>
          ))}
        </select>
        {month &&
          (pages === undefined ? (
            <Skeleton label={`Opening ${monthTitle(month)}…`} shape="reading" />
          ) : pages === 'failed' ? (
            <p className="quiet" role="status">
              These pages are not on this device. Connect once and choose the month again.
            </p>
          ) : pages.length ? (
            pages.map((p) => <Kept key={p.title + p.kind} page={p} open={open} />)
          ) : (
            <Empty motif="lantern">
              <h2>A quiet month.</h2>
              <p>No pages in {monthTitle(month)}.</p>
            </Empty>
          ))}
      </section>
    </>
  );
}
