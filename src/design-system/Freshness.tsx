import { Figure, Rows, type Told } from './Figure';
import { freshness } from './geometry';

const days = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;
/** "Due in 12 days, usually every 60". */
export function timeLeft(since: number | null, every: number) {
  if (since === null) return 'Not done yet';
  const left = every - since;
  const when = left > 0 ? `Due in ${days(left)}` : left ? `Due ${days(-left)} ago` : 'Due today';
  return `${when}, usually every ${every === 1 ? 'day' : every}`;
}
export interface Fresh {
  id: string;
  label: string;
  /** Days since the last time, or null when it has not been done. */
  since: number | null;
  /** The usual number of days between. */
  every: number;
  /** Other words than "Due in 12 days", such as "Three weeks past your usual rhythm". */
  words?: string;
  open?: () => void;
}
/**
 * The scale alone, for a card or a row: full after the work, empty on the due day in the middle,
 * then woven onward for up to one more rhythm. Calm at every length.
 */
export function FreshnessBar({
  label,
  since,
  every,
  words = timeLeft(since, every),
}: Omit<Fresh, 'id' | 'open'>) {
  const { left, past, beyond } = freshness(since ?? 0, every);
  return (
    // biome-ignore lint/a11y/useSemanticElements: a native meter cannot show time past on one scale
    <span
      className="fresh"
      role="meter"
      aria-label={label}
      aria-valuemin={-100}
      aria-valuemax={100}
      aria-valuenow={since === null ? 0 : Math.round((left - past) * 100)}
      aria-valuetext={words}
      data-unknown={since === null}
      data-beyond={beyond}
    >
      <span className="fresh-left">
        {since !== null && <i style={{ transform: `scaleX(${left})` }} />}
      </span>
      <b />
      <span className="fresh-past">
        <i style={{ width: `${past * 100}%` }} />
      </span>
    </span>
  );
}
/** Many things on one scale: chores, people, verses, groceries. Sort them before you pass them. */
export function Freshness({
  label,
  finding,
  need,
  table = true,
  rows,
  ends = ['Just done', 'Due', 'One rhythm later'],
}: Told & {
  rows: Fresh[];
  /** Words under the scale: full, empty, and the far end. */
  ends?: [string, string, string];
}) {
  return (
    <Figure
      form="freshness"
      label={label}
      finding={finding}
      need={need ?? (rows.length ? undefined : 'Nothing with a rhythm yet.')}
      height={80}
      after={
        table && (
          <Rows
            label={label}
            head={['Name', 'Days since', 'Usual rhythm', 'In words']}
            rows={() =>
              rows.map((r) => [
                r.label,
                r.since ?? '–',
                days(r.every),
                r.words ?? timeLeft(r.since, r.every),
              ])
            }
          />
        )
      }
    >
      <ul className="fresh-list">
        {rows.map((r) => (
          <li key={r.id}>
            {r.open ? (
              <button type="button" className="fresh-name" dir="auto" onClick={r.open}>
                {r.label}
              </button>
            ) : (
              <span className="fresh-name" dir="auto">
                {r.label}
              </span>
            )}
            <span className="quiet">{r.words ?? timeLeft(r.since, r.every)}</span>
            <FreshnessBar label={r.label} since={r.since} every={r.every} words={r.words} />
          </li>
        ))}
      </ul>
      <div className="fresh-ends quiet" aria-hidden="true">
        {ends.map((word) => (
          <span key={word}>{word}</span>
        ))}
      </div>
    </Figure>
  );
}
