import {
  addDaysLocalDate as add,
  formatLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { describe } from '@shared/repeat';
import { useState } from 'react';
import { nearest, type Rule } from './engine';

const units = ['day', 'week', 'month', 'year'] as const;
/** The names an older app has for its three rules, and what they are. */
const plain: Record<string, Rule> = {
  Daily: { n: 1, unit: 'day' },
  Weekly: { n: 1, unit: 'week' },
  Monthly: { n: 1, unit: 'month' },
};
const alike = (a: Rule | undefined, b: Rule | undefined) => JSON.stringify(a) === JSON.stringify(b);
// 1 January 2024 was a Monday.
const names = Array.from({ length: 7 }, (_, i) =>
  formatLocalDate(add('2024-01-01', i), undefined, { weekday: 'short' }),
);
const long = Array.from({ length: 7 }, (_, i) =>
  formatLocalDate(add('2024-01-01', i), undefined, { weekday: 'long' }),
);

/** How often a task comes back, with a sentence that says what was chosen. */
export function Repeats({
  rule,
  anchor,
  set,
}: {
  rule: Rule | undefined;
  anchor?: number;
  set: (rule: Rule | undefined) => void;
}) {
  const known = !rule ? 'Never' : alike(rule, plain[nearest(rule)]) ? nearest(rule) : 'Own';
  const [own, open] = useState(known === 'Own');
  const shown = own ? 'Own' : known;
  const now = rule ?? { n: 1, unit: 'week' as const };
  const patch = (next: Partial<Rule>) => {
    const all = { ...now, ...next };
    // Weekdays only mean something for weeks, and nothing is fixed when it counts from the finish.
    set({
      n: all.n,
      unit: all.unit,
      ...(all.unit === 'week' && !all.after && all.days?.length ? { days: all.days } : {}),
      ...(all.unit === 'month' && !all.after && all.last ? { last: true } : {}),
      ...(/month|year/.test(all.unit) && !all.after && all.nth ? { nth: all.nth } : {}),
      ...(all.months?.length && !all.after ? { months: all.months } : {}),
      ...(all.after ? { after: true } : {}),
      ...(all.until ? { until: all.until } : {}),
    });
  };
  return (
    <>
      <label className="field">
        Repeat
        <select
          value={shown}
          onChange={(e) => {
            const name = e.target.value;
            open(name === 'Own');
            if (name === 'Own') set(rule ?? { n: 2, unit: 'week' });
            else set(plain[name]);
          }}
        >
          <option>Never</option>
          <option>Daily</option>
          <option>Weekly</option>
          <option>Monthly</option>
          <option value="Own">Something else…</option>
        </select>
      </label>
      {shown === 'Own' && rule && (
        <fieldset className="task-rule">
          <legend className="sr-only">Own repeat</legend>
          <div className="controls">
            <label className="field">
              Every
              <input
                type="number"
                min={1}
                max={999}
                value={now.n}
                onChange={(e) =>
                  patch({ n: Math.min(999, Math.max(1, Number(e.target.value) || 1)) })
                }
              />
            </label>
            <label className="field">
              Unit
              <select
                value={now.unit}
                onChange={(e) => patch({ unit: e.target.value as Rule['unit'] })}
              >
                {units.map((unit) => (
                  <option key={unit} value={unit}>
                    {now.n > 1 ? `${unit}s` : unit}
                  </option>
                ))}
              </select>
            </label>
            {now.unit === 'month' && !now.after && (
              <label className="field">
                On
                <select
                  value={now.last ? 'last' : now.nth ? 'nth' : 'day'}
                  onChange={(e) =>
                    patch({ last: e.target.value === 'last' ? true : undefined, nth: undefined })
                  }
                >
                  <option value="day">The same date</option>
                  <option value="last">The last day</option>
                  {now.nth && <option value="nth">The same weekday</option>}
                </select>
              </label>
            )}
            <label className="field">
              Until
              <input
                type="date"
                value={now.until ?? ''}
                onChange={(e) =>
                  patch({ until: isValidLocalDate(e.target.value) ? e.target.value : undefined })
                }
              />
            </label>
          </div>
          {now.unit === 'week' && !now.after && (
            <fieldset className="chips">
              <legend className="sr-only">On these days</legend>
              {names.map((name, day) => {
                const on = !!now.days?.includes(day);
                return (
                  <button
                    key={name}
                    type="button"
                    className="action tonal"
                    aria-label={long[day]}
                    aria-pressed={on}
                    onClick={() =>
                      patch({
                        days: on
                          ? now.days?.filter((d) => d !== day)
                          : [...(now.days ?? []), day].sort(),
                      })
                    }
                  >
                    {name}
                  </button>
                );
              })}
            </fieldset>
          )}
          <label className="check-line">
            <input
              type="checkbox"
              checked={!!now.after}
              onChange={(e) => patch({ after: e.target.checked ? true : undefined })}
            />
            <span>Count from the day I finish it</span>
          </label>
          <p className="quiet" aria-live="polite">
            {describe(rule, undefined, anchor)}
          </p>
        </fieldset>
      )}
    </>
  );
}
