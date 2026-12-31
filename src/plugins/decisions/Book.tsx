import { useHandoff } from '@core/capture/handoff';
import { Facts } from '@core/facts/Facts';
import { addressOf } from '@core/links/graph';
import { Prose } from '@core/ui/Prose';
import { RecordFoot } from '@core/ui/Record';
import { addDaysLocalDate as add } from '@shared/dates/localDate';
import { useEffect, useRef, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { Commit, LetGo } from './Commit';
import {
  changedLater,
  chosenCase,
  decidedDay,
  easilyUndone,
  feelingOf,
  mayCorrect,
  phaseOf,
  type Row,
  standing,
  usedIn,
} from './engine';
import { Leanings } from './Leanings';
import { Now } from './Now';
import { Question } from './Question';
import type { Model } from './store';
import { Then } from './Then';

interface Part {
  item: Row;
  model: Model;
}
/** Where a decision goes on: the next step, something larger, or what it costs. */
function Onwards({ item, model }: Part) {
  const hand = useHandoff('decisions');
  const p = item.payload;
  const title = p.chosen || p.title;
  const { tags } = p;
  const day = p.reviewDate && p.reviewDate >= model.today ? p.reviewDate : undefined;
  const cost = chosenCase(p)?.cost;
  const body = p.chosen ? p.title : '';
  const ways = [
    // No day: the look back is weeks away, and a next step should not wait for it.
    ['Next step as a task', hand('tasks', { title, body, tags }, item)],
    ['Make it a goal', hand('goals', { title, body, day, tags }, item)],
    ['Write down the cost', cost && hand('money', { title, ...cost, tags }, item)],
  ] as const;
  if (!ways.some(([, go]) => go)) return null;
  return (
    <section className="record-block" aria-label="What comes next">
      <h3 className="eyebrow">What comes next</h3>
      <div className="line">
        {ways.map(
          ([name, go]) =>
            go && (
              <Action key={name} onClick={go}>
                {name}
              </Action>
            ),
        )}
      </div>
    </section>
  );
}
/** Follows a `[[link]]` in the words of a record. */
export function useFollow({ item, model }: Part) {
  return (title: string) => {
    const target = addressOf(title, item.payload.links, model.index);
    if (target) model.jump(target);
  };
}
function Head({ item, model, picked, back }: Part & { picked: boolean; back: () => void }) {
  const p = item.payload;
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // Whoever came by a link has not chosen anything here yet, so nothing is marked for them.
    if (picked) heading.current?.focus({ preventScroll: true });
    // Beside its list the book is in view already. On its own it begins at the top.
    if (heading.current && heading.current.getBoundingClientRect().top < 0)
      window.scrollTo({ top: 0 });
  }, [item.id]);
  const phase = phaseOf(p);
  const day = decidedDay(item, model.timezone);
  const feeling = feelingOf(p);
  const area = model.areas.find((a) => a.id === p.areaId)?.label;
  const state =
    phase === 'weighing'
      ? p.decideBy
        ? `Open, to decide by ${model.dayOf(p.decideBy)}`
        : 'Open, with no date'
      : phase === 'let_go'
        ? 'Let go'
        : [`Decided ${day ? model.dayOf(day) : ''}`, feeling && `feeling ${feeling.toLowerCase()}`]
            .filter(Boolean)
            .join(', ');
  return (
    <header className="stack tight">
      <Action tone="ghost" className="start book-back" onClick={back}>
        All decisions
      </Action>
      <p className="eyebrow">{[state, area].filter(Boolean).join(' · ')}</p>
      <h2 ref={heading} tabIndex={-1} dir="auto">
        {p.title}
      </h2>
      {p.tags.length > 0 && <p className="quiet">{p.tags.map((t) => `#${t}`).join(' ')}</p>}
    </header>
  );
}
function Left({ item, model }: Part) {
  const p = item.payload;
  const phase = phaseOf(p);
  const inTime = phase === 'decided' && mayCorrect(item, model.today, model.timezone);
  const editable = model.canEdit(item) && (phase === 'weighing' || inTime);
  const [whole, open] = useState(false);
  const easy = phase === 'weighing' && easilyUndone(p);
  const follow = useFollow({ item, model });
  const day = decidedDay(item, model.timezone);
  return (
    <section className="book-page" aria-label="Then">
      {p.context && (
        <div className="premise">
          <Prose body={p.context} onWikiLink={follow} />
        </div>
      )}
      {easy && (
        <div className="leaf plain" role="status">
          <p>All of this is easy to undo. You could decide today and see how it goes.</p>
          {!whole && (
            <Action className="start" onClick={() => open(true)}>
              Weigh it up anyway
            </Action>
          )}
        </div>
      )}
      <Then item={item} model={model} editable={editable} brief={easy && !whole} />
      {!!p.principles?.length && model.on('principles') && (
        <section className="record-block" aria-label="Principles you used">
          <h3 className="eyebrow">Principles you used</h3>
          <ul className="entries">
            {p.principles.map((l) => (
              <li key={l.targetId} className="entry">
                <button
                  type="button"
                  className="entry-name"
                  onClick={() => model.jump({ id: l.targetId, pluginId: l.targetPlugin })}
                >
                  <strong>{l.label}</strong>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {inTime && editable && day && (
        <div className="record-block">
          <p className="quiet">
            You can correct this side until the end of {model.dayOf(add(day, 1))}. After that it
            stays as it is.
          </p>
          <Action className="start" onClick={() => model.reopen(item)}>
            Open the question again
          </Action>
        </div>
      )}
      {changedLater(p) && (
        <p className="quiet">
          <span className="pill">Changed later</span> Something on this side was changed after it
          was closed.
        </p>
      )}
    </section>
  );
}
function Right({ item, model }: Part) {
  const p = item.payload;
  const phase = phaseOf(p);
  const editable = model.canEdit(item);
  const day = decidedDay(item, model.timezone);
  return (
    <section className="book-page" data-phase={phase} aria-label="Now">
      {model.circle && <Leanings item={item} model={model} />}
      {phase === 'weighing' ? (
        editable ? (
          <>
            <Commit item={item} model={model} />
            <LetGo item={item} model={model} />
          </>
        ) : (
          <p className="quiet">Still to come.</p>
        )
      ) : phase === 'let_go' ? (
        <div className="record-block">
          <h3 className="eyebrow">Let go</h3>
          <p className="record-text" dir="auto">
            {p.reason || 'This question did not need an answer.'}
          </p>
          {editable && (
            <Action className="start" onClick={() => model.reopen(item)}>
              Take it up again
            </Action>
          )}
        </div>
      ) : (
        <>
          <Now item={item} model={model} />
          {day && <Facts about={{ day }} except="decisions" title="What was going on" />}
          <Onwards item={item} model={model} />
        </>
      )}
    </section>
  );
}

/** Two facing pages: what was thought, and what came of it. */
export function Book({
  item,
  model,
  picked,
  close,
}: Part & {
  /** Opened by hand from the list, so the keyboard goes along. */
  picked: boolean;
  close: () => void;
}) {
  const [editing, edit] = useState(false);
  const phase = phaseOf(item.payload);
  return (
    <article className="decision-book" aria-label={item.payload.title}>
      <Head item={item} model={model} picked={picked} back={close} />
      <div className="facing">
        <Left key={`${item.id} ${phase}`} item={item} model={model} />
        {/* A new phase is a new page. That is what turns when a decision is made. */}
        <Right key={phase} item={item} model={model} />
      </div>
      <RecordFoot
        model={model}
        item={item}
        plugin="decisions"
        sharing={model.circle}
        edit={() => edit(true)}
        close={close}
      />
      {editing && (
        <Sheet stowable title="Change the question" close={() => edit(false)}>
          <Question model={model} item={item} done={() => edit(false)} />
        </Sheet>
      )}
    </article>
  );
}

/** A principle, where it came from and the decisions it was used in. */
export function PrinciplePage({
  item,
  model,
  close,
  open,
}: Part & { close: () => void; open: (id: string) => void }) {
  const [editing, edit] = useState(false);
  const follow = useFollow({ item, model });
  const used = usedIn(item, model.decisions);
  if (editing) return <Question model={model} item={item} done={() => edit(false)} />;
  return (
    <>
      {item.payload.context ? (
        <Prose body={item.payload.context} onWikiLink={follow} />
      ) : (
        <p className="quiet">Nothing was written about where it comes from.</p>
      )}
      <section className="record-block" aria-label="Used in">
        <h3 className="eyebrow">Used in</h3>
        {used.length ? (
          <ul className="entries">
            {used.map((r) => (
              <li key={r.id} className="entry">
                <button type="button" className="entry-name" onClick={() => open(r.id)}>
                  <strong>{r.payload.title}</strong>
                  <small>{standing(r.payload)}</small>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="quiet">No decision names it yet. You can pick it when you decide.</p>
        )}
      </section>
      <RecordFoot
        model={model}
        item={item}
        plugin="decisions"
        sharing={model.circle}
        edit={() => edit(true)}
        close={close}
      />
    </>
  );
}
