import {
  addDaysLocalDate as add,
  assertLocalDate,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
} from '@shared/dates/localDate';

/** Where a day stands on the face: the year begins at the top and goes round like a clock. */
export function turnOf(day: Day) {
  const first = assertLocalDate(`${day.slice(0, 4)}-01-01`);
  const next = assertLocalDate(`${Number(day.slice(0, 4)) + 1}-01-01`);
  return diff(first, day) / diff(first, next);
}
const at = (turn: number, radius: number) => {
  const angle = turn * 2 * Math.PI - Math.PI / 2;
  return { x: 60 + radius * Math.cos(angle), y: 60 + radius * Math.sin(angle) };
};
/** The stretch between two days, always clockwise. A year and more goes all the way round. */
export function sweep(from: Day, to: Day, radius = 44) {
  const days = diff(from, to);
  if (days <= 0) return '';
  const start = turnOf(from);
  const way = days >= 365 ? 0.9999 : (((turnOf(to) - start) % 1) + 1) % 1;
  const [a, b] = [at(start, radius), at(start + way, radius)];
  return `M${a.x.toFixed(2)} ${a.y.toFixed(2)}A${radius} ${radius} 0 ${way > 0.5 ? 1 : 0} 1 ${b.x.toFixed(2)} ${b.y.toFixed(2)}`;
}
/**
 * The year as the face of a clock, with the way from today to a day, or from that day to today. The
 * number of days is written beside it, so this is only the picture.
 */
export function Dial({ day, today, large = false }: { day: Day; today: Day; large?: boolean }) {
  const past = day < today;
  const months = Array.from({ length: 12 }, (_, i) =>
    assertLocalDate(`${today.slice(0, 4)}-${String(i + 1).padStart(2, '0')}-01`),
  );
  const [now, then] = [at(turnOf(today), 44), at(turnOf(day), 44)];
  return (
    <svg
      className="time-dial"
      viewBox={large ? '0 0 120 120' : '10 10 100 100'}
      aria-hidden="true"
      data-large={large}
    >
      {large && <circle className="dial-face" cx={60} cy={60} r={52} />}
      <circle className="dial-year" cx={60} cy={60} r={44} />
      {(large ? months : []).map((month) => {
        const [a, b] = [at(turnOf(month), 48.5), at(turnOf(month), 52)];
        const name = at(turnOf(add(month, 14)), 34);
        return (
          <g key={month}>
            <path className="dial-tick" d={`M${a.x} ${a.y}L${b.x} ${b.y}`} />
            <text className="dial-month" x={name.x} y={name.y + 2.2}>
              {format(month, undefined, { month: 'narrow' })}
            </text>
          </g>
        );
      })}
      <path className="dial-way" d={past ? sweep(day, today) : sweep(today, day)} />
      <circle className="dial-now" cx={now.x} cy={now.y} r={large ? 2.6 : 4} />
      <circle className="dial-day" cx={then.x} cy={then.y} r={large ? 4.6 : 7} />
    </svg>
  );
}
