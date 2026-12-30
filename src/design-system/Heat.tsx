import {
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getWeekStartLocalDate as monday,
} from '@shared/dates/localDate';
import { useState } from 'react';

const weekday = (day: Day) => diff(monday(day), day);
const percent = (v: number | null) => (v === null ? 'Rest' : `${Math.round(v * 100)}%`);
export function Heat({
  range,
  values,
  group = false,
}: {
  range: Day[];
  values: (number | null)[];
  group?: boolean;
}) {
  const [index, set] = useState(0);
  const active = range[index] ? index : 0;
  const selected = range[active];
  const tip = selected
    ? `${format(selected)} · ${percent(values[active] ?? null)}`
    : 'No days here';
  const months = Array.from(new Set(range.map((d) => d.slice(0, 7))));
  return (
    <>
      <div className="heat">
        {months.map((month) => {
          const first = assertLocalDate(`${month}-01`);
          return (
            <svg role="img" aria-label={month} key={month} viewBox="0 0 112 116" className="chart">
              <text y={13} fill="var(--text-secondary)" fontSize={11}>
                {format(first, undefined, { month: 'short' })}
              </text>
              {range.map((day, i) => {
                if (!day.startsWith(month)) return null;
                const v = values[i] ?? null;
                const tip = `${format(day)} · ${percent(v)}`;
                return (
                  <g
                    key={day}
                    transform={`translate(${weekday(day) * 16},${20 + 16 * Math.floor((weekday(first) + diff(first, day)) / 7)})`}
                    onPointerEnter={() => set(i)}
                    onPointerDown={() => set(i)}
                  >
                    <title>{tip}</title>
                    <rect width="13" height="13" rx="3" fill="var(--bg-surface-subtle)" />
                    {v !== null && (
                      <rect
                        width="13"
                        height="13"
                        rx="3"
                        opacity={0.12 + v * 0.88}
                        fill="var(--accent)"
                      />
                    )}
                    {group && v !== null && v > 0 && v < 1 && (
                      <path d="M0 13L13 0V13Z" fill="var(--status-shared)" />
                    )}
                  </g>
                );
              })}
            </svg>
          );
        })}
      </div>
      {selected && (
        <input
          className="curve-input"
          type="range"
          min={0}
          max={range.length - 1}
          value={active}
          aria-label="Explore calendar"
          aria-valuetext={tip}
          onChange={(e) => set(Number(e.target.value))}
        />
      )}
      <p className="quiet" aria-live="polite">
        {tip}
      </p>
    </>
  );
}
