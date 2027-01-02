import { Tip } from '@core/guide/Tip';
import { cashShort } from '@core/ui/cash';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { useEffect, useMemo, useState } from 'react';
import { type Note, Trend } from '../../design-system/Charts';
import { Heat } from '../../design-system/Heat';
import { Runway } from '../../design-system/Runway';
import { useMedia } from '../../design-system/useMedia';
import {
  aimOf,
  amount,
  bare,
  besidePace,
  count,
  currencyOf,
  daysAlong,
  daysTaken,
  drawn,
  type Entry,
  endOf,
  evenly,
  forecast,
  forecastWords,
  fromOf,
  type Goal,
  isCounted,
  isKept,
  type KeptWeek,
  levelOn,
  type Point,
  pathOf,
  remembers,
  runwayOf,
  scaleOf,
  stampedOn,
  standing,
  sumIn,
  unknownUntil,
  type Verdict,
  weeksOf,
  weeksWords,
} from './engine';
import { isNow, type Reading, type Row, readDays, readWeeks } from './reading';
import type { History, Model } from './useGoals';

export const short = (day: Day, year = false) =>
  format(day, undefined, {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' } : {}),
  });
/** What someone decided, as it stands on the path and in the history. */
export const verdicts: Record<Verdict, string> = {
  kept: 'Kept',
  changed: 'Changed',
  rested: 'Set down to rest',
  'let go': 'Let go',
};
const ticksOf = (goal: Goal) => (value: number) => {
  const currency = currencyOf(goal);
  return currency ? cashShort(value, currency) : count(value, scaleOf(goal));
};
/** Zero says little about a weight or a number that began somewhere else. */
const scaleFrom = (goal: Goal) => (fromOf(goal) ? 'data' : 'zero');

/** Something another module can tell about earlier days. It is asked again when its records change. */
function useAsked<T>(model: Model, key: string, ask: () => Promise<T>) {
  const [found, set] = useState<{ key: string; value: T }>();
  useEffect(() => {
    if (!key) return;
    let live = true;
    void ask().then(
      (value) => live && set({ key, value }),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [key, model.index, model.settled, model.allReady]);
  return found && found.key === key ? found.value : undefined;
}

export interface Way {
  /** The goal as it is drawn. One without a number counts its milestones. */
  goal: Goal;
  entries: readonly Entry[];
  days: Day[];
  points: Point[];
  /** The last day it moved on. */
  end: Day;
  /** The last day whose number is known. An old number says nothing about the days after it. */
  known: Day;
  /** Until this day nobody knows how it grew. */
  gap?: Day;
}
/** Everything a goal has passed, from the best source there is. */
export function useWay(
  model: Model,
  history: History,
  row: Row,
  reading: Reading | undefined,
): Way {
  const { today, zone, c } = model;
  const { payload } = row;
  const { goal, entries } = drawn(payload, history.of(row));
  const end = endOf(goal, today);
  const last = goal.state !== 'Reached' && goal.due && goal.due > end ? goal.due : end;
  const days = useMemo(() => daysAlong(goal.start, last, end), [goal.start, last, end]);
  const asks = history.open && !!goal.metric && !isKept(goal);
  const read = useAsked(
    model,
    asks ? `${model.space.root} ${row.id} ${JSON.stringify(goal.metric)} ${goal.start} ${end}` : '',
    () =>
      readDays(
        c,
        goal,
        days.filter((d) => d <= end),
      ),
  );
  const now = reading && isNow(reading) ? { day: end, value: reading.value } : undefined;
  const { value, asOf } = goal.progress;
  // Of a goal that belongs to someone else only its beginning and the last saved number are known,
  // and so it is with any other one until its history is here.
  const whole =
    history.open && (history.ready || (!isCounted(payload) && payload.milestones.length));
  const points = whole
    ? pathOf(goal, entries, { zone, now, read: read && remembers(read) ? read : undefined })
    : [
        { day: goal.start, value: fromOf(goal) },
        ...(asOf ? [{ day: stampedOn(goal, zone) ?? end, value }] : []),
        ...(now ? [now] : []),
      ].filter((p, i, all) => all.findLastIndex((o) => o.day === p.day) === i);
  const fresh = !goal.metric || !!now;
  return {
    goal,
    entries,
    days,
    points,
    end,
    known: fresh ? end : (points.at(-1)?.day ?? end),
    gap: read && remembers(read) ? undefined : unknownUntil(goal, entries, points),
  };
}

/** The first place on the axis that lies on a day or after it. */
const placeOf = (days: readonly Day[], day: Day) => {
  const i = days.findIndex((d) => d >= day);
  return i < 0 ? days.length - 1 : i;
};
function notesOf(row: Row, { days, entries, end }: Way, parts: Model['parts']): Note[] {
  const [first = end] = days;
  const last = days.at(-1) ?? end;
  const at = (day: Day, label: string, kind: Note['kind']): Note[] => {
    if (day < first || day > last) return [];
    const index = placeOf(days, day);
    // The axis goes in weeks for a long goal. The day itself is then part of the words.
    return [{ index, label: days[index] === day ? label : `${label}, ${short(day)}`, kind }];
  };
  const { milestones } = row.payload;
  return [
    ...(parts.milestones
      ? milestones.flatMap((m) =>
          m.done
            ? m.doneOn
              ? at(m.doneOn, m.title, 'stone')
              : []
            : m.due
              ? at(m.due, m.title, 'mark')
              : [],
        )
      : []),
    ...(parts.reviews
      ? entries.flatMap((e) =>
          e.kind === 'review' && e.said
            ? at(e.day, `Review: ${verdicts[e.said].toLowerCase()}`, 'mark')
            : [],
        )
      : []),
  ];
}

export function finding(row: Row, { goal, points, end, known }: Way) {
  const { payload } = row;
  const value = levelOn(points, end);
  if (value === undefined) return undefined;
  if (payload.state === 'Reached') {
    const days = daysTaken(payload);
    return `${amount(goal, value)}${days ? `, in ${days} ${days === 1 ? 'day' : 'days'}` : ''}.`;
  }
  if (payload.state === 'Resting') return `It stands at ${standing(goal, value)}.`;
  // How far apart it is from an even pace can only be said for the day the number is from.
  if (known < end) return `${standing(goal, value)} on ${short(known, true)}.`;
  const beside = besidePace(goal, value, end);
  return `${standing(goal, value)}${beside ? `, ${beside}` : ''}.`;
}

/** From the beginning to the date it has. Behind today there is only the even pace. */
export function Path({ model, row, way }: { model: Model; row: Row; way: Way }) {
  const { goal, days, points, known, gap } = way;
  // In the hand the next step belongs on the same screen, so the path is lower there.
  const tall = useMedia('(min-width: 768px)');
  const names = days.map((d) => short(d, days[0]?.slice(0, 4) !== days.at(-1)?.slice(0, 4)));
  // The day itself may lie between two places on the axis. Its number then stands at the next one.
  const last = days[placeOf(days, known)] ?? known;
  const values = days.map((d) =>
    d > last || (gap && d > goal.start && d < gap) ? null : (levelOn(points, d) ?? null),
  );
  // Whole steps make an even pace look uneven. Only where they are large do marks need them.
  const whole = Math.abs(aimOf(goal) - fromOf(goal)) < 10;
  const paced = goal.due
    ? days.map((d) => {
        const even = evenly(goal, d) ?? fromOf(goal);
        return whole ? Math.round(even) : even;
      })
    : undefined;
  return (
    <Trend
      label={`Path of ${goal.title}`}
      finding={finding(row, way)}
      labels={names}
      series={[{ id: 'way', label: 'So far', values, slot: 'water' }]}
      format={(v) => amount(goal, v)}
      axis={ticksOf(goal)}
      from={scaleFrom(goal)}
      target={
        paced
          ? {
              value: paced,
              label: 'Even pace',
              say: (i) => {
                const day = days[i];
                const value = values[i];
                return day && value !== null && value !== undefined
                  ? besidePace(goal, value, day)
                  : `even pace ${bare(goal, paced[i] ?? 0)}`;
              },
            }
          : { value: aimOf(goal), label: 'Target' }
      }
      notes={notesOf(row, way, model.parts)}
      height={tall ? 200 : 132}
    />
  );
}

/** Between which two days it is reached if the coming weeks are like the last ones. */
export function Ahead({ model, way }: { model: Model; way: Way }) {
  const { today } = model;
  const { goal, points } = way;
  const value = levelOn(points, today);
  if (value === undefined) return null;
  const f = forecast(goal, points, today);
  const words = forecastWords(f, today);
  if ('none' in f)
    return (
      <section aria-label="Forecast" className="record-block">
        <Tip about="goals.forecast" name="the forecast">
          <h3 className="eyebrow">Forecast</h3>
        </Tip>
        <p className="quiet">{words}</p>
      </section>
    );
  // The pace comes from the last eight weeks, so these are the ones to see beside it.
  const since = add(today, -56);
  const then = levelOn(points, since);
  const yesterday = add(today, -1);
  const before = levelOn(points, yesterday);
  const past = [
    ...(then === undefined ? [] : [{ day: since, value: then }]),
    ...points.filter((p) => p.day > since && p.day < yesterday),
    ...(before === undefined ? [] : [{ day: yesterday, value: before }]),
  ];
  return (
    <section aria-label="Forecast" className="record-block">
      <Tip about="goals.forecast" name="the forecast">
        <h3 className="eyebrow">Forecast</h3>
      </Tip>
      <Runway
        label={`Forecast for ${goal.title}`}
        finding={words}
        today={today}
        past={past}
        points={runwayOf(goal, f, value, today)}
        target={{ value: aimOf(goal), label: 'Target' }}
        format={(v) => amount(goal, v)}
        axis={ticksOf(goal)}
        from={scaleFrom(goal)}
        names={{ value: 'Middle pace', range: 'Likely range', past: 'So far' }}
        low={false}
        smooth
      />
    </section>
  );
}

/** How many weeks held what was planned, one small field for each. */
export function Weeks({ model, history, row }: { model: Model; history: History; row: Row }) {
  const { today, weekStart, c } = model;
  const { payload: goal } = row;
  const { metric } = goal;
  const end = endOf(goal, today);
  const weeks = weeksOf(goal, end, weekStart);
  const linked = useAsked(
    model,
    metric && history.open
      ? `${model.space.root} ${row.id} ${JSON.stringify(metric)} ${goal.start} ${goal.due} ${end}`
      : '',
    () => readWeeks(c, goal, weeks, end),
  );
  const entries = history.of(row);
  const all: KeptWeek[] =
    linked ??
    weeks.map((w) => ({
      ...w,
      value: metric || !history.open || !history.ready ? null : sumIn(goal, entries, w),
    }));
  const aim = aimOf(goal);
  const by = new Map(all.map((w) => [w.from, w]));
  const inside = (w: KeptWeek) => (w.value ?? 0) >= aim;
  // A week that began before the goal, or is still going on, is not held against anyone.
  const open = all.filter((w) => !w.whole && !inside(w)).map((w) => w.from);
  return (
    <Heat
      label={`Weeks of ${goal.title}`}
      finding={weeksWords(goal, all)}
      need={
        all.some((w) => w.value !== null)
          ? undefined
          : history.open
            ? 'The weeks appear here as soon as there is a number.'
            : 'Only the person this belongs to sees it week by week.'
      }
      layout="strip"
      steps={3}
      range={all.map((w) => w.from)}
      values={all.map((w) => (w.value === null ? null : Math.max(0, Math.min(1, w.value / aim))))}
      breaks={open}
      keys={{ breaks: 'Not a whole week' }}
      say={(day) => {
        const week = by.get(day);
        if (!week || week.value === null) return 'no number';
        const where = inside(week) ? 'inside' : week.value > 0 ? 'partly inside' : 'outside';
        return `to ${short(week.to)}, ${bare(goal, week.value)} of ${bare(goal, aim)}${week.running ? '' : `, ${where}`}`;
      }}
    />
  );
}
