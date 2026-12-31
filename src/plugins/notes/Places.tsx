import type { Item } from '@core/data/items';
import {
  addDaysLocalDate as addDays,
  assertLocalDate,
  formatLocalDate as format,
  type LocalDateString,
} from '@shared/dates/localDate';
import {
  CalendarDays,
  Clock,
  Copy,
  Folder as FolderIcon,
  Inbox,
  LayoutTemplate,
  type LucideIcon,
  Mail,
  Notebook,
  Pin,
  Tag,
} from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { Heat } from '../../design-system/Heat';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import {
  cleanFolder,
  type Filter,
  fits,
  folders,
  monthWords,
  moved,
  type Note,
  opensIn,
  type Shelf,
  tagIndex,
  waiting,
  writtenDays,
} from './engine';
import type { NotesModel, Template } from './model';

const shelves: [Shelf, string, LucideIcon][] = [
  ['all', 'All notes', Notebook],
  ['recent', 'Recent', Clock],
  ['pinned', 'Pinned', Pin],
  ['unsorted', 'Unsorted', Inbox],
  ['sealed', 'Sealed', Mail],
  ['templates', 'Templates', LayoutTemplate],
  ['versions', 'Two versions', Copy],
];
export const shelfName = (shelf: Shelf) => shelves.find(([id]) => id === shelf)?.[1] ?? 'All notes';

/** Where notes are kept: a few fixed shelves, one's own folders, and two ways to look things up. */
export function Places({
  model,
  filter,
  choose,
  look,
}: {
  model: NotesModel;
  filter: Filter;
  choose: (filter: Filter) => void;
  look: (page: 'tags' | 'months') => void;
}) {
  const { items, today, profile } = model;
  const at = { today, timezone: profile.timezone };
  const counts = new Map(
    shelves.map(([id]) => [id, items.filter((n) => fits(n, { shelf: id }, at)).length]),
  );
  const tree = useMemo(() => folders(items), [items]);
  const offered = shelves.filter(
    ([id]) => ['all', 'recent', 'pinned', 'unsorted'].includes(id) || counts.get(id),
  );
  const row = (name: string, count: number, Icon: LucideIcon, on: boolean, next: Filter) => (
    <button
      type="button"
      className="binder-place"
      aria-current={on || undefined}
      onClick={() => choose(next)}
    >
      <Icon size={16} aria-hidden="true" />
      <span className="grow">{name}</span>
      <span className="quiet">{count}</span>
    </button>
  );
  return (
    <>
      <ul>
        {offered.map(([id, name, Icon]) => (
          <li key={id}>
            {row(
              name,
              counts.get(id) ?? 0,
              Icon,
              !filter.folder && (filter.shelf ?? 'all') === id,
              { shelf: id },
            )}
          </li>
        ))}
      </ul>
      {tree.length > 0 && (
        <section aria-label="Folders">
          <h2 className="eyebrow">Folders</h2>
          <ul>
            {tree.map((f) => (
              <li key={f.path} data-level={Math.min(f.level, 3)}>
                {row(f.name, f.count, FolderIcon, filter.folder === f.path, { folder: f.path })}
              </li>
            ))}
          </ul>
        </section>
      )}
      <ul>
        <li>
          <button type="button" className="binder-place" onClick={() => look('tags')}>
            <Tag size={16} aria-hidden="true" />
            <span className="grow">Tags</span>
          </button>
        </li>
        <li>
          <button type="button" className="binder-place" onClick={() => look('months')}>
            <CalendarDays size={16} aria-hidden="true" />
            <span className="grow">When you wrote</span>
          </button>
        </li>
      </ul>
    </>
  );
}

/** Tags from A to Z, set like the index of a book. */
export function TagIndex({
  notes,
  choose,
  close,
}: {
  notes: readonly Item<Note>[];
  choose: (tag: string) => void;
  close: () => void;
}) {
  const letters = useMemo(() => tagIndex(notes), [notes]);
  return (
    <Sheet title="Tags" close={close}>
      {!letters.length && <p>No note has a tag yet. Add one below the text of a note.</p>}
      <dl className="book-index">
        {letters.map(({ letter, tags }) => (
          <div key={letter}>
            <dt>{letter}</dt>
            {tags.map(({ tag, count }) => (
              <dd key={tag}>
                <button type="button" onClick={() => choose(tag)}>
                  <span>{tag}</span>
                  <small>{count === 1 ? '1 note' : `${count} notes`}</small>
                </button>
              </dd>
            ))}
          </div>
        ))}
      </dl>
    </Sheet>
  );
}

/** The months in which notes were begun, a year at a time. */
export function Months({
  model,
  choose,
  close,
}: {
  model: NotesModel;
  choose: (month: string) => void;
  close: () => void;
}) {
  const { items, today, profile } = model;
  const days = useMemo(() => writtenDays(items, profile.timezone), [items, profile.timezone]);
  const years = [...new Set([...days.keys(), today].map((d) => d.slice(0, 4)))].sort();
  const [year, turn] = useState(today.slice(0, 4));
  const at = years.indexOf(year);
  const counts = Array.from({ length: 12 }, (_, i) => {
    const month = `${year}-${String(i + 1).padStart(2, '0')}`;
    let count = 0;
    for (const [day, n] of days) if (day.startsWith(month)) count += n;
    return { month, count };
  });
  const total = counts.reduce((sum, m) => sum + m.count, 0);
  const written = [...days].filter(([day]) => day.startsWith(year)).length;
  const range = useMemo(() => daysOf(year, today), [year, today]);
  const count = (n: number) => (n === 1 ? '1 note' : `${n.toLocaleString()} notes`);
  const best = counts.reduce((a, b) => (b.count > a.count ? b : a));
  return (
    <Sheet title="When you wrote" close={close}>
      <div className="line">
        <Action disabled={at <= 0} onClick={() => turn(years[at - 1] ?? year)}>
          Year before
        </Action>
        <h3 className="lead grow">{year}</h3>
        <Action disabled={at >= years.length - 1} onClick={() => turn(years[at + 1] ?? year)}>
          Year after
        </Action>
      </div>
      <Heat
        key={year}
        layout="year"
        label={`Days with notes in ${year}`}
        finding={`${count(total)} on ${written === 1 ? 'one day' : `${written} days`} in ${year}. The most in one month: ${monthWords(best.month, best.count)}.`}
        need={total ? undefined : `No notes from ${year}.`}
        range={range}
        values={range.map((day) => Math.min(full, days.get(day) ?? 0) / full)}
        steps={full}
        say={(day) => {
          const n = days.get(day) ?? 0;
          return n ? count(n) : 'No notes';
        }}
        onOpen={(day) => days.get(day) && choose(day.slice(0, 7))}
      />
      {total > 0 && (
        <ul className="entries" aria-label="Months">
          {counts
            .filter((m) => m.count)
            .map((m) => (
              <li key={m.month} className="entry">
                <button type="button" className="entry-name" onClick={() => choose(m.month)}>
                  <strong>{monthWords(m.month, m.count)}</strong>
                </button>
              </li>
            ))}
        </ul>
      )}
    </Sheet>
  );
}
/** A day with this many notes is drawn full. */
const full = 3;
function daysOf(year: string, today: LocalDateString) {
  const days: LocalDateString[] = [];
  const last = year === today.slice(0, 4) ? today : assertLocalDate(`${year}-12-31`);
  for (let day = assertLocalDate(`${year}-01-01`); day <= last; day = addDays(day, 1))
    days.push(day);
  return days;
}

/** Sealed notes on the days they open. Titles only: nobody has read them yet. */
export function CapsuleLine({ model, open }: { model: NotesModel; open: (id: string) => void }) {
  const { items, today } = model;
  return waiting(items).map((n) => {
    const { capsule, title } = n.payload;
    return (
      capsule && (
        <Dated key={n.id} day={capsule.unlockDate} today={today}>
          <button type="button" className="entry-name" onClick={() => open(n.id)}>
            <strong>{title || 'Untitled'}</strong>
            <small>{opensIn(capsule.unlockDate, today)}</small>
          </button>
        </Dated>
      )
    );
  });
}

export function RenameFolder({
  model,
  folder,
  done,
  back,
  close,
}: {
  model: NotesModel;
  folder: string;
  done: (folder: string) => void;
  /** The name was taken back, so the list may be showing a folder that is gone. */
  back: (gone: string) => void;
  close: () => void;
}) {
  const [name, type] = useState(folder);
  const target = cleanFolder(name);
  const moving = moved(model.items, folder, target);
  const mine = moving.filter((m) => model.canEdit(m.item)).length;
  const inside = target.startsWith(`${folder}/`);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (!mine || inside) return;
    void model.rename(folder, target, () => back(target));
    done(target);
  }
  return (
    <Sheet title="Rename folder" close={close}>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          Folder
          <input value={name} maxLength={120} onChange={(e) => type(e.target.value)} />
          <small>A slash makes a folder inside another, such as Work/Clients.</small>
        </label>
        <p role="status">
          {inside
            ? 'A folder cannot move into itself.'
            : target === folder
              ? `${folder} keeps its name.`
              : `${mine === 1 ? 'One note moves' : `${mine} notes move`} to ${target || 'Unsorted'}.`}
          {moving.length > mine &&
            ` ${moving.length - mine} written by others stay where they are.`}
        </p>
        <div className="sheet-actions">
          <Action type="submit" tone="primary" disabled={!mine || inside}>
            Rename
          </Action>
          <Action onClick={close}>Cancel</Action>
        </div>
      </form>
    </Sheet>
  );
}

export function TemplateSheet({
  model,
  pick,
  close,
}: {
  model: NotesModel;
  pick: (template: Template) => void;
  close: () => void;
}) {
  const own = new Set(model.own.map((t) => t.id));
  return (
    <Sheet title="Start from a template" close={close}>
      <ul className="entries">
        {model.templates.map((t) => (
          <li key={t.id} className="entry">
            <button type="button" className="entry-name" onClick={() => pick(t)}>
              <strong>{t.name}</strong>
              <small>
                {own.has(t.id)
                  ? 'Your template'
                  : t.body
                    ? t.body.replace(/\s+/g, ' ').slice(0, 60)
                    : 'An empty page'}
              </small>
            </button>
          </li>
        ))}
      </ul>
      <p className="quiet">
        Any note can be a template. Open it and switch on “Use as a template”, under “More about
        this note”.
      </p>
    </Sheet>
  );
}

/** Which template today's note begins with. */
export function DailyTemplate({ model }: { model: NotesModel }) {
  const { own, settings, updateModuleSettings } = model;
  if (!model.mine || !model.on('daily') || !updateModuleSettings) return null;
  return (
    <label className="field">
      Today’s note starts with
      <select
        value={own.some((t) => t.id === settings.daily) ? String(settings.daily) : ''}
        onChange={(e) => void updateModuleSettings('notes', { ...settings, daily: e.target.value })}
      >
        <option value="">An empty page</option>
        {own.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
      {!own.length && <small>Templates you make yourself appear here.</small>}
    </label>
  );
}
export const shortDate = (day: LocalDateString) =>
  format(day, undefined, { day: 'numeric', month: 'short', year: 'numeric' });
