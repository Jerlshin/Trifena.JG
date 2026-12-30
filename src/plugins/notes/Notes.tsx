import { LoadMoreBar } from '@core/connections/Spaces';
import { makeItem, useItems } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Totals } from '@core/ui/Sharing';
import { Empty } from '@core/ui/Surface';
import { formatLocalDate, getTodayLocalDate } from '@shared/dates/localDate';
import { Command } from 'cmdk';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Sealed } from './Capsule';
import { expandTemplate, type Note, note, sealed, templates } from './engine';

const Editor = lazy(() => import('./Editor'));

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
        <p className="quiet whitespace-pre-wrap">{row.payload.body.slice(0, 500)}</p>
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
    <div className="widget stack">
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
  const [active, open] = useState('');
  const focused = model.focus?.pluginId === 'notes' ? model.focus.id : null;

  useEffect(() => {
    if (focused) {
      open(focused);
      filter('');
      search('');
    }
  }, [focused]);

  if (model.scope === 'summary_only') return <Totals plugin="notes" />;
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
  }

  return (
    <div className="page">
      <span className="eyebrow">
        {model.space.title} · {model.space.circle ? 'Shared notebooks' : 'Library'}
      </span>
      <div className="line">
        <h1 className="grow">Notes</h1>
        <ModuleMenu pluginId="notes" />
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
      </div>
      <Totals plugin="notes" />
      <div className="notebooks">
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
                className="action"
                aria-pressed={item?.id === i.id}
                key={i.id}
                onClick={() => open(i.id)}
              >
                {sealed(i.payload) ? '✉ ' : i.payload.pinned ? '◆ ' : ''}
                {i.payload.title || 'Untitled'}
              </button>
            ))}
          </div>
          <LoadMoreBar pluginId="notes" />
        </div>
        {item ? (
          <Suspense fallback={<div className="panel h-96">Opening notebook…</div>}>
            <div className="stack">
              {sealed(item.payload) ? (
                <Sealed key={item.id} item={item} model={model} />
              ) : (
                <Editor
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
          </Suspense>
        ) : (
          <Empty>
            A fresh page for your ideas.
            {model.canAdd && (
              <button type="button" className="action" onClick={() => create()}>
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
