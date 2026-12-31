import type { Item } from '@core/data/item';
import { addressOf } from '@core/links/graph';
import type { SearchableItem } from '@core/plugins/types';
import { Prose } from '@core/ui/Prose';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  bookName,
  byCanon,
  canonOf,
  chaptersOf,
  label,
  overlaps,
  type Passage,
  parsePassage,
  passagesIn,
  placed,
  portionLabel,
  unusual,
  type Verse,
} from './engine';
import { Edition } from './Keep';
import { passagesOf } from './readings';
import type { Model } from './store';
import { OpenInBible } from './Verse';

const slot = 'trifena.scripture.drawn';
/** True once a day on each device: the frame is drawn, and stands from then on. */
function useFirstToday(today: string) {
  const [first] = useState(() => {
    try {
      return localStorage.getItem(slot) !== today;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(slot, today);
    } catch {
      // Without storage the frame is simply there.
    }
  }, [today]);
  return first;
}
/** The one ornament of this room: a large first letter in a drawn frame. */
function Initial({ letter, today }: { letter: string; today: string }) {
  const first = useFirstToday(today);
  return (
    <span className="initial" data-first={first} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
      <b>{letter}</b>
    </span>
  );
}
function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="record-block" aria-label={title}>
      <h3 className="eyebrow">{title}</h3>
      {children}
    </section>
  );
}
/** One kept verse level with what was written about it. */
function Row({ item, model, open }: { item: Item<Verse>; model: Model; open: () => void }) {
  const v = item.payload;
  const p = placed(v);
  const follow = (title: string) => {
    const target = addressOf(title, v.links, model.index);
    if (target) model.jump(target);
  };
  const thoughts = [...(v.reflections ?? [])]
    .filter((r) => r.text.trim())
    .sort((a, b) => a.day.localeCompare(b.day));
  return (
    <li className="kept-verse">
      <div className="stack tight">
        <blockquote className="passage" dir="auto">
          <span className="verse-number" aria-hidden="true">
            {p.verse || p.chapter}
          </span>
          {v.text || <span className="quiet">No words saved yet.</span>}
        </blockquote>
        <Action className="start" tone="ghost" onClick={open}>
          {label(v)}
          <Edition name={v.translation} />
        </Action>
      </div>
      <div className="margin-notes">
        {v.body.trim() && <Prose body={v.body} onWikiLink={follow} />}
        {thoughts.map((r) => (
          <div key={r.id}>
            <p className="eyebrow">
              {format(r.day)}
              {model.circle && ` · ${model.nameOf(r.by)}`}
            </p>
            <Prose body={r.text} onWikiLink={follow} />
          </div>
        ))}
      </div>
    </li>
  );
}

/** Records elsewhere that link to one of these verses, or name the passage in their text. */
export function mentionsOf(
  index: readonly SearchableItem[],
  passage: Passage,
  verses: ReadonlySet<string>,
) {
  return index.filter(
    (i) =>
      i.pluginId !== 'scripture' &&
      (i.links?.some((l) => l.targetPlugin === 'scripture' && verses.has(l.targetId)) ||
        passagesIn(`${i.title}\n${i.subtitle ?? ''}`).some((p) => overlaps(p, passage))),
  );
}

/** Everything someone has on one passage. It needs no record of its own. */
export function PassagePage({
  passage,
  model,
  go,
  back,
  keep,
  open,
  plans,
}: {
  passage: Passage;
  model: Model;
  go: (p: Passage) => void;
  back: () => void;
  keep: () => void;
  open: (id: string) => void;
  /** Goes to the reading plans. */
  plans: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const p = placed(passage);
  const name = label(p);
  useEffect(() => heading.current?.focus({ preventScroll: true }), [name]);
  const verses = model.verses.filter((v) => overlaps(v.payload, p)).sort(byCanon);
  const elsewhere = model.verses
    .filter((v) => !verses.includes(v))
    .flatMap((v) =>
      v.payload.codes.flatMap((c) => {
        const to = parsePassage(c);
        return to && overlaps(to, p) ? [{ id: v.id, at: label(v.payload), to: c, item: v }] : [];
      }),
    );
  const crossings = verses.flatMap((v) =>
    v.payload.codes.map((code) => ({ code, from: label(v.payload), why: v.payload.why?.[code] })),
  );
  const { index, mine, unseen } = model;
  const ids = verses.map((v) => v.id).join();
  const found = useMemo(
    () => (mine ? mentionsOf(index, p, new Set(ids.split(','))) : []),
    [index, mine, name, ids],
  );
  const [asked, ask] = useState(false);
  const looked = !unseen.some((id) => id === 'notes' || id === 'journal');
  const inside = model.on('plans')
    ? model.plans.flatMap((item) => {
        const chapters = chaptersOf(item.payload);
        const at = chapters.findIndex(
          (c) => c.book === p.book && c.chapter >= p.chapter && c.chapter <= p.toChapter,
        );
        if (at < 0) return [];
        const { parts, read } = model.placeOf(item);
        let sum = 0;
        const part = parts.findIndex((x) => {
          sum += x.length;
          return at < sum;
        });
        return [{ item, words: at < read ? 'read' : 'still ahead', part: parts[part] ?? [] }];
      })
    : [];
  const readOn = model.on('record')
    ? [
        ...new Set(
          model.everything
            .filter((r) => passagesOf(r).some((x) => overlaps(x, p)))
            .map((r) => r.day),
        ),
      ].sort()
    : [];
  const book = canonOf(73).find((b) => b.id === p.book);
  const count = book?.chapters.length ?? 1;
  const step = (by: number) => {
    const chapter = (by < 0 ? p.chapter : p.toChapter) + by;
    return chapter > 0 && chapter <= count
      ? () => go({ book: p.book, chapter, verse: 0, toChapter: chapter, toVerse: 0 })
      : undefined;
  };
  const [prior, next] = [step(-1), step(1)];
  const hint = unusual(p, 73);
  const empty = !verses.length && !crossings.length && !elsewhere.length && !found.length;
  return (
    <article className="manuscript stack">
      <div className="line">
        <Action tone="ghost" onClick={back}>
          <ArrowLeft size={16} aria-hidden="true" />
          Back
        </Action>
        <span className="grow" />
        {prior && (
          <Action tone="ghost" aria-label="Chapter before" onClick={prior}>
            <ChevronLeft size={16} aria-hidden="true" />
          </Action>
        )}
        {next && (
          <Action tone="ghost" aria-label="Next chapter" onClick={next}>
            <ChevronRight size={16} aria-hidden="true" />
          </Action>
        )}
      </div>
      <header className="passage-head">
        <Initial letter={bookName(p.book).replace(/^\d\s/, '').charAt(0)} today={model.today} />
        <div className="stack tight">
          <h2 className="reference" ref={heading} tabIndex={-1}>
            {name}
          </h2>
          <p className="quiet">
            {[
              verses.length === 1 ? 'One kept verse' : `${verses.length} kept verses`,
              readOn.length ? `Last read ${format(readOn.at(-1) as never)}` : '',
              hint,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          <div className="filters">
            {model.canAdd && (
              <Action tone="tonal" onClick={keep}>
                Keep a verse here
              </Action>
            )}
            <OpenInBible model={model} passage={p} />
            {model.own && model.canAdd && model.on('record') && (
              <Action onClick={() => model.note(p)}>Note as read today</Action>
            )}
          </div>
        </div>
      </header>
      {verses.length > 0 && (
        <ol className="kept-verses" aria-label={`Kept from ${name}`}>
          {verses.map((v) => (
            <Row key={v.id} item={v} model={model} open={() => open(v.id)} />
          ))}
        </ol>
      )}
      {empty && (
        <p className="quiet">
          Nothing kept here yet. What you keep, write or link about {name} gathers on this page.
        </p>
      )}
      {(crossings.length > 0 || elsewhere.length > 0) && (
        <Section title="Cross-references">
          <ul className="crossings">
            {crossings.map(({ code, from, why }) => {
              const to = parsePassage(code);
              return (
                <li key={`${from} ${code}`}>
                  {to ? (
                    <button type="button" onClick={() => go(to)}>
                      {code}
                    </button>
                  ) : (
                    <span>{code}</span>
                  )}
                  <span className="quiet">{why ?? `noted at ${from}`}</span>
                </li>
              );
            })}
            {elsewhere.map(({ id, at, to, item }) => (
              <li key={`${id} ${to}`}>
                <button type="button" onClick={() => open(id)}>
                  {at}
                </button>
                <span className="quiet">{item.payload.why?.[to] ?? `points to ${to}`}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {mine && (found.length > 0 || !looked || asked) && (
        <Section title="Where you wrote about it">
          {found.length > 0 && (
            <ul className="entries">
              {found.slice(0, 30).map((i) => (
                <li key={`${i.pluginId}:${i.id}`} className="entry">
                  <button type="button" className="entry-name" onClick={() => model.jump(i)}>
                    <strong>{i.title || 'Untitled'}</strong>
                    <small>{model.registry.getById(i.pluginId)?.displayName}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {looked && !found.length && (
            <p className="quiet" role="status">
              Neither your notes nor your journal name it yet.
            </p>
          )}
          {!looked && (
            <Action
              className="start"
              onClick={() => {
                ask(true);
                model.survey();
              }}
            >
              Look in your notes and journal
            </Action>
          )}
        </Section>
      )}
      {inside.length > 0 && (
        <Section title="In your plans">
          <ul className="entries">
            {inside.map(({ item, words, part }) => (
              <li key={item.id} className="entry">
                <button type="button" className="entry-name" onClick={plans}>
                  <strong>{item.payload.title}</strong>
                  <small>
                    {portionLabel(part)}, {words}
                  </small>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {readOn.length > 0 && (
        <Section title="Read on">
          <p>
            {readOn
              .slice(-12)
              .reverse()
              .map((d) => format(d))
              .join(', ')}
          </p>
        </Section>
      )}
    </article>
  );
}
