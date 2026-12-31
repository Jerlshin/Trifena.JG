import { useDroppable } from '@dnd-kit/core';
import { type LocalDateString as Day, formatLocalDate } from '@shared/dates/localDate';
import { Columns } from '../../design-system/Charts';
import { type Load, type Row, span, week } from './engine';
import { dayName } from './parse';
import { count, type Model } from './useTasks';

const total = (d: Load) => d.once + d.repeating;
/** The finding of the week: which day is fullest, and which is free. */
function finding(days: Load[], today: Day) {
  const all = days.reduce((n, d) => n + total(d), 0);
  if (!all) return 'Nothing is planned for the next seven days.';
  const full = days.reduce((a, b) => (total(b) > total(a) ? b : a));
  const free = days.filter((d) => !total(d)).map((d) => dayName(d.day, today));
  return [
    `${count(all)} in seven days. ${dayName(full.day, today)} holds most, with ${total(full)}`,
    full.minutes ? ` and ${span(full.minutes)}` : '',
    '.',
    free.length && free.length < 5 ? ` Free: ${free.join(', ')}.` : '',
  ].join('');
}
/** The next seven days: how much is on each, and a place to drop a task on another one. */
export function WeekAhead({
  rows,
  model,
  onDay,
  drop = false,
}: {
  rows: Row[];
  model: Model;
  /** Shows the days as places to drop a row on. */
  drop?: boolean;
  onDay: (day: Day) => void;
}) {
  const { today } = model;
  const days = week(rows, today);
  return (
    <section className="task-week" aria-label="Week ahead">
      <Columns
        stacked
        label="Tasks in the next seven days"
        finding={finding(days, today)}
        by="Day"
        height={132}
        labels={days.map((d, i) =>
          i ? formatLocalDate(d.day, undefined, { weekday: 'short', day: 'numeric' }) : 'Today',
        )}
        series={[
          { id: 'once', label: 'Planned', values: days.map((d) => d.once), slot: 1 },
          { id: 'again', label: 'Repeating', values: days.map((d) => d.repeating), slot: 2 },
        ]}
        format={(n) => String(Math.round(n))}
        axis={(n) => (Number.isInteger(n) ? String(n) : '')}
        open={(i) => {
          const day = days[i]?.day;
          if (day) onDay(day);
        }}
      />
      {drop && (
        <ul className="task-days-strip" aria-label="Drag a task onto a day">
          {days.map((d) => (
            <Target key={d.day} load={d} model={model} />
          ))}
        </ul>
      )}
    </section>
  );
}
function Target({ load, model }: { load: Load; model: Model }) {
  const { setNodeRef, isOver } = useDroppable({ id: load.day });
  return (
    <li ref={setNodeRef} data-over={isOver} data-free={!total(load)}>
      <strong>{formatLocalDate(load.day, undefined, { weekday: 'short' })}</strong>
      <small>
        {load.minutes > 0 && model.on('estimates')
          ? span(load.minutes)
          : total(load)
            ? count(total(load))
            : 'Free'}
      </small>
    </li>
  );
}
