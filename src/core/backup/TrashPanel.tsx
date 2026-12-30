import { permits } from '@core/connections/model';
import { useSpace } from '@core/connections/Spaces';
import { change, revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { forget } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { Empty } from '@core/ui/Surface';
import { useCallback, useEffect, useState } from 'react';

interface Row {
  plugin: string;
  name: string;
  path: string;
  item: Item<{ title: string }>;
}
const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
/** Everything soft-deleted in this space, module by module, including modules that are turned off. */
export function TrashPanel() {
  const { repo, registry, space, mine, context } = useSpace();
  const [rows, set] = useState<Row[]>();
  const [error, fail] = useState('');
  const whole = mine || !!space.circle;
  const readable = registry
    .getAll()
    .filter((p) => !p.derived && whole && permits(context(p.id).effectiveScope, 'view_only'))
    .filter((p) => !(space.circle && p.id === 'journal'))
    .map((p) => p.id)
    .join();
  const load = useCallback(async () => {
    fail('');
    try {
      const found = await Promise.all(
        readable
          .split(',')
          .filter(Boolean)
          .map(async (id) => {
            const path = `${space.root}/modules/${id}/items`;
            const items = await repo.trash<Item<{ title: string }>>(path, 50);
            return items.map((item) => ({
              plugin: id,
              name: registry.getById(id)?.displayName ?? id,
              path,
              item,
            }));
          }),
      );
      set(
        found
          .flat()
          .sort((a, b) => String(b.item.deletedAt).localeCompare(String(a.item.deletedAt))),
      );
    } catch {
      set([]);
      fail('Reconnect to see what is in Trash.');
    }
  }, [readable, repo, registry, space.root]);
  useEffect(() => {
    void load();
  }, [load]);
  async function restore({ path, item }: Row) {
    const next = revise(item, { deletedAt: null, deletedBy: null, purgeAfter: null });
    const toast = useShellStore.getState().pushToast;
    try {
      await repo.write([change(path, next, navigator.onLine ? item.revision : undefined)]);
      forget();
      set((old) => old?.filter((r) => r.item.id !== item.id));
      toast({ message: `${item.payload.title} is back`, tone: 'positive' });
    } catch {
      toast({ message: 'Only its author or the owner can bring this back.' });
    }
  }
  return (
    <section className="stack">
      <h2>Trash</h2>
      <p className="quiet">
        {space.title}. Removed records stay for at least 30 days and nothing here is erased
        automatically.
      </p>
      {error && <p role="alert">{error}</p>}
      {rows === undefined ? (
        <p className="quiet">Looking through your modules…</p>
      ) : rows.length ? (
        rows.map((row) => (
          <div className="line rule" key={row.plugin + row.item.id}>
            <span className="grow">
              <strong>{row.item.payload.title || 'Untitled'}</strong>
              <span className="block quiet">
                {row.name} · removed {date(row.item.deletedAt)} · kept past{' '}
                {date(row.item.purgeAfter)}
              </span>
            </span>
            <button
              type="button"
              className="action"
              aria-label={`Restore ${row.item.payload.title}`}
              onClick={() => void restore(row)}
            >
              Restore
            </button>
          </div>
        ))
      ) : (
        !error && <Empty>Trash is empty.</Empty>
      )}
    </section>
  );
}
