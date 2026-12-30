import { emitCoreEvent } from '@core/automations/engine';
import { effective, permits, summarized } from '@core/connections/model';
import { useSpace } from '@core/connections/Spaces';
import { forget } from '@core/plugins/live';
import type { PermissionScope } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { base, type Change, change, rebase, revise } from './documents';

export interface Item<T> extends BaseDocument {
  author: string;
  shared: boolean;
  summarized?: boolean;
  cap: PermissionScope;
  payload: T;
}
export function makeItem<T>(
  author: string,
  payload: T,
  shared = false,
  cap: PermissionScope = 'full_edit',
): Item<T> {
  return { ...base(), author, payload, shared, cap };
}
/**
 * What this tab sent last, so a second edit can follow before the first one is read back. After ten
 * seconds the listener knows better, whether the write arrived, waits offline or was refused.
 */
const sent = new Map<string, { item: Item<unknown>; at: number }>();
const settling = 10_000;
export function useItems<T>(plugin: string) {
  const session = useSpace();
  const { context, space, repo, profile } = session;
  const uid = profile.uid;
  const { effectiveScope: scope } = context(plugin);
  const path = `${space.root}/modules/${plugin}/items`;
  const all = (session.records[plugin] ?? []) as Item<T>[];
  function canEdit(item: Item<T>) {
    const allowed = effective(space.role, scope, item.cap);
    return permits(allowed, item.author === uid ? 'contribute' : 'full_edit');
  }
  /** The newest copy known here: the one handed in, the one last read, or the one just sent. */
  function newest(item: Item<T>): Item<T> {
    const own = sent.get(`${path}/${item.id}`);
    const known = [item, all.find((i) => i.id === item.id)];
    if (own && Date.now() - own.at < settling) known.push(own.item as Item<T>);
    return known.reduce<Item<T>>((a, b) => (b && b.revision > a.revision ? b : a), item);
  }
  const save = (item: Item<T>, guard?: number) => {
    const key = `${path}/${item.id}`;
    sent.set(key, { item, at: Date.now() });
    const status = useShellStore.getState();
    status.setSyncStatus('syncing');
    const batch: Change[] = [change(path, item, guard)];
    // Auto-publish safe `summary_only` daily counts whenever an owner updates summarized tasks/notes/goals.
    if (
      space.role === 'owner' &&
      plugin !== 'habits' &&
      summarized.includes(plugin) &&
      (item.summarized || !session.mine)
    ) {
      const day = getTodayLocalDate(profile.timezone);
      const nextAll = [item, ...all.filter((x) => x.id !== item.id)].filter(
        (x) => !x.deletedAt && (!session.mine || x.summarized),
      );
      const done = nextAll.filter((x) => {
        const act = (x.payload as { activity?: Record<string, number> })?.activity;
        return Boolean(act?.[day]);
      }).length;
      const summaryId = `${uid}_${day}`;
      batch.push(
        change(`${space.root}/modules/${plugin}/summaries`, {
          ...base(summaryId),
          actor: uid,
          day,
          done,
          total: nextAll.length,
        }),
      );
    }
    const saved = repo.write(batch);
    void saved.then(
      () => {
        session.publish(plugin, item);
        forget();
        status.setSyncStatus(navigator.onLine ? 'synced' : 'offline');
        if (!item.deletedAt) {
          const isNew = item.revision === 1;
          emitCoreEvent({
            event: isNew ? 'record.created' : 'record.completed',
            pluginId: plugin,
            itemId: item.id,
            day: getTodayLocalDate(profile.timezone),
            data: (item.payload as Record<string, unknown>) ?? {},
          });
        }
      },
      () => {
        if (sent.get(key)?.item === item) sent.delete(key);
        status.setSyncStatus('error');
        status.pushToast({
          message: 'Could not save. Check your access or reload the latest version.',
        });
      },
    );
    return saved;
  };
  /**
   * Saves a form that was open for a while. What this person changed goes on top of the newest copy.
   * If someone else changed the same field meanwhile nothing is saved, and the form can stay open.
   */
  function edit(opened: Item<T>, draft: Item<T>) {
    const { next, clashes } = rebase(opened, draft, newest(opened));
    if (!clashes.length) return save(next);
    useShellStore.getState().pushToast({
      message: 'This changed while you had it open. Your words are still here to copy.',
      tone: 'warning',
    });
    return undefined;
  }
  /** One small change made on the spot, such as a tick. */
  function update(item: Item<T>, patch: Partial<T>) {
    const draft = { ...item, payload: { ...item.payload, ...patch } };
    return save(rebase(item, draft, newest(item)).next);
  }
  function trash(...targets: Item<T>[]) {
    const removed = targets.map((target) => {
      const item = newest(target);
      const deleted = revise(item, {
        deletedBy: uid,
        deletedAt: new Date().toISOString(),
        purgeAfter: new Date(Date.now() + 30 * 86400000).toISOString(),
      });
      void save(deleted, navigator.onLine ? item.revision : undefined);
      return deleted;
    });
    useShellStore.getState().pushToast({
      message: `${removed.length > 1 ? `${removed.length} items moved` : 'Moved'} to Trash for 30 days`,
      undoLabel: 'Undo',
      onUndo: () => {
        for (const item of removed)
          void save(
            revise(item, { deletedAt: null, deletedBy: null, purgeAfter: null }),
            navigator.onLine ? item.revision : undefined,
          );
      },
    });
  }
  return {
    ...session,
    uid,
    path,
    scope,
    canEdit,
    canAdd: permits(scope, 'contribute'),
    items: all.filter((i) => !i.deletedAt),
    deleted: all.filter((i) => i.deletedAt),
    save,
    edit,
    update,
    trash,
  };
}
