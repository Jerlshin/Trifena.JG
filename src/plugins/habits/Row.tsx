import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { ChevronDown, Ellipsis } from 'lucide-react';
import { type MouseEvent, type PointerEvent, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Ring } from '../../design-system/Ring';
import {
  asOf,
  counts,
  type Entry,
  onBreak,
  ruleAt,
  ruleWords,
  standing,
  stepIds,
  stepsDone,
  withSteps,
} from './engine';
import type { Model } from './useHabits';
import { progress, step } from './words';

/** One quiet line: how far today is, and what a week still asks for. */
export function status(h: Entry, d: Day, model: Model) {
  const { marks, frame } = model;
  const p = asOf(h.payload, d);
  const { state } = model.pointOf(h, d);
  const pause = onBreak(p, d);
  if (state === 'break')
    return [
      'On a break',
      pause?.to && ` until ${format(pause.to, undefined, { day: 'numeric', month: 'short' })}`,
      pause?.reason && ` · ${pause.reason}`,
    ]
      .filter(Boolean)
      .join('');
  if (state === 'rest') return 'Resting';
  if (state === 'none') return ruleWords(ruleAt(p, d));
  const quota = standing(h, d, marks, frame);
  const c = model.checkOf(h, d);
  const gentle = model.low(h, d) && p.mode === 'Target';
  return [
    quota &&
      (quota.met
        ? `Done for this ${quota.unit}`
        : `${quota.got} of ${quota.wanted} this ${quota.unit}`),
    progress(p, c, gentle) || (!quota && (state === 'kept' ? 'Kept' : 'Not yet')),
    gentle && 'low battery',
    c.note && 'with a note',
  ]
    .filter(Boolean)
    .join(' · ');
}
/** What a tap on its ring does, in words. A tick can be taken back, an amount only grows. */
export function tapOf(h: Entry, d: Day) {
  const p = asOf(h.payload, d);
  const adds = p.mode === 'Limit' || (counts(p) && !!p.by);
  return adds
    ? { label: `Add ${step(p)} to ${p.title}`, adds }
    : { label: `Check ${p.title}`, adds };
}
export function RingButton({
  h,
  d,
  model,
  size,
  done,
}: {
  h: Entry;
  d: Day;
  model: Model;
  size?: number;
  done?: () => void;
}) {
  const point = model.pointOf(h, d);
  const { label, adds } = tapOf(h, d);
  const mark = model.checkOf(h, d);
  const over = h.payload.mode === 'Limit' && mark.recorded && point.credit === 0;
  return (
    <button
      type="button"
      className="habit-ring"
      data-state={over ? 'over' : point.state}
      aria-label={label}
      aria-pressed={adds ? undefined : point.credit === 1}
      onClick={() => {
        model.press(h, d);
        done?.();
      }}
    >
      <Ring size={size} value={mark.recorded || !adds ? (point.credit ?? 0) : 0} />
    </button>
  );
}
/** A long press opens what the button with three dots opens. */
export function useHold(held: () => void) {
  const from = useRef<{ x: number; y: number; timer: number }>(undefined);
  const swallow = useRef(false);
  const end = () => {
    window.clearTimeout(from.current?.timer);
    from.current = undefined;
  };
  return {
    onPointerDown(e: PointerEvent) {
      swallow.current = false;
      if (e.pointerType === 'mouse' || !e.isPrimary) return;
      const timer = window.setTimeout(() => {
        swallow.current = true;
        end();
        held();
      }, 500);
      from.current = { x: e.clientX, y: e.clientY, timer };
    },
    onPointerMove(e: PointerEvent) {
      const start = from.current;
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) end();
    },
    onPointerUp: end,
    onPointerCancel: end,
    /** The lift of a finger after a long press is no tap. */
    onClickCapture(e: MouseEvent) {
      if (!swallow.current) return;
      swallow.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
    onContextMenu(e: MouseEvent) {
      if (swallow.current || from.current) e.preventDefault();
    },
  };
}
export function Row({
  h,
  d,
  model,
  open,
  more,
  done: finish,
  current,
}: {
  h: Entry;
  d: Day;
  model: Model;
  open: (h: Entry) => void;
  /** Amount, rest, a note or another day. */
  more?: (h: Entry) => void;
  done?: () => void;
  current?: boolean;
}) {
  const hold = useHold(() => more?.(h));
  const p = h.payload;
  const { state } = model.pointOf(h, d);
  const asks = !['none', 'break'].includes(state);
  const [unfolded, unfold] = useState(false);
  const routine = asOf(p, d);
  const steps = routine.mode === 'Routine' && model.canLog && asks;
  const done = stepsDone(routine, model.checkOf(h, d));
  const line = (
    <div
      className="habit-row"
      data-habit={h.id}
      data-state={state}
      data-current={current}
      {...(model.canLog && more ? hold : {})}
    >
      <button type="button" className="entry-name" onClick={() => open(h)}>
        <strong>{p.title}</strong>
        <small>
          {status(h, d, model)}
          {p.cue && model.on('cues') && ` · after ${p.cue}`}
        </small>
      </button>
      {steps && (
        <Action
          tone="ghost"
          aria-label={`Steps of ${p.title}`}
          aria-expanded={unfolded}
          onClick={() => unfold(!unfolded)}
        >
          <ChevronDown size={18} aria-hidden="true" />
        </Action>
      )}
      {model.canLog && more && (
        <Action tone="ghost" aria-label={`More for ${p.title}`} onClick={() => more(h)}>
          <Ellipsis size={18} aria-hidden="true" />
        </Action>
      )}
      {model.canLog && asks && <RingButton h={h} d={d} model={model} done={finish} />}
    </div>
  );
  if (!steps || !unfolded) return line;
  return (
    <div>
      {line}
      <div className="chips routine-steps">
        {stepIds(routine).map((id, i) => {
          const on = done.includes(id);
          return (
            <Action
              key={id}
              aria-pressed={on}
              onClick={() =>
                model.log(h, d, (old) => {
                  const was = stepsDone(routine, old);
                  return withSteps(routine, old, on ? was.filter((x) => x !== id) : [...was, id]);
                })
              }
            >
              {routine.steps[i]}
            </Action>
          );
        })}
      </div>
    </div>
  );
}
