import { reference } from '@core/links/graph';
import type { Reference } from '@core/links/types';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  daysInMonth,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { describe, type Repeat, weekdayOf } from '@shared/repeat';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import type { Model } from './useTime';

const units = { day: 'days', week: 'weeks', month: 'months', year: 'years' } as const;
type Unit = keyof typeof units;
/** 5 January 2026 is a Monday. */
const weekday = (i: number, style: 'short' | 'long') =>
  format(add('2026-01-05', i), undefined, { weekday: style });

/** How an entry comes back. What is chosen is read out as one sentence below. */
export function Repeats({
  day,
  starts,
  rule,
  anchor,
  set,
}: {
  day: Day;
  /** The first day the rule names from there on. */
  starts: Day;
  rule?: Repeat;
  anchor?: number;
  set: (rule?: Repeat, anchor?: number) => void;
}) {
  const date = Number(day.slice(8));
  const length = daysInMonth(day.slice(0, 7));
  const week = Math.ceil(date / 7) as 1 | 2 | 3 | 4 | 5;
  const chosen = rule?.days ?? [weekdayOf(day)];
  const patch = (more: Partial<Repeat>) => rule && set({ ...rule, ...more }, anchor);
  /** By date, by weekday, by the last such weekday, or on the last day. */
  const ways = [
    { id: 'date', rule: {}, words: describe({ n: 1, unit: 'month' }, 'en-GB', anchor ?? date) },
    {
      id: 'nth',
      rule: { nth: { week, day: weekdayOf(day) } },
      words: describe({ n: 1, unit: 'month', nth: { week, day: weekdayOf(day) } }),
    },
    ...(date > length - 7
      ? [
          {
            id: 'last-week',
            rule: { nth: { week: -1 as const, day: weekdayOf(day) } },
            words: describe({ n: 1, unit: 'month', nth: { week: -1, day: weekdayOf(day) } }),
          },
        ]
      : []),
    {
      id: 'last',
      rule: { last: true as const },
      words: describe({ n: 1, unit: 'month', last: true }),
    },
  ];
  const way = rule?.last
    ? 'last'
    : rule?.nth
      ? rule.nth.week === -1
        ? 'last-week'
        : 'nth'
      : 'date';
  const ends = rule?.until ? 'until' : rule?.count ? 'count' : '';
  return (
    <fieldset className="stack tight">
      <legend className="sr-only">Repeat</legend>
      <div className="controls">
        <label className="field">
          Repeats
          <select
            value={rule?.unit ?? ''}
            onChange={(e) =>
              set(e.target.value ? { n: 1, unit: e.target.value as Unit } : undefined)
            }
          >
            <option value="">Never</option>
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month">Monthly</option>
            <option value="year">Yearly</option>
          </select>
        </label>
        {rule && (
          <label className="field">
            Every how many {units[rule.unit]}
            <input
              type="number"
              min={1}
              max={999}
              value={rule.n}
              onChange={(e) =>
                patch({ n: Math.min(999, Math.max(1, Math.round(Number(e.target.value)) || 1)) })
              }
            />
          </label>
        )}
        {rule?.unit === 'month' && (
          <label className="field">
            On
            <select
              value={way}
              onChange={(e) => {
                const { nth: _, last: __, ...plain } = rule;
                set({ ...plain, ...ways.find((w) => w.id === e.target.value)?.rule });
              }}
            >
              {ways.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.words.replace(/^Every month /, '')}
                </option>
              ))}
            </select>
          </label>
        )}
        {rule && (
          <label className="field">
            Ends
            <select
              value={ends}
              onChange={(e) => {
                const { until: _, count: __, ...plain } = rule;
                const next =
                  e.target.value === 'until'
                    ? { until: add(day, 90) }
                    : e.target.value === 'count'
                      ? { count: 10 }
                      : {};
                set({ ...plain, ...next }, anchor);
              }}
            >
              <option value="">Never</option>
              <option value="until">On a day</option>
              <option value="count">After some times</option>
            </select>
          </label>
        )}
        {rule?.until && (
          <label className="field">
            Last possible day
            <input
              type="date"
              min={day}
              value={rule.until}
              onChange={(e) => isValidLocalDate(e.target.value) && patch({ until: e.target.value })}
            />
          </label>
        )}
        {rule?.count && (
          <label className="field">
            How many times
            <input
              type="number"
              min={1}
              max={5000}
              value={rule.count}
              onChange={(e) =>
                patch({
                  count: Math.min(5000, Math.max(1, Math.round(Number(e.target.value)) || 1)),
                })
              }
            />
          </label>
        )}
      </div>
      {rule?.unit === 'week' && (
        <fieldset className="weekday-choice">
          <legend className="sr-only">On these days</legend>
          {Array.from({ length: 7 }, (_, i) => (
            <Action
              key={weekday(i, 'long')}
              aria-label={weekday(i, 'long')}
              aria-pressed={chosen.includes(i)}
              onClick={() => {
                const next = chosen.includes(i) ? chosen.filter((d) => d !== i) : [...chosen, i];
                if (next.length) patch({ days: next.sort((a, b) => a - b) });
              }}
            >
              {weekday(i, 'short')}
            </Action>
          ))}
        </fieldset>
      )}
      {rule && (
        <p className="quiet" aria-live="polite">
          {describe(rule, undefined, anchor ?? date)}
          {starts !== day && `, first on ${format(starts, undefined, { dateStyle: 'full' })}`}
        </p>
      )}
    </fieldset>
  );
}

/** Who it is about, and what else it belongs to. */
export function People({
  model,
  value,
  set,
}: {
  model: Model;
  value: Reference[];
  set: (next: Reference[]) => void;
}) {
  const [text, type] = useState('');
  const names = useId();
  const { configs, index, survey, space } = model;
  const on = configs.some((c) => c.pluginId === 'people' && c.enabled);
  const people = index.filter((i) => i.pluginId === 'people');
  const add = (name: string) => {
    const person = people.find((p) => p.title.toLowerCase() === name.trim().toLowerCase());
    if (!person || value.some((l) => l.targetId === person.id)) return false;
    set([...value, reference(person, undefined, space.root, 'about_person')]);
    return true;
  };
  return (
    <>
      {on && (
        <label className="field">
          With
          <input
            list={names}
            placeholder="Someone from People"
            value={text}
            onFocus={survey}
            onChange={(e) => type(add(e.target.value) ? '' : e.target.value)}
          />
          <datalist id={names}>
            {people.map((p) => (
              <option key={p.id} value={p.title} />
            ))}
          </datalist>
        </label>
      )}
      {value.length > 0 && (
        <ul className="chips" aria-label="Linked">
          {value.map((link) => (
            <li key={`${link.targetPlugin}:${link.targetId}`}>
              <Action
                className="tag"
                aria-label={`Remove link to ${link.label}`}
                onClick={() => set(value.filter((l) => l !== link))}
              >
                {link.label}
                <X size={14} aria-hidden="true" />
              </Action>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
