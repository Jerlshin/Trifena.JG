import { effective, permits } from '@core/connections/model';
import { useList, useSpace } from '@core/connections/Spaces';
import { base, change, collect, revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';

export function Sharing<T>({ item, edit }: { item: Item<T>; edit: (v: Item<T>) => void }) {
  const { mine, space } = useSpace();
  if (space.role !== 'owner') return <p className="scope">{space.title}</p>;
  return (
    <section className="record-block" aria-label="Sharing">
      <Tip about="sharing.item" name="sharing this">
        <h3 className="eyebrow">Sharing</h3>
      </Tip>
      <p className="quiet">
        {!mine
          ? `Everyone in ${space.title.replace(' · Circle', '')} with access to this module sees this record.`
          : item.shared
            ? 'People with access will see all text and linked titles in this item. Linked records keep their own permissions.'
            : 'Only you can open this record.'}
      </p>
      {mine && (
        <label className="line">
          <input
            type="checkbox"
            checked={!!item.summarized}
            onChange={(e) => edit({ ...item, summarized: e.target.checked })}
          />
          <span>Count this when I share daily totals</span>
        </label>
      )}
      {mine && (
        <label className="line">
          <input
            type="checkbox"
            checked={item.shared}
            onChange={(e) => edit({ ...item, shared: e.target.checked })}
          />
          <span>Show this to people I share this module with</span>
        </label>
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
    </section>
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
  const [body, set] = useState('');
  const ordered = [...list].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return (
    <section className="record-block" aria-label="Comments">
      <h3 className="eyebrow">Comments</h3>
      {ordered.length === 0 && <p className="quiet">Nothing said yet.</p>}
      {ordered.map((c) => (
        <p key={c.id} className="remark">
          <strong>
            {c.author === profile.uid
              ? 'You'
              : (people.find((m) => m.uid === c.author)?.label ?? 'Member')}
          </strong>
          {c.body}
        </p>
      ))}
      {permits(effective(space.role, scope, item.cap), 'comment') && (
        <form
          className="line one-row"
          onSubmit={(e) => {
            e.preventDefault();
            const c: Comment = { ...base(), author: profile.uid, body };
            repo.post([change(path, c)]);
            set('');
          }}
        >
          <input
            className="input grow"
            maxLength={900}
            aria-label="Comment"
            placeholder="Add a comment"
            value={body}
            onChange={(e) => set(e.target.value)}
          />
          <Action type="submit" tone="tonal" disabled={!body.trim()}>
            Post comment
          </Action>
        </form>
      )}
    </section>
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
      <section className="leaf">
        <Tip about="sharing.totals" name="shared totals">
          <h2>{name} · Shared totals</h2>
        </Tip>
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
    <details className="disclosure">
      <summary>Daily totals sharing · automatic</summary>
      <p>
        Daily totals update automatically whenever you save a counted record in {plugin}.{' '}
        {mine
          ? 'Mark individual items to include in their sharing settings.'
          : 'Counts include all circle items.'}{' '}
        Titles and text never appear in summaries.
      </p>
      <div className="line">
        <Action onClick={() => void publish()}>Refresh counts now</Action>
        <Tip about="sharing.totals" name="daily totals" />
        <span role="status">{status}</span>
      </div>
    </details>
  );
}
