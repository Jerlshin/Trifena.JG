import type { Item } from '@core/data/items';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { loadable } from '@core/ui/loadable';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { useOpenRecord } from '@core/ui/Record';
import { Comments, Totals } from '@core/ui/Sharing';
import { plain } from '@core/writing/markdown';
import { LayoutTemplate, Pin, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action, Heading, Skeleton } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import { Sealed } from './Capsule';
import {
  cleanFolder,
  dayId,
  dayOf,
  type Filter,
  type Found,
  fits,
  mentionsOf,
  monthWords,
  type Note,
  opensIn,
  sealed,
  unwritten,
  written,
} from './engine';
import { useFound, useKeys } from './find';
import { Jump, Snippet } from './Jump';
import { type NotesModel, type Started, type Template, useNotes } from './model';
import {
  CapsuleLine,
  DailyTemplate,
  Months,
  Places,
  RenameFolder,
  shelfName,
  shortDate,
  TagIndex,
  TemplateSheet,
} from './Places';

export const Editor = loadable(() => import('./Editor'));

const page = 60;
type Overlay = 'places' | 'tags' | 'months' | 'templates' | 'jump' | 'beside' | 'rename';

/** Goes to a field that is about to appear. Someone who began to type elsewhere meanwhile stays there. */
function focusSoon(field: string) {
  const before = document.activeElement;
  requestAnimationFrame(() => {
    const now = document.activeElement;
    if (now === before || !now?.matches('input, textarea'))
      document.querySelector<HTMLElement>(field)?.focus();
  });
}

export default function Notes() {
  const model = useNotes();
  const { items, today, profile, space, scope, ready, canAdd, on } = model;
  const phone = useMedia('(max-width: 767px)');
  const wide = useMedia('(min-width: 1200px)');
  const { active, open: ask, missing } = useOpenRecord(model, 'notes');
  /** The note someone chose, or a page that is not stored before its first words. */
  const [chosen, choose] = useState<string>();
  const [fresh, begin] = useState<Item<Note>>();
  const [second, putBeside] = useState('');
  const [columns, fold] = useState(true);
  const [filter, narrow] = useState<Filter>({});
  const [query, search] = useState('');
  const [size, more] = useState(page);
  const [over, show] = useState<Overlay>();
  const list = useRef<HTMLDivElement>(null);
  const focused = model.focus?.pluginId === 'notes' ? model.focus.id : '';

  function open(id?: string) {
    ask(id);
    choose(id);
    if (id !== fresh?.id) begin(undefined);
    show(undefined);
  }
  useEffect(() => {
    // Search, links and addresses choose a note too. The filters of before would hide where it is.
    if (!focused) return;
    choose(focused);
    narrow({});
    search('');
  }, [focused, model.visit]);
  const arrived = !!fresh && active?.id === fresh.id;
  useEffect(() => {
    // From here on the stored note is shown, also when it is deleted on another device.
    if (arrived) begin(undefined);
  }, [arrived]);
  // Wide pages have room for a note from the start. It stays the same one while the list moves on.
  const first = useRef('');
  if (!phone && ready && !items.some((i) => i.id === first.current))
    first.current = items[0]?.id ?? '';
  const stored = active ?? items.find((i) => i.id === (chosen ? '' : first.current));
  const item =
    (chosen && active?.id !== chosen && fresh?.id === chosen ? fresh : undefined) ??
    (phone && !chosen ? undefined : stored);

  function start(entry: Item<Note>) {
    begin(entry);
    ask(entry.id);
    choose(entry.id);
    show(undefined);
    focusSoon('#workspace .note-title');
  }
  const place = (): Started => (filter.folder ? { folder: filter.folder } : {});
  function create() {
    // An empty page that was left behind is used first, so pages nobody wrote on never pile up.
    const blank = items.find((n) => unwritten(n) && n.author === model.uid && model.canEdit(n));
    if (blank && cleanFolder(blank.payload.folder) === (filter.folder ?? '')) start(blank);
    else begun(model.add('', '', place()));
  }
  /** Shows what was just stored. When nothing could be kept, the page says so and stays. */
  const begun = (note?: Item<Note>) => note && start(note);
  const daily = () => {
    const note = model.ofToday();
    if (note.revision) open(note.id);
    else start(note);
  };
  const scratchpad = () => {
    const pinned = items.find((i) => i.payload.pinned && !sealed(i.payload));
    if (pinned) open(pinned.id);
    else begun(model.add('Scratchpad', '', { pinned: true }));
  };
  function look() {
    if (phone) open();
    fold(true);
    focusSoon('#workspace .notes input[type=search]');
  }
  function walk(step: number) {
    const rows = [...(list.current?.querySelectorAll<HTMLButtonElement>('.note-row') ?? [])];
    const now = rows.indexOf(document.activeElement as HTMLButtonElement);
    const from = now < 0 ? rows.findIndex((r) => r.ariaCurrent) - (step > 0 ? 1 : -1) : now;
    rows[Math.max(0, Math.min(rows.length - 1, from + step))]?.focus();
  }
  const readsOnly = scope === 'summary_only';
  useKeys({
    plain: {
      n: !readsOnly && canAdd && create,
      t: !readsOnly && canAdd && on('daily') && daily,
      '/': !readsOnly && look,
      j: () => walk(1),
      k: () => walk(-1),
      e: () => {
        const write = [...document.querySelectorAll<HTMLButtonElement>('.manuscript .tabs button')];
        write.find((b) => b.textContent === 'Write')?.click();
        focusSoon('.manuscript .paper');
      },
      Escape: !!(second || (phone && item)) && (() => (second ? putBeside('') : open())),
    },
    command: {
      p: !readsOnly && (() => show('jump')),
      L: wide && !!item && (() => (second ? putBeside('') : show('beside'))),
      '\\': wide && (() => fold(!columns)),
    },
  });
  useRoomVerbs(
    readsOnly
      ? []
      : [
          canAdd && ['New note', create],
          ['Find note', look],
          canAdd && on('daily') && ['Today’s note', daily],
          canAdd && ['Scratchpad', scratchpad],
          !!item &&
            item.revision > 0 &&
            model.canEdit(item) &&
            !sealed(item.payload) &&
            on('capsules') && [
              'Time capsule',
              () =>
                requestAnimationFrame(() => {
                  const letter = document.querySelector<HTMLDetailsElement>(
                    '#workspace details.letter',
                  );
                  if (!letter) return;
                  letter.open = true;
                  letter.querySelector('summary')?.focus();
                  letter.scrollIntoView({ block: 'center' });
                }),
            ],
        ],
  );
  const about = items.find((i) => i.id === filter.linked);
  const shown = useMemo(() => {
    const mentions =
      about && new Set(mentionsOf(about.id, about.payload.title, items).map((n) => n.id));
    return items.filter((n) => fits(n, filter, { today, timezone: profile.timezone, mentions }));
  }, [items, filter, about, today, profile.timezone]);
  const found = useFound(shown, query);
  const rows: Found[] = query.trim()
    ? (found ?? [])
    : shown.map((entry) => ({ item: entry, score: 0 }));

  if (readsOnly) return <Totals plugin="notes" />;
  if (!ready) return <Skeleton shape="reading" label="Opening notes…" />;

  const set = (next: Filter) => {
    narrow(next);
    more(page);
    if (phone) open();
    show(undefined);
  };
  const chips: [string, Filter][] = [
    ...(filter.tag ? [[`#${filter.tag}`, { ...filter, tag: undefined }] as [string, Filter]] : []),
    ...(filter.month
      ? [
          [monthWords(filter.month, shown.length), { ...filter, month: undefined }] as [
            string,
            Filter,
          ],
        ]
      : []),
    ...(filter.linked
      ? [
          [`Mentions ${about?.payload.title || 'a note'}`, { ...filter, linked: undefined }] as [
            string,
            Filter,
          ],
        ]
      : []),
  ];
  const narrowed = !!query.trim() || Object.values(filter).some((v) => v && v !== 'all');
  const name = filter.folder ?? shelfName(filter.shelf ?? 'all');
  const line = filter.shelf === 'sealed' && !query.trim();
  const places = <Places model={model} filter={filter} choose={set} look={show} />;
  const paper = (entry: Item<Note>, side: boolean) => (
    <div className="stack" key={side ? `side-${entry.id}` : entry.id}>
      {sealed(entry.payload) ? (
        <Sealed item={entry} model={model} close={() => (side ? putBeside('') : open())} />
      ) : (
        <Editor
          waiting={<Skeleton shape="reading" label="Opening notebook…" />}
          item={entry}
          model={model}
          beside={side}
          open={side ? putBeside : open}
          close={() => (side ? putBeside('') : open())}
          start={(title, body, rest) => begun(model.add(title, body, rest))}
          mentions={(id) => set({ linked: id })}
        />
      )}
      {!side && entry.revision > 0 && (space.circle || entry.shared) && (
        <Comments item={entry} plugin="notes" />
      )}
    </div>
  );
  const beside =
    wide && second && second !== item?.id ? items.find((i) => i.id === second) : undefined;

  return (
    <div className="page broad notes codex showcase" data-page={!!(phone && item)}>
      <Heading
        room="notes"
        title="Notes"
        kicker={`${space.title} · ${space.circle ? 'Shared notebooks' : 'Notebooks'}`}
        tip={<Tip about="notes.room" name="Notes" />}
      >
        <ModuleMenu pluginId="notes">
          <DailyTemplate model={model} />
          <Totals plugin="notes" />
        </ModuleMenu>
        {canAdd && on('daily') && <Action onClick={daily}>Today’s note</Action>}
        {canAdd && on('templates') && (
          <Action
            aria-label={phone ? 'From a template' : undefined}
            onClick={() => show('templates')}
          >
            {phone ? <LayoutTemplate size={18} aria-hidden="true" /> : 'From a template'}
          </Action>
        )}
        {canAdd && (
          <Action tone="primary" onClick={create}>
            New note
          </Action>
        )}
      </Heading>
      {phone && item && <h1 className="sr-only">Notes</h1>}
      <div className="binder" data-columns={columns} data-beside={!!beside}>
        {wide && columns && (
          <nav className="binder-places" aria-label="Places">
            {places}
          </nav>
        )}
        {(phone ? !item : columns || !wide) && (
          <section className="binder-list" aria-label="List of notes">
            <div className="line one-row">
              <input
                className="input grow"
                type="search"
                aria-label="Search notes"
                placeholder={wide || phone ? 'Titles, text and #tags' : 'Search'}
                value={query}
                onChange={(e) => {
                  search(e.target.value);
                  more(page);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') search('');
                  if (e.key !== 'ArrowDown') return;
                  e.preventDefault();
                  list.current?.querySelector<HTMLButtonElement>('.note-row')?.focus();
                }}
              />
              {!wide && <Action onClick={() => show('places')}>Places</Action>}
            </div>
            <div className="line binder-title">
              <h2 className="grow">{name}</h2>
              <span className="quiet" role="status">
                {rows.length === 1 ? '1 note' : `${rows.length.toLocaleString()} notes`}
              </span>
              {filter.folder && canAdd && (
                <Action tone="ghost" onClick={() => show('rename')}>
                  Rename folder
                </Action>
              )}
            </div>
            {chips.length > 0 && (
              <div className="chips">
                {chips.map(([label, without]) => (
                  <Action
                    key={label}
                    className="tag"
                    aria-label={`Remove filter ${label}`}
                    onClick={() => set(without)}
                  >
                    {label}
                    <X size={14} aria-hidden="true" />
                  </Action>
                ))}
              </div>
            )}
            {!model.whole && (
              <p className="quiet" role="status">
                Older notes are still arriving on this device.
              </p>
            )}
            <div className="note-rows" ref={list}>
              {line ? (
                <CapsuleLine model={model} open={open} />
              ) : (
                rows
                  .slice(0, size)
                  .map((hit) => (
                    <Row
                      key={hit.item.id}
                      {...hit}
                      model={model}
                      on={hit.item.id === item?.id}
                      open={() => open(hit.item.id)}
                    />
                  ))
              )}
            </div>
            {rows.length > size && !line && (
              <Action onClick={() => more(size + page)}>Show more · {rows.length - size}</Action>
            )}
            {!rows.length && items.length > 0 && !(query.trim() && !found) && (
              <div className="stack">
                <p>{narrowed ? 'No notes match this.' : 'Nothing here yet.'}</p>
                {narrowed && (
                  <Action
                    className="start"
                    onClick={() => {
                      search('');
                      set({});
                    }}
                  >
                    Show all notes
                  </Action>
                )}
              </div>
            )}
            {phone && !items.length && (
              <Blank model={model} begin={(t) => begun(model.from(t))} write={create} />
            )}
            {phone && canAdd && (
              <div className="binder-add">
                <QuickAdd
                  label="A new note in one line"
                  placeholder="A thought worth keeping…"
                  maxLength={4000}
                  add={(text) => {
                    const { title, body } = written(text);
                    model.add(title, body, place());
                  }}
                />
              </div>
            )}
          </section>
        )}
        {(!phone || item) && (
          <div className="binder-page">
            {item ? (
              paper(item, false)
            ) : chosen && !missing ? (
              <Skeleton shape="reading" label="Opening notebook…" />
            ) : (
              <Blank model={model} begin={(t) => begun(model.from(t))} write={create} />
            )}
          </div>
        )}
        {beside && <div className="binder-page">{paper(beside, true)}</div>}
      </div>
      {over === 'places' && (
        <Sheet title="Places" close={() => show(undefined)}>
          <nav className="binder-places" aria-label="Places">
            {places}
          </nav>
        </Sheet>
      )}
      {over === 'tags' && (
        <TagIndex notes={items} choose={(tag) => set({ tag })} close={() => show(undefined)} />
      )}
      {over === 'months' && (
        <Months model={model} choose={(month) => set({ month })} close={() => show(undefined)} />
      )}
      {over === 'templates' && (
        <TemplateSheet
          model={model}
          pick={(t) => begun(model.from(t, place()))}
          close={() => show(undefined)}
        />
      )}
      {over === 'rename' && filter.folder && (
        <RenameFolder
          model={model}
          folder={filter.folder}
          done={(folder) => set(folder ? { folder } : {})}
          back={(gone) => {
            const folder = filter.folder;
            narrow((now) => (now.folder === gone ? { folder } : now));
          }}
          close={() => show(undefined)}
        />
      )}
      {(over === 'jump' || over === 'beside') && (
        <Jump
          notes={over === 'beside' ? items.filter((i) => i.id !== item?.id) : items}
          title={over === 'beside' ? 'Put a second note beside this one' : 'Go to a note'}
          open={(id) => {
            show(undefined);
            if (over === 'beside') putBeside(id);
            else open(id);
          }}
          close={() => show(undefined)}
        />
      )}
    </div>
  );
}

/** One note in the list: its title, where it was found or how it begins, and when. */
function Row({
  item,
  snippet,
  model,
  on,
  open,
}: Found & { model: NotesModel; on: boolean; open: () => void }) {
  const n = item.payload;
  const { today, profile } = model;
  const day = n.day ?? dayOf(item, profile.timezone);
  // How it begins, without the signs that only mean something on the page itself.
  const begins = plain(
    (n.body.split('\n').find((l) => l.trim()) ?? '').replace(
      /^\s*(?:#{1,6}|>|\d+[.)]|[-*+](?:\s+\[[ x]\])?)\s+/i,
      '',
    ),
  );
  return (
    <button
      type="button"
      className="note-row"
      aria-current={on || undefined}
      data-sealed={sealed(n)}
      data-pinned={n.pinned}
      onClick={open}
    >
      <strong>{n.title || 'Untitled'}</strong>
      {n.pinned && !sealed(n) && <Pin className="note-mark" size={14} aria-hidden="true" />}
      {snippet ? (
        <Snippet {...snippet} />
      ) : (
        begins && <small className="snippet">{begins.slice(0, 90)}</small>
      )}
      <small>
        {[
          n.pinned && 'Pinned',
          sealed(n) && n.capsule && opensIn(n.capsule.unlockDate, today),
          n.conflictOf && 'Second version',
          item.id === dayId(today) ? 'Today' : shortDate(day),
          n.folder,
        ]
          .filter(Boolean)
          .join(' · ')}
      </small>
    </button>
  );
}

function Blank({
  model,
  begin,
  write,
}: {
  model: NotesModel;
  begin: (template: Template) => void;
  write: () => void;
}) {
  if (!model.canAdd)
    return (
      <Empty motif="wildflowers">
        <h2>No notes here yet.</h2>
      </Empty>
    );
  return (
    <Empty motif="wildflowers">
      <h2>A blank page.</h2>
      <Action tone="primary" onClick={write}>
        Start writing
      </Action>
      {model.on('templates') && (
        <div className="chips">
          {['Checklist', 'Meeting', 'Reflection'].flatMap((name) => {
            const template = model.templates.find((t) => t.id === `starter-${name}`);
            return template ? (
              <Action key={name} onClick={() => begin(template)}>
                {name}
              </Action>
            ) : (
              []
            );
          })}
        </div>
      )}
    </Empty>
  );
}
