import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import { useEffect, useState } from 'react';
import { bookName } from './engine';
import { Plans } from './Plans';
import { byCanon, KeepVerse, useScripture, VersePage } from './Verses';

export default function Scripture() {
  const model = useScripture();
  const [tab, view] = useState<'Verses' | 'Reading plans'>('Verses');
  const [query, search] = useState('');
  const [book, only] = useState('');
  const [active, open] = useState('');
  const [adding, add] = useState(false);
  const focused = model.focus?.pluginId === 'scripture' ? model.focus.id : null;
  useEffect(() => {
    if (!focused) return;
    view('Verses');
    search('');
    only('');
    open(focused);
  }, [focused]);
  const text = query.trim().toLowerCase();
  const verses = model.verses.toSorted(byCanon);
  const visible = verses.filter(
    ({ payload: v }) =>
      (!book || v.book === book) &&
      (!text ||
        [v.title, v.text, v.body, v.translation, ...v.tags, ...v.codes]
          .join(' ')
          .toLowerCase()
          .includes(text)),
  );
  const item = visible.find((v) => v.id === active) ?? visible[0];
  return (
    <div className="page">
      <span className="eyebrow">{model.space.title}</span>
      <div className="line">
        <h1 className="grow">Scripture</h1>
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => add(true)}>
            Keep a verse
          </button>
        )}
      </div>
      <Tabs values={['Verses', 'Reading plans'] as const} value={tab} set={view} />
      {tab === 'Reading plans' ? (
        <Plans model={model} />
      ) : verses.length ? (
        <div className="notebooks">
          <div className="stack">
            <input
              className="input"
              type="search"
              aria-label="Search verses"
              placeholder="Words, tags or references"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <select
              className="input"
              aria-label="Filter by book"
              value={book}
              onChange={(e) => only(e.target.value)}
            >
              <option value="">Every book</option>
              {[...new Set(verses.map((v) => v.payload.book))].map((b) => (
                <option key={b} value={b}>
                  {bookName(b)}
                </option>
              ))}
            </select>
            <div className="stack library">
              {visible.map((v) => (
                <button
                  type="button"
                  className="action"
                  key={v.id}
                  aria-pressed={v.id === item?.id}
                  onClick={() => open(v.id)}
                >
                  {v.payload.title}
                  {v.payload.translation && ` · ${v.payload.translation}`}
                </button>
              ))}
            </div>
          </div>
          {item ? (
            <VersePage key={item.id} item={item} model={model} />
          ) : (
            <Empty>Nothing kept matches that yet.</Empty>
          )}
        </div>
      ) : (
        <Empty>
          Keep the first verse that stayed with you. You bring the words, from your own Bible.
        </Empty>
      )}
      {adding && (
        <Sheet title="Keep a verse" close={() => add(false)}>
          <KeepVerse
            model={model}
            done={(id) => {
              add(false);
              view('Verses');
              search('');
              only('');
              open(id);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
