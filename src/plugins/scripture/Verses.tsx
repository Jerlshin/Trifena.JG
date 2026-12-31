import { permits } from '@core/connections/model';
import { change } from '@core/data/documents';
import { type Item, makeItem, useItems } from '@core/data/items';
import { useDraft } from '@core/data/useDraft';
import { references } from '@core/links/graph';
import { Related } from '@core/links/Related';
import { useShellStore } from '@core/state/shellStore';
import { Prose } from '@core/ui/Prose';
import { Comments, Sharing } from '@core/ui/Sharing';
import { TagInput } from '@core/ui/TagInput';
import { getTodayLocalDate } from '@shared/dates/localDate';
import { Command } from 'cmdk';
import { X } from 'lucide-react';
import { type FormEvent, useEffect, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { Sheet, Tabs } from '../../design-system/Surface';
import {
  bookOrder,
  type Canon,
  canonOf,
  dailyCursor,
  type Entry,
  isVerse,
  label,
  overlaps,
  type Passage,
  parsePassage,
  translations,
  unusual,
  type Verse,
} from './engine';

const store = 'trifena.canon';
/** Which list the pickers show. A display choice, so it stays on this device. */
export function useCanon() {
  const [canon, set] = useState<Canon>(() => (localStorage.getItem(store) === '66' ? 66 : 73));
  return [
    canon,
    (next: Canon) => {
      localStorage.setItem(store, String(next));
      set(next);
    },
  ] as const;
}
export function useScripture() {
  const model = useItems<Entry>('scripture');
  const today = getTodayLocalDate(model.profile.timezone);
  function keep(passage: Passage, text = '', translation = '') {
    const verse: Verse = {
      ...passage,
      kind: 'verse',
      title: label(passage),
      translation,
      text,
      body: '',
      codes: [],
      tags: [],
      links: [],
      activity: { [today]: 1 },
    };
    const item = makeItem<Entry>(model.uid, verse, !model.mine);
    void model.save(item);
    return item;
  }
  return { ...model, today, keep, verses: model.items.filter(isVerse) };
}
export type Model = ReturnType<typeof useScripture>;
const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1);

function Picker({ value, set }: { value: Passage; set: (p: Passage) => void }) {
  const [canon, choose] = useCanon();
  const books = canonOf(canon);
  const book = books.find((b) => b.id === value.book) ?? books[0];
  if (!book) return null;
  const verses = book.chapters[value.chapter - 1] ?? 0;
  const sections = [...new Set(books.map((b) => b.section))];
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
      <Tabs
        values={['73 books', '66 books'] as const}
        value={canon === 73 ? '73 books' : '66 books'}
        set={(v) => choose(v === '73 books' ? 73 : 66)}
      />
      <div className="controls">
        <label className="field">
          Book
          <select
            value={book.id}
            onChange={(e) => move({ book: e.target.value, chapter: 1, verse: 1 })}
          >
            {sections.map((s) => (
              <optgroup key={s} label={s}>
                {books
                  .filter((b) => b.section === s)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
              </optgroup>
            ))}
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
function Translation({ value, set }: { value: string; set: (v: string) => void }) {
  return (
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
  );
}
const usual = () => localStorage.getItem('trifena.translation') ?? '';
export function KeepVerse({ model, done }: { model: Model; done: (id: string) => void }) {
  const [typed, type] = useState('');
  const [passage, set] = useState<Passage>({
    book: 'JHN',
    chapter: 1,
    verse: 1,
    toChapter: 1,
    toVerse: 1,
  });
  const [text, write] = useState('');
  const [translation, tag] = useState(usual);
  const [canon] = useCanon();
  const read = parsePassage(typed);
  const current = read ?? passage;
  const hint = unusual(current, canon);
  function submit(e: FormEvent) {
    e.preventDefault();
    if (typed.trim() && !read) return;
    if (translation.trim()) localStorage.setItem('trifena.translation', translation.trim());
    done(model.keep(current, text.trim(), translation.trim()).id);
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
      <p className="quiet" aria-live="polite">
        {typed.trim() && !read ? 'Try a form like “John 3:16” or “Ps 23”.' : label(current)}
        {hint && ` · ${hint} Numbering can differ between translations.`}
      </p>
      {!typed.trim() && <Picker value={passage} set={set} />}
      <label className="field">
        The words, if you want them here
        <textarea
          maxLength={6000}
          placeholder="Type them from your own Bible"
          value={text}
          onChange={(e) => write(e.target.value)}
        />
      </label>
      <Translation value={translation} set={tag} />
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!!typed.trim() && !read}>
          Keep {label(current)}
        </Action>
      </div>
    </form>
  );
}
function ShareCopy({ item, model }: { item: Item<Verse>; model: Model }) {
  const [reflection, include] = useState(false);
  const circles = model.members.filter(
    (m) => m.role !== 'viewer' && permits(m.scopes.scripture, 'contribute'),
  );
  if (!model.mine || !circles.length) return null;
  function send(circle: string, name: string) {
    const copy = makeItem<Entry>(
      model.uid,
      {
        ...item.payload,
        body: reflection ? item.payload.body : '',
        links: [],
        tags: [],
        activity: { [model.today]: 1 },
      },
      true,
    );
    const toast = useShellStore.getState().pushToast;
    model.repo.post([change(`circles/${circle}/modules/scripture/items`, copy)]);
    toast({ message: `Shared ${item.payload.title} with ${name}` });
  }
  return (
    <section className="record-block" aria-label="Share a copy">
      <h3 className="eyebrow">Share a copy</h3>
      <label className="check-line">
        <input type="checkbox" checked={reflection} onChange={(e) => include(e.target.checked)} />
        Include my reflection
      </label>
      <div className="filters">
        {circles.map((m) => (
          <Action key={m.id} onClick={() => void send(m.circle, m.name)}>
            Share a copy with {m.name}
          </Action>
        ))}
      </div>
    </section>
  );
}
export function VersePage({ item, model }: { item: Item<Verse>; model: Model }) {
  const { row, status, edit, patch, flush, current, settled } = useDraft<Verse>(item, model.path, {
    place: 'Scripture',
    derive: (v) => ({ ...v, links: references(v.body, model.index, v.links) }),
  });
  const [words, reword] = useState(!item.payload.text);
  const v = row.payload;
  const editable = model.canEdit(item);
  const near = model.verses.filter(
    (other) =>
      other.id !== item.id &&
      (overlaps(other.payload, v) ||
        v.codes.some((c) => {
          const p = parsePassage(c);
          return p && overlaps(p, other.payload);
        })),
  );
  return (
    <article className="manuscript stack">
      <header>
        <h2 className="reference">{v.title}</h2>
        {v.translation && <p className="quiet">{v.translation}</p>}
      </header>
      <div className="verse-spread">
        <div className="stack verse-body">
          {editable && words ? (
            <div className="stack">
              <label className="field">
                Passage
                <textarea
                  className="passage"
                  maxLength={6000}
                  placeholder="Type the words from your own Bible, or leave this empty"
                  value={v.text}
                  onChange={(e) => patch({ text: e.target.value })}
                />
              </label>
              <Translation value={v.translation} set={(translation) => patch({ translation })} />
            </div>
          ) : (
            <blockquote className="passage">{v.text || 'No words saved yet.'}</blockquote>
          )}
          {editable && (
            <Action className="start" onClick={() => reword(!words)}>
              {words ? 'Done with the words' : 'Edit the words'}
            </Action>
          )}
          {editable ? (
            <label className="field">
              Reflection
              <textarea
                className="paper"
                maxLength={20000}
                placeholder="What is this saying to you today?"
                value={v.body}
                onChange={(e) => patch({ body: e.target.value })}
                onBlur={() => void flush()}
              />
            </label>
          ) : (
            <Prose body={v.body} />
          )}
          {editable && (
            <p className="quiet" role="status">
              {status}
            </p>
          )}
        </div>
        <aside className="stack verse-marginalia" aria-label="Marginal references">
          <section className="record-block" aria-label="References">
            <h3 className="eyebrow">References</h3>
            {v.codes.length > 0 ? (
              <div className="chips">
                {v.codes.map((c) => (
                  <Action
                    key={c}
                    className="tag"
                    disabled={!editable}
                    aria-label={editable ? `Remove reference ${c}` : c}
                    onClick={() => patch({ codes: v.codes.filter((x) => x !== c) })}
                  >
                    {c}
                    {editable && <X size={14} aria-hidden="true" />}
                  </Action>
                ))}
              </div>
            ) : (
              <p className="quiet">None yet.</p>
            )}
            {editable && (
              <QuickAdd
                label="Add a reference"
                placeholder="Rom 8:28, CCC 1822, G26"
                maxLength={60}
                add={(typed) => {
                  const passage = parsePassage(typed);
                  const next = passage ? label(passage) : typed;
                  if (!v.codes.includes(next)) patch({ codes: [...v.codes, next] });
                }}
              />
            )}
            {near.length > 0 && (
              <div className="filters">
                <span className="quiet">You also kept</span>
                {near.slice(0, 6).map((other) => (
                  <Action
                    key={other.id}
                    onClick={() => {
                      const target = model.index.find((i) => i.id === other.id);
                      if (target) model.jump(target);
                    }}
                  >
                    {other.payload.title}
                  </Action>
                ))}
              </div>
            )}
          </section>
          <Related id={item.id} pluginId="scripture" />
          {editable && (
            <details className="disclosure">
              <summary>Study chain and tags</summary>
              <label className="field">
                Study chain (optional)
                <input
                  maxLength={48}
                  placeholder="Peace in Anxiety, Advent…"
                  value={v.chain ?? ''}
                  onChange={(e) => patch({ chain: e.target.value || undefined })}
                />
              </label>
              <TagInput value={v.tags} onChange={(tags) => patch({ tags })} />
            </details>
          )}
        </aside>
      </div>
      {editable && <Sharing item={row} edit={edit} />}
      <ShareCopy item={row} model={model} />
      {(model.space.circle || item.shared) && <Comments item={item} plugin="scripture" />}
      {editable && (
        <div className="sheet-actions">
          <Action
            tone="ghost"
            onClick={async () => {
              await flush();
              if (settled() && current().id === item.id) model.trash(current() as Item<Entry>);
            }}
          >
            Move to Trash
          </Action>
        </div>
      )}
    </article>
  );
}
export function Capture({ onComplete }: { onComplete: () => void }) {
  return <KeepVerse model={useScripture()} done={onComplete} />;
}
/** Picks from the whole collection with one or two reads, however large it grows. */
export function DailyVerse() {
  const model = useScripture();
  const { repo, path, uid, today, navigate, jump } = model;
  const [verse, set] = useState<Item<Verse> | null>();
  const [adding, add] = useState(false);
  useEffect(() => {
    let live = true;
    const filter = { 'payload.kind': 'verse', deletedAt: null };
    void (async () => {
      const [next] = await repo.page<Item<Verse>>(path, filter, dailyCursor(uid, today), 1);
      const found = next ?? (await repo.page<Item<Verse>>(path, filter, undefined, 1))[0];
      if (live) set(found ?? null);
    })().catch(() => {
      if (live) set(null);
    });
    return () => {
      live = false;
    };
  }, [repo, path, uid, today]);
  return (
    <div className="widget stack">
      <span className="eyebrow">{model.space.circle ? 'From our circle' : 'Today'}</span>
      <h2>Personal Daily Verse</h2>
      {verse ? (
        <>
          {verse.payload.text && (
            <blockquote className="passage">
              {verse.payload.text.slice(0, 420)}
              {verse.payload.text.length > 420 && '…'}
            </blockquote>
          )}
          <strong>
            {verse.payload.title}
            {verse.payload.translation && (
              <span className="quiet"> · {verse.payload.translation}</span>
            )}
          </strong>
          {!verse.payload.text && verse.payload.body && (
            <p className="quiet">{verse.payload.body.slice(0, 240)}</p>
          )}
        </>
      ) : (
        <p className="quiet">
          {verse === null
            ? 'The verses you keep will take turns here, one each day.'
            : 'Turning the page…'}
        </p>
      )}
      <div className="line">
        <Action
          onClick={() =>
            verse
              ? jump({
                  id: verse.id,
                  pluginId: 'scripture',
                  entityType: 'items',
                  title: verse.payload.title,
                  tags: [],
                  routePath: '/p/scripture',
                  updatedAt: verse.updatedAt,
                })
              : navigate('/p/scripture')
          }
        >
          {verse ? 'Reflect' : 'Open scripture'}
        </Action>
        {verse === null && model.canAdd && (
          <Action tone="primary" onClick={() => add(true)}>
            Keep a verse
          </Action>
        )}
      </div>
      {adding && (
        <Sheet stowable title="Keep a verse" close={() => add(false)}>
          <KeepVerse model={model} done={() => navigate('/p/scripture')} />
        </Sheet>
      )}
    </div>
  );
}
export function Commands({ query, close }: { query: string; close: () => void }) {
  const model = useScripture();
  const passage = parsePassage(query);
  if (!passage || !model.canAdd) return null;
  return (
    <Command.Item
      value={`keep-verse ${query}`}
      onSelect={() => {
        model.keep(passage, '', usual());
        close();
      }}
    >
      Keep {label(passage)}
    </Command.Item>
  );
}
export const byCanon = (a: Item<Verse>, b: Item<Verse>) =>
  bookOrder(a.payload.book) - bookOrder(b.payload.book) ||
  a.payload.chapter - b.payload.chapter ||
  a.payload.verse - b.payload.verse;
