import { permits } from '@core/connections/model';
import { useSpace } from '@core/connections/Spaces';
import { change, revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useShellStore } from '@core/state/shellStore';
import { useCallback, useEffect, useState } from 'react';
import { Action, Problem, Skeleton } from '../../design-system/Primitives';
import { Group } from '../../design-system/Setting';
import { Empty, Sheet } from '../../design-system/Surface';

interface Row {
  plugin: string;
  name: string;
  path: string;
  item: Item<{ title: string }>;
}

const date = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
/** Nothing is erased on a timer. Past the thirty days a record is only ready to be cleared. */
function left(purgeAfter: string | null) {
  const days = purgeAfter ? Math.ceil((Date.parse(purgeAfter) - Date.now()) / 86400000) : 0;
  return days > 0 ? `${days} ${days === 1 ? 'day' : 'days'} left` : 'ready to clear';
}

/** Everything soft-deleted in this space, module by module, including modules that are off. */
export function TrashPanel() {
  const { repo, registry, space, mine, context } = useSpace();
  const [rows, set] = useState<Row[]>();
  const [error, fail] = useState('');
  const [filterPlugin, setFilterPlugin] = useState('');
  const [query, setQuery] = useState('');
  const [going, confirm] = useState<{ rows: Row[]; all?: boolean }>();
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

  function restore({ path, item }: Row) {
    const next = revise(item, { deletedAt: null, deletedBy: null, purgeAfter: null });
    repo.post([change(path, next)]);
    set((old) => old?.filter((r) => r.item.id !== item.id));
    useShellStore
      .getState()
      .pushToast({ message: `${item.payload.title} is back`, tone: 'positive' });
  }

  async function purgeRows(targets: Row[]) {
    if (!repo.remove || !targets.length) return;
    setBusy(true);
    const toast = useShellStore.getState().pushToast;
    try {
      await repo.remove(targets.map((r) => `${r.path}/${r.item.id}`));
      const removedIds = new Set(targets.map((r) => r.plugin + r.item.id));
      set((old) => old?.filter((r) => !removedIds.has(r.plugin + r.item.id)));
      // A module lists its latest fifty. Only one that was full can have earlier ones to show.
      const full = (r: Row) => rows?.filter((x) => x.plugin === r.plugin).length === 50;
      if (targets.some(full)) await load();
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

  const title = (row: Row) => row.item.payload.title || 'Untitled';
  const groups = [...new Set((rows ?? []).map((r) => r.plugin))];
  const text = query.trim().toLowerCase();
  const visible = (rows ?? []).filter(
    (r) => (!filterPlugin || r.plugin === filterPlugin) && title(r).toLowerCase().includes(text),
  );
  const count = going?.rows.length ?? 0;
  const things = `${count} ${count === 1 ? 'item' : 'items'}`;
  return (
    <div className="settings-body">
      <Group
        title="Trash"
        tip={<Tip about="settings.trash" name="the Trash" />}
        note={`What you remove from ${space.title} waits here for at least 30 days. Nothing is erased unless you do it yourself.`}
      >
        {(rows?.length ?? 0) > 2 && (
          <div className="controls">
            <input
              className="input"
              type="search"
              aria-label="Filter Trash"
              placeholder="Find by title"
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
              {groups.map((id) => (
                <option key={id} value={id}>
                  {registry.getById(id)?.displayName ?? id}
                </option>
              ))}
            </select>
          </div>
        )}
        {error && <Problem retry={() => void load()}>{error}</Problem>}
        {rows === undefined ? (
          <Skeleton label="Looking through your modules…" shape="ledger" />
        ) : visible.length ? (
          groups
            .filter((id) => visible.some((r) => r.plugin === id))
            .map((id) => (
              <div key={id}>
                <h3 className="eyebrow">{registry.getById(id)?.displayName ?? id}</h3>
                <div className="entries">
                  {visible
                    .filter((r) => r.plugin === id)
                    .map((row) => (
                      <div className="entry" key={row.item.id}>
                        <div className="entry-name">
                          <strong>{title(row)}</strong>
                          <small>
                            Removed {date(row.item.deletedAt)}, {left(row.item.purgeAfter)}
                          </small>
                        </div>
                        <Action
                          tone="tonal"
                          aria-label={`Restore ${title(row)}`}
                          onClick={() => restore(row)}
                        >
                          Restore
                        </Action>
                        {canPurge && (
                          <Action
                            tone="ghost"
                            disabled={busy}
                            aria-label={`Delete permanently ${title(row)}`}
                            onClick={() => confirm({ rows: [row] })}
                          >
                            Delete
                          </Action>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            ))
        ) : (
          !error && (
            <Empty motif="falling">
              <h2>{rows.length ? 'Nothing matches that filter.' : 'Trash is empty.'}</h2>
              <p>
                {rows.length
                  ? 'Try clearing your search or module filter.'
                  : 'Anything you remove rests here for 30 days before you choose to clear it.'}
              </p>
            </Empty>
          )
        )}
      </Group>
      {canPurge && !!rows?.length && (
        <Group
          tone="caution"
          title="Remove for good"
          note="This cannot be undone. Export a backup first if you may want something later."
          aside={
            <div className="filters">
              {expired.length > 0 && (
                <Action disabled={busy} onClick={() => confirm({ rows: expired })}>
                  Clear {expired.length} past 30 days
                </Action>
              )}
              <Action
                tone="danger"
                disabled={busy}
                onClick={() => {
                  setTypedConfirm('');
                  confirm({ rows, all: true });
                }}
              >
                Empty Trash
              </Action>
            </div>
          }
        />
      )}
      {going && (
        <Sheet
          title={going.all ? 'Empty Trash permanently' : 'Delete permanently'}
          close={() => confirm(undefined)}
        >
          <p>
            {going.all
              ? `This deletes all ${things} listed in ${space.title}. They cannot come back.`
              : count === 1 && going.rows[0]
                ? `${title(going.rows[0])} cannot come back after this.`
                : `${things} past their 30 days cannot come back after this.`}
          </p>
          {going.all && (
            <label className="field">
              Type EMPTY to confirm
              <input
                autoComplete="off"
                value={typedConfirm}
                placeholder="EMPTY"
                onChange={(e) => setTypedConfirm(e.target.value)}
              />
            </label>
          )}
          <div className="sheet-actions">
            <Action
              tone="danger"
              disabled={busy || (going.all && typedConfirm.trim().toUpperCase() !== 'EMPTY')}
              onClick={() => {
                confirm(undefined);
                void purgeRows(going.rows);
              }}
            >
              Permanently delete {things}
            </Action>
            <Action onClick={() => confirm(undefined)}>Keep {count === 1 ? 'it' : 'them'}</Action>
          </div>
        </Sheet>
      )}
    </div>
  );
}
