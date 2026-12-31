import { type LocalDateString as Day, getTodayLocalDate } from '@shared/dates/localDate';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Spans } from '../../design-system/Spans';
import {
  count,
  daysOf,
  momentsOf,
  placeWords,
  type Row,
  span,
  stopOn,
  stopsOf,
  yearsOf,
} from './engine';
import type { Travel } from './store';

const tone = (i: number) => ((i % 4) + 1) as 1 | 2 | 3 | 4;
/** Places as bars and bookings as marks on them. Lengths are days, never distances. */
export function JourneyLine({
  model,
  row,
  table,
  open,
}: {
  model: Travel;
  row: Row;
  table?: boolean;
  open?: (booking: string) => void;
}) {
  const t = row.payload;
  const { home } = model;
  const stage = model.stage(row);
  const bookings = model.on('bookings');
  const stops = stopsOf(t);
  const moments = bookings ? momentsOf(t, home) : [];
  const days = daysOf(t, home, bookings);
  const placeOf = (day: Day) =>
    stopOn(t, day) ??
    (day < t.startDate ? stops[0] : stops.findLast((s) => s.from <= day)) ??
    stops[0];
  return (
    <Spans
      axis="dates"
      label={`The days of ${t.title}`}
      finding={placeWords(t, stage)}
      table={table}
      today={stage.day}
      range={[days[0] ?? t.startDate, days.at(-1) ?? t.endDate]}
      rows={stops.map((s, i) => ({
        id: s.id,
        label: s.place,
        from: s.from,
        to: s.to,
        tone: tone(i),
        marks: moments
          .filter((m) => placeOf(m.day)?.id === s.id)
          .map((m) => ({
            id: m.id,
            at: m.day,
            label: `${m.label}, ${m.booking.title}`,
            ...(open ? { open: () => open(m.booking.id) } : {}),
          })),
      }))}
    />
  );
}

const firstYears = 2;
/** Trips as stretches of their year. The names open them. */
export function Years({
  model,
  trips,
  open,
}: {
  model: Travel;
  trips: Row[];
  open: (id: string) => void;
}) {
  const [all, showAll] = useState(false);
  const today = getTodayLocalDate(model.home, model.now);
  const years = yearsOf(trips, today);
  if (!years.length) return null;
  return (
    <section className="chapter" aria-label="Where you have been">
      <h2>Where you have been</h2>
      {(all ? years : years.slice(0, firstYears)).map((y) => (
        <Spans
          key={y.year}
          axis="dates"
          label={`Trips of ${y.year}`}
          finding={`${y.year}: ${count(y.trips.length, 'trip')}${y.nights ? `, ${count(y.nights, 'night')} away` : ''}.`}
          today={today}
          range={[`${Number(y.year)}-01-01`, `${Number(y.year)}-12-31`]}
          rows={y.trips.map((r) => ({
            id: r.id,
            label: r.payload.title,
            from: r.payload.startDate,
            to: r.payload.endDate,
            tone: 1,
            words: span(r.payload),
            open: () => open(r.id),
          }))}
        />
      ))}
      {years.length > firstYears && (
        <Action className="start" onClick={() => showAll(!all)}>
          {all ? 'Show fewer years' : `${count(years.length - firstYears, 'earlier year')}`}
        </Action>
      )}
    </section>
  );
}
