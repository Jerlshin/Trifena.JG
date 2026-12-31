import { type Item, makeItem, useItems } from '@core/data/items';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { useMemo } from 'react';
import {
  blanksFor,
  cleanFolder,
  dayId,
  dayTitle,
  expandTemplate,
  moved,
  type Note,
  newestFirst,
  note,
  templates,
} from './engine';

/** How many notes move with one folder before the next ones follow. */
const batch = 50;
export type Started = Partial<Pick<Note, 'folder' | 'tags' | 'pinned' | 'links' | 'day'>>;
export interface Template {
  id: string;
  name: string;
  body: string;
}
const starters: Template[] = Object.entries(templates).map(([name, body]) => ({
  id: `starter-${name}`,
  name,
  body,
}));

export function useNotes() {
  const model = useItems<Note>('notes');
  const { profile, uid, mine, space, records, path, repo } = model;
  const today = getTodayLocalDate(profile.timezone);
  const { settings = {} } = model.context('notes');
  const on = (feature: string) => featureEnabled(settings, feature, true);
  const all = records.notes as Item<Note>[] | undefined;
  const items = useMemo(() => (all ?? []).filter((i) => !i.deletedAt).sort(newestFirst), [all]);
  const own = items.flatMap(({ id, payload }) =>
    payload.template ? [{ id, name: payload.title || 'Untitled', body: payload.body }] : [],
  );

  function make(title: string, body: string, more: Started = {}) {
    return makeItem<Note>(uid, { ...note(title, body, today, model.index), ...more }, !mine);
  }
  /** Stored at once, for text that exists already. Undefined when it could not be kept. */
  function add(title: string, body: string, more?: Started) {
    const entry = make(title, body, more);
    return model.save(entry) && entry;
  }
  /**
   * A page nobody has written on yet. Its first words store it, so an empty note is never left behind.
   * Revision 0 makes that first save a new record, or a second copy when the same one exists already.
   */
  const page = (title: string, body: string, more?: Started) => ({
    ...make(title, body, more),
    revision: 0,
  });
  function from(template: Template, more?: Started) {
    const blanks = { space: space.title, timezone: profile.timezone };
    const title = template.body
      ? expandTemplate(template.name, blanksFor(today, { ...blanks, title: '' })).trim()
      : '';
    return page(title, expandTemplate(template.body, blanksFor(today, { ...blanks, title })), more);
  }
  /** The same identifier on every device, so a day never has two notes. */
  function ofToday() {
    const id = dayId(today);
    const known = items.find((i) => i.id === id);
    if (known) return known;
    const chosen = own.find((t) => t.id === settings.daily);
    const title = dayTitle(today);
    const fresh = from(chosen ?? { id: '', name: '', body: '' }, { day: today });
    return { ...fresh, id, payload: { ...fresh.payload, title } };
  }
  /** A small change made on the spot. In a circle it says who made it. */
  function update(item: Item<Note>, patch: Partial<Note>, say?: string) {
    const { revision } = repo.find<Item<Note>>(`${path}/${item.id}`) ?? item;
    const changed = { by: uid, revision: Math.max(revision, item.revision) + 1 };
    return model.update(item, space.circle ? { ...patch, changed } : patch, say);
  }
  /** Gives a folder another name. Notes this person may only read stay where they are. */
  async function rename(folder: string, to: string) {
    const target = cleanFolder(to);
    const moving = moved(items, folder, target).filter((m) => model.canEdit(m.item));
    const { pushToast } = useShellStore.getState();
    const move = async (rows: { item: Item<Note>; folder: string }[]) => {
      for (let i = 0; i < rows.length; i += batch)
        await Promise.all(
          rows.slice(i, i + batch).map((m) => update(m.item, { folder: m.folder })),
        ).catch(() => {});
    };
    if (!moving.length) return 0;
    void move(moving);
    pushToast({
      message: `${moving.length === 1 ? 'One note' : `${moving.length} notes`} moved to ${target || 'Unsorted'}`,
      undoLabel: 'Undo',
      onUndo: () =>
        void move(moving.map(({ item }) => ({ item, folder: cleanFolder(item.payload.folder) }))),
    });
    return moving.length;
  }
  return {
    ...model,
    items,
    today,
    on,
    settings,
    /** Templates of one's own first, then those every notebook starts with. */
    templates: [...own, ...starters],
    own,
    add,
    page,
    from,
    ofToday,
    update,
    rename,
  };
}
export type NotesModel = ReturnType<typeof useNotes>;

