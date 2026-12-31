import { type LocalDateString as Day, isValidLocalDate } from '@shared/dates/localDate';
import { Star } from 'lucide-react';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import type { Ending } from './engine';

/** One to five stars. Pressing the same one again takes them back. */
export function Stars({ value, set }: { value: number; set: (stars: number) => void }) {
  return (
    <fieldset className="star-row">
      <legend className="field">Rating</legend>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          aria-label={n === 1 ? '1 star' : `${n} stars`}
          aria-pressed={value === n}
          data-on={value >= n}
          onClick={() => set(value === n ? 0 : n)}
        >
          <Star size={22} aria-hidden="true" />
        </button>
      ))}
    </fieldset>
  );
}
export const starText = (n: number) => '★'.repeat(n);
export function Rating({ value }: { value: number }) {
  if (!value) return null;
  return (
    <span className="stars">
      <span aria-hidden="true">{starText(value)}</span>
      <span className="sr-only">{value} of 5 stars</span>
    </span>
  );
}

const whens = { day: 'On a day', year: 'Only the year', unknown: 'I do not know' } as const;
export type When = keyof typeof whens;
export interface EndDraft {
  when: When;
  day: string;
  year: string;
}
export const endDraft = (end: string | undefined, today: Day): EndDraft => ({
  when: end === undefined || end.length === 10 ? 'day' : end ? 'year' : 'unknown',
  day: end?.length === 10 ? end : today,
  year: end?.length === 4 ? end : today.slice(0, 4),
});
/** The end as it is stored, or words about what does not fit. */
export function endFrom(
  { when, day, year }: EndDraft,
  today: Day,
): { end?: string; wrong?: string } {
  if (when === 'unknown') return { end: '' };
  if (when === 'year')
    return /^\d{4}$/.test(year) && Number(year) > 0 && year <= today.slice(0, 4)
      ? { end: year }
      : { wrong: 'Please give a year that has begun.' };
  return isValidLocalDate(day) && day <= today
    ? { end: day }
    : { wrong: 'Please give a day up to today.' };
}
/** When it was finished: a day, only a year, or nothing at all. */
export function EndFields({
  value,
  set,
  today,
}: {
  value: EndDraft;
  set: (next: EndDraft) => void;
  today: Day;
}) {
  const { wrong } = endFrom(value, today);
  return (
    <>
      <label className="field">
        Finished
        <select
          value={value.when}
          onChange={(e) => set({ ...value, when: e.target.value as When })}
        >
          {Object.entries(whens).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {value.when === 'day' && (
        <label className="field">
          Day finished
          <input
            type="date"
            max={today}
            value={value.day}
            onChange={(e) => set({ ...value, day: e.target.value })}
          />
        </label>
      )}
      {value.when === 'year' && (
        <label className="field">
          Year finished
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={Number(today.slice(0, 4))}
            value={value.year}
            onChange={(e) => set({ ...value, year: e.target.value })}
          />
        </label>
      )}
      {wrong && <p className="quiet">{wrong}</p>}
    </>
  );
}
/** One time a work was read: its days, a rating and one line. */
export function EndingForm({
  said = {},
  today,
  action,
  save,
  cancel,
}: {
  said?: Ending;
  today: Day;
  action: string;
  save: (ending: Ending) => void;
  cancel: () => void;
}) {
  const [end, setEnd] = useState(endDraft(said.end, today));
  const [start, setStart] = useState(said.start ?? '');
  const [rating, rate] = useState(said.rating ?? 0);
  const [line, setLine] = useState(said.line ?? '');
  const read = endFrom(end, today);
  const late = !!start && read.end?.length === 10 && start > read.end;
  return (
    <form
      className="leaf plain"
      onSubmit={(e) => {
        e.preventDefault();
        if (read.end === undefined || late) return;
        save({ ...said, end: read.end, start: start || undefined, rating, line });
      }}
    >
      <div className="controls">
        <EndFields value={end} set={setEnd} today={today} />
        <label className="field">
          Started, if known
          <input type="date" max={today} value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
      </div>
      {late && <p className="quiet">It cannot end before it began.</p>}
      <Stars value={rating} set={rate} />
      <label className="field">
        One line about it
        <input maxLength={300} value={line} onChange={(e) => setLine(e.target.value)} />
      </label>
      <div className="line">
        <Action type="submit" tone="primary" disabled={read.end === undefined || late}>
          {action}
        </Action>
        <Action onClick={cancel}>Cancel</Action>
      </div>
    </form>
  );
}
