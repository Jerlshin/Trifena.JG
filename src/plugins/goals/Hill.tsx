import { useId } from 'react';
import { type Goal, isCounted, isKept, pace, ratio } from './engine';

type Size = { width: number; height: number };
/** For the page at a desk and in the hand, for a tile on the dashboard, and for a line in a list. */
const sizes = {
  wide: { width: 1000, height: 152 },
  hand: { width: 360, height: 104 },
  tile: { width: 480, height: 104 },
  mini: { width: 104, height: 40 },
} satisfies Record<string, Size>;

/** A place on the path, for a share of the way: gentle at first, steeper later, level at the top. */
export function placeAt(share: number, { width, height }: Size) {
  const t = Math.min(1, Math.max(0, share));
  const edge = height * 0.16;
  const rise = t * t * (3 - 2 * t) + 0.045 * Math.sin(t * Math.PI * 3) * (1 - t);
  return {
    x: edge + t * (width - 2 * edge),
    y: height * 0.84 - rise * height * 0.62,
  };
}
const steps = Array.from({ length: 49 }, (_, i) => i / 48);
const line = (size: Size, to = 1) =>
  [...steps.filter((t) => t < to), to]
    .map((t, i) => {
      const { x, y } = placeAt(t, size);
      return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join('');

export interface Stone {
  id: string;
  done: boolean;
  share: number;
}
/**
 * What is done lies behind the present place and what is still to come lies ahead of it, in even
 * steps. The chart beside it knows the days; a path only knows before and after.
 */
export function stonesOf(goal: Goal, share: number): Stone[] {
  const place = (done: boolean) => {
    const own = goal.milestones.filter((m) => m.done === done);
    const [from, way] = done ? [0, share] : [share, 1 - share];
    return own.map((m, i) => ({
      id: m.id ?? `${done} ${m.title}`,
      done,
      share: from + (way * (i + 1)) / (own.length + 1),
    }));
  };
  // Without a number the milestones are the way itself, so each one is a step of the same size.
  if (!isCounted(goal)) {
    const { length } = goal.milestones;
    return [...goal.milestones]
      .sort((a, b) => Number(b.done) - Number(a.done))
      .map((m, i) => ({ id: m.id ?? m.title, done: m.done, share: (i + 1) / length }));
  }
  return [...place(true), ...place(false)];
}

/** How far up someone is. Something kept up every week goes along with its time instead. */
export function shareOf(goal: Goal, value: number | undefined, today: Goal['start']) {
  if (goal.state === 'Reached') return 1;
  if (isKept(goal)) return pace(goal, today);
  return value === undefined ? undefined : Math.min(1, ratio(goal, value));
}

/** The goal as a path up a hillside. Its words stand beside it, so this is only the picture. */
export function Hill({
  goal,
  share,
  stones = true,
  as,
}: {
  goal: Goal;
  /** Undefined while nobody knows. The path is there then, and nobody stands on it. */
  share: number | undefined;
  stones?: boolean;
  as: keyof typeof sizes;
}) {
  const dusk = useId();
  const mini = as === 'mini';
  const size = sizes[as];
  const { width, height } = size;
  const way = line(size);
  const first = placeAt(0, size);
  const top = placeAt(1, size);
  const here = share === undefined ? undefined : placeAt(share, size);
  const land = `${way}L${width} ${top.y.toFixed(1)}V${height}H0V${first.y.toFixed(1)}Z`;
  const ridge = `M0 ${height * 0.7}C${width * 0.2} ${height * 0.42} ${width * 0.34} ${height * 0.66} ${width * 0.5} ${height * 0.46}S${width * 0.82} ${height * 0.02} ${width} ${height * 0.2}V${height}H0Z`;
  return (
    <svg
      className="goal-hill"
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden="true"
      data-mini={mini}
      data-state={goal.state}
    >
      {!mini && (
        <>
          <defs>
            <linearGradient id={dusk} x1="0" y1="0" x2="0" y2="1">
              <stop className="goal-light" offset="0%" />
              <stop className="goal-mist" offset="100%" />
            </linearGradient>
          </defs>
          <path d={ridge} fill={`url(#${dusk})`} opacity={0.6} />
          <path d={land} fill={`url(#${dusk})`} />
        </>
      )}
      <path className="goal-ahead" d={way} />
      {share !== undefined && share > 0 && <path className="goal-gone" d={line(size, share)} />}
      {stones &&
        !mini &&
        stonesOf(goal, share ?? 0).map((s) => {
          const at = placeAt(s.share, size);
          return (
            <ellipse
              key={s.id}
              className="goal-stone"
              data-done={s.done}
              cx={at.x}
              cy={at.y}
              rx={as === 'wide' ? 7.5 : 5.5}
              ry={as === 'wide' ? 5.5 : 4}
            />
          );
        })}
      <circle className="goal-top" cx={top.x} cy={top.y} r={mini ? 3 : 5} />
      {here && !mini && <circle className="goal-halo" cx={here.x} cy={here.y} r={17} />}
      {here && <circle className="goal-sun" cx={here.x} cy={here.y} r={mini ? 4.5 : 8} />}
    </svg>
  );
}
