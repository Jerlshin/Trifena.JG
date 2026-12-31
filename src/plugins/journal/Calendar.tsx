import { useList, useSpace } from '@core/connections/Spaces';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  type LocalDateString as Day,
  daysInMonth,
  formatLocalDate as format,
  shiftMonth,
  getWeekStartLocalDate as weekOf,
} from '@shared/dates/localDate';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { energies, hasWords, type Mark, type Marks, type Moods, moods } from './engine';

export const monthTitle = (month: string) =>
  format(assertLocalDate(`${month}-01`), undefined, { month: 'long', year: 'numeric' });
export function describe(mark: Partial<Pick<Mark, 'mood' | 'energy' | 'n' | 'w'>> | undefined) {
  const n = mark?.n ?? 0;
  return (
    [
      mark?.mood && `mood ${moods[mark.mood - 1]?.toLowerCase()}`,
      mark?.energy && `energy ${energies[mark.energy - 1]?.toLowerCase()}`,
      n > 1 && `${n} moments`,
      hasWords(mark) && 'written',
    ]
      .filter(Boolean)
      .join(', ') || 'no page'
  );
}
/** The numbers of one month. The calendar and the page share the listener, so they cost one read. */
export function useMonth(month: string): Marks {
  const { repo, profile } = useSpace();
  return (
    useList<Moods>(repo, `users/${profile.uid}/journalRollups`, { id: month }, 1)[0]?.marks ?? {}
  );
}
/** Back, a title, and forward. The title is spoken again whenever it changes. */
export function Turn({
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
export function Calendar({ day, today, set }: { day: Day; today: Day; set: (d: Day) => void }) {
  const { weekStart } = useSpace();
  const [month, show] = useState(day.slice(0, 7));
  useEffect(() => show(day.slice(0, 7)), [day]);
  const marks = useMonth(month);
  const first = assertLocalDate(`${month}-01`);
  const lead = Array.from({ length: 7 }, (_, i) => addDays(weekOf(first, weekStart), i));
  const dates = Array.from({ length: daysInMonth(month) }, (_, i) => addDays(first, i));
  return (
    <section className="leaf plain calendar-card" aria-label="Journal calendar">
      <Turn
        title={monthTitle(month)}
        backLabel="Previous month"
        nextLabel="Next month"
        back={() => show(shiftMonth(month, -1))}
        next={month < today.slice(0, 7) ? () => show(shiftMonth(month, 1)) : undefined}
      />
      <div className="month-page">
        {lead.map((d) => (
          <span className="quiet" key={d} aria-hidden="true">
            {format(d, undefined, { weekday: 'narrow' })}
          </span>
        ))}
        {lead
          .filter((d) => d < first)
          .map((d) => (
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
            <i
              className="dot mood-ink"
              data-mood={marks[d]?.mood || undefined}
              data-written={hasWords(marks[d]) && !marks[d]?.mood}
            />
          </button>
        ))}
      </div>
      <p className="quiet">A fuller dot is a brighter day. A ring is a day with words only.</p>
    </section>
  );
}
