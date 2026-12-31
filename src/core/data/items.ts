import { effective, permits } from '@core/connections/model';
import { useSpace } from '@core/connections/Spaces';
import { useShellStore } from '@core/state/shellStore';
import { rebase, revise } from './documents';
import type { Item } from './item';
import { binned, type Desk, keepItem, pathOf, takeBack, Unsaved } from './save';

export { type Item, makeItem } from './item';

export function useItems<T>(plugin: string) {
  const session = useSpace();
  const { context, space, repo, profile, registry } = session;
  const uid = profile.uid;
  const { effectiveScope: scope } = context(plugin);
  const manifest = registry.getById(plugin);
  const desk: Desk = {
    repo,
    root: space.root,
    plugin,
    uid,
    timezone: profile.timezone,
    owner: space.role === 'owner',
    personal: session.mine,
    manifest,
  };
  const path = pathOf(desk);
  const all = (session.records[plugin] ?? []) as Item<T>[];
  const { pushToast } = useShellStore.getState();
  function canEdit(item: Item<T>) {
    const allowed = effective(space.role, scope, item.cap);
    return permits(allowed, item.author === uid ? 'contribute' : 'full_edit');
  }
  /** Whether these fields may change on this record, also on someone else's in a circle (R-3). */
  function canHelp(item: Item<T>, fields: readonly (keyof T & string)[]) {
    if (canEdit(item)) return true;
    if (!space.circle || !permits(effective(space.role, scope, item.cap), 'contribute'))
      return false;
    const helps = manifest?.helps as ((payload: T, uid: string) => readonly string[]) | undefined;
    const open = helps?.(item.payload, uid) ?? [];
    return fields.every((f) => open.includes(f));
  }
  /** The newest copy known here: the one handed in, or a later one read or just made. */
  function newest(item: Item<T>): Item<T> {
    const known = repo.find<Item<T>>(`${path}/${item.id}`);
    return known && known.revision > item.revision ? known : item;
  }
  function known(id: string) {
    return repo.find<Item<T>>(`${path}/${id}`);
  }
  /**
   * On screen before this returns. Sending it, and taking it back if refused, happens behind.
   * Undefined when the record is not complete enough to keep. A notice then says what is missing.
   */
  function save(item: Item<T>, quiet = false, careful = false) {
    try {
      return keepItem(desk, item, known(item.id), { quiet, careful }).saved;
    } catch (error) {
      if (!(error instanceof Unsaved)) throw error;
      pushToast({ message: error.message, tone: 'warning' });
      return undefined;
    }
  }
  /**
   * Saves a form that was open for a while. What this person changed goes on top of the newest copy.
   * If someone else changed the same field meanwhile nothing is saved, and the form can stay open. When
   * that is only found out behind, their words are kept and a notice offers this person's.
   */
  function edit(opened: Item<T>, draft: Item<T>) {
    const { next, clashes } = rebase(opened, draft, newest(opened));
    if (!clashes.length) return save(next, false, true);
    pushToast({
      message: 'This changed while you had it open. Your words are still here to copy.',
      tone: 'warning',
    });
    return undefined;
  }
  /** One small change made on the spot, such as a tick. With `say`, a notice offers to undo it. */
  function update(item: Item<T>, patch: Partial<T>, say?: string) {
    const before = newest(item);
    const draft = { ...item, payload: { ...item.payload, ...patch } };
    const { next } = rebase(item, draft, before);
    const saved = save(next);
    if (saved && say)
      pushToast({
        message: say,
        undoLabel: 'Undo',
        onUndo: () => takeBack(desk, before, known(item.id) ?? next),
      });
    return saved;
  }
  function trash(...targets: Item<T>[]) {
    const removed = targets.map((target) => {
      const deleted = binned(newest(target), uid);
      void save(deleted, true);
      return deleted;
    });
    pushToast({
      message: `${removed.length > 1 ? `${removed.length} items moved` : 'Moved'} to Trash for 30 days`,
      undoLabel: 'Undo',
      onUndo: () => {
        for (const item of removed)
          void save(
            revise(newest(item), { deletedAt: null, deletedBy: null, purgeAfter: null }),
            true,
          );
      },
    });
  }
  return {
    ...session,
    ready: !!session.loaded[plugin],
    /** Nothing is missing from `items`. A dashboard may hold only the few that come next. */
    whole: !!session.whole[plugin],
    /** Every module in view, for numbers that are made from more than this one. */
    allReady: session.ready,
    uid,
    path,
    scope,
    canEdit,
    canHelp,
    canAdd: permits(scope, 'contribute'),
    items: all.filter((i) => !i.deletedAt),
    deleted: all.filter((i) => i.deletedAt),
    save,
    edit,
    update,
    trash,
  };
}
