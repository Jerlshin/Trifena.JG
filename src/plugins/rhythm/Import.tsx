import { change, put, revise } from '@core/data/documents';
import { binned, timed } from '@core/data/save';
import { useShellStore } from '@core/state/shellStore';
import { type ChangeEvent, useState } from 'react';
import { Action, Problem } from '../../design-system/Primitives';
import type { Incoming, Unread } from './calendar';
import type { Model, Row } from './useTime';

/** Writes of one run. A longer file goes on when asked, so a day's allowance is never used up. */
const run = 200;
interface Preview {
  name: string;
  incoming: Incoming[];
  unread: Unread[];
}
const few = 50;

function Titles({ label, list }: { label: string; list: { title: string; note?: string }[] }) {
  if (!list.length) return null;
  return (
    <details className="disclosure">
      <summary>
        {list.length.toLocaleString()} {label}
      </summary>
      <ul className="stack tight">
        {list.slice(0, few).map(({ title, note }, i) => (
          <li key={i}>
            {title || 'Without a title'}
            {note && <small className="under">{note}</small>}
          </li>
        ))}
        {list.length > few && <li>and {(list.length - few).toLocaleString()} more</li>}
      </ul>
    </details>
  );
}

/** Reads a calendar file, says what it would change, and writes only after that. */
export function Import({ model, close }: { model: Model; close: () => void }) {
  const [preview, show] = useState<Preview>();
  const [problem, fail] = useState('');
  const [reading, read] = useState(false);
  const [singles, single] = useState<number[]>([]);
  const [done, advance] = useState(0);
  const { repo, path, space, zone, circle, mine, uid, today, registry } = model;
  const manifest = registry.getById('rhythm');

  async function choose(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    fail('');
    show(undefined);
    single([]);
    advance(0);
    read(true);
    try {
      // Compared with everything here, or the same event could come in twice.
      const rows = model.whole
        ? [...model.items, ...model.deleted]
        : await repo.all<Row>(path).catch(() => undefined);
      if (!rows) {
        fail('Your calendar is not all on this device yet. Connect once, then try again.');
        return;
      }
      const { readFile } = await import('./calendar');
      const found = readFile(await file.text(), rows, {
        home: zone,
        circle,
        root: space.root,
        refuse: (payload) => manifest?.payloadSchema?.safeParse(payload).error?.issues[0]?.message,
      });
      if (!found.incoming.length && !found.unread.length)
        fail('No events were found in this file. It should end in .ics.');
      else show({ name: file.name, ...found });
    } catch {
      fail('This file could not be read. It should be a calendar file ending in .ics.');
    } finally {
      read(false);
    }
  }

  const chosen = preview
    ? [
        ...preview.incoming.filter((x) => x.state !== 'same'),
        ...preview.unread.flatMap(({ single: one }, i) =>
          one && one.state !== 'same' && singles.includes(i) ? [one] : [],
        ),
      ]
    : [];
  const rest = chosen.length - done;
  const next = Math.min(run, rest);

  async function bring() {
    const { toRows } = await import('./calendar');
    const part = chosen.slice(done, done + run);
    const rows = toRows(part, uid, !mine).map((row) => timed(row, manifest, today));
    for (let i = 0; i < rows.length; i += 20)
      void put(
        repo,
        rows.slice(i, i + 20).map((row) => change(path, row)),
      );
    advance(done + part.length);
    const before = new Map(part.flatMap(({ row }) => (row ? [[row.id, row] as const] : [])));
    useShellStore.getState().pushToast({
      message: `${part.length} ${part.length === 1 ? 'event' : 'events'} imported`,
      tone: 'positive',
      undoLabel: 'Undo',
      onUndo: () => {
        for (const row of rows) {
          const latest = repo.find<Row>(`${path}/${row.id}`) ?? row;
          const old = before.get(row.id);
          const back = old
            ? revise(latest, {
                payload: old.payload,
                deletedAt: old.deletedAt,
                deletedBy: old.deletedBy,
                purgeAfter: old.purgeAfter,
              })
            : binned(latest, uid);
          void put(repo, [change(path, back)]);
        }
        advance(done);
      },
    });
  }
  const of = (state: Incoming['state']) => preview?.incoming.filter((x) => x.state === state) ?? [];
  return (
    <>
      <p className="quiet">
        Choose a file that another calendar exported. You see what it would change before anything
        is saved, and the same file later brings only what is new.
      </p>
      <label className="action tonal file start">
        {preview ? 'Choose another file' : 'Choose a file'}
        <input
          type="file"
          accept=".ics,text/calendar"
          className="sr-only"
          onChange={(e) => void choose(e)}
        />
      </label>
      {reading && <p role="status">Reading the file…</p>}
      {problem && <Problem>{problem}</Problem>}
      {preview && (
        <section className="record-block" aria-label="What the file holds">
          <h3 className="eyebrow">{preview.name}</h3>
          <p role="status">
            {[
              `${of('new').length.toLocaleString()} new`,
              `${of('changed').length.toLocaleString()} changed`,
              `${of('same').length.toLocaleString()} unchanged`,
              ...(preview.unread.length
                ? [`${preview.unread.length} not readable as they are`]
                : []),
            ].join(', ')}
          </p>
          <Titles label="new" list={of('new')} />
          <Titles label="changed" list={of('changed')} />
          {preview.unread.length > 0 && (
            <>
              <h3 className="eyebrow">Not readable as they are</h3>
              <div className="entries">
                {preview.unread.map(({ title, why, single: one }, i) => (
                  <div key={i} className="entry">
                    <span className="entry-name">
                      <strong>{title || 'Without a title'}</strong>
                      <small>{why}</small>
                    </span>
                    {one && (
                      <label className="check-line">
                        <input
                          type="checkbox"
                          disabled={done > 0}
                          checked={singles.includes(i)}
                          onChange={(e) =>
                            single(
                              e.target.checked ? [...singles, i] : singles.filter((n) => n !== i),
                            )
                          }
                        />
                        Only {one.payload.date}
                      </label>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
          {done > 0 && (
            <p>
              {done.toLocaleString()} of {chosen.length.toLocaleString()} imported.
            </p>
          )}
        </section>
      )}
      <div className="sheet-actions">
        {next > 0 ? (
          <Action tone="primary" onClick={() => void bring()}>
            {done ? 'Continue with' : 'Import'} {next === rest ? '' : 'the first '}
            {next}
          </Action>
        ) : (
          preview && (
            <Action tone="primary" onClick={close}>
              {done ? 'Done' : 'Nothing to change. Close'}
            </Action>
          )
        )}
      </div>
    </>
  );
}
