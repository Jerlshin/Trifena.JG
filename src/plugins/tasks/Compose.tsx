import { linksOf } from '@core/capture/handoff';
import { makeItem } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import type { HandoffDraft } from '@core/plugins/types';
import { isValidLocalDate } from '@shared/dates/localDate';
import { useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { useMedia } from '../../design-system/useMedia';
import { nameKey, startOf, type Task } from './engine';
import { chips, dayName } from './parse';
import { type Model, useTasks } from './useTasks';

/** What another room handed over. Words typed here win over it. */
function handed(draft: HandoffDraft | undefined, task: Task): Task {
  if (!draft) return task;
  const day = draft.day && isValidLocalDate(draft.day) ? draft.day : null;
  const { minutes, at } = draft;
  return {
    ...task,
    due: task.due ?? day,
    ...(at && (task.due ?? day) ? { at: task.at ?? at.slice(0, 5) } : {}),
    ...(minutes && !task.estimateMins
      ? { estimateMins: Math.min(480, Math.max(1, Math.round(minutes))) }
      : {}),
    ...(draft.body ? { notes: draft.body } : {}),
    tags: [...new Set([...task.tags, ...(draft.tags ?? [])])],
    links: [...task.links, ...linksOf(draft)],
  };
}

export function Compose({
  model,
  draft,
  within,
  done,
  onAdded,
  explained = false,
}: {
  model: Model;
  draft?: HandoffDraft;
  /** The project someone is looking at. What they type belongs there. */
  within?: { project: string; section?: string };
  done?: () => void;
  /** Says in addition where the new task went, when that is not the list below. */
  onAdded?: (task: Task) => string | undefined;
  /** On its own page. A widget and a quick capture stay without a lantern. */
  explained?: boolean;
}) {
  const [text, set] = useState(draft?.title ?? '');
  const [said, say] = useState('');
  const field = useRef<HTMLInputElement>(null);
  // In the hand every letter of the line counts. There the tip of the page says the same.
  const roomy = useMedia('(min-width: 768px)');
  if (!model.canAdd) return null;
  const read = handed(draft, model.parse(text));
  const task: Task =
    within && !read.project
      ? { ...read, project: within.project, ...(within.section ? { section: within.section } : {}) }
      : read;
  const marks = text.trim() || draft ? chips(read, model.today, model.nameOf) : [];
  // The name being typed after a slash, while it could still be one of several.
  const begun = model.on('projects') ? /(?:^|\s)\/([\p{L}\p{N}_-]*)$/u.exec(text)?.[1] : undefined;
  const offers =
    begun === undefined
      ? []
      : model.projects
          .filter(
            (p) => nameKey(p.name).startsWith(nameKey(begun)) && nameKey(p.name) !== nameKey(begun),
          )
          .slice(0, 4);

  return (
    <form
      className="task-compose"
      onSubmit={(e) => {
        e.preventDefault();
        if (!task.title || !model.save(makeItem(model.uid, task, !model.mine))) return;
        const day = startOf(task);
        const where = onAdded?.(task);
        say(
          [`Added${day ? ` for ${dayName(day, model.today)}` : ' without a day'}.`, where]
            .filter(Boolean)
            .join(' '),
        );
        set('');
        field.current?.focus();
        done?.();
      }}
    >
      <div className="line one-row">
        <input
          ref={field}
          aria-label="New task"
          className="input grow"
          maxLength={240}
          autoComplete="off"
          enterKeyHint="done"
          placeholder="Call bank fri 10:00 #admin"
          value={text}
          onChange={(e) => {
            set(e.target.value);
            say('');
          }}
        />
        <Action tone="primary" type="submit" disabled={!task.title}>
          Add task
        </Action>
        {explained && roomy && <Tip about="tasks.line" name="writing a task in one line" />}
      </div>
      {offers.length > 0 && (
        <div className="chips">
          {offers.map((p) => (
            <Action
              key={p.name}
              tone="tonal"
              onClick={() => {
                set(text.replace(/[\p{L}\p{N}_-]*$/u, `${p.name.replace(/\s+/g, '-')} `));
                field.current?.focus();
              }}
            >
              {p.name}
            </Action>
          ))}
        </div>
      )}
      {marks.length > 0 && (
        <div className="chips" aria-live="polite">
          {marks.map((c) => (
            <span key={c.label} className={`pill ${c.tone ?? ''}`}>
              {c.label}
            </span>
          ))}
        </div>
      )}
      <p className="quiet task-said" role="status">
        {said}
      </p>
    </form>
  );
}

export function Capture({ draft, onComplete }: { draft?: HandoffDraft; onComplete: () => void }) {
  return <Compose model={useTasks()} draft={draft} done={onComplete} />;
}
