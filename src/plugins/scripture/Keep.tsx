import { linksOf } from '@core/capture/handoff';
import { entryId } from '@core/data/documents';
import type { HandoffDraft } from '@core/plugins/types';
import { Command } from 'cmdk';
import { type FormEvent, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import {
  canonOf,
  label,
  type Passage,
  parsePassage,
  passagesIn,
  translations,
  unusual,
} from './engine';
import { type Desk, useDesk } from './store';

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const canons = ['73 books', '66 books'] as const;
/** Which list of books the pickers and the shelf show. It follows the person to every device. */
export function CanonChoice({ model }: { model: Pick<Desk, 'ways' | 'choose'> }) {
  return (
    <Tabs
      values={canons}
      value={model.ways.canon === 73 ? '73 books' : '66 books'}
      set={(v) => model.choose({ canon: v === '73 books' ? 73 : 66 })}
    />
  );
}
export function BookOptions({ canon }: { canon: 73 | 66 }) {
  const books = canonOf(canon);
  return [...new Set(books.map((b) => b.section))].map((s) => (
    <optgroup key={s} label={s}>
      {books
        .filter((b) => b.section === s)
        .map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
    </optgroup>
  ));
}
function Picker({ model, value, set }: { model: Desk; value: Passage; set: (p: Passage) => void }) {
  const { canon } = model.ways;
  const books = canonOf(canon);
  const book = books.find((b) => b.id === value.book) ?? books[0];
  if (!book) return null;
  const verses = book.chapters[value.chapter - 1] ?? 0;
  const move = (patch: Partial<Passage>) => {
    const next = { ...value, ...patch };
    set({
      ...next,
      toChapter: next.chapter,
      toVerse: 'toVerse' in patch ? Math.max(next.verse, next.toVerse) : next.verse,
    });
  };
  return (
    <div className="stack">
      <CanonChoice model={model} />
      <div className="passage-picker">
        <label className="field">
          Book
          <select
            value={book.id}
            onChange={(e) => move({ book: e.target.value, chapter: 1, verse: 1 })}
          >
            <BookOptions canon={canon} />
          </select>
        </label>
        <label className="field">
          Chapter
          <select
            value={value.chapter}
            onChange={(e) => move({ chapter: Number(e.target.value), verse: 1 })}
          >
            {range(Math.max(book.chapters.length, value.chapter)).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label className="field">
          Verse
          <select value={value.verse} onChange={(e) => move({ verse: Number(e.target.value) })}>
            <option value={0}>Whole chapter</option>
            {range(Math.max(verses, value.verse)).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        {value.verse > 0 && (
          <label className="field">
            Through
            <select
              value={value.toVerse}
              onChange={(e) => move({ toVerse: Number(e.target.value) })}
            >
              {range(Math.max(verses, value.toVerse))
                .slice(value.verse - 1)
                .map((n) => (
                  <option key={n}>{n}</option>
                ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}
/** Whose words these are, as a small label beside the reference. */
export function Edition({ name }: { name: string }) {
  return name ? <span className="edition">{name}</span> : null;
}
export function Translation({ value, set }: { value: string; set: (v: string) => void }) {
  return (
    <div className="translation-choice">
      <label className="field">
        Translation
        <input
          list="trifena-translations"
          maxLength={24}
          placeholder="RSV-2CE"
          value={value}
          onChange={(e) => set(e.target.value)}
        />
        <datalist id="trifena-translations">
          {translations.map((t) => (
            <option key={t} value={t} />
          ))}
        </datalist>
      </label>
      <fieldset className="chips" aria-label="Often used">
        {translations.slice(0, 5).map((t) => (
          <Action key={t} aria-pressed={value === t} onClick={() => set(value === t ? '' : t)}>
            {t}
          </Action>
        ))}
      </fieldset>
    </div>
  );
}
const first: Passage = { book: 'JHN', chapter: 1, verse: 1, toChapter: 1, toVerse: 1 };
export function KeepVerse({
  model,
  start,
  draft,
  done,
}: {
  model: Desk;
  /** The passage the form begins with, from the page of a passage. */
  start?: Passage;
  /** Words another room handed over. */
  draft?: HandoffDraft;
  done: (id: string) => void;
}) {
  const named = start ?? parsePassage(draft?.title ?? '', true) ?? passagesIn(draft?.body ?? '')[0];
  const [typed, type] = useState(named ? label(named) : '');
  const [passage, set] = useState<Passage>(named ?? first);
  const [text, write] = useState('');
  const [thought, think] = useState(draft?.body ?? '');
  const [translation, tag] = useState(model.ways.translation);
  const [learn, choose] = useState(false);
  const read = parsePassage(typed);
  const current = read ?? passage;
  const hint = unusual(current, model.ways.canon);
  const practice = model.on('memory') && model.mine;
  function submit(e: FormEvent) {
    e.preventDefault();
    if (typed.trim() && !read) return;
    const own = translation.trim();
    if (own) model.choose({ translation: own });
    const words = thought.trim();
    const item = model.keep(current, {
      text: text.trim(),
      translation: own,
      tags: draft?.tags ?? [],
      links: linksOf(draft),
      ...(words
        ? { reflections: [{ id: entryId(), day: model.today, text: words, by: model.uid }] }
        : {}),
      ...(practice && learn && text.trim()
        ? { learn: true, memoryBy: { [model.uid]: { level: 0, next: model.today, reviews: 0 } } }
        : {}),
    });
    if (item) done(item.id);
  }
  return (
    <form className="stack" onSubmit={submit}>
      <label className="field">
        Type a reference
        <input
          placeholder="1 Cor 13:4-7"
          autoComplete="off"
          value={typed}
          onChange={(e) => {
            type(e.target.value);
            const next = parsePassage(e.target.value);
            if (next) set(next);
          }}
        />
      </label>
      <div className="keep-name" aria-live="polite">
        {typed.trim() && !read ? (
          <p className="quiet">Try a form like “John 3:16” or “Ps 23”.</p>
        ) : (
          <p className="reference">{label(current)}</p>
        )}
        {hint && <p className="quiet">{hint} Numbering can differ between translations.</p>}
      </div>
      {!typed.trim() && <Picker model={model} value={passage} set={set} />}
      <label className="field">
        The words, if you want them here
        <textarea
          maxLength={6000}
          placeholder="Type them from your own Bible"
          className="passage"
          value={text}
          dir="auto"
          onChange={(e) => write(e.target.value)}
        />
      </label>
      {draft?.body !== undefined && (
        <label className="field">
          Your reflection
          <textarea
            maxLength={20_000}
            value={thought}
            dir="auto"
            onChange={(e) => think(e.target.value)}
          />
        </label>
      )}
      <Translation value={translation} set={tag} />
      {practice && text.trim() && (
        <label className="check-line">
          <input type="checkbox" checked={learn} onChange={(e) => choose(e.target.checked)} />
          Learn this by heart
        </label>
      )}
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!!typed.trim() && !read}>
          Keep {label(current)}
        </Action>
      </div>
    </form>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <KeepVerse model={useDesk()} draft={draft} done={onComplete} />;
}
export function Commands({ query, close }: { query: string; close: () => void }) {
  const model = useDesk();
  const passage = parsePassage(query, true);
  if (!passage || !model.canAdd) return null;
  return (
    <Command.Item
      value={`keep-verse ${query}`}
      onSelect={() => {
        const item = model.keep(passage, { translation: model.ways.translation });
        if (!item) return;
        close();
        model.tell({
          ok: true,
          uri: '',
          label: `${label(passage)} is kept`,
          undo: () => model.trash(item),
        });
      }}
    >
      Keep {label(passage)}
    </Command.Item>
  );
}
