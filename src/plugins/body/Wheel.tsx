import { type KeyboardEvent, useEffect, useLayoutEffect, useRef } from 'react';
import { minuteOf, timeOf } from './engine';
import { clock } from './words';

const step = 5;
const count = 1440 / step;
const keys: Record<string, number> = {
  ArrowUp: step,
  ArrowRight: step,
  ArrowDown: -step,
  ArrowLeft: -step,
  PageUp: 60,
  PageDown: -60,
};
/**
 * A time of day to turn with a thumb. It scrolls like any list, so it moves as fast or as exactly as
 * the hand does, and arrow keys turn it by five minutes. `start` is where the list begins: noon for
 * going to bed, so that midnight lies in the middle.
 */
export function Wheel({
  label,
  value,
  set,
  start = 0,
}: {
  label: string;
  value: string;
  set: (time: string) => void;
  start?: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const turning = useRef(0);
  const indexOf = (time: string) =>
    Math.round((((minuteOf(time) - start) % 1440) + 1440) / step) % count;
  const at = indexOf(value);
  const height = () => box.current?.querySelector('span')?.getBoundingClientRect().height ?? 0;
  useLayoutEffect(() => {
    // While a hand turns the wheel it leads, and the value follows.
    if (box.current && !turning.current) box.current.scrollTop = at * height();
  }, [at]);
  useEffect(() => () => clearTimeout(turning.current), []);
  function onScroll() {
    const tall = height();
    if (!box.current || !tall) return;
    const next = Math.min(count - 1, Math.max(0, Math.round(box.current.scrollTop / tall)));
    clearTimeout(turning.current);
    turning.current = window.setTimeout(() => {
      turning.current = 0;
    }, 160);
    if (next !== at) set(timeOf(start + next * step));
  }
  function onKeyDown(e: KeyboardEvent) {
    const by = keys[e.key];
    if (!by || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    clearTimeout(turning.current);
    turning.current = 0;
    set(timeOf(start + at * step + by));
  }
  return (
    <div className="wheel-field">
      <span className="quiet" aria-hidden="true">
        {label}
      </span>
      <div
        ref={box}
        className="wheel"
        role="spinbutton"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={1439}
        aria-valuenow={minuteOf(value)}
        aria-valuetext={clock(value)}
        onScroll={onScroll}
        onKeyDown={onKeyDown}
      >
        {Array.from({ length: count }, (_, i) => {
          const time = timeOf(start + i * step);
          return (
            // biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/useKeyWithClickEvents: the wheel itself answers to keys
            <span key={time} data-on={i === at} onClick={() => set(time)}>
              {clock(time)}
            </span>
          );
        })}
      </div>
    </div>
  );
}
