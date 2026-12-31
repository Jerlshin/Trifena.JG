import { normalizeTag } from '@core/taxonomy/areas';
import { isValidLocalDate } from '@shared/dates/localDate';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { changes, choices, type Row, reschedule, transition } from './engine';
import { dayName } from './parse';
import { count, type Model, most } from './useTasks';

/** What can be done with several tasks at once. Each action has one Undo for all of them. */
export function Bulk({ rows, model, end }: { rows: Row[]; model: Model; end: () => void }) {
  const [tag, setTag] = useState('');
  const [project, setProject] = useState('');
  const { today } = model;
  const act = (run: () => unknown) => {
    run();
    end();
  };
  const none = !rows.length;
  return (
    <section className="task-bulk" aria-label="Chosen tasks">
      <p className="grow" role="status">
        <strong>{none ? 'Choose tasks' : `${count(rows.length)} chosen`}</strong>
        {rows.length > most && <span className="quiet"> {most} is the most at once</span>}
      </p>
      <Action tone="ghost" aria-label="Stop choosing" onClick={end}>
        <X size={18} aria-hidden="true" />
      </Action>
      <div className="line task-bulk-row">
        <select
          className="input"
          aria-label="Move chosen tasks to"
          disabled={none}
          value=""
          onChange={(e) => {
            const day = e.target.value;
            if (isValidLocalDate(day))
              act(() =>
                model.many(
                  rows,
                  (t) => reschedule(t, day),
                  (n) => `${count(n)} moved to ${dayName(day, today)}.`,
                ),
              );
          }}
        >
          <option value="">Move to…</option>
          {choices(today, model.weekStart).map(([label, day]) => (
            <option key={day} value={day}>
              {label}
            </option>
          ))}
        </select>
        <Action
          disabled={none}
          onClick={() =>
            act(() =>
              model.many(
                rows,
                (t) =>
                  changes(t, transition(t, 'Done', today, model.circle ? model.uid : undefined)),
                (n) => `${count(n)} finished.`,
              ),
            )
          }
        >
          Finish
        </Action>
        <form
          className="line one-row"
          onSubmit={(e) => {
            e.preventDefault();
            const name = normalizeTag(tag);
            if (name)
              act(() =>
                model.many(
                  rows,
                  (t) => (t.tags.includes(name) ? {} : { tags: [...t.tags, name] }),
                  (n) => `#${name} added to ${count(n)}.`,
                ),
              );
          }}
        >
          <input
            className="input narrow"
            aria-label="Tag for chosen tasks"
            placeholder="#tag"
            disabled={none}
            value={tag}
            onChange={(e) => setTag(e.target.value)}
          />
          {normalizeTag(tag) && <Action type="submit">Tag</Action>}
        </form>
        {model.on('projects') && (
          <form
            className="line one-row"
            onSubmit={(e) => {
              e.preventDefault();
              const name = project.trim().slice(0, 60);
              if (name)
                act(() =>
                  model.many(
                    rows,
                    () => ({ project: name, section: undefined }),
                    (n) => `${count(n)} moved into ${name}.`,
                  ),
                );
            }}
          >
            <input
              className="input"
              aria-label="Project for chosen tasks"
              placeholder="Project"
              list="task-projects"
              disabled={none}
              value={project}
              onChange={(e) => setProject(e.target.value)}
            />
            {project.trim() && <Action type="submit">Put there</Action>}
          </form>
        )}
        <Action
          tone="ghost"
          disabled={none}
          onClick={() =>
            act(() => model.trash(...rows.filter((r) => model.canEdit(r)).slice(0, most)))
          }
        >
          Trash
        </Action>
      </div>
    </section>
  );
}
