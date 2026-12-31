import { type Entry, groups } from './engine';
import type { Model } from './useHabits';

const [around, thick] = [50, 9];
/** What the round ends of a stroke add to it on both sides, and the light between two beads. */
const ends = (thick / around) * (180 / Math.PI);
const light = 5;
/** Below this a bead is no longer a bead, and one smooth ring says more. */
const most = 15;

interface Bead {
  id: string;
  /** 0 to 1, or null for a rest. */
  credit: number | null;
}
/** The habits a day asks for, from morning to evening, as the ring counts them. */
export function beadsOf({ active, date, pointOf }: Pick<Model, 'active' | 'date' | 'pointOf'>) {
  return groups(active)
    .flatMap((g) => g.rows)
    .flatMap((h: Entry): Bead[] => {
      const { state, credit, of } = pointOf(h, date);
      if (state === 'rest') return [{ id: h.id, credit: null }];
      return credit === null || (of === 0 && state !== 'open') ? [] : [{ id: h.id, credit }];
    });
}
function Arc({ from, length, ink }: { from: number; length: number; ink: string }) {
  return (
    <circle
      cx={60}
      cy={60}
      r={around}
      pathLength={360}
      strokeDasharray={`${length} 360`}
      transform={`rotate(${from - 90} 60 60)`}
      className={ink}
    />
  );
}
/**
 * The day as a tray: one bead for each habit, in the order of the day, beginning at the top. A bead
 * fills as its habit does, a rest is a small stone, and the sun stands beside the one that is next.
 */
export function Tray({
  beads,
  next,
  ratio,
  size,
}: {
  beads: Bead[];
  next?: string;
  ratio: number;
  size: number;
}) {
  const whole = beads.length > 0 && beads.every((b) => b.credit === 1);
  const smooth = whole || beads.length > most || beads.length < 2;
  const each = 360 / Math.max(1, beads.length);
  const length = each - ends - light;
  const at = beads.findIndex((b) => b.id === next);
  const place = (i: number, r: number) => {
    const angle = ((i + 0.5) * each - 90) * (Math.PI / 180);
    return { cx: 60 + r * Math.cos(angle), cy: 60 + r * Math.sin(angle) };
  };
  return (
    <svg
      aria-hidden="true"
      className="tray"
      width={size}
      height={size}
      viewBox="0 0 120 120"
      fill="none"
      strokeWidth={thick}
      strokeLinecap="round"
      data-whole={whole}
    >
      {smooth ? (
        <>
          <circle cx={60} cy={60} r={around} className="tray-bed" />
          {ratio > 0 && <Arc from={0} length={360 * Math.min(1, ratio)} ink="tray-bead" />}
        </>
      ) : (
        beads.map((b, i) => {
          const from = i * each + (ends + light) / 2;
          if (b.credit === null)
            return <circle key={b.id} {...place(i, around)} r={3.5} className="tray-rest" />;
          return (
            <g key={b.id}>
              <Arc from={from} length={length} ink="tray-bed" />
              {b.credit > 0 && (
                <Arc from={from} length={Math.max(0.5, length * b.credit)} ink="tray-bead" />
              )}
            </g>
          );
        })
      )}
      {!smooth && at >= 0 && <circle {...place(at, 38.5)} r={2.6} className="tray-sun" />}
    </svg>
  );
}
