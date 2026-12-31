import { assertLocalDate, isValidLocalDate } from '@shared/dates/localDate';
import { Pause, Play } from 'lucide-react';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { timed } from './engine';
import { clock, elapsed, useTimer } from './timer';
import type { Model } from './useHabits';

/** Nobody means to stretch for three hours. A timer that was forgotten asks how long it was. */
const long = 180 * 60;
/** One line while a timer runs. Its minutes are written once, at the end. */
export function Running({ model }: { model: Model }) {
  const { timing, pause, resume, end } = useTimer(model.uid, true);
  const [minutes, set] = useState('');
  const h = timing && model.items.find((x) => x.id === timing.id);
  if (!timing || timing.root !== model.space.root || !model.on('timers')) return null;
  if (!h) {
    // Still being read, or gone. Only then is there nothing left to add the minutes to.
    if (!model.whole) return null;
    return (
      <section className="habit-running" aria-label="Timer">
        <p className="grow">The habit of this timer is not here any more.</p>
        <Action onClick={end}>End the timer</Action>
      </section>
    );
  }
  const seconds = elapsed(timing, Date.now()) / 1000;
  const running = timing.at !== undefined;
  const { title } = h.payload;
  const day = isValidLocalDate(timing.day) ? assertLocalDate(timing.day) : model.today;
  const stop = (add: number) => {
    end();
    model.log(
      h,
      day,
      (old) => timed(old, add),
      `${Math.max(1, Math.round(add / 60))} min added to ${title}`,
    );
  };
  const forgotten = seconds > long;
  const typed = Number(minutes);
  return (
    <section className="habit-running" aria-label="Timer">
      <p className="grow">
        <strong>{title}</strong>
        <span role="timer" aria-label={`Time for ${title}`}>
          {clock(seconds * 1000)}
        </span>
        {!running && <small>Paused</small>}
      </p>
      {forgotten ? (
        <>
          <label className="field">
            This ran for a long time. Minutes to add
            <input
              type="number"
              min={1}
              max={1440}
              value={minutes}
              onChange={(e) => set(e.target.value)}
            />
          </label>
          <Action
            tone="primary"
            disabled={!(typed >= 1 && typed <= 1440)}
            onClick={() => stop(Math.round(typed) * 60)}
          >
            Add
          </Action>
        </>
      ) : (
        <>
          <Action onClick={running ? pause : resume}>
            {running ? (
              <Pause size={16} aria-hidden="true" />
            ) : (
              <Play size={16} aria-hidden="true" />
            )}
            {running ? 'Pause' : 'Go on'}
          </Action>
          <Action tone="primary" disabled={seconds < 1} onClick={() => stop(seconds)}>
            Stop and add
          </Action>
        </>
      )}
      <Action tone="ghost" onClick={end}>
        End without adding
      </Action>
    </section>
  );
}
