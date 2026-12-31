import { revise } from '@core/data/documents';
import type { Item } from '@core/data/items';
import { Movable, Sort } from '@core/ui/Sort';
import { Action } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import { bookName, byCanon, label, type Passage, type Verse } from './engine';
import type { Model } from './store';
import { allTopics, inTopic, placesAfter, searchable } from './topics';
import { VersePage } from './Verse';

export interface Sieve {
  query: string;
  book: string;
  topic: string;
}
export const everything: Sieve = { query: '', book: '', topic: '' };
export function sieved(verses: readonly Item<Verse>[], { query, book, topic }: Sieve) {
  const text = query.trim().toLocaleLowerCase();
  const known = topic ? inTopic(verses, topic) : verses.toSorted(byCanon);
  return known.filter(
    ({ payload: v }) => (!book || v.book === book) && (!text || searchable(v).includes(text)),
  );
}

function Line({
  verse,
  pressed,
  open,
}: {
  verse: Item<Verse>;
  pressed: boolean;
  open: () => void;
}) {
  const { payload: v } = verse;
  return (
    <button type="button" className="note-index" aria-pressed={pressed} onClick={open}>
      <strong>{label(v)}</strong>
      <span dir="auto">
        {[v.translation, v.text.slice(0, 60)].filter(Boolean).join(' · ') || 'Reference only'}
      </span>
    </button>
  );
}

export function Verses({
  model,
  sieve,
  sift,
  active,
  missing,
  open,
  browsing,
  read,
  add,
}: {
  model: Model;
  sieve: Sieve;
  sift: (next: Sieve) => void;
  active: Item<Verse> | undefined;
  /** An address led to a verse that is not here any more. */
  missing: boolean;
  open: (id: string) => void;
  browsing: boolean;
  read: (p: Passage) => void;
  add: () => void;
}) {
  const { verses } = model;
  const { query, book, topic } = sieve;
  if (!verses.length && !active)
    return (
      <div className="page-stock">
        <Empty motif="quill">
          <h2>{model.ready ? 'An open study margin.' : 'Your verses are on their way.'}</h2>
          <p>
            Keep the first verse that stayed with you. You bring the words, from your own Bible.
          </p>
          {model.canAdd && (
            <Action tone="tonal" onClick={add}>
              Keep your first verse
            </Action>
          )}
        </Empty>
      </div>
    );
  const visible = sieved(verses, sieve);
  const topics = allTopics(verses);
  const item = active ?? (missing ? undefined : visible[0]);
  const whole = !!topic && !query.trim() && !book;
  const sortable = whole && visible.length > 1 && visible.every((v) => model.canEdit(v as never));
  const drop = (from: number, to: number) => {
    for (const [id, place] of placesAfter(visible, topic, from, to)) {
      const verse = visible.find((v) => v.id === id);
      if (!verse) continue;
      const places = { ...verse.payload.places, [topic]: place };
      model.save(revise(verse, { payload: { ...verse.payload, places } }), true);
    }
  };
  let shelf = '';
  const line = (v: Item<Verse>) => (
    <Line verse={v} pressed={v.id === item?.id} open={() => open(v.id)} />
  );
  return (
    <div className="notebooks" data-browse={browsing || !item}>
      <div className="stack">
        <input
          className="input"
          type="search"
          aria-label="Search verses"
          placeholder="Words, topics or references"
          value={query}
          onChange={(e) => sift({ ...sieve, query: e.target.value })}
        />
        <select
          className="input"
          aria-label="Filter by book"
          value={book}
          onChange={(e) => sift({ ...sieve, book: e.target.value })}
        >
          <option value="">Every book</option>
          {[...new Set(verses.toSorted(byCanon).map((v) => v.payload.book))].map((b) => (
            <option key={b} value={b}>
              {bookName(b)}
            </option>
          ))}
        </select>
        {topics.length > 0 && (
          <select
            className="input"
            aria-label="Filter by topic"
            value={topic}
            onChange={(e) => sift({ ...sieve, topic: e.target.value })}
          >
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        )}
        {topic && (
          <div className="line">
            <h2 className="lead grow">{topic}</h2>
            <span className="quiet">
              {visible.length} {visible.length === 1 ? 'verse' : 'verses'}
            </span>
          </div>
        )}
        <div className="stack library">
          {sortable ? (
            <Sort ids={visible.map((v) => v.id)} drop={drop}>
              {visible.map((v) => (
                <Movable key={v.id} id={v.id} label={label(v.payload)} className="topic-line">
                  {line(v)}
                </Movable>
              ))}
            </Sort>
          ) : (
            visible.map((v) => {
              const first = !topic && v.payload.book !== shelf;
              shelf = v.payload.book;
              return (
                <div key={v.id}>
                  {first && <h2 className="eyebrow book-name">{bookName(shelf)}</h2>}
                  {line(v)}
                </div>
              );
            })
          )}
        </div>
      </div>
      {item ? (
        <VersePage key={item.id} item={item} model={model} read={read} />
      ) : missing ? (
        <Empty motif="quill">
          <h2>This verse is not here any more.</h2>
          <p>It may be in Trash, or somebody stopped sharing it.</p>
        </Empty>
      ) : (
        <Empty motif="quill">
          <h2>No verses match that filter.</h2>
          <p>Nothing kept matches that yet.</p>
          <Action tone="tonal" onClick={() => sift(everything)}>
            Clear filters
          </Action>
        </Empty>
      )}
    </div>
  );
}
