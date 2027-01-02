import { Tip } from '@core/guide/Tip';
import { RecordFoot } from '@core/ui/Record';
import {
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { X } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Columns, Trend } from '../../design-system/Charts';
import { Stat } from '../../design-system/Figures';
import { Heat } from '../../design-system/Heat';
import { Action, Problem, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { SwitchRow } from '../../design-system/Switch';
import {
  anchorOf,
  asOf,
  byClock,
  clockParts,
  consistency,
  days,
  type Entry,
  enough,
  type Frame,
  history,
  key,
  longest,
  onBreak,
  pattern,
  ruleAt,
  ruleWords,
  seed,
  strength,
  usable,
} from './engine';
import {
  changes,
  daysOfYear,
  goalWords,
  lastDays,
  monthsFor,
  patternWords,
  pauses,
  percent,
  shortDay,
  strengthWords,
  weekdayNames,
  yearWords,
} from './figures';
import { RingButton, status } from './Row';
import { type Model, useMonths } from './useHabits';
import { progress } from './words';

/** Beside the list where there is room, and over it on a phone. */
export function Beside({
  beside,
  id,
  title,
  close,
  children,
}: {
  beside: boolean;
  id: string;
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const pane = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(null);
  const seen = useRef('');
  useEffect(() => {
    if (!beside || seen.current === id) return;
    seen.current = id;
    if (!pane.current?.contains(document.activeElement)) opener.current = document.activeElement;
    heading.current?.focus({ preventScroll: true });
  }, [beside, id]);
  // Before the page is gone, because afterwards nobody knows where the focus was.
  useLayoutEffect(() => {
    const node = pane.current;
    return () => {
      const target = opener.current;
      if (!node?.contains(document.activeElement)) return;
      if (target instanceof HTMLElement && target.isConnected)
        target.focus({ preventScroll: true });
    };
  }, []);
  if (!beside)
    return (
      <Sheet title={title} close={close}>
        {children}
      </Sheet>
    );
  return (
    <section
      ref={pane}
      className="habit-page"
      aria-label={title}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        close();
      }}
    >
      <div className="line sheet-heading">
        <h2 className="grow" tabIndex={-1} ref={heading}>
          {title}
        </h2>
        <Action tone="ghost" aria-label="Close this habit" onClick={close}>
          <X size={18} aria-hidden="true" />
        </Action>
      </div>
      {children}
    </section>
  );
}

const few = 5;
function Notes({
  h,
  points,
  model,
}: {
  h: Entry;
  points: { day: Day; note: string }[];
  model: Model;
}) {
  const [all, show] = useState(false);
  if (!points.length) return null;
  return (
    <section className="chapter" aria-label="Notes">
      <h3>Notes</h3>
      <ul className="habit-notes">
        {points.slice(0, all ? undefined : few).map(({ day, note }) => (
          <li key={day}>
            <span className="quiet">{day === model.today ? 'Today' : shortDay(day)}</span>
            <p>{note}</p>
          </li>
        ))}
      </ul>
      {points.length > few && (
        <Action
          tone="ghost"
          className="start"
          aria-label={`${all ? 'Fewer' : `All ${points.length}`} notes of ${h.payload.title}`}
          onClick={() => show(!all)}
        >
          {all ? 'Fewer' : `All ${points.length}`} notes
        </Action>
      )}
    </section>
  );
}

/** Everything about one habit: today, its strength, a year of it, its pattern and what was written. */
export function HabitPage({
  h,
  model,
  edit,
  pause,
  remind,
  more,
  go,
  close,
}: {
  h: Entry;
  model: Model;
  edit: () => void;
  pause: () => void;
  remind: () => void;
  more: () => void;
  /** Shows another day in the list. */
  go: (day: Day) => void;
  close: () => void;
}) {
  const { today } = model;
  const p = h.payload;
  const thisYear = Number(today.slice(0, 4));
  const [year, choose] = useState(thisYear);
  const [by, group] = useState<'Weekday' | 'Time noted'>('Weekday');
  const { marks, ready, failed, retry } = useMonths(model, monthsFor(year, p.start, today));
  const editable = model.canEdit(h);
  const lately = lastDays(90, p.start, today);
  const ofYear = daysOfYear(year, p.start, today);
  // This year and the last ninety days touch, so both are one stretch. An older year stands alone.
  const run = year === thisYear && ofYear.length > lately.length ? ofYear : lately;
  const frame: Frame = {
    ...model.frame,
    since: `${(run[0] ?? today).slice(0, 7)}-01` as Day,
  };
  const points = history(h, run, marks, frame);
  const recent = points.slice(-lately.length);
  const fresh = (run[0] ?? today) <= p.start;
  const values = strength(points, fresh ? 0 : seed(points)).slice(-lately.length);
  const yearly =
    year === thisYear && run === ofYear
      ? points
      : history(h, ofYear, marks, { ...frame, since: `${year}-01-01` as Day });
  const total = ofYear.reduce((n, d) => {
    const m = marks[key(h.id, d)];
    return n + (m?.recorded && !m.skip ? m.value : 0);
  }, 0);
  const rate = consistency([h], lately, marks, frame);
  const best = longest(yearly);
  const clocks = byClock(run.map((d) => marks[key(h.id, d)]));
  const timed = clocks.reduce((n, v) => n + v, 0);
  const notes = [...new Set([...run, ...ofYear])]
    .sort()
    .reverse()
    .flatMap((day) => {
      const note = marks[key(h.id, day)]?.note;
      return note ? [{ day, note }] : [];
    });
  const pausing = onBreak(p, today);
  const resting = p.state !== 'Active' || !!pausing;
  const compare = model.settings?.compare;
  const compared = Array.isArray(compare) ? (compare as string[]) : [];
  const insights = model.configs.some((c) => c.pluginId === 'analytics' && c.enabled);
  const years = Array.from(
    { length: Math.max(1, thisYear - Number(p.start.slice(0, 4)) + 1) },
    (_, i) => thisYear - i,
  );
  const states = new Map(yearly.map((x) => [x.day, x.state]));
  const say = (d: Day) => {
    const state = states.get(d) ?? 'none';
    const mark = marks[key(h.id, d)];
    if (state === 'rest') return 'Resting';
    if (state === 'break') return 'On a break';
    if (state === 'none') return 'Not planned';
    if (state === 'free') return 'Not needed';
    const words = mark && progress(asOf(p, d), mark);
    return [words || (state === 'kept' ? 'Kept' : 'Not kept'), mark?.note]
      .filter(Boolean)
      .join(', ');
  };
  const labels = lately.map(shortDay);
  const ground = { labels, notes: changes(p, lately), shade: pauses(recent) };

  return (
    <>
      <p className="quiet">
        {[ruleWords(ruleAt(p, today)), goalWords(p), anchorOf(h) !== 'Anytime' && anchorOf(h)]
          .filter(Boolean)
          .join(' · ')}
        {p.cue && model.on('cues') && `. After ${p.cue}`}
      </p>
      {model.canLog && !resting && (
        <div className="habit-now">
          <RingButton h={h} d={today} model={model} size={72} />
          <p className="grow">
            <strong>Today</strong>
            <span className="quiet">{status(h, today, model)}</span>
          </p>
          <Action onClick={more}>Log</Action>
        </div>
      )}
      {resting && (
        <div className="leaf">
          <p>
            {p.state === 'Archived'
              ? 'Put away. Its history stays here.'
              : pausing
                ? status(h, today, model)
                : 'Paused.'}
          </p>
          {editable && (
            <Action className="start" onClick={() => model.resume(h)}>
              {p.state === 'Archived' ? 'Take it up again' : 'End the break'}
            </Action>
          )}
        </div>
      )}
      {editable && (
        <div className="line habit-care">
          <Action tone="ghost" onClick={edit}>
            Edit
          </Action>
          {!resting && (
            <Action tone="ghost" onClick={pause}>
              Take a break
            </Action>
          )}
          {!resting && (
            <Action tone="ghost" onClick={remind}>
              Put it in your calendar
            </Action>
          )}
          {p.state !== 'Archived' && (
            <Action tone="ghost" onClick={() => model.archive(h)}>
              Put away
            </Action>
          )}
        </div>
      )}
      {!model.canLog ? (
        <Empty motif="sprouts">
          What was noted stays with each person. Totals are under Together.
        </Empty>
      ) : failed ? (
        <Problem retry={retry}>
          The earlier months could not be read. What you noted today is safe.
        </Problem>
      ) : !ready ? (
        <Skeleton label="Opening its history…" shape="widget" />
      ) : (
        <>
          <div className="stats habit-figures">
            {model.on('strength') && (
              <Stat
                label="Strength"
                tip={<Tip about="habits.strength" name="strength" />}
                value={String(Math.round(values.at(-1) ?? 0))}
                note="From 0 to 100"
              />
            )}
            <Stat
              label="Kept lately"
              value={rate === null ? 'No days yet' : percent(rate)}
              note="Of what was planned in 90 days"
            />
            <Stat
              label="Longest run"
              value={`${best} ${best === 1 ? 'day' : 'days'}`}
              note={`In ${year}, rests left out`}
            />
          </div>
          <section
            className="chapter"
            aria-label={model.on('strength') ? 'Strength' : 'Share kept'}
          >
            {model.on('strength') ? (
              <Trend
                {...ground}
                label="Strength in the last 90 days"
                finding={strengthWords(values)}
                need={usable(recent) < 7 ? 'Strength shows after a week of days.' : undefined}
                series={[{ id: 'strength', label: 'Strength', slot: 'water', values }]}
                format={(v) => String(Math.round(v))}
              />
            ) : (
              <Trend
                {...ground}
                label="Share kept over seven days"
                finding={rate === null ? undefined : `Kept ${percent(rate)} of what was planned.`}
                need={usable(recent) < 7 ? 'A line shows after a week of days.' : undefined}
                series={[
                  {
                    id: 'share',
                    label: 'Kept in seven days',
                    slot: 'water',
                    values: lately.map((d) => {
                      const share = consistency([h], days(d, 7), marks, frame);
                      return share === null ? null : share * 100;
                    }),
                  },
                ]}
                format={(v) => `${Math.round(v)}%`}
              />
            )}
          </section>
          <section className="chapter" aria-label="Day by day">
            {years.length > 1 && (
              <label className="field habit-year">
                <span className="sr-only">Year</span>
                <select value={year} onChange={(e) => choose(Number(e.target.value))}>
                  {years.map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
            )}
            <Heat
              label={`${p.title} in ${year}`}
              finding={yearWords(p, yearly, total, year)}
              layout="weeks"
              steps={3}
              range={ofYear}
              values={yearly.map((x) => (x.state === 'free' ? null : x.credit))}
              breaks={yearly.flatMap((x) =>
                x.state === 'break' || x.state === 'rest' ? [x.day] : [],
              )}
              marks={notes.map((n) => n.day)}
              keys={{ breaks: 'Rest or break', marks: 'With a note' }}
              say={say}
              onOpen={go}
            />
          </section>
          <section className="chapter" aria-label="Pattern">
            <Tabs values={['Weekday', 'Time noted'] as const} value={by} set={group} />
            {by === 'Weekday' ? (
              <Columns
                label="Share kept on each weekday"
                by="Weekday"
                finding={patternWords(points)}
                need={usable(points) < enough ? 'A pattern appears after four weeks.' : undefined}
                labels={weekdayNames.map((n) => n.slice(0, 3))}
                series={[
                  {
                    id: 'share',
                    label: 'Kept',
                    slot: 1,
                    values: pattern(points).map((v) => (v === null ? null : Math.round(v * 100))),
                  },
                ]}
                format={(v) => `${Math.round(v)}%`}
              />
            ) : (
              <Columns
                label="Check-ins by the time they were noted"
                by="Time of day"
                finding={`Most of them were noted ${(clockParts[clocks.indexOf(Math.max(...clocks))]?.[0] ?? '').toLowerCase()}.`}
                need={
                  timed < 14
                    ? 'Times are kept from now on. A pattern appears after two weeks of them.'
                    : undefined
                }
                labels={clockParts.map(([name]) => name)}
                series={[{ id: 'times', label: 'Check-ins', slot: 1, values: clocks }]}
                format={(v) => String(Math.round(v))}
              />
            )}
          </section>
          <Notes h={h} points={notes} model={model} />
        </>
      )}
      {(p.breaks?.length ?? 0) > 0 && (
        <section className="chapter" aria-label="Breaks">
          <Tip about="habits.rest" name="breaks">
            <h3>Breaks</h3>
          </Tip>
          <ul className="habit-notes">
            {[...(p.breaks ?? [])].reverse().map((b) => (
              <li key={b.from}>
                <span className="quiet">
                  {format(b.from, undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
                  {b.to
                    ? ` to ${format(assertLocalDate(b.to), undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
                    : ', still going on'}
                </span>
                {b.reason && <p>{b.reason}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
      {model.mine && insights && model.updateModuleSettings && (
        <SwitchRow
          title="Compare it in Insights"
          note="Gives this habit a line of its own there."
          label={`Compare ${p.title} in Insights`}
          checked={compared.includes(h.id)}
          set={(on) =>
            void model.updateModuleSettings?.('habits', {
              ...model.settings,
              compare: on ? [...compared, h.id] : compared.filter((id) => id !== h.id),
            })
          }
        />
      )}
      <RecordFoot model={model} item={h} plugin="habits" sharing={!model.mine} close={close} />
    </>
  );
}
