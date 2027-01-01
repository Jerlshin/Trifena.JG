import { Check, Leaf, Plus } from 'lucide-react';
import { useState } from 'react';
import type { Entry } from './engine';
import { status, tapOf } from './Row';
import type { Model } from './useHabits';

const round = 2 * Math.PI * 46;
/**
 * A habit as a stone in shallow water. One press keeps it and the water answers. The Grace button
 * gives the day off, which counts neither for nor against.
 */
export function Stone({ h, model, open }: { h: Entry; model: Model; open: (h: Entry) => void }) {
  const { date } = model;
  const [presses, press] = useState(0);
  const { title, mode } = h.payload;
  const { state, credit } = model.pointOf(h, date);
  const mark = model.checkOf(h, date);
  const { label, adds } = tapOf(h, date);
  const over = mode === 'Limit' && mark.recorded && credit === 0;
  const resting = state === 'rest';
  const value = mark.recorded || !adds ? (credit ?? 0) : 0;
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
          onClick={() => {
            press((n) => n + 1);
            model.press(h, date);
          }}
        >
          {presses > 0 && <i key={presses} className="stone-wake" />}
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="46" />
            {value > 0 && (
              <circle
                className="stone-kept"
                cx="50"
                cy="50"
                r="46"
                strokeDasharray={`${Math.min(1, value) * round} ${round}`}
              />
            )}
          </svg>
          <span aria-hidden="true">{Mark ? <Mark size={26} strokeWidth={1.8} /> : <b />}</span>
        </button>
      )}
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
