import { linksOf } from '@core/capture/handoff';
import type { Item } from '@core/data/items';
import { linkable } from '@core/links/graph';
import type { HandoffDraft } from '@core/plugins/types';
import { Totals } from '@core/ui/Sharing';
import type { WidgetSize } from '@shared/schemas/base';
import { Command } from 'cmdk';
import { useEffect, useState } from 'react';
import { Crest } from '../../design-system/Crest';
import { Action } from '../../design-system/Primitives';
import {
  longest,
  type Note,
  newestFirst,
  opensIn,
  sealed,
  sealedWords,
  waiting,
  written,
} from './engine';
import { type NotesModel, useNoteDraft, useNotes } from './model';

/** What another room handed over, as the text the note starts with. */
function textOf({ title = '', body = '', url = '' }: HandoffDraft) {
  const told = body.trim().startsWith(title.trim()) ? '' : title;
  return [told, body, url].filter((part) => part.trim()).join('\n\n');
}
function Compose({
  model,
  done,
  pin = false,
  draft,
}: {
  model: NotesModel;
  done?: () => void;
  pin?: boolean;
  draft?: HandoffDraft;
}) {
  const [text, type] = useState(() => (draft ? textOf(draft) : ''));
  if (!model.canAdd) return null;
  function keep() {
    const { title, body } = pin ? { title: 'Scratchpad', body: text } : written(text);
    const links = linksOf(draft).map((l) => ({ ...l, label: linkable(l.label) }));
    // A note finds its links in its text, so the way back is written there.
    const back = links.filter((l) => l.label && !body.includes(`[[${l.label}]]`));
    const words = [body, ...back.map((l) => `From [[${l.label}]]`)].filter(Boolean).join('\n\n');
    const more = { pinned: pin, tags: draft?.tags ?? [], ...(links.length ? { links } : {}) };
    if (!model.add(title, words, more)) return;
    type('');
    done?.();
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (text.trim()) keep();
      }}
    >
      <textarea
        className="input"
        aria-label="Quick note text"
        placeholder="A thought worth keeping…"
        value={text}
        maxLength={draft ? longest : 4000}
        onChange={(e) => type(e.target.value)}
      />
      {draft?.from && <p className="quiet">Links back to {draft.from.label}.</p>}
      <Action type="submit" tone="primary" disabled={!text.trim()}>
        {pin ? 'Pin scratchpad' : 'Save note'}
      </Action>
    </form>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <Compose model={useNotes()} done={onComplete} draft={draft} />;
}

/** The pinned note, to write in without leaving the dashboard. */
function Scratchpad({ item, model }: { item: Item<Note>; model: NotesModel }) {
  const { row, status, patch, flush } = useNoteDraft(item, model, model.index, 'Scratchpad');
  const { title, body } = row.payload;
  return (
    <div className="stack tight">
      <strong>{title || 'Untitled'}</strong>
      {model.canEdit(item) ? (
        <>
          <textarea
            className="input"
            rows={4}
            aria-label="Pinned scratchpad"
            value={body}
            maxLength={longest}
            onChange={(e) => patch({ body: e.target.value })}
            onBlur={() => void flush()}
          />
          <span className="quiet">{status}</span>
        </>
      ) : (
        <p className="quiet pre">{body.slice(0, 500)}</p>
      )}
    </div>
  );
}

/**
 * The pinned note changed last. A dashboard may hold only a few records. Then the list kept on this
 * device answers, and otherwise one short question does.
 */
function usePinned(model: NotesModel) {
  const { repo, path, whole, items, mine, space } = model;
  const kept = whole
    ? items
    : repo.holds(path)
      ? repo.peek<Item<Note>>({ path, whole: true })
      : undefined;
  const all = kept?.filter((n) => !n.deletedAt).sort(newestFirst);
  const asks = !all;
  const shared = !mine && !space.circle;
  const [few, show] = useState<Item<Note>[]>();
  useEffect(() => {
    if (!asks) return;
    let live = true;
    const filter = { 'payload.pinned': true, deletedAt: null, ...(shared ? { shared } : {}) };
    void repo.page<Item<Note>>(path, filter, undefined, 3).then(
      (rows) => live && show([...rows].sort(newestFirst)),
      () => live && show([]),
    );
    return () => {
      live = false;
    };
  }, [repo, path, asks, shared]);
  const open = (n: Item<Note>) => n.payload.pinned && !sealed(n.payload);
  return { pinned: (all ?? few)?.find(open), known: !!(all ?? few), all };
}
interface Props {
  config?: Record<string, unknown>;
  size?: WidgetSize;
}
export function Widget({ config, size = '2x1' }: Props) {
  const model = useNotes();
  const { pinned, known, all } = usePinned(model);
  if (model.scope === 'summary_only') return <Totals plugin="notes" />;
  const custom = typeof config?.label === 'string' ? config.label : '';
  const [letter] = waiting(model.items);
  const { capsule } = letter?.payload ?? {};
  const open = (id: string) => model.jump({ id, pluginId: 'notes' });
  // Titles of one's own notes are on this device, also before all of their text is.
  const recent = (
    all
      ? all.map((n) => ({ id: n.id, title: n.payload.title, updatedAt: n.updatedAt }))
      : model.mine
        ? model.index.filter((i) => i.pluginId === 'notes')
        : []
  )
    .filter((n) => n.id !== pinned?.id)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);
  return (
    <div className="widget stack notebook-widget">
      <Crest
        kicker="Notes"
        title={custom || 'Pinned Scratchpad'}
        door="Open notes"
        go={() => (pinned ? open(pinned.id) : model.navigate('/p/notes'))}
      />
      {pinned ? (
        <Scratchpad key={pinned.id} item={pinned} model={model} />
      ) : known ? (
        <Compose model={model} pin />
      ) : (
        <p className="quiet" role="status">
          Your notes are on their way to this device.
        </p>
      )}
      {size.endsWith('x2') && recent.length > 0 && (
        <ul className="entries" aria-label="Recent notes">
          {recent.map((n) => (
            <li key={n.id} className="entry">
              <button type="button" className="entry-name" onClick={() => open(n.id)}>
                <strong>{n.title || 'Untitled'}</strong>
              </button>
            </li>
          ))}
        </ul>
      )}
      {size.endsWith('x2') && letter && capsule && (
        <p className="quiet">
          {letter.payload.title}:{' '}
          {capsule.unlockDate <= model.today
            ? opensIn(capsule.unlockDate, model.today)
            : sealedWords(capsule.unlockDate, !!model.space.circle)}
        </p>
      )}
    </div>
  );
}

export function Commands({ query, close }: { query: string; close: () => void }) {
  const model = useNotes();
  return query.trim() && model.canAdd ? (
    <Command.Item
      value={`capture-note ${query}`}
      onSelect={() => {
        const { title, body } = written(query);
        if (model.add(title, body)) close();
      }}
    >
      Create note · {query}
    </Command.Item>
  ) : null;
}
