import { effective, permits } from '@core/connections/model';
import { useList, useSpace } from '@core/connections/Spaces';
import type { PermissionScope } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import type { BaseDocument } from '@shared/schemas/base';
import { base, change, revise } from './documents';

export interface Item<T> extends BaseDocument {
  author: string;
  shared: boolean;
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
export function useItems<T>(plugin: string, limit = 50) {
  const session = useSpace();
  const { context, space, repo, profile, mine } = session;
  const uid = profile.uid;
  const { effectiveScope: scope } = context(plugin);
  const path = `${space.root}/modules/${plugin}/items`;
  const all = useList<Item<T>>(
    repo,
    permits(scope, 'view_only') ? path : '',
    !mine && !space.circle ? { shared: true } : {},
    limit,
  );
  function canEdit(item: Item<T>) {
    const allowed = effective(space.role, scope, item.cap);
    return permits(allowed, item.author === uid ? 'contribute' : 'full_edit');
  }
  const save = (item: Item<T>, guard?: number) => repo.write([change(path, item, guard)]);
  function update(item: Item<T>, patch: Partial<T>) {
    return save(revise(item, { payload: { ...item.payload, ...patch } }));
  }
  function trash(item: Item<T>) {
    const deleted = revise(item, {
      deletedBy: uid,
      deletedAt: new Date().toISOString(),
      purgeAfter: new Date(Date.now() + 30 * 86400000).toISOString(),
    });
    void save(deleted);
    useShellStore.getState().pushToast({
      message: 'Moved to Trash for 30 days',
      undoLabel: 'Undo',
      onUndo: () =>
        void save(revise(deleted, { deletedAt: null, deletedBy: null, purgeAfter: null })),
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
