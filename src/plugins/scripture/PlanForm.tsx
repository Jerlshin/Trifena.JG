import type { Item } from '@core/data/item';
import { makeItem } from '@core/data/items';
import { Movable, Sort } from '@core/ui/Sort';
import { X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  bookName,
  bookOrder,
  canonOf,
  chaptersOf,
  type Entry,
  type Plan,
  portionLabel,
  portions,
} from './engine';
import { BookOptions, CanonChoice } from './Keep';
import { doneAfter, wholePortions } from './readings';
import type { Desk, Model } from './store';

const gospels = ['MAT', 'MRK', 'LUK', 'JHN'];
const letters =
  'ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV'.split(
    ' ',
  );
const presets: { title: string; books: string[] | null; days: number }[] = [
  { title: 'The four Gospels', books: gospels, days: 40 },
  { title: 'Psalms in a month', books: ['PSA'], days: 30 },
  { title: 'Proverbs, one a day', books: ['PRO'], days: 31 },
  { title: 'New Testament', books: [...gospels, ...letters], days: 90 },
  { title: 'The whole Bible', books: null, days: 365 },
];
const longest = 1200;
const whole = (text: string, most: number) =>
  Math.min(most, Math.max(0, Math.floor(Number(text) || 0)));

/** Books in an order of their own, by dragging or with the keyboard. */
function BookOrder({ books, set }: { books: string[]; set: (books: string[]) => void }) {
  return (
    <Sort
      ids={books}
      drop={(from, to) => {
        const next = [...books];
        const [moved] = next.splice(from, 1);
        if (moved) next.splice(to, 0, moved);
        set(next);
      }}
    >
      <div className="entries">
        {books.map((b) => (
          <Movable key={b} id={b} label={bookName(b)} className="entry">
            <span className="entry-name">
              <strong>{bookName(b)}</strong>
            </span>
            <Action
              tone="ghost"
              aria-label={`Leave out ${bookName(b)}`}
              onClick={() => set(books.filter((x) => x !== b))}
            >
              <X size={14} aria-hidden="true" />
            </Action>
          </Movable>
        ))}
      </div>
    </Sort>
  );
}

export function NewPlan({ model, done }: { model: Desk; done: () => void }) {
  const { canon } = model.ways;
  const all = canonOf(canon);
  const [title, name] = useState(presets[0]?.title ?? '');
  const [books, pick] = useState<string[]>(gospels);
  const [pace, measure] = useState<'days' | 'chapters'>('days');
  const [number, count] = useState(40);
  const [own, arrange] = useState(false);
  const [from, begin] = useState(0);
  const listed = books.filter((b) => all.some((x) => x.id === b));
  const kind = own ? 'path' : 'plan';
  const route = { kind, books: listed, canon } as const;
  const chapters = useMemo(() => chaptersOf({ ...route, days: 1 }), [kind, listed.join(), canon]);
  const start = Math.min(from, Math.max(0, chapters.length - 1));
  const days = Math.max(
    1,
    Math.min(
      chapters.length || 1,
      pace === 'days' ? number : Math.ceil(chapters.length / Math.max(1, number)),
    ),
  );
  const parts = useMemo(
    () => (chapters.length ? portions({ ...route, days }) : []),
    [chapters, days],
  );
  const first = wholePortions(parts, start);
  const choose = (next: string[]) => {
    pick(next);
    begin(0);
  };
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        const plan: Plan = {
          kind,
          title: title.trim(),
          body: '',
          canon,
          books: own ? listed : listed.toSorted((a, b) => bookOrder(a) - bookOrder(b)),
          days,
          start: model.today,
          done: first,
          ...(start ? { from: start, read: start } : {}),
          tags: [],
          links: [],
          activity: {},
        };
        if (model.save(makeItem<Entry>(model.uid, plan, !model.mine))) done();
      }}
    >
      <CanonChoice model={model} />
      <div className="chips">
        {presets.map((p) => (
          <Action
            key={p.title}
            aria-pressed={title === p.title}
            onClick={() => {
              name(p.title);
              measure('days');
              count(p.days);
              arrange(false);
              choose(p.books ?? all.map((b) => b.id));
            }}
          >
            {p.title}
          </Action>
        ))}
      </div>
      <label className="field">
        Plan name
        <input required maxLength={80} value={title} onChange={(e) => name(e.target.value)} />
      </label>
      <div className="controls">
        <label className="field">
          {pace === 'days' ? 'Spread over how many days' : 'Chapters at a time'}
          <input
            type="number"
            min={1}
            max={longest}
            value={number || ''}
            onChange={(e) => count(whole(e.target.value, longest))}
          />
        </label>
        <label className="field">
          Measured in
          <select
            value={pace}
            onChange={(e) => {
              const next = e.target.value === 'days' ? 'days' : 'chapters';
              measure(next);
              count(next === 'days' ? days : Math.max(1, Math.round(chapters.length / days)));
            }}
          >
            <option value="days">Days</option>
            <option value="chapters">Chapters</option>
          </select>
        </label>
        <label className="field">
          Begin with
          <select value={start} onChange={(e) => begin(Number(e.target.value))}>
            {chapters.map((c, i) => (
              <option key={`${c.book} ${c.chapter}`} value={i}>
                {portionLabel([c])}
              </option>
            ))}
          </select>
        </label>
      </div>
      <details className="disclosure">
        <summary>
          {listed.length} {listed.length === 1 ? 'book' : 'books'}, {chapters.length} chapters
        </summary>
        <label className="check-line">
          <input type="checkbox" checked={own} onChange={(e) => arrange(e.target.checked)} />
          Read them in my own order
        </label>
        {own ? (
          <>
            <BookOrder books={listed} set={choose} />
            <label className="field">
              Add a book
              <select
                value=""
                onChange={(e) =>
                  e.target.value &&
                  !listed.includes(e.target.value) &&
                  choose([...listed, e.target.value])
                }
              >
                <option value="">Choose…</option>
                <BookOptions canon={canon} />
              </select>
            </label>
          </>
        ) : (
          <div className="chips">
            {all.map((b) => (
              <Action
                key={b.id}
                aria-pressed={listed.includes(b.id)}
                onClick={() =>
                  choose(
                    listed.includes(b.id) ? listed.filter((x) => x !== b.id) : [...listed, b.id],
                  )
                }
              >
                {b.name}
              </Action>
            ))}
          </div>
        )}
      </details>
      {parts[first] && number > 0 && (
        <p className="quiet">
          Starts with {portionLabel(chapters.slice(start, endOf(parts, first)))}
          {parts[first + 1] && `, then ${portionLabel(parts[first + 1] ?? [])}`}.
          {` ${parts.length - first} ${parts.length - first === 1 ? 'reading' : 'readings'} in all.`}
        </p>
      )}
      <div className="sheet-actions">
        <Action
          type="submit"
          tone="primary"
          disabled={!title.trim() || !chapters.length || number < 1}
        >
          Begin
        </Action>
      </div>
    </form>
  );
}
/** Chapters up to and with this portion. */
const endOf = (parts: readonly unknown[][], at: number) =>
  parts.slice(0, at + 1).reduce((n, p) => n + p.length, 0);

/** Name, speed and place of a plan that is under way. Its books stay as they are. */
export function EditPlan({
  model,
  item,
  done,
}: {
  model: Model;
  item: Item<Plan>;
  done: () => void;
}) {
  const plan = item.payload;
  const place = model.placeOf(item);
  const total = place.chapters.length;
  const [title, name] = useState(plan.title);
  const [days, spread] = useState(plan.days);
  const [read, move] = useState(place.read);
  const length = Math.max(1, Math.min(days, total));
  const next: Plan = { ...plan, days: length };
  const parts = useMemo(() => portions({ ...plan, days: length }), [plan, length]);
  const at = wholePortions(parts, read);
  const left = parts.length - at;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || days < 1) return;
        const changed = { ...next, title: title.trim() };
        // Everyone keeps the chapter they are at, also in the words of an older app.
        if (plan.membersDone && length !== plan.days)
          changed.membersDone = Object.fromEntries(
            Object.entries(plan.membersDone).map(([uid, n]) => [
              uid,
              doneAfter(changed, endOf(place.parts, n - 1)),
            ]),
          );
        if (read === place.read && length === plan.days) {
          if (model.edit(item, { ...item, payload: { ...plan, title: title.trim() } })) done();
          return;
        }
        // The place goes along, because it is counted in portions of the new speed.
        if (model.tell(model.goTo(item, changed, read))) done();
      }}
    >
      <label className="field">
        Plan name
        <input required maxLength={80} value={title} onChange={(e) => name(e.target.value)} />
      </label>
      <div className="controls">
        <label className="field">
          Spread over how many days
          <input
            type="number"
            min={1}
            max={longest}
            value={days || ''}
            onChange={(e) => spread(whole(e.target.value, longest))}
          />
        </label>
        <label className="field">
          Continue with
          <select value={read} onChange={(e) => move(Number(e.target.value))}>
            {place.chapters.map((c, i) => (
              <option key={`${c.book} ${c.chapter}`} value={i}>
                {portionLabel([c])}
              </option>
            ))}
            <option value={total}>The plan is finished</option>
          </select>
        </label>
      </div>
      <p className="quiet">
        {left > 0
          ? `Next is ${portionLabel(place.chapters.slice(read, endOf(parts, at)))}, and ${left} ${left === 1 ? 'reading is' : 'readings are'} left.`
          : 'Nothing is left to read.'}
      </p>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim() || days < 1}>
          Save plan
        </Action>
      </div>
    </form>
  );
}
