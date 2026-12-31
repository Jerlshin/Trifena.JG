import { useRef } from 'react';
import { Ring } from '../../design-system/Ring';
import type { Entry } from './engine';
import { tapOf, useHold } from './Row';
import type { Model } from './useHabits';

/** How much of the day is kept, in words that never count what is still open. */
export function dayWords({ day }: Pick<Model, 'day'>) {
  const rest = day.resting ? `, ${day.resting} resting` : '';
  return `${day.kept} of ${day.total} kept${rest}`;
}
/** The habit that comes next, on the largest thing in the room. A tap keeps it. */
export function Lead({
  model,
  next,
  size,
  more,
}: {
  model: Model;
  next?: Entry;
  size: number;
  more?: (h: Entry) => void;
}) {
  const { day, date, today } = model;
  const last = useRef(-1000);
  const hold = useHold(() => next && more?.(next));
  const picture = (
    <span className="habit-lead-ring">
      <Ring size={size} value={day.ratio ?? (day.resting ? 0 : 1)} />
      <span aria-hidden="true">
        {day.total ? (
          <>
            <strong>{day.kept}</strong> of {day.total} <small>kept</small>
          </>
        ) : (
          'Rest'
        )}
      </span>
    </span>
  );
  if (!next) {
    const done = day.total > 0 && day.kept === day.total;
    return (
      <div className="habit-lead">
        {picture}
        <div>
          <h2>
            {done
              ? date === today
                ? 'That is today.'
                : 'That was the whole day.'
              : day.resting
                ? 'A day of rest.'
                : 'Nothing is planned.'}
          </h2>
          <p className="quiet">{day.total ? dayWords(model) : 'Nothing asks for you here.'}</p>
        </div>
      </div>
    );
  }
  const { label } = tapOf(next, date);
  return (
    <button
      type="button"
      className="habit-lead"
      {...(more ? hold : {})}
      onClick={(e) => {
        // The next habit stands here at once, and a second tap by accident would keep it too.
        if (e.timeStamp - last.current < 350) return;
        last.current = e.timeStamp;
        model.press(next, date);
      }}
    >
      <span className="sr-only">
        {dayWords(model)}. Next: {label}
      </span>
      {picture}
      <span className="habit-next" aria-hidden="true">
        <small>Next</small>
        <strong>{next.payload.title}</strong>
        {day.resting > 0 && <small>{day.resting} resting</small>}
      </span>
    </button>
  );
}
