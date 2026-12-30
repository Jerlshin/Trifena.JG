import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import type { ReactNode } from 'react';

const near = new Map([
  [-1, 'Yesterday'],
  [0, 'Today'],
  [1, 'Tomorrow'],
]);
/** A day on the spine: the date stands in the margin, what belongs to it reads alongside. */
export function Dated({ day, today, children }: { day: Day; today: Day; children: ReactNode }) {
  const name = near.get(diff(today, day)) ?? format(day, undefined, { weekday: 'long' });
  const month = format(day, undefined, {
    month: 'short',
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: 'numeric' }),
  });
  return (
    <section className="dated" data-today={day === today}>
      <h2>
        <span aria-hidden="true" className="dated-number">
          {Number(day.slice(8))}
        </span>
        <span aria-hidden="true" className="dated-name">
          {name}
          <small>{month}</small>
        </span>
        <span className="sr-only">
          {name}, {format(day)}
        </span>
      </h2>
      <div className="dated-body">{children}</div>
    </section>
  );
}
