import { type ReactNode, useState } from 'react';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { byTime, isOpen, nameKey, type Row, startOf } from './engine';
import { count, type Model } from './useTasks';

const byDay = (a: Row, b: Row) =>
  (startOf(a.payload) ?? '9').localeCompare(startOf(b.payload) ?? '9') || byTime(a, b);

/** Everything under one name. A project is nothing but its tasks, so there is nothing to keep. */
export function ProjectPage({
  name,
  rows,
  all,
  model,
  list,
  rename,
}: {
  name: string;
  /** What the filters leave. */
  rows: Row[];
  /** Every task of the project, for the count and for a new name. */
  all: Row[];
  model: Model;
  list: (rows: Row[]) => ReactNode;
  rename: (name: string) => void;
}) {
  const [draft, edit] = useState<string>();
  const [shown, more] = useState(20);
  const done = all.filter((r) => !isOpen(r.payload));
  const open = rows.filter((r) => isOpen(r.payload)).sort(byDay);
  const finished = rows
    .filter((r) => !isOpen(r.payload))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  // Sections in the order of their names, and what has none first.
  const sections = [
    ...new Map(open.map(({ payload: t }) => [nameKey(t.section), t.section ?? ''])),
  ].sort(([a], [b]) => a.localeCompare(b));
  const editable = all.filter((r) => model.canEdit(r));
  return (
    <section className="stack" aria-label={`Project ${name}`}>
      <div className="line">
        <h2 className="grow" dir="auto">
          {name}
        </h2>
        {editable.length > 0 && draft === undefined && (
          <Action tone="ghost" onClick={() => edit(name)}>
            Rename
          </Action>
        )}
      </div>
      {draft !== undefined && (
        <form
          className="line one-row"
          onSubmit={(e) => {
            e.preventDefault();
            const next = draft.trim();
            edit(undefined);
            if (!next || next === name) return;
            const moved = model.many(
              editable,
              () => ({ project: next }),
              (n) => `${count(n)} moved into “${next}”.`,
            );
            // With more than one action can take, the rest is still under the old name.
            if (moved && moved === all.length) rename(next);
          }}
        >
          <input
            className="input grow"
            aria-label="New project name"
            maxLength={60}
            value={draft}
            onChange={(e) => edit(e.target.value)}
          />
          <Action type="submit" tone="primary" disabled={!draft.trim()}>
            Rename
          </Action>
          <Action tone="ghost" onClick={() => edit(undefined)}>
            Cancel
          </Action>
        </form>
      )}
      {all.length > 0 && (
        <Meter
          label={`${done.length} of ${all.length} finished`}
          ratio={done.length / all.length}
        />
      )}
      {sections.map(([key, label]) => (
        <section key={key} className="chapter" aria-label={label || 'Without a section'}>
          {(label || sections.length > 1) && <h3>{label || 'Without a section'}</h3>}
          <div className="entries">
            {list(open.filter((r) => nameKey(r.payload.section) === key))}
          </div>
        </section>
      ))}
      {!open.length && (
        <p className="quiet">
          {all.length ? 'Nothing is open here.' : 'No task has this project yet.'} What you add now
          belongs to it.
        </p>
      )}
      {finished.length > 0 && (
        <details>
          <summary>
            Finished <span className="quiet">{finished.length}</span>
          </summary>
          <div className="entries">{list(finished.slice(0, shown))}</div>
          {finished.length > shown && <Action onClick={() => more(shown + 50)}>Show more</Action>}
        </details>
      )}
    </section>
  );
}
