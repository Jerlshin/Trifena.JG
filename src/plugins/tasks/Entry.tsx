import { ArrowRight, ChevronDown, Ellipsis } from 'lucide-react';
import { type MouseEvent, type PointerEvent, type ReactNode, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Tick, TickRow } from '../../design-system/Tick';
import { isOpen, type Row, ruleOf, type Stage, startOf, steps, type Task } from './engine';
import { dayName } from './parse';
import type { Model } from './useTasks';

/** One quiet line under the title: only what the place it stands in does not say already. */
export function details(t: Task, model: Model, { dated = true, project = true } = {}) {
  const { today } = model;
  const open = isOpen(t);
  const start = startOf(t);
  const late = open && t.due && t.due < today;
  return [
    t.at,
    dated && t.due && (late ? `Carried from ${dayName(t.due, today)}` : dayName(t.due, today)),
    !dated && open && t.due && start !== t.due && `Due ${dayName(t.due, today)}`,
    t.waiting &&
      `Waiting for ${t.waiting}${dated && start && start > today && !t.due ? `, back ${dayName(start, today)}` : ''}`,
    t.stage === 'Doing' && 'In hand',
    t.priority === 'high' && 'High priority',
    t.estimateMins && model.on('estimates') && `${t.estimateMins} min`,
    project && t.project && model.on('projects') && t.project,
    ...t.tags.map((tag) => `#${tag}`),
    ruleOf(t) && 'Repeats',
  ]
    .filter(Boolean)
    .join(' · ');
}

const far = 64;
/**
 * A pull to the left opens the days a row can move to, and a long press begins choosing several.
 * Both are in the row's menu too, for a mouse, a keyboard and anyone who cannot pull.
 */
function useTouch(pulled: () => void, held: () => void) {
  const from = useRef<{ x: number; y: number; timer: number; pulling: boolean }>(undefined);
  const swallow = useRef(false);
  const [offset, move] = useState(0);
  const end = () => {
    window.clearTimeout(from.current?.timer);
    from.current = undefined;
    move(0);
  };
  return {
    offset,
    onPointerDown(e: PointerEvent) {
      swallow.current = false;
      if (e.pointerType === 'mouse' || !e.isPrimary) return;
      from.current = {
        x: e.clientX,
        y: e.clientY,
        pulling: false,
        timer: window.setTimeout(() => {
          swallow.current = true;
          end();
          held();
        }, 500),
      };
    },
    onPointerMove(e: PointerEvent) {
      const start = from.current;
      if (!start) return;
      const [dx, dy] = [e.clientX - start.x, e.clientY - start.y];
      if (Math.hypot(dx, dy) > 8) window.clearTimeout(start.timer);
      if (!start.pulling && Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) return end();
      if (dx < -8) start.pulling = true;
      if (start.pulling) move(Math.max(-far * 1.5, Math.min(0, dx)));
    },
    onPointerUp() {
      const reached = !!from.current?.pulling && offset <= -far;
      if (from.current?.pulling) swallow.current = true;
      end();
      if (reached) pulled();
    },
    onPointerCancel: end,
    /** The lift of a finger after a pull or a long press is no tap. */
    onClickCapture(e: MouseEvent) {
      if (!swallow.current) return;
      swallow.current = false;
      e.preventDefault();
      e.stopPropagation();
    },
  };
}

export interface RowProps {
  item: Row;
  model: Model;
  open: (row: Row) => void;
  /** Opens what else can be done with it. */
  more: (row: Row) => void;
  /** Undefined while nothing is being chosen. */
  chosen?: ReadonlySet<string>;
  choose: (row: Row, range?: boolean) => void;
  dated?: boolean;
  project?: boolean;
  /** Shown as finished for a moment, before it leaves the list. */
  leaving?: boolean;
  current?: boolean;
  /** On the board, a tap moves a card on without dragging. */
  next?: Stage;
  finish?: (row: Row, on: boolean) => void;
  children?: ReactNode;
}
export function Entry({
  item,
  model,
  open,
  more,
  chosen,
  choose,
  dated,
  project,
  leaving,
  current,
  next,
  finish = (row, on) => void model.move(row, on ? 'Done' : 'Inbox'),
  children,
}: RowProps) {
  const t = item.payload;
  const done = leaving || !isOpen(t);
  const [unfolded, unfold] = useState(false);
  const { offset, ...touch } = useTouch(
    () => more(item),
    () => choose(item),
  );
  const note = details(t, model, { dated, project });
  const list = steps(t);
  const ready = list.filter((s) => s.done).length;
  return (
    <div
      className="task-row"
      data-task={item.id}
      data-leaving={leaving}
      data-current={current}
      data-priority={done ? undefined : t.priority}
      data-pulled={offset <= -far}
    >
      <div
        className="entry"
        {...touch}
        style={offset ? { transform: `translateX(${offset}px)` } : undefined}
      >
        {chosen ? (
          <input
            type="checkbox"
            className="task-choose"
            aria-label={`Choose ${t.title}`}
            checked={chosen.has(item.id)}
            onChange={() => choose(item)}
          />
        ) : (
          <Tick
            label={`Complete ${t.title}`}
            on={done}
            disabled={!model.mayFinish(item)}
            set={(on) => finish(item, on)}
          />
        )}
        <button
          type="button"
          className="entry-name"
          onClick={(e) => {
            if (e.shiftKey || chosen) choose(item, e.shiftKey);
            else open(item);
          }}
        >
          <strong className={done ? 'struck' : ''}>{t.title}</strong>
          {note && (
            <small>
              {t.at ? (
                <>
                  <b>{t.at}</b>
                  {note.slice(t.at.length)}
                </>
              ) : (
                note
              )}
            </small>
          )}
        </button>
        {t.assignee && model.circle && (
          <span className="pill shared">{model.nameOf(t.assignee) ?? 'Someone who left'}</span>
        )}
        {list.length > 0 && !next && (
          <Action
            tone="ghost"
            className="task-steps"
            aria-expanded={unfolded}
            aria-label={`${ready} of ${list.length} steps of ${t.title}`}
            onClick={() => unfold(!unfolded)}
          >
            {ready} of {list.length}
            <ChevronDown size={14} aria-hidden="true" />
          </Action>
        )}
        {next && model.canEdit(item) && (
          <Action
            tone="ghost"
            className="task-on"
            aria-label={`Move ${t.title} to ${next}`}
            title={`Move to ${next}`}
            onClick={() => void model.move(item, next)}
          >
            <ArrowRight size={16} aria-hidden="true" />
          </Action>
        )}
        {children}
        {!chosen && (model.canEdit(item) || model.mayFinish(item)) && (
          <Action tone="ghost" aria-label={`More for ${t.title}`} onClick={() => more(item)}>
            <Ellipsis size={18} aria-hidden="true" />
          </Action>
        )}
      </div>
      {unfolded && (
        <div className="task-unfolded">
          {list.map((step, i) => (
            <TickRow
              key={step.id}
              label={step.title}
              on={step.done}
              disabled={!model.may(item, { subtasks: [] })}
              set={(on) =>
                void model.update(item, {
                  subtasks: list.map((s, k) => (k === i ? { ...s, done: on } : s)),
                })
              }
            />
          ))}
        </div>
      )}
    </div>
  );
}
