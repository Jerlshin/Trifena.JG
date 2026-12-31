import { cut, Figure, Readout, Rows, useRove, useWidth } from '../../design-system/Figure';
import { Action } from '../../design-system/Primitives';
import { initials, longDay, relationships, rhythmWords, ringOf, warmthWords } from './engine';
import type { Friend } from './store';

const names = ['Every week or so', 'Every month or so', 'A few times a year'];
const shortNames = ['Weekly', 'Monthly', 'Seasonal'];
/** Everyone with a rhythm on three rings. Whoever would enjoy a hello stands nearer to the middle. */
export function Rings({ friends, open }: { friends: Friend[]; open: (id: string) => void }) {
  const { ref, width } = useWidth();
  const size = Math.min(620, width);
  const middle = size / 2;
  const step = (middle - 34) / 3;
  const stones = ([0, 1, 2] as const).flatMap((ring) => {
    const here = friends
      .filter((f) => !f.item.payload.noRhythm && ringOf(f.item.payload.cadenceDays) === ring)
      .sort((a, b) => a.item.payload.title.localeCompare(b.item.payload.title));
    const radius = step * (ring + 1);
    const room = Math.max(1, Math.floor((2 * Math.PI * radius) / 34));
    // Names need twice the width of a stone. The words below always have them.
    const named = here.length * 2 <= room;
    return here.slice(0, room).map((friend, i) => {
      const { left = 0 } = friend.now;
      const every = friend.item.payload.cadenceDays;
      const near = Math.max(0, Math.min(1, 1 - left / every));
      const angle = (i / Math.min(here.length, room)) * 2 * Math.PI - Math.PI / 2 + ring * 0.3;
      const at = radius - near * near * step * 0.5;
      return {
        friend,
        named,
        x: middle + Math.cos(angle) * at,
        y: middle + Math.sin(angle) * at,
        due: left <= 0,
      };
    });
  });
  const rove = useRove(stones.length);
  const active = stones[rove.at];
  const rhythmic = friends.filter((f) => !f.item.payload.noRhythm);
  const due = rhythmic.filter((f) => (f.now.left ?? 1) <= 0).length;
  const words = (f: Friend) => warmthWords(f.now, longDay);
  return (
    <Figure
      form="rings"
      label="Circle of attention"
      finding={
        due
          ? `${due === 1 ? 'One person' : `${due} people`} would enjoy a hello.`
          : 'Everyone is within their usual rhythm.'
      }
      need={rhythmic.length ? undefined : 'Nobody has a rhythm yet.'}
      height={420}
      after={
        <Rows
          label="Circle of attention"
          head={['Name', 'Rhythm', 'Now']}
          rows={() =>
            rhythmic.map((f) => [
              f.item.payload.title,
              rhythmWords(f.item.payload.cadenceDays),
              words(f),
            ])
          }
        />
      }
    >
      <div ref={ref}>
        {/* biome-ignore lint/a11y/noStaticElementInteractions: arrow keys move between the names inside */}
        <div
          className="rings"
          ref={rove.box}
          onKeyDown={rove.onKeyDown}
          style={{ width: size, height: size }}
        >
          <svg width={size} height={size} aria-hidden="true">
            {[3, 2, 1].map((n) => (
              <circle key={n} className="ring-wash" cx={middle} cy={middle} r={step * n} />
            ))}
            <circle className="ring-core" cx={middle} cy={middle} r={5} />
            {shortNames.map((ringLabel, i) => (
              <text
                key={ringLabel}
                className="ring-label"
                x={middle - Math.round(step * (i + 1) * 0.62)}
                y={middle - Math.round(step * (i + 1) * 0.72)}
              >
                {ringLabel}
              </text>
            ))}
          </svg>
          {stones.map(({ friend, named, x, y, due: wanted }, i) => {
            const { id, payload } = friend.item;
            return (
              <button
                key={id}
                type="button"
                className="ring-stone"
                data-due={wanted}
                data-group={relationships.indexOf(payload.relationship)}
                style={{ transform: `translate(${x}px, ${y}px)` }}
                onClick={() => open(id)}
                {...rove.stop(i)}
              >
                <span aria-hidden="true">{initials(payload.title)}</span>
                <small className={named ? undefined : 'sr-only'}>
                  {named ? cut(payload.title, 12) : payload.title}
                </small>
                <small className="sr-only">{words(friend)}</small>
              </button>
            );
          })}
        </div>
      </div>
      <p className="quiet">From the middle: {names.join(', ').toLowerCase()}.</p>
      <Readout
        open={
          active && (
            <Action tone="ghost" onClick={() => open(active.friend.item.id)}>
              Open
            </Action>
          )
        }
      >
        {active && `${active.friend.item.payload.title} · ${words(active.friend)}`}
      </Readout>
    </Figure>
  );
}
