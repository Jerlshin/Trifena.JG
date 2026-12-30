import { useSpace } from '@core/connections/Spaces';
import type { TimelineEvent } from '@core/plugins/types';
import {
  assertLocalDate,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import type { ReactNode } from 'react';
import { Print } from '../../design-system/Print';

const longDay = { weekday: 'long', day: 'numeric', month: 'long' } as const;
export function byDay(events: TimelineEvent[]) {
  const days = new Map<string, TimelineEvent[]>();
  for (const event of events) days.set(event.date, [...(days.get(event.date) ?? []), event]);
  return [...days]
    .map(([day, list]) => [assertLocalDate(day), list] as const)
    .sort(([a], [b]) => b.localeCompare(a));
}
/** A stretch of days set as a page to read or print, from its first day to its last. */
export function Story({
  title,
  from,
  to,
  events,
  children,
}: {
  title: string;
  from: Day;
  to: Day;
  events: TimelineEvent[];
  children?: ReactNode;
}) {
  const { registry } = useSpace();
  const days = byDay(events).reverse();
  return (
    <article className="story-page">
      <header>
        <Print />
        <p className="eyebrow">
          {format(from, undefined, { day: 'numeric', month: 'long' })} to{' '}
          {format(to, undefined, { day: 'numeric', month: 'long', year: 'numeric' })}
        </p>
        <h2>{title}</h2>
        <p className="quiet">
          {events.length} {events.length === 1 ? 'moment' : 'moments'} over {days.length}{' '}
          {days.length === 1 ? 'day' : 'days'}
        </p>
        {children}
      </header>
      {days.map(([day, list]) => (
        <section key={day}>
          <h3>{format(day, undefined, longDay)}</h3>
          {list.map((e) => (
            <p key={`${e.pluginId}:${e.id}`} className="moment-line">
              {e.title}
              {e.subtitle && <span className="quiet">, {e.subtitle}</span>}
              <small>{registry.getById(e.pluginId)?.displayName}</small>
            </p>
          ))}
        </section>
      ))}
    </article>
  );
}
