import { revise } from '@core/data/documents';
import { makeItem, useItems } from '@core/data/items';
import { Prose } from '@core/ui/Prose';
import { Comments, Totals } from '@core/ui/Sharing';
import { Empty } from '@core/ui/Surface';
import { formatLocalDate, getTodayLocalDate } from '@shared/dates/localDate';
import { Command } from 'cmdk';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Sealed } from './Capsule';
import { type Note, note, sealed, templates } from './engine';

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
  const items = model.items.sort(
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
export function Widget() {
  const model = useNotes();
  if (model.scope === 'summary_only') return <Totals plugin="notes" />;
  const pinned = model.items.find((i) => i.payload.pinned);
  return (
    <div className="widget stack">
      <span className="eyebrow">Notes</span>
      <h2>Pinned Scratchpad</h2>
      {pinned ? (
        <>
          <strong>{pinned.payload.title}</strong>
          {sealed(pinned.payload) ? (
            <p className="quiet">
              Sealed until {formatLocalDate(pinned.payload.capsule?.unlockDate ?? model.today)}
            </p>
          ) : (
            <Prose brief body={pinned.payload.body.slice(0, 600)} />
          )}
        </>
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
  const [template, select] = useState<keyof typeof templates>('Blank');
  const [folder, filter] = useState('');
  const [active, open] = useState('');
  const focused = model.focus?.pluginId === 'notes' ? model.focus.id : null;
  useEffect(() => {
    if (focused) {
      open(focused);
      filter('');
    }
  }, [focused]);
  if (model.scope === 'summary_only') return <Totals plugin="notes" />;
  const visible = model.items.filter((i) => !folder || i.payload.folder === folder);
  const item = visible.find((i) => i.id === active) ?? visible[0];
  function create() {
    const i = model.add(template === 'Blank' ? 'Untitled' : template, templates[template]);
    filter('');
    open(i.id);
  }
  return (
    <div className="page">
      <span className="eyebrow">
        {model.space.title} · {model.space.circle ? 'Shared notebooks' : 'Library'}
      </span>
      <div className="line">
        <h1 className="grow">Notes</h1>
        {model.canAdd && (
          <>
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
            <button type="button" className="action primary" onClick={create}>
              New note
            </button>
          </>
        )}
      </div>
      <Totals plugin="notes" />
      <div className="notebooks">
        <div className="stack">
          <select
            className="input"
            aria-label="Filter notebooks"
            value={folder}
            onChange={(e) => filter(e.target.value)}
          >
            <option value="">All notebooks</option>
            {[...new Set(model.items.map((i) => i.payload.folder))].map((f) => (
              <option key={f}>{f}</option>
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
          {model.deleted.map(
            (i) =>
              model.canEdit(i) && (
                <button
                  type="button"
                  className="action"
                  key={i.id}
                  onClick={() =>
                    void model.save(
                      revise(i, { deletedAt: null, deletedBy: null, purgeAfter: null }),
                    )
                  }
                >
                  Restore {i.payload.title}
                </button>
              ),
          )}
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
              <button type="button" className="action" onClick={create}>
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
