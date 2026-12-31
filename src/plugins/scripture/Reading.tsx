import type { Item } from '@core/data/item';
import {
  addDaysLocalDate as add,
  listDaysLocalDate as daysBetween,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { type FormEvent, useMemo, useState } from 'react';
import { Meter } from '../../design-system/Figures';
import { Heat } from '../../design-system/Heat';
import { Action } from '../../design-system/Primitives';
import { Shelf } from '../../design-system/Shelf';
import { Empty, Sheet } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import {
  bookName,
  bookOrder,
  canonOf,
  dailyVerse,
  type Entry,
  label,
  type Passage,
  type Plan,
  parsePassage,
  portionLabel,
} from './engine';
import { Edition } from './Keep';
import { EditPlan, NewPlan } from './PlanForm';
import { type Coverage, daysOf, lastDay, passagesOf, readOf, recentDays } from './readings';
import type { Model } from './store';
import { OpenInBible } from './Verse';

const chapterAt = (c: { book: string; chapter: number }): Passage => ({
  ...c,
  verse: 0,
  toChapter: c.chapter,
  toVerse: 0,
});
/** The portion to read next and one verse of one's own, before anything else in the room. */
export function Today({ model, open }: { model: Model; open: (id: string) => void }) {
  const { current } = model;
  const place = current && model.on('plans') ? model.placeOf(current) : undefined;
  const [start] = place?.next ?? [];
  const already = !!current?.payload.activity[model.today];
  const verse = dailyVerse(
    model.verses.filter((v) => v.payload.text.trim()),
    model.today,
  );
  if (!start && !verse) return null;
  const mayRead = !!current && (model.canEdit(current) || (model.circle && model.canAdd));
  return (
    <div className="desk-today">
      {current && place && start && (
        <section className="stack tight" aria-label="Your next reading">
          <p className="eyebrow">{already ? 'Next, when you are ready' : 'Today'}</p>
          <p className="portion">{portionLabel(place.next)}</p>
          <p className="quiet">
            {current.payload.title} · {place.done} of {place.parts.length}
          </p>
          <div className="filters">
            {model.own && mayRead && (
              <Action tone="primary" onClick={() => model.finish(current)}>
                Done
              </Action>
            )}
            <OpenInBible model={model} passage={chapterAt(start)} />
          </div>
        </section>
      )}
      {verse && (
        <button type="button" className="own-verse" onClick={() => open(verse.id)}>
          <span className="passage" dir="auto">
            {verse.payload.text}
          </span>
          <span className="own-verse-name">
            {label(verse.payload)}
            <Edition name={verse.payload.translation} />
          </span>
        </button>
      )}
    </div>
  );
}

function PlanCard({ item, model, edit }: { item: Item<Plan>; model: Model; edit: () => void }) {
  const plan = item.payload;
  const place = model.placeOf(item);
  const { parts, done, next, over } = place;
  const editable = model.canEdit(item);
  const mayRead = model.own && (editable || (model.circle && model.canAdd));
  const left = parts.length - done;
  // In a circle the days of a plan belong to several people, so one's own readings say more.
  const days = model.circle
    ? model.readings.filter((r) => r.plan === item.id).map((r) => r.day)
    : daysOf(plan.activity);
  const last = over ? undefined : lastDay(days, left, model.today);
  const others = model.circle
    ? model.people.filter(
        (m) =>
          m.uid !== model.uid &&
          (plan.membersDone?.[m.uid] !== undefined || model.placeOf(item, m.uid).read > 0),
      )
    : [];
  const meet = (uid: string) => {
    const p = model.placeOf(item, uid);
    return { ratio: p.done / Math.max(1, parts.length), detail: `${p.done} of ${parts.length}` };
  };
  return (
    <article
      className="plan"
      data-paused={!!plan.paused}
      data-current={item.id === model.current?.id}
    >
      <div className="stack">
        <h2 className="eyebrow">{plan.title}</h2>
        {over ? (
          <p className="portion">
            Finished{days.length > 0 && `, across ${countDays(new Set(days).size)} of reading`}.
          </p>
        ) : (
          <>
            <p className="portion">{portionLabel(next)}</p>
            <p className="quiet">
              {plan.paused
                ? 'Resting. Your place is kept.'
                : last
                  ? `At your pace the last day is around ${format(last)}.`
                  : 'Your place is kept.'}
            </p>
          </>
        )}
        <div className="filters">
          {mayRead && !over && !plan.paused && item.id !== model.current?.id && (
            <Action
              tone="tonal"
              aria-label={`Done: ${portionLabel(next)}`}
              onClick={() => model.finish(item)}
            >
              Done
            </Action>
          )}
          {mayRead && place.read > (plan.from ?? 0) && (
            <Action aria-label={`Step back in ${plan.title}`} onClick={() => model.stepBack(item)}>
              Step back
            </Action>
          )}
          {editable && !over && (
            <Action
              aria-label={`${plan.paused ? 'Resume' : 'Pause'} ${plan.title}`}
              onClick={() =>
                model.update(
                  item as Item<Entry>,
                  { paused: plan.paused ? undefined : true } as Partial<Entry>,
                  plan.paused ? `${plan.title} goes on` : `${plan.title} rests`,
                )
              }
            >
              {plan.paused ? 'Resume' : 'Pause'}
            </Action>
          )}
          {editable && (
            <Action tone="ghost" aria-label={`Edit ${plan.title}`} onClick={edit}>
              Edit
            </Action>
          )}
          {editable && (
            <Action
              tone="ghost"
              aria-label={`Remove ${plan.title}`}
              onClick={() => model.trash(item as Item<Entry>)}
            >
              Remove
            </Action>
          )}
        </div>
      </div>
      <div className="stack">
        <Meter
          label={others.length ? 'You' : 'Readings'}
          ratio={done / Math.max(1, parts.length)}
          detail={`${done} of ${parts.length}`}
        />
        {others
          .toSorted((a, b) => a.label.localeCompare(b.label))
          .map((m) => (
            <Meter key={m.uid} label={m.label} {...meet(m.uid)} />
          ))}
        {left > 1 && (
          <details className="disclosure">
            <summary>What comes after</summary>
            <ol className="stack tight">
              {parts.slice(done + 1, done + 8).map((p, i) => (
                <li key={portionLabel(p)}>
                  {done + i + 2}. {portionLabel(p)}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </article>
  );
}
const countDays = (n: number) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** One sentence about the shelf: the book being read, or how far the reading reaches. */
export function shelfFinding(
  books: { name: string; chapters: number[]; read: number }[],
  now = '',
) {
  const begun = books.filter((b) => b.read > 0);
  const at = books.find((b) => b.name === now && b.read > 0);
  const total = begun.reduce((n, b) => n + b.read, 0);
  if (!begun.length) return 'Every book is still closed. Open any of them.';
  const all = `${total} ${total === 1 ? 'chapter' : 'chapters'} read in ${begun.length} ${begun.length === 1 ? 'book' : 'books'}.`;
  return at ? `${at.name}: ${at.read} of ${at.chapters.length} chapters read. ${all}` : all;
}
/** Two parts with a single book stand beside their neighbours. */
const shelves: Record<string, string> = {
  Gospels: 'Gospels and Acts',
  Acts: 'Gospels and Acts',
  Letters: 'Letters and Revelation',
  Revelation: 'Letters and Revelation',
};
function Books({ model, covered, read }: { model: Model; covered: Coverage; read: Read }) {
  const small = useMedia('(max-width: 767px)');
  const [all, show] = useState(false);
  const books = canonOf(model.ways.canon).map((b) => ({ ...b, read: readOf(covered, b) }));
  const begun = books.filter((b) => b.read > 0);
  // On a phone the shelf is a list, so it begins with the books somebody has opened.
  const short = small && !all && begun.length > 0;
  const [next] = model.current ? model.placeOf(model.current).next : [];
  return (
    <>
      <Shelf
        label="Books you have read from"
        finding={shelfFinding(books, next && bookName(next.book))}
        unit="chapters"
        most={73}
        spines={(short ? begun : books).map((b) => ({
          id: b.id,
          title: b.name,
          length: b.chapters.length,
          done: b.read,
          format: bookOrder(b.id) < bookOrder('MAT') ? 'Old Testament' : 'New Testament',
          group: shelves[b.section] ?? b.section,
        }))}
        open={(id) => read({ book: id, chapter: 1, verse: 0, toChapter: 1, toVerse: 0 })}
      />
      {short && (
        <Action className="start" onClick={() => show(true)}>
          All {books.length} books
        </Action>
      )}
    </>
  );
}
type Read = (p: Passage) => void;

function Record({ model, read }: { model: Model; read: Read }) {
  const [typed, type] = useState('');
  const { today, everything, plans, circle } = model;
  const passage = parsePassage(typed);
  const counts = useMemo(() => {
    const all = new Map<string, number>();
    for (const r of everything) all.set(r.day, (all.get(r.day) ?? 0) + 1);
    // Before the record existed a plan only knew the days, and only in one's own space whose they were.
    if (!circle)
      for (const p of plans)
        for (const [day, n] of Object.entries(p.payload.activity))
          if (n > 0 && !all.has(day)) all.set(day, n);
    return all;
  }, [everything, plans, circle]);
  const range = daysBetween(add(today, -364), today);
  const inYear = range.filter((d) => counts.has(d)).length;
  const recent = recentDays(new Set(counts.keys()), today);
  const latest = everything.slice(-6).reverse();
  function note(e: FormEvent) {
    e.preventDefault();
    if (passage && model.note(passage)) type('');
  }
  return (
    <section className="stack" aria-label="Reading record">
      <h2 className="lead">What you have read</h2>
      {model.canAdd && (
        <form className="quick-add" onSubmit={note}>
          <input
            className="input"
            aria-label="Note a reading"
            placeholder="Read something else? Mark 4"
            maxLength={40}
            value={typed}
            onChange={(e) => type(e.target.value)}
          />
          <Action type="submit" tone="tonal" disabled={!passage}>
            Note as read
          </Action>
        </form>
      )}
      <Books model={model} covered={model.covered} read={read} />
      {inYear ? (
        <Heat
          label="Days with reading in the last twelve months"
          finding={`${countDays(inYear)} with reading in the last twelve months, ${recent} of them in the last three.`}
          range={range}
          values={range.map((d) => (counts.has(d) ? 1 : 0))}
          layout="weeks"
          say={(day) => {
            const n = counts.get(day) ?? 0;
            const on = everything.filter((r) => r.day === day).flatMap(passagesOf);
            return on.length
              ? on.map(label).join(', ')
              : n
                ? `${n} ${n === 1 ? 'reading' : 'readings'}`
                : 'no reading noted';
          }}
        />
      ) : (
        <p className="quiet">The days you read appear here, beginning with the first one.</p>
      )}
      {latest.length > 0 && (
        <details className="disclosure">
          <summary>Latest readings</summary>
          <ul className="entries">
            {latest.map((r) => {
              const name = passagesOf(r).map(label).join(', ');
              return (
                <li key={r.key} className="entry">
                  <span className="entry-name">
                    <strong>{name}</strong>
                    <small>
                      {[format(r.day), model.plans.find((p) => p.id === r.plan)?.payload.title]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                  {!r.plan && (
                    <Action
                      tone="ghost"
                      aria-label={`Remove the reading of ${name}`}
                      onClick={() => model.forget(r, `Reading of ${name} removed`)}
                    >
                      Remove
                    </Action>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </section>
  );
}

export function Reading({
  model,
  read,
  named,
}: {
  model: Model;
  read: Read;
  /** The plan a link led to. It stands first. */
  named?: string;
}) {
  const [adding, begin] = useState(false);
  const [editing, edit] = useState<string>();
  const target = model.plans.find((p) => p.id === editing);
  const order = (p: Item<Plan>) =>
    p.id === named
      ? -1
      : p.id === model.current?.id
        ? 0
        : model.placeOf(p).over
          ? 3
          : p.payload.paused
            ? 2
            : 1;
  const plans = model.on('plans') ? model.plans.toSorted((a, b) => order(a) - order(b)) : [];
  return (
    <>
      {model.on('plans') && (
        <>
          {plans.length ? (
            <div className="plan-list">
              {plans.map((p) => (
                <PlanCard key={p.id} item={p} model={model} edit={() => edit(p.id)} />
              ))}
            </div>
          ) : (
            <Empty motif="quill">
              <h2>Read at your own pace.</h2>
              <p>A plan here only moves when you do, so there is never anything to catch up on.</p>
              {model.canAdd && (
                <Action tone="tonal" onClick={() => begin(true)}>
                  Start a reading plan
                </Action>
              )}
            </Empty>
          )}
          {model.canAdd && plans.length > 0 && (
            <Action tone="tonal" className="start" onClick={() => begin(true)}>
              New reading plan
            </Action>
          )}
        </>
      )}
      {model.on('record') && model.own && <Record model={model} read={read} />}
      {adding && (
        <Sheet stowable title="New reading plan" close={() => begin(false)}>
          <NewPlan model={model} done={() => begin(false)} />
        </Sheet>
      )}
      {target && (
        <Sheet title="Edit reading plan" close={() => edit(undefined)}>
          <EditPlan model={model} item={target} done={() => edit(undefined)} />
        </Sheet>
      )}
    </>
  );
}
