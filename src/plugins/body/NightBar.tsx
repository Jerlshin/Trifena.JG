import { Moon } from 'lucide-react';
import { minuteOf, timeOf } from './engine';
import { clock } from './words';

const evening = -360;
const noon = 720;
/** Minutes from the midnight in between, so an evening lies before it. */
const fromMidnight = (time: string) => {
  const m = minuteOf(time);
  return m >= noon ? m - 1440 : m;
};
/** The hours a bar has to show: six in the evening to noon, and more for a night at another time. */
export function hoursOf(nights: { bed: string; up: string }[]) {
  const spans = nights.map(({ bed, up }) => {
    const from = fromMidnight(bed);
    return { from, to: from + ((minuteOf(up) - minuteOf(bed) + 1440) % 1440) };
  });
  const whole = (m: number) => Math.ceil(m / 180) * 180;
  return {
    spans,
    low: Math.min(evening, ...spans.map((s) => -whole(-s.from))),
    high: Math.max(noon, ...spans.map((s) => whole(s.to))),
  };
}
/**
 * One night across midnight, over the window that is usual. The words beside it say the same, so
 * the drawing stays silent.
 */
export function NightBar({
  bed,
  up,
  usual,
}: {
  bed: string | null;
  up: string | null;
  usual?: { bed: string; up: string } | null;
}) {
  const own = bed && up ? { bed, up } : null;
  if (!own && !usual) return null;
  const { spans, low, high } = hoursOf([own ?? usual, usual].flatMap((n) => (n ? [n] : [])));
  const at = (m: number) => `${((m - low) / (high - low)) * 100}%`;
  const place = (s?: { from: number; to: number }) =>
    s && { left: at(s.from), width: `${((s.to - s.from) / (high - low)) * 100}%` };
  const hours = Array.from({ length: (high - low) / 180 + 1 }, (_, i) => low + i * 180);
  return (
    <div className="night-bar">
      <div className="night-sky" aria-hidden="true">
        {hours.map((h) => (
          <i
            key={h}
            className="night-hour"
            data-midnight={h % 1440 === 0}
            style={{ left: at(h) }}
          />
        ))}
        {usual && <i className="night-usual" style={place(spans[1])} />}
        {own && <i className="night-slept" style={place(spans[0])} />}
      </div>
      <div className="night-hours" aria-hidden="true">
        {hours.map((h) => (
          <span key={h} style={{ left: at(h) }}>
            {h % 1440 === 0 ? <Moon size={13} /> : clock(timeOf(h)).replace(':00', '')}
          </span>
        ))}
      </div>
      {usual && (
        <p className="night-key">
          <i aria-hidden="true" />
          Your usual window, {clock(usual.bed)} to {clock(usual.up)}
        </p>
      )}
    </div>
  );
}
