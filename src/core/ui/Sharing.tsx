import { effective, permits } from '@core/connections/model';
import { useList, useSpace } from '@core/connections/Spaces';
import { base, change, collect, revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { useState } from 'react';
export function Sharing<T>({ item, edit }: { item: Item<T>; edit: (v: Item<T>) => void }) {
  const { mine, space } = useSpace();
  if (space.role !== 'owner') return <p className="scope">{space.title}</p>;
  return (
    <div className="stack">
      {mine && (
        <label className="line">
          <input
            type="checkbox"
            checked={!!item.summarized}
            onChange={(e) => edit({ ...item, summarized: e.target.checked })}
          />{' '}
          Count this when I share daily totals
        </label>
      )}
      {mine && (
        <label className="line">
          <input
            type="checkbox"
            checked={item.shared}
            onChange={(e) => edit({ ...item, shared: e.target.checked })}
          />
          Show this to people I share this module with
        </label>
      )}
      {mine && item.shared && (
        <p className="quiet">
          People with access will see all text and linked titles in this item. Linked records keep
          their own permissions.
        </p>
      )}
      {(!mine || item.shared) && (
        <label className="field">
          Maximum item access
          <select
            value={item.cap}
            onChange={(e) => edit({ ...item, cap: e.target.value as Item<T>['cap'] })}
          >
            <option value="view_only">View only</option>
            <option value="comment">Comment</option>
            <option value="contribute">Contribute</option>
            <option value="full_edit">Full edit</option>
          </select>
        </label>
      )}
    </div>
  );
}
interface Comment extends BaseDocument {
  author: string;
  body: string;
}
export function Comments({ plugin, item }: { plugin: string; item: Item<unknown> }) {
  const { context, repo, space, people, profile } = useSpace();
  const scope = context(plugin).effectiveScope;
  const path = `${space.root}/modules/${plugin}/items/${item.id}/comments`;

  const list = useList<Comment>(repo, path);
  const [error, fail] = useState(false);
  const [body, set] = useState('');
  return (
    <div className="stack">
      <h2>Comments</h2>
      {error && <p role="alert">Comment could not be posted.</p>}
      {list
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((c) => (
          <p key={c.id}>
            {people.find((m) => m.uid === c.author)?.label ?? 'Member'} · {c.body}
          </p>
        ))}
      {permits(effective(space.role, scope, item.cap), 'comment') && (
        <form
          className="line"
          onSubmit={(e) => {
            e.preventDefault();
            const c: Comment = { ...base(), author: profile.uid, body };
            fail(false);
            void repo.write([change(path, c)]).then(
              () => set(''),
              () => fail(true),
            );
          }}
        >
          <input
            className="input grow"
            maxLength={900}
            aria-label="Comment"
            value={body}
            onChange={(e) => set(e.target.value)}
          />
          <button type="submit" disabled={!body.trim()} className="action">
            Post comment
          </button>
        </form>
      )}
    </div>
  );
}

interface Counts extends BaseDocument {
  actor: string;
  day: string;
  done: number;
  total: number;
}

// Publishing is an explicit owner action. Read all opted-in records, independent of current pagination.
const counted = {
  notes: { name: 'Notes', label: 'notes created' },
  tasks: { name: 'Tasks', label: 'tasks completed' },
  goals: { name: 'Goals', label: 'goals moved forward' },
};
export function Totals({ plugin }: { plugin: keyof typeof counted }) {
  const { repo, space, profile, context, mine } = useSpace();
  const only = context(plugin).effectiveScope === 'summary_only';
  const root = `${space.root}/modules/${plugin}`;
  const day = getTodayLocalDate(profile.timezone);
  const snapshot = useList<Counts>(repo, only ? `${root}/summaries` : '', { day }, 1)[0];
  const [status, setStatus] = useState('');
  const { label, name } = counted[plugin];
  if (only)
    return (
      <section className="widget stack">
        <h2>{name} · Shared totals</h2>
        <p>
          {snapshot
            ? `${snapshot.done} of ${snapshot.total} ${label} today`
            : 'No totals shared today.'}
        </p>
      </section>
    );
  if (space.role !== 'owner') return null;
  async function publish() {
    setStatus('Collecting totals…');
    try {
      const rows = await collect<Item<{ activity?: Record<string, number> }>>(
        repo,
        `${root}/items`,
        mine ? { summarized: true } : {},
      );
      const selected = rows.filter((x) => !x.deletedAt);
      const done = selected.filter((x) => x.payload.activity?.[day]).length;
      const id = `${profile.uid}_${day}`;
      const before = await repo.read<Counts>(`${root}/summaries/${id}`);
      const summary: Counts = {
        ...(before ? revise(before, {}) : base(id)),
        actor: profile.uid,
        day,
        done,
        total: selected.length,
      };
      await repo.write([change(`${root}/summaries`, summary)]);
      setStatus(`Shared · ${done} of ${selected.length} ${label} today`);
    } catch {
      setStatus('Could not share totals. Check your connection and retry.');
    }
  }
  return (
    <details className="quiet">
      <summary>Daily totals sharing · automatic</summary>
      <p>
        Daily totals update automatically whenever you save a counted record in {plugin}.{' '}
        {mine
          ? 'Mark individual items to include in their sharing settings.'
          : 'Counts include all circle items.'}{' '}
        Titles and text never appear in summaries.
      </p>
      <button type="button" className="action ghost" onClick={() => void publish()}>
        Refresh counts now
      </button>{' '}
      <span role="status">{status}</span>
    </details>
  );
}
