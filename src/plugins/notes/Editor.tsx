import { download } from '@core/backup/download';
import { useHandoff } from '@core/capture/handoff';
import { saveRevision } from '@core/data/drafts';
import type { Item } from '@core/data/items';
import { linkable, linked, references, renamed } from '@core/links/graph';
import { Related } from '@core/links/Related';
import type { SearchableItem } from '@core/plugins/types';
import { useShellStore } from '@core/state/shellStore';
import { Sharing } from '@core/ui/Sharing';
import { TagInput } from '@core/ui/TagInput';
import { Compare } from '@core/writing/Compare';
import { Versions } from '@core/writing/History';
import { measure, outline } from '@core/writing/markdown';
import { type Mode, Writing, type WritingHandle } from '@core/writing/Writing';
import { formatLocalDate as format, getTodayLocalDate } from '@shared/dates/localDate';
import { ChevronLeft, Pin, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Action, Problem } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { SwitchRow } from '../../design-system/Switch';
import { useMedia } from '../../design-system/useMedia';
import { opened } from './append';
import { SealForm } from './Capsule';
import {
  cleanFolder,
  fileName,
  folders,
  longest,
  type Note,
  saying,
  sealed,
  withAliases,
  written,
} from './engine';
import { type NotesModel, type Started, useNoteDraft } from './model';
import { Neighbours } from './Neighbours';

const none: SearchableItem[] = [];
const most = 5;
const longNote = 3;
const splitNames = (text: string) =>
  [...new Set(text.split(',').map((name) => linkable(name)))].filter(Boolean).slice(0, most);

export default function Editor({
  item,
  model,
  open,
  start,
  close,
  beside = false,
  mentions,
}: {
  item: Item<Note>;
  model: NotesModel;
  /** Shows another note in the place of this one. */
  open: (id: string) => void;
  /** Opens a page nobody has written on yet. */
  start: (title: string, body: string, more?: Started) => void;
  /** Back to the list on a phone, or away with the second page. */
  close: () => void;
  beside?: boolean;
  /** Lists every note that mentions this one. */
  mentions: (id: string) => void;
}) {
  const { index, space, uid, path, repo, items, people, on } = model;
  const { root, circle } = space;
  const phone = useMedia('(max-width: 767px)');
  const editable = model.canEdit(item);

  // People who may read a shared note would also read the titles it offers. So it offers shared ones.
  const targets = useMemo(() => {
    if (circle || !item.shared) return withAliases(index, items);
    const seen = new Set(items.flatMap((n) => (n.shared ? [n.id] : [])));
    const mine = index.filter((i) => i.pluginId === 'notes' && seen.has(i.id));
    return mine.length ? mine : none;
  }, [index, items, circle, item.shared]);
  const { row, status, edit, patch, flush, current, settled } = useNoteDraft(item, model, targets);
  const n = row.payload;
  const stored = row.revision > 0;

  // A phone shows a note that has words as a page to read. The tools come when they are asked for.
  const [mode, show] = useState<Mode>(phone && item.payload.body ? 'read' : 'write');
  const surface = useRef<WritingHandle>(null);
  const [asked, ask] = useState<'versions' | 'compare'>();
  const before = useRef<string>(undefined);
  const [old, wasCalled] = useState('');
  const mentioning = old ? saying(items, row.id, old).filter((m) => model.canEdit(m)) : [];
  const original = n.conflictOf ? items.find((x) => x.id === n.conflictOf) : undefined;

  // A line sent here from the capture sheet is written on this page, not underneath it.
  const writer = useRef<(change: (body: string) => string | undefined) => boolean>(() => false);
  writer.current = (change) => {
    const body = change(current().payload.body);
    if (body === undefined || body.length > longest) return false;
    patch({ body });
    return true;
  };
  useEffect(
    () => (editable ? opened(path, item.id, (change) => writer.current(change)) : undefined),
    [path, item.id, editable],
  );

  const go = (target: Pick<SearchableItem, 'id' | 'pluginId'>) =>
    target.pluginId === 'notes' ? open(target.id) : model.jump(target);
  const nameOf = (who: string) =>
    who === uid ? 'you' : (people.find((p) => p.uid === who)?.label ?? 'a member');
  const headings = on('outline') ? outline(n.body) : [];
  const { words, minutes } = measure(n.body);

  /** A note for a title nobody has yet. The link to it is stored right away. */
  function create(title: string) {
    const made = model.add(title, '');
    if (!made) return undefined;
    const entry: SearchableItem = {
      id: made.id,
      pluginId: 'notes',
      entityType: 'items',
      title,
      tags: [],
      routePath: '/p/notes',
      updatedAt: made.updatedAt,
    };
    patch({ links: linked(current().payload.links, entry, linkable(title), root) });
    return made;
  }
  function named() {
    const { title } = current().payload;
    const was = before.current;
    before.current = undefined;
    if (was && title.trim() && linkable(was) !== linkable(title)) wasCalled(was);
  }
  async function updateMentions() {
    const { title } = current().payload;
    const target = { ...entryOf(current()), title };
    wasCalled('');
    await flush();
    for (const other of mentioning) {
      const { body, links } = other.payload;
      model.update(other, {
        body: renamed(body, old, title),
        links: linked(links, target, linkable(title), root).filter(
          (l) => l.targetId !== row.id || l.label.toLowerCase() !== linkable(old).toLowerCase(),
        ),
      });
    }
  }
  /** Goes on in a second note. Both ends say where the other one is. */
  async function goOn() {
    const { title } = current().payload;
    const label = linkable(title) || 'Untitled';
    const next = model.add(`${label} · 2`, `Continues [[${label}]]\n\n`, {
      folder: cleanFolder(n.folder),
      links: linked([], entryOf(current()), label, root),
    });
    if (!next) return;
    const to = entryOf(next);
    const line = `\n\nContinues in [[${to.title}]]`;
    if (n.body.length + line.length <= longest)
      patch({
        body: current().payload.body + line,
        links: linked(current().payload.links, to, to.title, root),
      });
    await flush();
    open(next.id);
  }
  function print() {
    show('read');
    // The page has to be drawn for reading before the printer looks at it.
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  }
  const file = () =>
    download(fileName(n.title), `# ${n.title || 'Untitled'}\n\n${n.body}\n`, 'text/markdown');

  const state = !stored && status === 'Saved' ? 'Nothing here yet' : status;
  const taskFrom = useHandoff('notes');
  const lineToTask = (text: string) =>
    taskFrom('tasks', { title: linkable(text).slice(0, 200), links: n.links }, row);
  const selection = (selected: string) => {
    const [first = ''] = selected.split('\n');
    const more = { title: linkable(first).slice(0, 200), body: selected };
    const offers = [
      ['Make a task', taskFrom('tasks', more, row)],
      ['Open question', taskFrom('decisions', more, row)],
      ['Keep with a verse', taskFrom('scripture', { body: selected }, row)],
      [
        'New note',
        model.canAdd &&
          (() => {
            const label = linkable(n.title);
            start(
              written(selected).title,
              label ? `${selected}\n\nFrom [[${label}]]` : selected,
              label ? { links: linked([], entryOf(row), label, root) } : undefined,
            );
          }),
      ],
    ] as const;
    return offers.map(
      ([label, run]) =>
        run && (
          <Action key={label} tone="ghost" onClick={run}>
            {label}
          </Action>
        ),
    );
  };
  const back = beside ? (
    <Action tone="ghost" aria-label="Close the second note" onClick={close}>
      <X size={18} aria-hidden="true" />
    </Action>
  ) : (
    <Action tone="ghost" className="mobile-only" onClick={close}>
      <ChevronLeft size={18} aria-hidden="true" />
      All notes
    </Action>
  );
  const history = circle && (
    <p className="quiet">
      Written by {nameOf(row.author)}.{' '}
      {n.changed?.revision === row.revision
        ? `Last changed by ${nameOf(n.changed.by)}`
        : 'Last changed'}{' '}
      on {format(getTodayLocalDate(model.profile.timezone, new Date(row.updatedAt)))}.
    </p>
  );
  const surroundings = (
    <>
      {on('neighbours') && (
        <Neighbours item={row} notes={items} open={open} filter={() => mentions(row.id)} />
      )}
      <Related id={row.id} pluginId="notes" />
    </>
  );
  const foot = (
    <p className="quiet note-measure">
      {words === 1 ? '1 word' : `${words.toLocaleString()} words`}
      {minutes > 0 && ` · ${minutes === 1 ? 'one minute' : `${minutes} minutes`} to read`}
    </p>
  );
  const contents = headings.length >= longNote && (
    <details className="disclosure note-outline">
      <summary>Outline · {headings.length} headings</summary>
      <ol>
        {headings.map((h) => (
          <li key={h.line} data-level={h.level}>
            <button type="button" onClick={() => surface.current?.jump(h.line)}>
              {h.text}
            </button>
          </li>
        ))}
      </ol>
    </details>
  );

  if (!editable)
    return (
      <section className="manuscript stack" aria-label={n.title || 'Untitled'}>
        <div className="line note-bar">{back}</div>
        <h2>{n.title || 'Untitled'}</h2>
        {contents}
        <Writing
          ref={surface}
          label="Note body"
          readOnly
          value={n.body}
          onChange={() => {}}
          index={targets}
          links={n.links}
          onOpen={go}
        />
        {foot}
        {history}
        {surroundings}
      </section>
    );

  return (
    <section
      className="note-sheets"
      aria-label={n.title || 'Untitled'}
      data-settled={status === 'Saved'}
      onBlurCapture={(e) => {
        if (e.currentTarget.contains(e.relatedTarget)) return;
        const { title, body } = current().payload;
        if (!title.trim() && body.trim()) patch({ title: written(body).title });
        void flush();
      }}
    >
      <div className="manuscript stack">
        <div className="line note-bar">
          {back}
          <p className="quiet grow" role="status">
            {state}
          </p>
          <Action
            tone="ghost"
            className="note-done"
            onClick={() => (document.activeElement as HTMLElement | null)?.blur()}
          >
            Done
          </Action>
          <Action
            tone="ghost"
            className="note-pin"
            aria-label={n.pinned ? 'Pinned' : 'Pin note'}
            title={n.pinned ? 'Pinned' : 'Pin note'}
            aria-pressed={n.pinned}
            onClick={() => patch({ pinned: !n.pinned })}
          >
            <Pin size={18} aria-hidden="true" />
          </Action>
        </div>
        {n.conflictOf && (
          <div className="scope stack">
            <p>
              <strong>Two versions.</strong>{' '}
              {original
                ? 'This note was changed in two places. Nothing was lost: this is one of the two.'
                : 'This was kept while another version was saved. The other one is no longer here.'}
            </p>
            <div className="line">
              {original && !sealed(original.payload) && (
                <Action
                  tone="primary"
                  onClick={async () => {
                    await flush();
                    if (settled()) ask('compare');
                  }}
                >
                  Compare
                </Action>
              )}
              <Action onClick={() => patch({ conflictOf: undefined })}>
                {original ? 'Keep both' : 'Keep this one'}
              </Action>
            </div>
          </div>
        )}
        {mode === 'read' ? (
          <h2>{n.title || 'Untitled'}</h2>
        ) : (
          // A long title takes a second line. The words behind the field give it its height.
          <div className="note-heading" data-words={n.title}>
            <textarea
              className="note-title"
              aria-label="Note title"
              placeholder="Untitled"
              rows={1}
              maxLength={140}
              value={n.title}
              onFocus={() => {
                before.current ??= n.title;
              }}
              onBlur={named}
              onChange={(e) => patch({ title: e.target.value.replace(/\s*\n\s*/g, ' ') })}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                e.preventDefault();
                surface.current?.focus();
              }}
            />
          </div>
        )}
        {mentioning.length > 0 && (
          <div className="scope line" role="status">
            <span className="grow">
              {mentioning.length === 1 ? 'One note mentions' : `${mentioning.length} notes mention`}{' '}
              this. Update the words?
            </span>
            <Action tone="tonal" onClick={() => void updateMentions()}>
              Update
            </Action>
            <Action tone="ghost" onClick={() => wasCalled('')}>
              Leave them
            </Action>
          </div>
        )}
        {contents}
        <Writing
          ref={surface}
          key={item.id}
          label="Note body"
          self={row.id}
          max={longest}
          modes={on('liveSplit') && !beside ? ['write', 'split', 'read'] : ['write', 'read']}
          mode={mode}
          onMode={show}
          value={n.body}
          onChange={(body) => patch({ body })}
          index={targets}
          links={n.links}
          survey={model.survey}
          onOpen={go}
          onLinked={(to, label) =>
            patch({ links: linked(current().payload.links, to, label, root) })
          }
          onCreate={model.canAdd ? create : undefined}
          createLabel={(title) => `New note: ${title}`}
          onMissing={
            model.canAdd
              ? (title) => {
                  const made = create(title);
                  if (made) open(made.id);
                }
              : undefined
          }
          onLine={lineToTask('x') ? (_, text) => lineToTask(text)?.() : undefined}
          lineLabel="Make a task"
          nearEnd={
            model.canAdd && <Action onClick={() => void goOn()}>Continue in a second note</Action>
          }
        >
          {selection}
        </Writing>
        {foot}
        {status.includes('retry') && (
          <Problem retry={() => void flush()}>Your words are kept on this device.</Problem>
        )}
        {history}
      </div>
      <div className="filing stack">
        <Filing model={model} note={n} patch={patch} />
        {surroundings}
        <Sharing item={row} edit={edit} />
        {on('capsules') && !beside && (
          <SealForm
            prepare={async () => {
              await flush();
              const now = current();
              // A second copy made just now is not the note this was asked for.
              return settled() && now.id === row.id && now.revision > 0 ? now : null;
            }}
          />
        )}
        <div className="line note-ends">
          <Action tone="ghost" onClick={() => ask('versions')}>
            Earlier versions
          </Action>
          <Action tone="ghost" onClick={print}>
            Print
          </Action>
          <Action tone="ghost" onClick={file}>
            Download as .md
          </Action>
          {(stored || !settled()) && (
            <Action
              tone="danger"
              onClick={async () => {
                await flush();
                if (!settled() || current().id !== row.id) return;
                model.trash(current());
                close();
              }}
            >
              Move to Trash
            </Action>
          )}
        </div>
      </div>
      {asked === 'versions' && (
        <Versions
          uid={uid}
          path={path}
          id={row.id}
          now={n}
          close={() => ask(undefined)}
          onKeep={(version) => {
            const made = model.add(
              `${version.title || 'Untitled'} · ${new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(version.at)}`,
              version.body,
              { folder: n.folder },
            );
            if (made)
              useShellStore.getState().pushToast({ message: `Kept as “${made.payload.title}”` });
          }}
        />
      )}
      {asked === 'compare' && original && (
        <Sheet title="Two versions" close={() => ask(undefined)}>
          <Compare
            left={{ name: 'Saved version', body: original.payload.body }}
            right={{ name: 'This copy', body: n.body }}
            onMerge={(body) =>
              void saveRevision(repo, path, uid, {
                ...original,
                payload: {
                  ...original.payload,
                  body,
                  links: references(body, targets, [...original.payload.links, ...n.links], root),
                },
              }).catch(() =>
                useShellStore.getState().pushToast({
                  message: 'This could not be saved. Both versions are still here.',
                  tone: 'warning',
                }),
              )
            }
            onTrash={() => {
              model.trash(current());
              open(original.id);
            }}
            onClose={() => ask(undefined)}
          />
        </Sheet>
      )}
    </section>
  );
}
const entryOf = ({ id, payload, updatedAt }: Item<Note>): SearchableItem => ({
  id,
  pluginId: 'notes',
  entityType: 'items',
  title: payload.title,
  tags: payload.tags,
  routePath: '/p/notes',
  updatedAt,
});

/** Where the note belongs and what else it is called. */
function Filing({
  model,
  note: n,
  patch,
}: {
  model: NotesModel;
  note: Note;
  patch: (value: Partial<Note>) => void;
}) {
  const areas = model.context('notes').lifeAreas ?? [];
  const known = useMemo(() => folders(model.items), [model.items]);
  const [names, type] = useState((n.alias ?? []).join(', '));
  return (
    <>
      <div className="split">
        <label className="field">
          Folder
          <input
            list="note-folders"
            maxLength={120}
            placeholder="Unsorted"
            value={n.folder}
            onChange={(e) => patch({ folder: e.target.value })}
            onBlur={() => {
              if (cleanFolder(n.folder) !== n.folder) patch({ folder: cleanFolder(n.folder) });
            }}
          />
          <datalist id="note-folders">
            {known.map((f) => (
              <option key={f.path} value={f.path} />
            ))}
          </datalist>
        </label>
        <TagInput value={n.tags} onChange={(tags) => patch({ tags })} />
      </div>
      <details className="disclosure">
        <summary>More about this note</summary>
        <div className="split">
          <label className="field">
            Also called
            <input
              placeholder="Other names, with commas"
              maxLength={200}
              value={names}
              onChange={(e) => {
                type(e.target.value);
                const alias = splitNames(e.target.value);
                patch({ alias: alias.length ? alias : undefined });
              }}
              onBlur={() => type((n.alias ?? []).join(', '))}
            />
            <small>A link to one of these names opens this note. Five at most.</small>
          </label>
          <label className="field">
            Life area
            <select
              value={n.areaId ?? ''}
              onChange={(e) => patch({ areaId: e.target.value || undefined })}
            >
              <option value="">As usual for Notes</option>
              {areas.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {model.on('templates') && (
          <SwitchRow
            title="Use as a template"
            note="Offered when a new note starts. {{date}}, {{weekday}}, {{time}} and {{title}} are filled in then."
            label="Use as a template"
            checked={!!n.template}
            set={(on) => patch({ template: on || undefined })}
          />
        )}
      </details>
    </>
  );
}
