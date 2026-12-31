import { useSpace } from '@core/connections/Spaces';
import type { Item } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { localIndex } from '@core/index/localIndex';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { featureEnabled } from '@core/plugins/live';
import { useShellStore } from '@core/state/shellStore';
import { Prose } from '@core/ui/Prose';
import { Sharing } from '@core/ui/Sharing';
import { TagInput } from '@core/ui/TagInput';
import { useRef, useState } from 'react';
import { Tabs } from '../../design-system/Surface';
import { SealForm } from './Capsule';
import { blocks, continued, type Note } from './engine';

export default function Editor({
  item,
  path,
  editable,
  remove,
  onCreateLinked,
}: {
  item: Item<Note>;
  path: string;
  editable: boolean;
  remove: (item: Item<Note>) => void;
  onCreateLinked?: (title: string) => void;
}) {
  const { index, space, records, configs, context } = useSpace();
  const setInspectorItem = useShellStore((s) => s.setInspectorItem);
  const ctx = context('notes');
  const allowSplit = featureEnabled(ctx.settings, 'liveSplit', true);
  const allowCapsules = featureEnabled(ctx.settings, 'capsules', true);

  const { row, status, edit, patch, flush, current, settled } = useDraft<Note>(item, path, {
    place: 'Notes',
    derive: (n) => ({ ...n, links: references(n.body, index, n.links, space.root) }),
  });
  const [view, show] = useState<'Write' | 'Split' | 'Read'>('Write');
  const [at, caret] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const n = row.payload;
  const before = n.body.slice(0, at);
  const query = before.match(/\[\[([^\]\n]*)$/)?.[1];
  const slash = /(^|\n)\/$/.test(before);
  const original = (records.notes as Item<Note>[] | undefined)?.find((x) => x.id === n.conflictOf);

  function insert(start: number, str: string) {
    patch({ body: n.body.slice(0, start) + str + n.body.slice(at) });
    caret(start + str.length);
    requestAnimationFrame(() => {
      input.current?.focus();
      input.current?.setSelectionRange(start + str.length, start + str.length);
    });
  }

  const shared = space.circle || row.shared;
  const enabledSet = new Set(configs.filter((c) => c.enabled).map((c) => c.pluginId));
  // Combine live space index + 0-read Local IndexedDB Secondary Index for fuzzy [[linking]]!
  const allTargets = new Map(
    index.filter((i) => i.id !== row.id && (!shared || space.circle)).map((i) => [i.id, i]),
  );
  if (!shared || space.circle) {
    for (const cached of localIndex.listSpace(space.root, enabledSet)) {
      if (cached.id === row.id || allTargets.has(cached.id)) continue;
      allTargets.set(cached.id, {
        id: cached.id,
        pluginId: cached.pluginId,
        entityType: cached.entityType,
        title: cached.title,
        subtitle: cached.subtitle,
        tags: cached.tags,
        areaId: cached.areaId,
        links: cached.links,
        routePath: cached.routePath,
        updatedAt: cached.updatedAt,
      });
    }
  }
  const targets = [...allTargets.values()];
  const queryMatches =
    query !== undefined
      ? targets.filter((i) => i.title.toLowerCase().includes(query.toLowerCase())).slice(0, 8)
      : [];

  const openWikiLink = (label: string) => {
    const found = targets.find((t) => t.title.toLowerCase() === label.toLowerCase());
    if (found) setInspectorItem(found);
    else if (onCreateLinked) onCreateLinked(label);
  };

  const toggleChecklistLine = (i: number) =>
    patch({
      body: n.body
        .split('\n')
        .map((s, j) => (i === j ? s.replace(/\[[ x]\]/, s.startsWith('- [x]') ? '[ ]' : '[x]') : s))
        .join('\n'),
    });

  const wordsCount = n.body.trim() ? n.body.trim().split(/\s+/).length : 0;

  if (!editable)
    return (
      <section className="manuscript stack">
        <h2>{n.title}</h2>
        <Prose body={n.body} onWikiLink={openWikiLink} />
        <Related id={row.id} pluginId="notes" />
      </section>
    );

  const viewTabs = allowSplit
    ? (['Write', 'Split', 'Read'] as const)
    : (['Write', 'Read'] as const);

  return (
    <section
      className="manuscript stack"
      data-settled={status === 'Saved'}
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void flush();
      }}
    >
      <div className="line">
        <span className="eyebrow grow">
          {space.title} · {wordsCount} {wordsCount === 1 ? 'word' : 'words'}
        </span>
        <p className="quiet" role="status">
          {status}
        </p>
        <button
          type="button"
          className="action tonal"
          aria-pressed={n.pinned}
          onClick={() => patch({ pinned: !n.pinned })}
        >
          {n.pinned ? 'Pinned' : 'Pin note'}
        </button>
      </div>
      {n.conflictOf && (
        <div className="scope stack">
          Another version was saved while you were writing.
          {original && (
            <>
              <p>{original.payload.body}</p>
              <button
                className="action"
                type="button"
                onClick={() =>
                  patch({ body: `${original.payload.body}\n\n${n.body}`, conflictOf: '' })
                }
              >
                Merge into this copy
              </button>
            </>
          )}
          <button type="button" className="action" onClick={() => patch({ conflictOf: '' })}>
            Keep both
          </button>
        </div>
      )}
      {view === 'Read' ? (
        <h2>{n.title || 'Untitled'}</h2>
      ) : (
        <input
          className="note-title"
          aria-label="Note title"
          maxLength={140}
          value={n.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      )}
      <Tabs values={viewTabs} value={view} set={show} />
      {view !== 'Read' && (
        <>
          <div className="writing-tools line">
            {Object.entries(blocks).map(([label, v]) => (
              <button
                className="action ghost"
                type="button"
                key={label}
                onClick={() => insert(at, v)}
              >
                {label}
              </button>
            ))}
          </div>
          {slash && (
            <div className="line scope">
              Insert{' '}
              {Object.entries(blocks).map(([label, v]) => (
                <button
                  type="button"
                  className="action"
                  key={label}
                  onClick={() => insert(at - 1, v)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          {query !== undefined && (
            <div className="line scope">
              Link to{' '}
              {queryMatches.map((i) => (
                <button
                  className="action"
                  type="button"
                  key={`${i.pluginId}:${i.id}`}
                  onClick={() => insert(at - query.length - 2, `[[${i.title}]]`)}
                >
                  {i.title}
                </button>
              ))}
              {query.trim() &&
                !queryMatches.some((i) => i.title.toLowerCase() === query.trim().toLowerCase()) &&
                onCreateLinked && (
                  <button
                    type="button"
                    className="action primary"
                    onClick={() => {
                      const nextTitle = query.trim();
                      insert(at - query.length - 2, `[[${nextTitle}]]`);
                    }}
                  >
                    Link “{query.trim()}”
                  </button>
                )}
            </div>
          )}
          <div className={view === 'Split' ? 'proof' : 'stack'}>
            <textarea
              ref={input}
              className="paper"
              aria-label="Note body"
              maxLength={40000}
              placeholder="Write here. Type / for blocks or [[ to link."
              value={n.body}
              onSelect={(e) => caret(e.currentTarget.selectionStart)}
              onChange={(e) => {
                caret(e.currentTarget.selectionStart);
                patch({ body: e.target.value });
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  const v = continued(before.split('\n').at(-1) ?? '');
                  if (v) {
                    e.preventDefault();
                    insert(at, v);
                  }
                }
              }}
            />
            {view === 'Split' && (
              <div className="panel">
                <Prose body={n.body} toggle={toggleChecklistLine} onWikiLink={openWikiLink} />
              </div>
            )}
          </div>
        </>
      )}
      {view === 'Read' && (
        <Prose body={n.body} toggle={toggleChecklistLine} onWikiLink={openWikiLink} />
      )}

      {status.includes('retry') && (
        <button type="button" className="action" onClick={() => void flush()}>
          Retry save
        </button>
      )}
      <div className="filing stack">
        <Related id={row.id} pluginId="notes" />
        <div className="split">
          <label className="field">
            Notebook
            <input value={n.folder} onChange={(e) => patch({ folder: e.target.value })} />
          </label>
          <TagInput value={n.tags} onChange={(tags) => patch({ tags })} />
        </div>
        <Sharing item={row} edit={edit} />
        {allowCapsules && (
          <SealForm
            prepare={async () => {
              await flush();
              return settled() && current().id === item.id ? current() : null;
            }}
          />
        )}
        <button
          className="action danger"
          type="button"
          onClick={async () => {
            await flush();
            if (settled() && current().id === item.id) remove(current());
          }}
        >
          Move to Trash
        </button>
      </div>
    </section>
  );
}
