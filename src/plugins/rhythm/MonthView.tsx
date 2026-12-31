import type { TimelineEvent } from '@core/plugins/types';
import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
  shiftMonth,
} from '@shared/dates/localDate';
import { type Entry, Month } from '../../design-system/Month';
import { Action } from '../../design-system/Primitives';
import { DayRows, visit } from './Agenda';
import { bookedOn, type Happening, happeningsIn, lengthWords } from './engine';
import type { Start } from './Form';
import type { Model, Row } from './useTime';
import { lookOf, meanings, Turn } from './Week';

/** The first and last day a month view shows, weeks at both ends filled up. */
export function aroundMonth(day: Day): { from: Day; to: Day } {
  const month = day.slice(0, 7);
  return {
    from: assertLocalDate(`${month}-01`),
    to: add(assertLocalDate(`${shiftMonth(month, 1)}-01`), -1),
  };
}
const nameOf = (month: string) =>
  format(assertLocalDate(`${month}-01`), undefined, { month: 'long', year: 'numeric' });

export function MonthView({
  model,
  rows,
  guests,
  from,
  choose,
  open,
  create,
}: {
  model: Model;
  rows: Row[];
  guests: TimelineEvent[];
  from: Day;
  choose: (day: Day) => void;
  open: (h: Happening) => void;
  create?: (start: Start) => void;
}) {
  const { today, zone, weekStart } = model;
  const month = from.slice(0, 7);
  const { from: first, to: last } = aroundMonth(from);
  const own = happeningsIn(rows, first, last, zone);
  const visiting = guests.filter((e) => e.date <= last && (e.endDate ?? e.date) >= first);
  const entries = [
    ...own.map((h) => ({
      id: `${h.id} ${h.of}`,
      title: h.entry.title,
      from: h.day,
      to: h.endDay,
      at: h.time,
      kind: lookOf(h),
      go: () => open(h),
    })),
    ...visiting.map((e) => ({
      id: `${e.uri} ${e.id} ${e.date} ${e.title}`,
      title: e.title,
      from: e.date as Day,
      to: e.endDate as Day | undefined,
      at: e.at,
      kind: 'hatched' as const,
      go: () => visit(model, e),
    })),
  ] satisfies (Entry & { go: () => void })[];
  const to = (by: number) => {
    const next = shiftMonth(month, by);
    choose(today.startsWith(next) ? today : assertLocalDate(`${next}-01`));
  };
  return (
    <section className="stack time-month" aria-label={nameOf(month)}>
      <Turn
        words={nameOf(month)}
        step="month"
        back={() => to(-1)}
        on={() => to(1)}
        home={today.startsWith(month) ? undefined : () => choose(today)}
      />
      <Month
        label={nameOf(month)}
        finding={monthWords(own, first, last)}
        month={month}
        today={today}
        weekStart={weekStart}
        entries={entries}
        kinds={Object.fromEntries(
          Object.entries(meanings).filter(([kind]) => entries.some((e) => e.kind === kind)),
        )}
        turn={(next) => choose(assertLocalDate(`${next}-01`))}
        openEntry={(id) => entries.find((e) => e.id === id)?.go()}
        about={(day) => {
          const here = own.filter((h) => h.day <= day && h.endDay >= day);
          const others = visiting.filter((e) => e.date <= day && (e.endDate ?? e.date) >= day);
          return (
            <div className="stack tight day-beside">
              {here.length || others.length ? (
                <DayRows
                  model={model}
                  day={day}
                  own={here}
                  guests={others}
                  open={open}
                  add={create}
                />
              ) : (
                <p className="quiet">Nothing on this day.</p>
              )}
              {create && (
                <Action tone="tonal" onClick={() => create({ day })}>
                  New event on this day
                </Action>
              )}
            </div>
          );
        }}
      />
    </section>
  );
}
function monthWords(own: Happening[], first: Day, last: Day) {
  if (!own.length) return undefined;
  let fullest = { day: first, minutes: 0 };
  for (let day = first; day <= last; day = add(day, 1)) {
    const minutes = bookedOn(day, own);
    if (minutes > fullest.minutes) fullest = { day, minutes };
  }
  const count = `${own.length} ${own.length === 1 ? 'entry' : 'entries'} of yours.`;
  return fullest.minutes
    ? `${count} The fullest day is ${format(fullest.day, undefined, { weekday: 'long', day: 'numeric' })}, with ${lengthWords(fullest.minutes)}.`
    : count;
}
/** A month to find one's way with. It knows only what is in Time, and a press shows that week. */
export function SmallMonth({
  model,
  rows,
  from,
  choose,
}: {
  model: Model;
  rows: Row[];
  from: Day;
  choose: (day: Day) => void;
}) {
  const month = from.slice(0, 7);
  const { from: first, to: last } = aroundMonth(from);
  return (
    <Month
      label={`Days with entries, ${nameOf(month)}`}
      month={month}
      today={model.today}
      weekStart={model.weekStart}
      table={false}
      entries={happeningsIn(rows, first, last, model.zone).map((h) => ({
        id: `${h.id} ${h.of}`,
        title: h.entry.title,
        from: h.day,
        to: h.endDay,
        kind: lookOf(h),
      }))}
      open={choose}
      turn={(next) => choose(assertLocalDate(`${next}-01`))}
      about={null}
    />
  );
}
