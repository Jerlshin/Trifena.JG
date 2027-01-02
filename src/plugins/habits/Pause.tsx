import { Tip } from '@core/guide/Tip';
import {
  assertLocalDate,
  formatLocalDate as format,
  isValidLocalDate,
} from '@shared/dates/localDate';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
import type { Entry } from './engine';
import type { Model } from './useHabits';

/** Days that count neither for nor against, for one habit or for several at once. */
export function Pause({ model, h, close }: { model: Model; h?: Entry; close: () => void }) {
  const { today } = model;
  const rows = model.active.filter(model.canEdit);
  const [chosen, choose] = useState(() => new Set(h ? [h.id] : rows.map((r) => r.id)));
  const [from, begin] = useState<string>(today);
  const [to, finish] = useState('');
  const [reason, say] = useState('');
  const starts = isValidLocalDate(from);
  const ends = !to || (isValidLocalDate(to) && to >= from);
  const picked = h ? [h] : rows.filter((r) => chosen.has(r.id));
  return (
    <Sheet title={h ? `A break for ${h.payload.title}` : 'Take a break'} close={close}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (!starts || !ends || !picked.length) return;
          const rest = {
            from: assertLocalDate(from),
            ...(to ? { to: assertLocalDate(to) } : {}),
            reason,
          };
          if (model.pause(picked, rest)) close();
        }}
      >
        <Tip about="habits.rest" name="breaks">
          <p className="quiet">These days count neither for nor against. Nothing is lost.</p>
        </Tip>
        {!h && (
          <section aria-label="Habits">
            {rows.map((r) => (
              <TickRow
                choice
                key={r.id}
                label={r.payload.title}
                on={chosen.has(r.id)}
                set={(on) => {
                  const next = new Set(chosen);
                  if (on) next.add(r.id);
                  else next.delete(r.id);
                  choose(next);
                }}
              />
            ))}
          </section>
        )}
        <div className="split">
          <label className="field">
            From
            <input type="date" value={from} onChange={(e) => begin(e.target.value)} />
          </label>
          <label className="field">
            Until (optional)
            <input type="date" min={from} value={to} onChange={(e) => finish(e.target.value)} />
          </label>
        </div>
        <label className="field">
          Reason (optional)
          <input
            maxLength={80}
            list="habit-reasons"
            value={reason}
            onChange={(e) => say(e.target.value)}
          />
        </label>
        <datalist id="habit-reasons">
          <option value="Holiday" />
          <option value="Ill" />
          <option value="Travelling" />
        </datalist>
        <p className="quiet" aria-live="polite">
          {!ends
            ? 'The last day comes before the first.'
            : to
              ? `Goes on by itself after ${format(assertLocalDate(to))}.`
              : 'Lasts until you end it.'}
        </p>
        <div className="sheet-actions">
          <Action tone="primary" type="submit" disabled={!starts || !ends || !picked.length}>
            Start the break
          </Action>
        </div>
      </form>
    </Sheet>
  );
}
