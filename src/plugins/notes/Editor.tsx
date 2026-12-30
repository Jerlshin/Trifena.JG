import { useSpace } from '@core/connections/Spaces';
import { draftKey, flushDraft, keepDraft, recover } from '@core/data/drafts';
import type { Item } from '@core/data/items';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { useShellStore } from '@core/state/shellStore';
import { Sharing } from '@core/ui/Sharing';
import { Tabs } from '@core/ui/Surface';
import { useEffect, useRef, useState } from 'react';
import { blocks, continued, type Note } from './engine';

function Preview({ body, toggle }: { body: string; toggle?: (i: number) => void }) {
  return (
    <div className="prose stack">
      {body.split('\n').map((line, i) => {
        const key = `${i}-${line}`;
        if (/^#{1,3} /.test(line)) return <h2 key={key}>{line.replace(/^#+ /, '')}</h2>;
        if (line === '---') return <hr key={key} />;
        if (line.startsWith('> '))
          return (
            <blockquote key={key} className="scope">
              {line.slice(2)}
            </blockquote>
          );
        if (/^- \[[ x]\] /.test(line))
          return (
            <label className="line" key={key}>
              <input
                type="checkbox"
                disabled={!toggle}
                checked={line.startsWith('- [x]')}
                onChange={() => toggle?.(i)}
              />
              {line.slice(6) || 'Checklist item'}
            </label>
          );
        return (
          <p key={key}>
            {line
              .replace(/^- /, '• ')
              .split(/(\*\*[^*]+\*\*)/g)
              .map((part, j) =>
                part.startsWith('**') ? (
                  <strong key={`${j}-${part}`}>{part.slice(2, -2)}</strong>
                ) : (
                  part
                ),
              )}
          </p>
        );
      })}
    </div>
  );
}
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
  const { repo, profile, index, space, records } = useSpace();
  const uid = profile.uid;
  const key = draftKey(uid, path, item.id);
  const [row, render] = useState(() => recover<Note>(key) ?? item);
  const ref = useRef(row);
  const [status, set] = useState('Saved');
  const [view, show] = useState<'Write' | 'Read'>('Write');
  const [at, caret] = useState(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number>(0);
  const n = row.payload;
  const before = n.body.slice(0, at);
  const query = before.match(/\[\[([^\]\n]*)$/)?.[1];
  const slash = /(^|\n)\/$/.test(before);
  const original = (records.notes as Item<Note>[] | undefined)?.find((x) => x.id === n.conflictOf);
  const save = useRef(async () => {});
  save.current = async () => {
    clearTimeout(timer.current);
    if (!recover(key)) return;
    if (!navigator.onLine) {
      set('Draft saved on this tab');
      return;
    }
    try {
      set('Saving…');
      const saved = await flushDraft<Note>(repo, key, uid);
      if (!saved) return;
      const next = recover<Note>(key) ?? saved;
      ref.current = next;
      render(next);
      set(saved.id !== item.id ? 'Both versions preserved' : 'Saved');
      if (saved.id !== item.id)
        useShellStore
          .getState()
          .pushToast({ message: 'Another edit arrived. Both copies are in Notes.' });
    } catch {
      set('Draft retained · check access and retry');
    }
  };
  useEffect(() => {
    const flush = () => void save.current();
    const hide = () => {
      if (document.hidden) flush();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', hide);
    if (recover(key)) flush();
    return () => {
      window.removeEventListener('online', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', hide);
      flush();
    };
  }, [key]);
  useEffect(() => {
    if (item.revision > ref.current.revision && item.id === ref.current.id && !recover(key)) {
      ref.current = item;
      render(item);
    }
  }, [item, key]);
  function edit(v: Item<Note>) {
    const next = {
      ...v,
      revision: ref.current.revision,
      payload: { ...v.payload, links: references(v.payload.body, index, v.payload.links) },
    };
    ref.current = next;
    render(next);
    keepDraft(key, next);
    set('Editing…');
    clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void save.current(), 1500);
  }
  function patch(v: Partial<Note>) {
    edit({ ...ref.current, payload: { ...ref.current.payload, ...v } });
  }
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
        <Preview body={n.body} />
        <Related id={row.id} />
      </section>
    );
  return (
    <section
      className="panel"
      onBlurCapture={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) void save.current();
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
        <Preview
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
        <button type="button" className="action" onClick={() => void save.current()}>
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
      <button
        className="action"
        type="button"
        onClick={async () => {
          await save.current();
          if (!recover(key) && ref.current.id === item.id) remove(ref.current);
        }}
      >
        Move to Trash
      </button>
    </section>
  );
}
