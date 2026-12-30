import { useSpace } from '@core/connections/Spaces';
import type { Item } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { Prose } from '@core/ui/Prose';
import { Sharing } from '@core/ui/Sharing';
import { Tabs } from '@core/ui/Surface';
import { useRef, useState } from 'react';
import { SealForm } from './Capsule';
import { blocks, continued, type Note } from './engine';

export default function Editor({
  item,
  path,
  editable,
  remove,
}: {
  item: Item<Note>;
  path: string;
  editable: boolean;
  remove: (item: Item<Note>) => void;
}) {
  const { index, space, records } = useSpace();
  const { row, status, edit, patch, flush, current, settled } = useDraft<Note>(item, path, {
    place: 'Notes',
    derive: (n) => ({ ...n, links: references(n.body, index, n.links) }),
  });
  const [view, show] = useState<'Write' | 'Read'>('Write');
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
  const targets = index.filter((i) => i.id !== row.id && (!shared || space.circle));
  if (!editable)
    return (
      <section className="panel">
        <h2>{n.title}</h2>
        <Prose body={n.body} />
        <Related id={row.id} />
      </section>
    );
  return (
    <section
      className="panel"
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void flush();
      }}
    >
      <div className="line">
        <span className="eyebrow grow">{space.title}</span>
        <button
          type="button"
          className="action"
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
      <input
        className="input font-editorial"
        aria-label="Note title"
        maxLength={140}
        value={n.title}
        onChange={(e) => patch({ title: e.target.value })}
      />
      <Tabs values={['Write', 'Read'] as const} value={view} set={show} />
      {view === 'Write' ? (
        <>
          <div className="line">
            {Object.entries(blocks).map(([label, v]) => (
              <button className="action" type="button" key={label} onClick={() => insert(at, v)}>
                {label}
              </button>
            ))}
          </div>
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
              References{' '}
              {targets
                .filter((i) => i.title.toLowerCase().includes(query.toLowerCase()))
                .slice(0, 8)
                .map((i) => (
                  <button
                    className="action"
                    type="button"
                    key={i.id}
                    onClick={() => insert(at - query.length - 2, `[[${i.title}]]`)}
                  >
                    {i.title}
                  </button>
                ))}
            </div>
          )}
        </>
      ) : (
        <Prose
          body={n.body}
          toggle={(i) =>
            patch({
              body: n.body
                .split('\n')
                .map((s, j) =>
                  i === j ? s.replace(/\[[ x]\]/, s.startsWith('- [x]') ? '[ ]' : '[x]') : s,
                )
                .join('\n'),
            })
          }
        />
      )}
      <p className="quiet" role="status">
        {status}
      </p>
      {status.includes('retry') && (
        <button type="button" className="action" onClick={() => void flush()}>
          Retry save
        </button>
      )}
      <Related id={row.id} />
      <div className="split">
        <label className="field">
          Notebook
          <input value={n.folder} onChange={(e) => patch({ folder: e.target.value })} />
        </label>
        <label className="field">
          Tags
          <input
            placeholder="home, travel"
            value={n.tags.join(',')}
            onChange={(e) => patch({ tags: e.target.value.split(',') })}
          />
        </label>
      </div>
      <Sharing item={row} edit={edit} />
      <SealForm
        prepare={async () => {
          await flush();
          return settled() && current().id === item.id ? current() : null;
        }}
      />
      <button
        className="action"
        type="button"
        onClick={async () => {
          await flush();
          if (settled() && current().id === item.id) remove(current());
        }}
      >
        Move to Trash
      </button>
    </section>
  );
}
