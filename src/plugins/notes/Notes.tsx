import { LoadMoreBar } from '@core/connections/Spaces';
import { makeItem, useItems } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { useRoomVerbs } from '@core/layout/instruments';
import { featureEnabled } from '@core/plugins/live';
import { loadable } from '@core/ui/loadable';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Totals } from '@core/ui/Sharing';
import { formatLocalDate, getTodayLocalDate } from '@shared/dates/localDate';
import { Command } from 'cmdk';
import { useEffect, useState } from 'react';
import { Heading, Skeleton } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import { Sealed } from './Capsule';
import { expandTemplate, type Note, note, sealed, templates } from './engine';

export const Editor = loadable(() => import('./Editor'));

export function useNotes() {
  const model = useItems<Note>('notes');
  const today = getTodayLocalDate(model.profile.timezone);
  function add(title: string, body: string, pinned = false) {
    const n = note(title, body, today, model.index);
    const entry = makeItem(model.uid, { ...n, pinned }, !model.mine);
    void model.save(entry);
    return entry;
  }
  const items = [...model.items].sort(
    (a, b) =>
      Number(b.payload.pinned) - Number(a.payload.pinned) || b.updatedAt.localeCompare(a.updatedAt),
  );
  return { ...model, add, items, today };
}

function Compose({
  model,
  done,
  pin = false,
}: {
  model: ReturnType<typeof useNotes>;
  done?: () => void;
  pin?: boolean;
}) {
  const [text, set] = useState('');
  return model.canAdd ? (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        model.add(pin ? 'Scratchpad' : text.split('\n')[0]?.slice(0, 70) || 'Note', text, pin);
        set('');
        done?.();
      }}
    >
      <textarea
        className="input"
        aria-label="Quick note text"
        placeholder="A thought worth keeping…"
        value={text}
        maxLength={4000}
        onChange={(e) => set(e.target.value)}
      />
      <button type="submit" className="action primary" disabled={!text.trim()}>
        {pin ? 'Pin scratchpad' : 'Save note'}
      </button>
    </form>
  ) : null;
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <Compose model={useNotes()} done={onComplete} />;
}

/** Live inline-editable Pinned Scratchpad widget with debounced auto-save. */
function LiveScratchpad({
  item,
  path,
  editable,
}: {
  item: ReturnType<typeof useNotes>['items'][number];
  path: string;
  editable: boolean;
}) {
  const { row, status, patch, flush } = useDraft<Note>(item, path, { place: 'Scratchpad' });
  return (
    <div className="stack tight">
      <strong>{row.payload.title}</strong>
      {editable ? (
        <>
          <textarea
            className="input"
            rows={4}
            aria-label="Pinned scratchpad"
            value={row.payload.body}
            maxLength={4000}
            onChange={(e) => patch({ body: e.target.value })}
            onBlur={() => void flush()}
          />
          <span className="quiet">{status}</span>
        </>
      ) : (
        <p className="quiet pre">{row.payload.body.slice(0, 500)}</p>
      )}
    </div>
  );
}

export function Widget({ config }: { config?: Record<string, unknown> } = {}) {
  const model = useNotes();
  if (model.scope === 'summary_only') return <Totals plugin="notes" />;
  const customTitle = typeof config?.label === 'string' && config.label ? config.label : '';
  const pinned = model.items.find((i) => i.payload.pinned);
  return (
    <div className="widget stack notebook-widget">
      <span className="eyebrow">Notes</span>
      <h2>{customTitle || 'Pinned Scratchpad'}</h2>
      {pinned ? (
        sealed(pinned.payload) ? (
          <>
            <strong>{pinned.payload.title}</strong>
            <p className="quiet">
              Sealed until {formatLocalDate(pinned.payload.capsule?.unlockDate ?? model.today)}
            </p>
          </>
        ) : (
          <LiveScratchpad
            key={pinned.id}
            item={pinned}
            path={model.path}
            editable={model.canEdit(pinned)}
          />
        )
      ) : (
        <Compose model={model} pin />
      )}
      <button
        className="action"
        type="button"
        onClick={() => {
          const target = model.index.find((i) => i.id === pinned?.id);
          if (target) model.jump(target);
          else model.navigate('/p/notes');
        }}
      >
        Open notes
      </button>
    </div>
  );
}

export default function Notes() {
  const model = useNotes();
  const ctx = model.context('notes');
  const showTemplates = featureEnabled(ctx.settings, 'templates', true);
  const [template, select] = useState<keyof typeof templates>('Blank');
  const [folder, filter] = useState('');
  const [query, search] = useState('');
  const [browsing, browse] = useState(false);
  const [active, open] = useState('');
  const focused = model.focus?.pluginId === 'notes' ? model.focus.id : null;

  useEffect(() => {
    if (focused) {
      open(focused);
      browse(false);
      filter('');
      search('');
    }
  }, [focused]);

  const q = query.trim().toLowerCase();
  const visible = model.items.filter(
    (i) =>
      (!folder || i.payload.folder === folder) &&
      (!q ||
        `${i.payload.title} ${i.payload.body} ${i.payload.tags.join(' ')}`
          .toLowerCase()
          .includes(q)),
  );
  const item = visible.find((i) => i.id === active) ?? visible[0];

  function create(titleOverride?: string) {
    const rawBody = expandTemplate(templates[template], {
      date: model.today,
      space: model.space.title,
    });
    const i = model.add(
      titleOverride ?? (template === 'Blank' ? 'Untitled' : template),
      titleOverride ? '' : rawBody,
    );
    filter('');
    search('');
    open(i.id);
    browse(false);
  }

  const pinned = model.items.find((i) => i.payload.pinned);

  useRoomVerbs(
    model.scope === 'summary_only'
      ? []
      : [
          model.canAdd && ['New note', () => create()],
          (pinned || model.canAdd) && [
            'Scratchpad',
            () => {
              const id = pinned?.id ?? model.add('Scratchpad', '', true).id;
              search('');
              filter('');
              browse(false);
              open(id);
            },
          ],
          !!item &&
            model.canEdit(item) &&
            !sealed(item.payload) &&
            featureEnabled(ctx.settings, 'capsules', true) && [
              'Time capsule',
              () => {
                browse(false);
                requestAnimationFrame(() => {
                  const letter = document.querySelector<HTMLDetailsElement>(
                    '#workspace details.letter',
                  );
                  if (letter) {
                    letter.open = true;
                    letter.querySelector('summary')?.focus();
                    letter.scrollIntoView({ block: 'center' });
                  }
                });
              },
            ],
          [
            'Find note',
            () => {
              browse(true);
              requestAnimationFrame(() =>
                document
                  .querySelector<HTMLInputElement>('#workspace .notebooks input[type=search]')
                  ?.focus(),
              );
            },
          ],
        ],
  );
  if (model.scope === 'summary_only') return <Totals plugin="notes" />;
  if (!model.ready) return <Skeleton shape="reading" label="Opening notes…" />;
  return (
    <div className="page notes codex showcase">
      <Heading
        title="Notes"
        kicker={`${model.space.title} · ${model.space.circle ? 'Shared notebooks' : 'Notebooks'}`}
      >
        <ModuleMenu pluginId="notes">
          <Totals plugin="notes" />
        </ModuleMenu>
        {model.canAdd && (
          <>
            {showTemplates && (
              <select
                className="input"
                aria-label="Note template"
                value={template}
                onChange={(e) => select(e.target.value as keyof typeof templates)}
              >
                {Object.keys(templates).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            )}
            <button type="button" className="action primary" onClick={() => create()}>
              New note
            </button>
          </>
        )}
      </Heading>
      <button
        className="action mobile-only"
        type="button"
        aria-expanded={browsing}
        onClick={() => browse(!browsing)}
      >
        {browsing ? 'Close notebooks' : `Browse notes · ${model.items.length}`}
      </button>
      <div className="notebooks" data-browse={browsing || !item}>
        <div className="stack">
          <input
            className="input"
            type="search"
            aria-label="Search notes"
            placeholder="Search notes & #tags…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          <select
            className="input"
            aria-label="Filter notebooks"
            value={folder}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All notebooks ({model.items.length})</option>
            {[...new Set(model.items.map((i) => i.payload.folder))].map((f) => (
              <option key={f} value={f}>
                {f} ({model.items.filter((i) => i.payload.folder === f).length})
              </option>
            ))}
          </select>
          <div className="stack library">
            {visible.map((i) => (
              <button
                type="button"
                className="note-index"
                aria-pressed={item?.id === i.id}
                key={i.id}
                onClick={() => {
                  open(i.id);
                  browse(false);
                }}
              >
                {sealed(i.payload) ? '✉ ' : i.payload.pinned ? '◆ ' : ''}
                <strong>{i.payload.title || 'Untitled'}</strong>
                <span>
                  {i.payload.folder} ·{' '}
                  {new Intl.DateTimeFormat(undefined, {
                    timeZone: model.profile.timezone,
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  }).format(new Date(i.updatedAt))}
                </span>
              </button>
            ))}
          </div>
          <LoadMoreBar pluginId="notes" />
        </div>
        {item ? (
          <div className="stack">
            {sealed(item.payload) ? (
              <Sealed key={item.id} item={item} model={model} />
            ) : (
              <Editor
                waiting={<Skeleton shape="reading" label="Opening notebook…" />}
                key={item.id}
                path={model.path}
                item={item}
                editable={model.canEdit(item)}
                remove={model.trash}
                onCreateLinked={model.canAdd ? (title) => create(title) : undefined}
              />
            )}
            {(model.space.circle || item.shared) && (
              <Comments key={item.id} item={item} plugin="notes" />
            )}
          </div>
        ) : (
          <Empty motif="quill">
            <h2>
              {model.items.length
                ? 'No notes match these filters.'
                : 'A fresh page for your ideas.'}
            </h2>
            {!model.items.length && model.canAdd && (
              <p>What would you like to remember about today?</p>
            )}
            {model.items.length > 0 && (
              <button
                type="button"
                className="action tonal"
                onClick={() => {
                  filter('');
                  search('');
                }}
              >
                Clear filters
              </button>
            )}
            {model.canAdd && (
              <button type="button" className="action primary" onClick={() => create()}>
                Start writing
              </button>
            )}
          </Empty>
        )}
      </div>
    </div>
  );
}

export function Commands({ query, close }: { query: string; close: () => void }) {
  const model = useNotes();
  return query.trim() ? (
    <Command.Item
      value={`capture-note ${query}`}
      onSelect={() => {
        model.add(query.slice(0, 70), query);
        close();
      }}
    >
      Create note · {query}
    </Command.Item>
  ) : null;
}
