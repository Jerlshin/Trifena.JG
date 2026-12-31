import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { type KeyboardEvent, useLayoutEffect, useRef, useState } from 'react';
import { asOf, days, type Entry, type State } from './engine';
import type { Model } from './useHabits';
import { progress } from './words';

const states: Record<State, string> = {
  none: 'not planned',
  break: 'on a break',
  rest: 'resting',
  kept: 'kept',
  part: 'in part',
  open: 'not yet',
  free: 'not needed this time',
};
/**
 * The last days of every habit. One stop for the Tab key, then arrows. `x` ticks and `r` rests, so a
 * week is set right without a mouse.
 */
export function Matrix({
  model,
  count,
  open,
}: {
  model: Model;
  count: number;
  open: (h: Entry) => void;
}) {
  const { active, date } = model;
  const range = days(date, count);
  const [at, move] = useState<[row: number, column: number]>([0, count - 1]);
  const [said, say] = useState('');
  const sheet = useRef<HTMLDivElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const row = Math.min(at[0], active.length - 1);
  const column = Math.min(at[1], count - 1);
  // The day in hand stands at the right edge, so a narrow sheet begins there.
  useLayoutEffect(() => {
    if (strip.current) strip.current.scrollLeft = strip.current.scrollWidth;
  }, [date, count]);
  function words(h: Entry, d: Day) {
    const { state } = model.pointOf(h, d);
    const c = model.checkOf(h, d);
    const shown = ['kept', 'part', 'open'].includes(state);
    return (shown && progress(asOf(h.payload, d), c, model.low(h, d))) || states[state];
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const h = active[row];
    const d = range[column];
    if (!h || !d) return;
    const go = (r: number, c: number) => {
      const next: [number, number] = [
        Math.max(0, Math.min(active.length - 1, r)),
        Math.max(0, Math.min(count - 1, c)),
      ];
      move(next);
      sheet.current?.querySelector<HTMLElement>(`[data-cell="${next[0]} ${next[1]}"]`)?.focus();
    };
    const asks = !['none', 'break'].includes(model.pointOf(h, d).state);
    const act: Record<string, () => void> = {
      ArrowLeft: () => go(row, column - 1),
      ArrowRight: () => go(row, column + 1),
      ArrowUp: () => go(row - 1, column),
      ArrowDown: () => go(row + 1, column),
      Home: () => go(row, 0),
      End: () => go(row, count - 1),
      x: () => asks && model.press(h, d),
      r: () => asks && model.rest(h, d),
    };
    const run = act[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!run) return;
    e.preventDefault();
    if (e.repeat && (e.key === 'x' || e.key === 'r')) return;
    run();
    if (!asks && /^[xr]$/i.test(e.key)) say(`${format(d)} is not planned for ${h.payload.title}.`);
  }
  if (!active.length) return null;
  return (
    <section className="habit-matrix" aria-label="Habit matrix" ref={sheet}>
      <h2>{count === 7 ? 'The last seven days' : 'The last two weeks'}</h2>
      <div className="matrix-scroll" ref={strip}>
        <div className="matrix-days" aria-hidden="true">
          <span />
          {range.map((day) => (
            <span key={day} data-today={day === model.today} data-here={day === date}>
              {format(day, undefined, { weekday: 'narrow' })}
              <strong>{Number(day.slice(8))}</strong>
            </span>
          ))}
        </div>
        {active.map((h, r) => (
          <div key={h.id} className="matrix-line">
            <button
              type="button"
              className="matrix-name"
              // The list beside it opens the same page, and one Tab stop is enough for a grid.
              tabIndex={-1}
              onClick={() => open(h)}
            >
              {h.payload.title}
            </button>
            {range.map((d, c) => {
              const point = model.pointOf(h, d);
              const asks = !['none', 'break'].includes(point.state);
              const day = format(d, undefined, { weekday: 'long', day: 'numeric' });
              return (
                <button
                  key={d}
                  type="button"
                  className="day-cell"
                  data-cell={`${r} ${c}`}
                  data-state={point.state}
                  data-here={d === date}
                  tabIndex={r === row && c === column ? 0 : -1}
                  aria-label={`${h.payload.title}, ${day}: ${words(h, d)}`}
                  aria-pressed={asks ? point.credit === 1 : undefined}
                  aria-disabled={!asks}
                  title={`${day}: ${words(h, d)}`}
                  onFocus={() => move([r, c])}
                  onKeyDown={onKeyDown}
                  onClick={() => {
                    if (asks) model.press(h, d);
                  }}
                >
                  <i aria-hidden="true" />
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="quiet habit-keys">
        Arrow keys move, <kbd>x</kbd> ticks, <kbd>r</kbd> rests.
      </p>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
      <ul className="habit-legend" aria-hidden="true">
        {(
          [
            ['kept', 'Kept'],
            ['part', 'In part'],
            ['open', 'Not yet'],
            ['rest', 'Rest or break'],
            ['free', 'Not needed'],
          ] as const
        ).map(([state, label]) => (
          <li key={state}>
            <span className="day-cell" data-state={state}>
              <i />
            </span>
            {label}
          </li>
        ))}
      </ul>
    </section>
  );
}
