import { Tip } from '@core/guide/Tip';
import { ArrowLeft, Pause, Play } from 'lucide-react';
import { useEffect, useReducer, useRef } from 'react';
import { Action } from '../../design-system/Primitives';
import { SwitchRow } from '../../design-system/Switch';
import { Arc } from './Arc';
import { clock, elapsed, type Row, type Session, span, spend, steps } from './engine';
import { tone, useSession, useTick } from './session';
import type { Model } from './useTasks';

export const usual = 25;
const minute = 60_000;

/** One line on the task page while a session runs, with the way back to it. */
export function Running({
  session,
  title,
  open,
  end,
}: {
  session: Session;
  title: string;
  /** Missing when its task is not in view here, so all that is left is to end it. */
  open?: () => void;
  end: () => void;
}) {
  const [, draw] = useReducer((n: number) => n + 1, 0);
  useTick(session.at !== undefined, draw);
  return (
    <section className="task-running" aria-label="Focus is running">
      <p className="grow">
        <strong>{title}</strong>
        <small>
          {session.at === undefined ? 'Paused at' : 'In focus for'}{' '}
          {clock(elapsed(session, Date.now()))}
        </small>
      </p>
      {open ? (
        <Action onClick={open}>Open focus</Action>
      ) : (
        <Action onClick={end}>End without adding</Action>
      )}
    </section>
  );
}

/** One task on a quiet page. The clock follows the start time, so a locked phone changes nothing. */
export function Focus({ model, item, back }: { model: Model; item: Row; back: () => void }) {
  const { session, begin, pause, resume, extend, end } = useSession(model.uid);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const here = session?.id === item.id && session.root === model.space.root ? session : undefined;
  const running = here?.at !== undefined;
  useTick(running, draw);
  const t = item.payload;
  const plan = here?.plan ?? t.estimateMins ?? usual;
  const spent = here ? elapsed(here, Date.now()) : 0;
  const over = !!here && spent >= plan * minute;
  const sound = model.settings?.sound === true;
  const rung = useRef(false);
  useEffect(() => {
    if (over && running && sound && !rung.current) tone();
    rung.current = over;
  }, [over, running, sound]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const minutes = Math.round(spent / minute);
  /** Nobody works through the night. A clock that was forgotten asks which time is true. */
  const forgotten = minutes > plan + 60;
  function stop(add: number, finish = false) {
    end();
    if (add > 0)
      model.update(
        item,
        { spent: spend(t.spent, model.today, add) },
        finish ? undefined : `${span(add)} added to “${t.title}”.`,
      );
    if (finish) model.move(item, 'Done');
    back();
  }
  const list = steps(t);
  const mine = model.may(item, { subtasks: [] });
  const left = Math.max(0, plan * minute - spent);
  return (
    <div className="page showcase">
      <div className="page-stock task-focus">
        <Tip about="tasks.focus" name="focus">
          <Action tone="ghost" className="start" onClick={back}>
            <ArrowLeft size={16} aria-hidden="true" />
            {here ? 'Back, and keep the time running' : 'Back to tasks'}
          </Action>
        </Tip>
        <h1 tabIndex={-1} ref={heading}>
          {t.title}
        </h1>
        <div className="task-dial">
          <Arc share={spent / (plan * minute)} resting={!running} />
          <p className="task-clock" role="timer" aria-label="Focus time">
            {clock(over ? spent : left)}
          </p>
        </div>
        <p className="quiet task-hush" aria-live="polite">
          {!here
            ? `${span(plan)}, or as long as you like.`
            : over
              ? `${span(plan)} are over. Stop here, or stay a little.`
              : running
                ? 'Take your time. It keeps counting when the screen is locked.'
                : 'Paused.'}
        </p>
        <div className="line task-hush">
          {!here && (
            <Action tone="primary" onClick={() => begin(model.space.root, item.id, plan)}>
              <Play size={16} aria-hidden="true" />
              Start {plan} min
            </Action>
          )}
          {here && running && !forgotten && (
            <Action onClick={pause}>
              <Pause size={16} aria-hidden="true" />
              Pause
            </Action>
          )}
          {here && !running && (
            <Action tone="primary" onClick={resume}>
              <Play size={16} aria-hidden="true" />
              Go on
            </Action>
          )}
          {over && !forgotten && <Action onClick={() => extend(10)}>10 min more</Action>}
          {here && !forgotten && (
            <>
              <Action tone={running ? 'primary' : ''} onClick={() => stop(minutes)}>
                Stop{minutes ? ` and add ${minutes} min` : ''}
              </Action>
              {model.mayFinish(item) && (
                <Action onClick={() => stop(minutes, true)}>Finish the task</Action>
              )}
            </>
          )}
          {here && forgotten && (
            <>
              <Action tone="primary" onClick={() => stop(plan)}>
                Add the planned {span(plan)}
              </Action>
              <Action onClick={() => stop(Math.min(minutes, 1440))}>
                Add all {span(Math.min(minutes, 1440))}
              </Action>
              <Action tone="ghost" onClick={() => stop(0)}>
                Add nothing
              </Action>
            </>
          )}
        </div>
        {t.notes && <p className="record-text">{t.notes}</p>}
        {list.length > 0 && (
          <section className="record-block" aria-label="Steps">
            <h2 className="eyebrow">Steps</h2>
            {list.map((s, i) => (
              <label key={s.id} className="check-line">
                <input
                  type="checkbox"
                  checked={s.done}
                  disabled={!mine}
                  onChange={() =>
                    void model.update(item, {
                      subtasks: list.map((v, k) => (i === k ? { ...v, done: !v.done } : v)),
                    })
                  }
                />
                <span className={s.done ? 'struck' : ''}>{s.title}</span>
              </label>
            ))}
          </section>
        )}
        {model.mine && (
          <SwitchRow
            title="A soft tone at the end"
            note="Only while this page is open. Off unless you turn it on."
            label="A soft tone at the end"
            checked={sound}
            set={(on) =>
              void model.updateModuleSettings?.('tasks', { ...model.settings, sound: on })
            }
          />
        )}
      </div>
    </div>
  );
}
