import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  shiftMonth,
} from '@shared/dates/localDate';
import { YearMonths } from '../../design-system/Month';
import { datesOf, dateTitle, fallsIn, longDay, type Row } from './engine';

/** Birthdays and dates of the twelve months from this one. Quiet days are not counted among them. */
export function YearOfDates({
  rows,
  today,
  open,
  table,
}: {
  rows: Row[];
  today: Day;
  open: (id: string) => void;
  table?: boolean;
}) {
  const from = today.slice(0, 7);
  const first = `${from}-01` as Day;
  const last = add(`${shiftMonth(from, 12)}-01` as Day, -1);
  const entries = rows.flatMap((item) =>
    datesOf(item, false)
      .filter((d) => d.kind !== 'quiet')
      .flatMap((date) =>
        fallsIn(date, first, last).map((day) => ({
          id: `${item.id} ${date.id} ${day}`,
          title: dateTitle(date, item.payload.title),
          day,
          done: day < today,
        })),
      ),
  );
  const next = entries.filter((e) => !e.done).sort((a, b) => (a.day < b.day ? -1 : 1))[0];
  return (
    <YearMonths
      label="A year of dates"
      finding={next && `${next.title} is next, on ${longDay(next.day)}.`}
      need={entries.length ? undefined : 'No birthdays or dates yet.'}
      table={table}
      from={from}
      entries={entries}
      today={today}
      openEntry={(id) => open(id.split(' ')[0] ?? '')}
      words={{ done: 'passed', due: 'ahead' }}
    />
  );
}
