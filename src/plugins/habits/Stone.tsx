import { Check, Leaf, Plus } from 'lucide-react';
import { useState } from 'react';
import { days, type Entry } from './engine';
import { status, tapOf, useHold } from './Row';
import type { Model } from './useHabits';

/** The seven days before this one, as the stones someone already stepped on. */
function Trail({ h, model }: { h: Entry; model: Model }) {
  const past = days(model.date, 8)
    .slice(0, 7)
    .map((d) => model.pointOf(h, d));
  const asked = past.filter((p) => ['kept', 'part', 'open'].includes(p.state));
  const kept = asked.filter((p) => p.state === 'kept').length;
  if (!asked.length) return <span />;
  return (
    <span className="stone-trail">
      <span className="sr-only">
        Kept on {kept} of {asked.length} days last week
      </span>
      {past.map((p) => (
        <i key={p.day} data-was={p.state} />
      ))}
    </span>
  );
}
/**
 * A habit as a stone in the current. One press keeps it: water rises inside and a ring runs out from
 * it. Grace gives the day off, which counts neither for nor against. Holding the stone does the same.
 */
export function Stone({ h, model, open }: { h: Entry; model: Model; open: (h: Entry) => void }) {
  const { date } = model;
  const [presses, press] = useState(0);
  const hold = useHold(() => model.rest(h, date));
  const { title, mode } = h.payload;
  const { state, credit } = model.pointOf(h, date);
  const mark = model.checkOf(h, date);
  const { label, adds } = tapOf(h, date);
  const over = mode === 'Limit' && mark.recorded && credit === 0;
  const resting = state === 'rest';
  const value = mark.recorded || !adds ? Math.min(1, credit ?? 0) : 0;
  const Mark = resting ? Leaf : value >= 1 ? Check : adds ? Plus : null;
  const asks = !['none', 'break'].includes(state);
  return (
    <li className="stone" data-state={over ? 'over' : state} data-habit={h.id}>
      {model.canLog && asks && (
        <button
          type="button"
          className="stone-face"
          aria-label={label}
          aria-pressed={adds ? undefined : credit === 1}
          {...hold}
          onClick={() => {
            press((n) => n + 1);
            model.press(h, date);
          }}
        >
          {presses > 0 && <i key={presses} className="stone-wake" />}
          <span className="stone-water">
            <i data-full={value >= 1} style={{ transform: `translateY(${(1 - value) * 104}%)` }} />
          </span>
          <span className="stone-mark" aria-hidden="true">
            {Mark ? <Mark size={25} strokeWidth={1.9} /> : <b />}
          </span>
        </button>
      )}
      <Trail h={h} model={model} />
      <button type="button" className="stone-name" onClick={() => open(h)}>
        <strong>{title}</strong>
        <small>{status(h, date, model)}</small>
      </button>
      {model.canLog && asks && (value < 1 || resting) && (
        <button
          type="button"
          className="stone-grace"
          aria-label={`Grace · Rest today: ${title}`}
          aria-pressed={resting}
          title={resting ? 'Resting today' : 'Let it rest today'}
          onClick={() => model.rest(h, date)}
        >
          <Leaf size={14} aria-hidden="true" /> Grace
        </button>
      )}
    </li>
  );
}
