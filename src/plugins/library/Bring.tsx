import { entryId } from '@core/data/documents';
import { useShellStore } from '@core/state/shellStore';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { starText } from './Ending';
import { lengthWords, plainText, type Row, shelfNames } from './engine';
import { type Brought, keyOf, parseWorks, twinOf } from './file';
import { addWork, type Library } from './store';

const most = 200;
interface Found extends Brought {
  id: string;
  known?: Row;
  again: boolean;
}
const about = ({ work, times, known, again }: Found) => {
  const last = times.at(-1);
  return [
    known ? 'Here already' : again ? 'Twice in this file' : '',
    work.creator,
    shelfNames[work.status],
    last && (last.end ? last.end.slice(0, 4) : 'day not known'),
    times.length > 1 && `${times.length} times`,
    last?.rating && starText(last.rating),
    lengthWords(work),
  ]
    .filter(Boolean)
    .join(' · ');
};

/** Works from a file of another library. It is read here on the device, and nothing is looked up. */
export function Bring({ model, done }: { model: Library; done: () => void }) {
  const [found, setFound] = useState<Found[]>();
  const [chosen, choose] = useState<ReadonlySet<string>>(new Set());
  const [query, setQuery] = useState('');
  const [trouble, tell] = useState('');
  const rows = model.items;
  async function read(file: File) {
    tell('');
    try {
      const works = parseWorks(await file.text(), model.today);
      if (!works)
        return tell(
          'This file has no column named Title. A Goodreads or StoryGraph export has one.',
        );
      if (!works.length) return tell('There are no works in this file.');
      const seen = new Set<string>();
      const list = works.map((w) => {
        const key = keyOf(w.work);
        const again = seen.has(key);
        seen.add(key);
        return { ...w, id: entryId(), known: twinOf(w.work, rows), again };
      });
      setFound(list);
      choose(new Set(fresh(list).map((f) => f.id)));
    } catch {
      tell('This file could not be read. An export of a library ends in .csv.');
    }
  }
  const fresh = (list: Found[]) => list.filter((f) => !f.known && !f.again).slice(0, most);
  function keep() {
    const undo: (() => void)[] = [];
    let place = Math.max(0, ...rows.map((r) => r.payload.rank ?? 0));
    for (const { id, work, times } of found ?? []) {
      if (!chosen.has(id)) continue;
      // The list of what comes next keeps the order of the file.
      if (work.status === 'Want') place += 1024;
      const next = work.status === 'Want' ? { ...work, rank: place } : work;
      const { result } = addWork(model.ctx, next, times.at(-1), {
        write: model.write,
        quiet: true,
        earlier: times.slice(0, -1),
      });
      if (result.ok && result.undo) undo.push(result.undo);
    }
    useShellStore.getState().pushToast({
      message: undo.length === 1 ? '1 work added' : `${undo.length} works added`,
      ...(undo.length
        ? {
            undoLabel: 'Undo',
            onUndo: () => {
              for (const back of undo) back();
            },
          }
        : {}),
    });
    done();
  }
  if (!found)
    return (
      <>
        <p>
          Choose the .csv file that Goodreads or StoryGraph gives you under export. It stays on this
          device. You see everything before it is kept, and each book stays in the year you read it.
        </p>
        <label className="field">
          Library file
          <input
            type="file"
            accept=".csv,text/csv"
            onChange={(e) => {
              const [file] = e.target.files ?? [];
              if (file) void read(file);
            }}
          />
        </label>
        {trouble && <p role="alert">{trouble}</p>}
      </>
    );
  const wanted = plainText(query);
  const shown = found.filter((f) =>
    plainText(`${f.work.title} ${f.work.creator}`).includes(wanted),
  );
  const news = found.filter((f) => !f.known && !f.again).length;
  const full = chosen.size >= most;
  const set = (id: string, on: boolean) => {
    const next = new Set(chosen);
    if (on) next.add(id);
    else next.delete(id);
    choose(next);
  };
  return (
    <>
      <p>
        {found.length === 1 ? '1 work' : `${found.length} works`} in this file
        {news < found.length ? `, ${found.length - news} here already or twice in it` : ''}.
        {news > most && ` ${most} come in at a time. Choose the file again for the rest.`}
      </p>
      <label className="field">
        Find
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <div className="line">
        <Action onClick={() => choose(new Set(fresh(found).map((f) => f.id)))}>
          Choose all new
        </Action>
        <Action onClick={() => choose(new Set())}>Choose none</Action>
      </div>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long list scrolls inside its own box */}
      <section className="bring-list" aria-label="Works in this file" tabIndex={0}>
        {shown.map((f) => (
          <label className="check-line" key={f.id}>
            <input
              type="checkbox"
              checked={chosen.has(f.id)}
              disabled={full && !chosen.has(f.id)}
              onChange={(e) => set(f.id, e.target.checked)}
            />
            <span className="entry-name">
              <strong>{f.work.title}</strong>
              <small>{about(f)}</small>
            </span>
          </label>
        ))}
        {!shown.length && <p className="quiet">Nothing by that name in this file.</p>}
      </section>
      <div className="sheet-actions">
        <Action tone="primary" disabled={!chosen.size} onClick={keep}>
          {chosen.size ? `Bring in ${chosen.size}` : 'Bring in'}
        </Action>
      </div>
    </>
  );
}
