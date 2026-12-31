import { makeItem } from '@core/data/items';
import { linked, references, resolve } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { Comments, Sharing } from '@core/ui/Sharing';
import { TagInput } from '@core/ui/TagInput';
import { isValidLocalDate } from '@shared/dates/localDate';
import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Action, Problem } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { details } from './Entry';
import {
  changes,
  finishes,
  isOpen,
  moveStep,
  newStep,
  type Row,
  type Rule,
  rebased,
  repeating,
  reschedule,
  ruleOf,
  type Stage,
  span,
  stages,
  startOf,
  steps,
  type Task,
  transition,
} from './engine';
import { chips, dayName } from './parse';
import { Repeats } from './Repeats';
import type { Model } from './useTasks';

/** The frame of an open task: beside the list where there is room, and over it on a phone. */
export function Detail({
  beside,
  id,
  close,
  children,
}: {
  beside: boolean;
  id: string;
  close: () => void;
  children: ReactNode;
}) {
  const pane = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const opener = useRef<Element | null>(null);
  const seen = useRef('');
  useEffect(() => {
    // Coming back to this room finds the page as it was, so only another task takes the focus.
    if (!beside || seen.current === id) return;
    seen.current = id;
    if (!pane.current?.contains(document.activeElement)) opener.current = document.activeElement;
    heading.current?.focus({ preventScroll: true });
  }, [beside, id]);
  // Before the pane is gone, because afterwards nobody knows where the focus was.
  useLayoutEffect(() => {
    const node = pane.current;
    return () => {
      const target = opener.current;
      if (!node?.contains(document.activeElement)) return;
      if (target instanceof HTMLElement && target.isConnected)
        target.focus({ preventScroll: true });
    };
  }, []);
  if (!beside)
    return (
      <Sheet stowable title="Task details" close={close}>
        {children}
      </Sheet>
    );
  return (
    <section
      ref={pane}
      className="task-open"
      aria-label="Task details"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.defaultPrevented) return;
        e.preventDefault();
        close();
      }}
    >
      <div className="line sheet-heading">
        <h2 className="grow" tabIndex={-1} ref={heading}>
          Task details
        </h2>
        <Action tone="ghost" aria-label="Close task details" onClick={close}>
          <X size={18} aria-hidden="true" />
        </Action>
      </div>
      {children}
    </section>
  );
}

/** What someone has typed into an open task and not saved. */
export interface Draft {
  opened: Row;
  row: Row;
}
const fresh = (item: Row): Draft => ({
  opened: item,
  row: { ...item, payload: { ...item.payload, subtasks: steps(item.payload) } },
});
export const touched = ({ opened, row }: Draft) =>
  JSON.stringify(row) !== JSON.stringify(fresh(opened).row);

const same = (a: Task['links'][number], b: Task['links'][number]) =>
  a.targetId === b.targetId && a.targetPlugin === b.targetPlugin;
/** The links in the words, and apart from them those that somebody added beside the words. */
function linksIn({ opened, row }: Draft, model: Model) {
  const find = ({ title, notes = '', links }: Task) =>
    references(`${title}\n${notes}`, model.index, links, model.space.root);
  const written = find(row.payload);
  const before = find(opened.payload);
  const added = row.payload.links.filter(
    (l) => !written.some((w) => same(w, l)) && !before.some((b) => same(b, l)),
  );
  return { written, added };
}
/** Undefined when it could not be kept, because someone else changed the same words. */
export function saveDraft(draft: Draft, model: Model) {
  const { opened, row } = draft;
  const t = row.payload;
  const { written, added } = linksIn(draft, model);
  const kept = t.subtasks.filter((s) => s.title.trim());
  const untouched = JSON.stringify(steps(opened.payload)) === JSON.stringify(kept);
  const project = t.project?.trim() || undefined;
  const waiting = t.waiting?.trim() || undefined;
  const payload: Task = {
    ...t,
    title: t.title.trim(),
    project,
    section: project ? t.section?.trim() || undefined : undefined,
    waiting,
    at: t.due ? t.at : undefined,
    // Hidden beyond the day it is due would be lost.
    from: t.due && t.from && t.from > t.due && !waiting ? undefined : t.from,
    subtasks: untouched ? opened.payload.subtasks : kept,
    links: [...written, ...added],
  };
  return model.edit(opened, { ...row, payload });
}

export function Form({
  model,
  item,
  drafts,
  close,
  focus,
}: {
  model: Model;
  item: Row;
  /** Where unsaved words wait while another task is open beside the list. */
  drafts: Map<string, Draft>;
  close: () => void;
  focus?: (row: Row) => void;
}) {
  const [draft, keep] = useState<Draft>(() => drafts.get(item.id) ?? fresh(item));
  const [step, type] = useState('');
  const [error, fail] = useState('');
  const [whole, moveWhole] = useState(false);
  const dirty = touched(draft);
  // The list beside it may have changed the task. Without words of its own the form follows.
  if (!dirty && item.revision !== draft.opened.revision) keep(fresh(item));
  const { opened, row } = draft;
  const { today } = model;
  const t = row.payload;
  const rule = ruleOf(t);
  const edit = (next: Row) => {
    const now = { opened, row: next };
    if (touched(now)) drafts.set(item.id, now);
    else drafts.delete(item.id);
    keep(now);
  };
  const patch = (v: Partial<Task>) => edit({ ...row, payload: { ...t, ...v } });
  /** The task the due date is moved from: the one that was opened, with any other repeat chosen. */
  const was = { ...opened.payload, repeat: t.repeat, every: t.every, anchor: t.anchor };
  const moved = !!rule && !!was.due && !!t.due && t.due !== was.due;
  const leave = () => {
    drafts.delete(item.id);
    close();
  };
  function save() {
    if (saveDraft(draft, model)) leave();
    else fail('This task changed. “Undo changes” shows the latest version.');
  }

  if (!model.canEdit(item)) return <Reading model={model} item={item} focus={focus} />;
  const manual = linksIn(draft, model).added;
  const minutes = Object.values(t.spent ?? {}).reduce((sum, n) => sum + n, 0);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      {focus && isOpen(t) && (
        <Action tone="tonal" className="start" onClick={() => focus(item)}>
          Start focus
        </Action>
      )}
      <label className="field task-title">
        Title
        <input value={t.title} maxLength={240} onChange={(e) => patch({ title: e.target.value })} />
      </label>
      <label className="field task-words">
        Notes &amp; context
        <textarea
          maxLength={4000}
          placeholder="Confirmation number, details, or [[links]]…"
          value={t.notes ?? ''}
          onChange={(e) => patch({ notes: e.target.value })}
        />
      </label>
      <section className="record-block" aria-label="Steps">
        <h3 className="eyebrow">Steps</h3>
        {t.subtasks.map((s, i) => {
          const set = (list: Task['subtasks']) => patch({ subtasks: list });
          return (
            <div key={s.id} className="task-step">
              <input
                type="checkbox"
                aria-label={`Step done: ${s.title}`}
                checked={s.done}
                onChange={() =>
                  set(t.subtasks.map((v, k) => (i === k ? { ...v, done: !v.done } : v)))
                }
              />
              <input
                className={s.done ? 'input grow struck' : 'input grow'}
                aria-label={`Step ${i + 1}`}
                value={s.title}
                onChange={(e) =>
                  set(t.subtasks.map((v, k) => (i === k ? { ...v, title: e.target.value } : v)))
                }
                onBlur={() => !s.title.trim() && set(t.subtasks.filter((_, k) => k !== i))}
              />
              <Action
                tone="ghost"
                aria-label={`Move step up: ${s.title}`}
                disabled={!i}
                onClick={() => set(moveStep(t.subtasks, i, i - 1))}
              >
                <ArrowUp size={16} aria-hidden="true" />
              </Action>
              <Action
                tone="ghost"
                aria-label={`Move step down: ${s.title}`}
                disabled={i === t.subtasks.length - 1}
                onClick={() => set(moveStep(t.subtasks, i, i + 1))}
              >
                <ArrowDown size={16} aria-hidden="true" />
              </Action>
              <Action
                tone="ghost"
                aria-label={`Make a task of: ${s.title}`}
                disabled={!s.title.trim()}
                onClick={() => {
                  const made: Task = {
                    ...model.parse(''),
                    title: s.title.trim(),
                    tags: t.tags,
                    links: linked([], { ...pointer(item) }, undefined, model.space.root),
                    ...(t.project ? { project: t.project } : {}),
                    ...(t.section ? { section: t.section } : {}),
                    ...(t.areaId ? { areaId: t.areaId } : {}),
                  };
                  if (model.save(makeItem(model.uid, made, !model.mine)))
                    set(t.subtasks.filter((_, k) => k !== i));
                }}
              >
                Task
              </Action>
            </div>
          );
        })}
        <div className="line one-row">
          <input
            className="input grow"
            aria-label="Subtask"
            placeholder="A smaller first step"
            maxLength={240}
            value={step}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              e.preventDefault();
              if (step.trim()) patch({ subtasks: [...t.subtasks, newStep(step.trim())] });
              type('');
            }}
          />
          <Action
            disabled={!step.trim()}
            onClick={() => {
              patch({ subtasks: [...t.subtasks, newStep(step.trim())] });
              type('');
            }}
          >
            Add subtask
          </Action>
        </div>
      </section>
      <h3 className="eyebrow task-part">When and how much</h3>
      <div className="controls">
        <label className="field">
          Due
          <input
            type="date"
            value={t.due ?? ''}
            onChange={(e) => {
              const day = isValidLocalDate(e.target.value) ? e.target.value : null;
              moveWhole(false);
              patch(day ? { ...reschedule(was, day), from: t.from } : { ...reschedule(was, null) });
            }}
          />
        </label>
        <label className="field">
          Time
          <input
            type="time"
            disabled={!t.due}
            value={t.at ?? ''}
            onChange={(e) => patch({ at: e.target.value || undefined })}
          />
        </label>
        <label className="field">
          Not before
          <input
            type="date"
            value={t.from ?? ''}
            onChange={(e) =>
              patch({ from: isValidLocalDate(e.target.value) ? e.target.value : undefined })
            }
          />
        </label>
        <label className="field">
          Stage
          <select
            value={t.stage}
            onChange={(e) =>
              patch(
                changes(
                  t,
                  transition(
                    t,
                    e.target.value as Stage,
                    today,
                    model.circle ? model.uid : undefined,
                  ),
                ),
              )
            }
          >
            {stages.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <Repeats
          rule={rule}
          anchor={t.anchor}
          set={(next: Rule | undefined) => {
            const day = t.due ?? today;
            patch({ ...repeating(next, day), ...(next ? { due: day } : {}) });
          }}
        />
        <label className="field">
          Priority
          <select
            value={['high', 'low'].includes(t.priority) ? t.priority : 'normal'}
            onChange={(e) => patch({ priority: e.target.value })}
          >
            {['high', 'normal', 'low'].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        {model.on('estimates') && (
          <label className="field">
            Estimate in minutes
            <input
              type="number"
              min={1}
              max={480}
              value={t.estimateMins ?? ''}
              onChange={(e) =>
                patch({
                  estimateMins:
                    Math.min(480, Math.max(0, Math.round(Number(e.target.value)))) || undefined,
                })
              }
            />
          </label>
        )}
      </div>
      {moved && t.due && (
        <fieldset className="stack tight">
          <legend className="quiet">
            This task repeats. What moves to {dayName(t.due, today)}?
          </legend>
          <label className="check-line">
            <input
              type="radio"
              name="move"
              checked={!whole}
              onChange={() => {
                moveWhole(false);
                if (t.due) patch({ ...reschedule(was, t.due), from: t.from, anchor: was.anchor });
              }}
            />
            <span>Only this once</span>
          </label>
          <label className="check-line">
            <input
              type="radio"
              name="move"
              checked={whole}
              onChange={() => {
                moveWhole(true);
                if (t.due) patch(rebased(was, t.due));
              }}
            />
            <span>This and all that follow</span>
          </label>
        </fieldset>
      )}
      <h3 className="eyebrow task-part">Where it belongs</h3>
      {model.on('projects') && (
        <div className="controls">
          <label className="field">
            Project
            <input
              maxLength={60}
              list="task-projects"
              value={t.project ?? ''}
              onChange={(e) => patch({ project: e.target.value })}
            />
          </label>
          {t.project?.trim() && (
            <label className="field">
              Section
              <input
                maxLength={60}
                value={t.section ?? ''}
                onChange={(e) => patch({ section: e.target.value })}
              />
            </label>
          )}
        </div>
      )}
      <TagInput value={t.tags} onChange={(tags) => patch({ tags })} />
      <div className="controls">
        <label className="field">
          Life area
          <select
            value={t.areaId ?? ''}
            onChange={(e) => patch({ areaId: e.target.value || undefined })}
          >
            <option value="">As the module</option>
            {model.known.areas?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          Waiting for
          <input
            maxLength={80}
            value={t.waiting ?? ''}
            onChange={(e) => patch({ waiting: e.target.value })}
          />
          {t.waiting?.trim() && (startOf(t) ?? '9') <= today && (
            <small>It stays on today’s list until “Not before” names a later day.</small>
          )}
        </label>
        {model.circle && (
          <label className="field">
            Assigned to
            <select value={t.assignee} onChange={(e) => patch({ assignee: e.target.value })}>
              <option value="">Anyone</option>
              {model.people.map((m) => (
                <option key={m.id} value={m.uid}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <section className="record-block" aria-label="Links">
        <label className="field">
          Add link
          <select
            value=""
            onChange={(e) => {
              const target = model.index.find((i) => `${i.pluginId}:${i.id}` === e.target.value);
              if (target) patch({ links: linked(t.links, target, undefined, model.space.root) });
            }}
          >
            <option value="">Choose a record</option>
            {model.index
              .filter((i) => i.id !== item.id)
              .slice(0, 300)
              .map((i) => (
                <option key={`${i.pluginId}:${i.id}`} value={`${i.pluginId}:${i.id}`}>
                  {i.title}
                </option>
              ))}
          </select>
        </label>
        {manual.length > 0 && (
          <ul className="chips" aria-label="Added links">
            {manual.map((l) => (
              <li key={`${l.targetPlugin}:${l.targetId}`}>
                <Action
                  className="tag"
                  aria-label={`Remove link to ${l.label}`}
                  onClick={() => patch({ links: t.links.filter((k) => k !== l) })}
                >
                  {resolve(l.label, [l], model.index)?.title ?? l.label}
                  <X size={14} aria-hidden="true" />
                </Action>
              </li>
            ))}
          </ul>
        )}
      </section>
      <Sharing item={row} edit={edit} />
      <Past model={model} item={item} minutes={minutes} />
      {error && <Problem>{error}</Problem>}
      <div className="sheet-actions">
        <Action tone="primary" type="submit" disabled={!t.title.trim()}>
          Save task
        </Action>
        <Action
          tone="danger"
          onClick={() => {
            model.trash(item);
            leave();
          }}
        >
          Move to Trash
        </Action>
        {dirty && (
          <Action
            tone="ghost"
            onClick={() => {
              drafts.delete(item.id);
              fail('');
              keep(fresh(item));
            }}
          >
            Undo changes
          </Action>
        )}
      </div>
      <Foot model={model} item={item} />
    </form>
  );
}
const pointer = (item: Row) => ({
  id: item.id,
  pluginId: 'tasks',
  entityType: 'items',
  title: item.payload.title,
  tags: item.payload.tags,
  routePath: `/p/tasks/item/${item.id}`,
  updatedAt: item.updatedAt,
});
function Foot({ model, item }: { model: Model; item: Row }) {
  return (
    <>
      <Related id={item.id} pluginId="tasks" />
      {(model.circle || item.shared) && <Comments item={item} plugin="tasks" />}
    </>
  );
}
function Past({ model, item, minutes }: { model: Model; item: Row; minutes: number }) {
  const days = finishes(item, model.profile.timezone).sort((a, b) => b.day.localeCompare(a.day));
  const times = days.reduce((n, d) => n + d.times, 0);
  if (!times && !minutes) return null;
  const [last] = days;
  return (
    <p className="quiet">
      {[
        last &&
          `Finished ${times === 1 ? '' : `${times} times, last `}on ${dayName(last.day, model.today)}${
            last.by ? ` by ${model.nameOf(last.by) ?? 'someone who left'}` : ''
          }`,
        minutes && `${span(minutes)} of focus`,
      ]
        .filter(Boolean)
        .join(' · ')}
      .
    </p>
  );
}
/** What someone sees who may not change the task. Given to them, they can still work on it. */
function Reading({ model, item, focus }: { model: Model; item: Row; focus?: (row: Row) => void }) {
  const t = item.payload;
  const list = steps(t);
  const mine = model.may(item, { subtasks: [] });
  return (
    <>
      <p className="lead">{t.title}</p>
      <p className="quiet">
        {[
          details(t, model),
          ...chips(t, model.today, model.nameOf)
            .slice(1, 2)
            .map((c) => c.label),
        ]
          .filter(Boolean)
          .join(' · ')}
      </p>
      {t.notes && <p className="record-text">{t.notes}</p>}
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
      {model.mayFinish(item) && (
        <div className="line">
          <Action
            tone="primary"
            onClick={() => void model.move(item, isOpen(t) ? 'Done' : 'Inbox')}
          >
            {isOpen(t) ? 'Finish' : 'Not finished after all'}
          </Action>
          {focus && isOpen(t) && <Action onClick={() => focus(item)}>Start focus</Action>}
        </div>
      )}
      <Past
        model={model}
        item={item}
        minutes={Object.values(t.spent ?? {}).reduce((sum, n) => sum + n, 0)}
      />
      <Foot model={model} item={item} />
    </>
  );
}
