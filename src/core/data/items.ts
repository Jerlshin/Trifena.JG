import { emitCoreEvent } from '@core/automations/engine';
import { effective, permits, summarized } from '@core/connections/model';
import { useSpace } from '@core/connections/Spaces';
import { forget } from '@core/plugins/live';
import type { PermissionScope } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { getTodayLocalDate } from '@shared/dates/localDate';
import type { BaseDocument } from '@shared/schemas/base';
import { base, type Change, change, revise } from './documents';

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
  const save = (item: Item<T>, guard?: number) => {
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
        status.setSyncStatus('error');
        status.pushToast({
          message: 'Could not save. Check your access or reload the latest version.',
        });
      },
    );
    return saved;
  };
  function update(item: Item<T>, patch: Partial<T>) {
    return save(revise(item, { payload: { ...item.payload, ...patch } }));
  }
  function trash(item: Item<T>) {
    const deleted = revise(item, {
      deletedBy: uid,
      deletedAt: new Date().toISOString(),
      purgeAfter: new Date(Date.now() + 30 * 86400000).toISOString(),
    });
    void save(deleted, navigator.onLine ? item.revision : undefined);
    useShellStore.getState().pushToast({
      message: 'Moved to Trash for 30 days',
      undoLabel: 'Undo',
      onUndo: () =>
        void save(
          revise(deleted, { deletedAt: null, deletedBy: null, purgeAfter: null }),
          navigator.onLine ? deleted.revision : undefined,
        ),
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
    update,
    trash,
  };
}
