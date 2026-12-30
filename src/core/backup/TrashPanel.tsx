import { permits } from '@core/connections/model';
import { useSpace } from '@core/connections/Spaces';
import { change, revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { forget } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { Empty, Sheet } from '@core/ui/Surface';
import { useCallback, useEffect, useState } from 'react';

interface Row {
  plugin: string;
  name: string;
  path: string;
  item: Item<{ title: string }>;
}

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';

/**
 * Everything soft-deleted in this space, module by module (including disabled modules).
 * Supports Spark-friendly zero-cron purging: guarded `allow delete` only when `deletedAt != null`.
 */
export function TrashPanel() {
  const { repo, registry, space, mine, context } = useSpace();
  const [rows, set] = useState<Row[]>();
  const [error, fail] = useState('');
  const [filterPlugin, setFilterPlugin] = useState('');
  const [query, setQuery] = useState('');
  const [confirmEmpty, setConfirmEmpty] = useState(false);
  const [typedConfirm, setTypedConfirm] = useState('');
  const [busy, setBusy] = useState(false);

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

  const nowIso = new Date().toISOString();
  const expired = (rows ?? []).filter((r) => r.item.purgeAfter && r.item.purgeAfter < nowIso);
  const canPurge = Boolean(repo.remove) && space.role === 'owner';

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

  async function purgeRows(targets: Row[]) {
    if (!repo.remove || !targets.length) return;
    setBusy(true);
    const toast = useShellStore.getState().pushToast;
    try {
      await repo.remove(targets.map((r) => `${r.path}/${r.item.id}`));
      forget();
      const removedIds = new Set(targets.map((r) => r.plugin + r.item.id));
      set((old) => old?.filter((r) => !removedIds.has(r.plugin + r.item.id)));
      toast({
        message: `Permanently removed ${targets.length} ${targets.length === 1 ? 'item' : 'items'}`,
        tone: 'neutral',
      });
    } catch {
      toast({ message: 'Could not permanently clear those items. Check your connection.' });
    } finally {
      setBusy(false);
    }
  }

  const modulesPresent = [...new Set((rows ?? []).map((r) => r.plugin))];
  const visible = (rows ?? []).filter(
    (r) =>
      (!filterPlugin || r.plugin === filterPlugin) &&
      (!query.trim() || r.item.payload.title.toLowerCase().includes(query.trim().toLowerCase())),
  );

  return (
    <section className="stack">
      <div className="line">
        <h2 className="grow">Trash</h2>
        {canPurge && (rows?.length ?? 0) > 0 && (
          <button
            type="button"
            className="action danger"
            disabled={busy}
            onClick={() => {
              setTypedConfirm('');
              setConfirmEmpty(true);
            }}
          >
            Empty Trash
          </button>
        )}
      </div>
      <p className="quiet">
        {space.title}. Removed records stay safe for at least 30 days. Because Trifena runs on $0
        Spark with no background crons, nothing is erased without your tap.
      </p>

      {canPurge && expired.length > 0 && (
        <div className="line scope">
          <span className="grow">
            {expired.length} {expired.length === 1 ? 'item has' : 'items have'} passed the 30-day
            retention window.
          </span>
          <button
            type="button"
            className="action primary"
            disabled={busy}
            onClick={() => void purgeRows(expired)}
          >
            Clear expired ({expired.length})
          </button>
        </div>
      )}

      {(rows?.length ?? 0) > 2 && (
        <div className="split">
          <input
            className="input"
            type="search"
            aria-label="Filter Trash"
            placeholder="Filter by title…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="input"
            aria-label="Filter Trash by module"
            value={filterPlugin}
            onChange={(e) => setFilterPlugin(e.target.value)}
          >
            <option value="">All modules ({rows?.length ?? 0})</option>
            {modulesPresent.map((id) => (
              <option key={id} value={id}>
                {registry.getById(id)?.displayName ?? id}
              </option>
            ))}
          </select>
        </div>
      )}

      {error && <p role="alert">{error}</p>}
      {rows === undefined ? (
        <p className="quiet">Looking through your modules…</p>
      ) : visible.length ? (
        visible.map((row) => (
          <div className="line rule" key={row.plugin + row.item.id}>
            <span className="grow min-w-0">
              <strong>{row.item.payload.title || 'Untitled'}</strong>
              <span className="block quiet">
                {row.name} · removed {date(row.item.deletedAt)} · kept past{' '}
                {date(row.item.purgeAfter)}
              </span>
            </span>
            <button
              type="button"
              className="action tonal"
              aria-label={`Restore ${row.item.payload.title}`}
              onClick={() => void restore(row)}
            >
              Restore
            </button>
            {canPurge && (
              <button
                type="button"
                className="action danger"
                disabled={busy}
                aria-label={`Delete permanently ${row.item.payload.title}`}
                onClick={() => void purgeRows([row])}
              >
                Delete
              </button>
            )}
          </div>
        ))
      ) : (
        !error && <Empty>Trash is empty.</Empty>
      )}

      {confirmEmpty && (
        <Sheet title="Empty Trash permanently" close={() => setConfirmEmpty(false)}>
          <p>
            This permanently deletes all {rows?.length ?? 0} trashed items in {space.title}. Export
            a backup first if you want a permanent archive.
          </p>
          <label className="field">
            Type EMPTY to confirm
            <input
              value={typedConfirm}
              placeholder="EMPTY"
              onChange={(e) => setTypedConfirm(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="action danger"
            disabled={busy || typedConfirm.trim().toUpperCase() !== 'EMPTY'}
            onClick={() => {
              setConfirmEmpty(false);
              void purgeRows(rows ?? []);
            }}
          >
            Permanently delete {rows?.length ?? 0} items
          </button>
        </Sheet>
      )}
    </section>
  );
}
