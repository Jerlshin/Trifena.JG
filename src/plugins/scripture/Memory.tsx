import type { Item } from '@core/data/item';
import { formatLocalDate as format } from '@shared/dates/localDate';
import { Fragment, useState } from 'react';
import { Freshness } from '../../design-system/Freshness';
import { Action } from '../../design-system/Primitives';
import { Empty, Tabs } from '../../design-system/Surface';
import { byCanon, label, parsePassage, type Recall, type Verse } from './engine';
import { compareWords, isDue, mask, pauseOf, rungOf, rungs } from './recall';
import { dayWords, type Model } from './store';

const ways = ['First letters', 'Missing words', 'Type it', 'Where is it?'] as const;
type Way = (typeof ways)[number];

/** Hidden words keep their room, so the lines stay where they are when a word appears. */
function Hidden({ text, way, open }: { text: string; way: 'letters' | 'words'; open: number }) {
  let at = 0;
  return mask(text, way).map((piece, i) => {
    const hidden = piece.shown !== undefined && at++ >= open;
    if (!hidden) return <Fragment key={i}>{piece.text}</Fragment>;
    return (
      <span key={i} className="cloze">
        {piece.shown}
        <span className="cloze-rest">{piece.text.slice(piece.shown?.length)}</span>
        {!piece.shown && <span className="sr-only">a missing word</span>}
      </span>
    );
  });
}
function Practice({
  verse,
  way,
  answer,
}: {
  verse: Verse;
  way: Way;
  /** Shown once the answer is open: whether it was known. */
  answer: (open: boolean) => void;
}) {
  const [open, reveal] = useState(0);
  const [typed, type] = useState('');
  const [checked, check] = useState(false);
  const name = label(verse);
  const showAll = () => {
    reveal(Number.POSITIVE_INFINITY);
    answer(true);
  };
  if (way === 'Where is it?') {
    const given = parsePassage(typed);
    const right = given && label(given) === name;
    return (
      <>
        <blockquote className="passage recall-text" dir="auto">
          {verse.text}
        </blockquote>
        {checked ? (
          <p role="status">
            <strong>{name}</strong>
            {typed.trim() && (right ? ' · just as you wrote.' : ` · you wrote ${typed.trim()}.`)}
          </p>
        ) : (
          <form
            className="quick-add"
            onSubmit={(e) => {
              e.preventDefault();
              check(true);
              answer(true);
            }}
          >
            <input
              className="input"
              aria-label="Where is it?"
              placeholder="Book, chapter and verse"
              autoComplete="off"
              value={typed}
              onChange={(e) => type(e.target.value)}
            />
            <Action type="submit" tone="tonal">
              Show
            </Action>
          </form>
        )}
      </>
    );
  }
  if (way === 'Type it') {
    const result = checked ? compareWords(verse.text, typed) : undefined;
    return (
      <>
        <h2 className="reference">{name}</h2>
        {result ? (
          <>
            <p role="status">
              {result.right === result.of
                ? 'Every word is there.'
                : `${result.right} of ${result.of} words are there. The others are marked.`}
            </p>
            <blockquote className="passage recall-text" dir="auto">
              {result.pieces.map((p, i) =>
                p.missed ? <mark key={i}>{p.text}</mark> : <Fragment key={i}>{p.text}</Fragment>,
              )}
            </blockquote>
          </>
        ) : (
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              check(true);
              answer(true);
            }}
          >
            <textarea
              className="input recall-field"
              aria-label="Type the verse from memory"
              dir="auto"
              rows={5}
              value={typed}
              onChange={(e) => type(e.target.value)}
            />
            <Action type="submit" tone="tonal" className="start">
              Compare
            </Action>
          </form>
        )}
      </>
    );
  }
  const kind = way === 'First letters' ? 'letters' : 'words';
  const hidden = mask(verse.text, kind).filter((p) => p.shown !== undefined).length;
  return (
    <>
      <h2 className="reference">{name}</h2>
      <blockquote className="passage recall-text" dir="auto">
        <Hidden text={verse.text} way={kind} open={open} />
      </blockquote>
      {open < hidden && (
        <div className="filters">
          <Action
            onClick={() => {
              reveal(open + 1);
              if (open + 1 >= hidden) answer(true);
            }}
          >
            Next word
          </Action>
          <Action tone="tonal" onClick={showAll}>
            Show it all
          </Action>
        </div>
      )}
    </>
  );
}

/** How far apart the days of this verse have grown: three marks, filled as the pauses lengthen. */
function Ladder({ state }: { state: Recall }) {
  const at = rungs.indexOf(rungOf(state));
  return (
    <p className="rungs quiet grow">
      <span aria-hidden="true">
        {rungs.slice(1).map((rung, i) => (
          <i key={rung} data-on={i < at} />
        ))}
      </span>
      {rungs[at]}
    </p>
  );
}

type Card = { item: Item<Verse>; state: Recall };
/** One verse on a quiet page. A verse that is not due can be practised without changing its day. */
export function PracticePage({
  model,
  only,
  close,
}: {
  model: Model;
  /** Practise these, due or not. Without it the ones for today, in the order they were due. */
  only?: string;
  close: () => void;
}) {
  const [queue] = useState<Card[]>(() =>
    only
      ? model.practice.filter((c) => c.item.id === only)
      : (model.due.length ? model.due : model.practice).toSorted(
          (a, b) => a.state.next.localeCompare(b.state.next) || byCanon(a.item, b.item),
        ),
  );
  const [at, go] = useState(0);
  const [way, choose] = useState<Way>('First letters');
  const [open, show] = useState(false);
  const card = queue[at];
  const now = card && model.practice.find((c) => c.item.id === card.item.id);
  const extra = !now || !isDue(now.state, model.today);
  const next = () => {
    show(false);
    if (at + 1 < queue.length) go(at + 1);
    else close();
  };
  if (!card || !now)
    return (
      <section className="recall" aria-label="Practice">
        <p>This verse is not in your practice any more.</p>
        <Action className="start" onClick={close}>
          Back
        </Action>
      </section>
    );
  const say = (knew: boolean) => {
    model.review(now.item, knew);
    next();
  };
  return (
    <section className="recall" aria-label="Practice" data-more={at + 1 < queue.length}>
      <div className="line">
        <p className="eyebrow">{queue.length > 1 ? `${at + 1} of ${queue.length}` : 'Practice'}</p>
        <Ladder state={now.state} />
        <Action tone="ghost" onClick={close}>
          Close practice
        </Action>
      </div>
      <Tabs
        values={ways}
        value={way}
        set={(w) => {
          choose(w);
          show(false);
        }}
      />
      <div className="recall-face" key={`${card.item.id} ${way}`}>
        <Practice verse={now.item.payload} way={way} answer={show} />
      </div>
      {extra ? (
        <>
          <p className="quiet">
            This verse rests until {format(now.state.next)}. Practising now changes nothing in its
            schedule.
          </p>
          <div className="recall-answer">
            <Action tone="tonal" onClick={next}>
              {at + 1 < queue.length ? 'Next verse' : 'Done'}
            </Action>
          </div>
        </>
      ) : (
        <div className="recall-answer">
          <Action onClick={() => say(false)}>Not yet, tomorrow again</Action>
          <Action tone={open ? 'primary' : 'tonal'} onClick={() => say(true)}>
            I knew it
          </Action>
        </div>
      )}
    </section>
  );
}

const numbers = 'no one two three four five six seven eight nine ten eleven twelve'.split(' ');
const word = (n: number) => numbers[n] ?? String(n);
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** "Three to say today, nine resting." */
export const ladderWords = (due: number, resting: number) =>
  due
    ? `${upper(word(due))} to say today, ${resting ? word(resting) : 'none'} resting.`
    : `Nothing to say today, ${word(resting)} resting.`;

export function Memory({ model, practise }: { model: Model; practise: (only?: string) => void }) {
  const { practice, due, today } = model;
  const free = model.verses
    .filter((v) => v.payload.text.trim() && !practice.some((p) => p.item.id === v.id))
    .sort(byCanon);
  const rows = rungs.flatMap((rung) =>
    practice
      .filter((c) => rungOf(c.state) === rung)
      .sort((a, b) => a.state.next.localeCompare(b.state.next)),
  );
  const chooseMore = free.length > 0 && (model.circle ? model.canAdd : model.mine) && (
    <details className="disclosure">
      <summary>Learn another verse</summary>
      <ul className="entries">
        {free.slice(0, 100).map((v) => (
          <li key={v.id} className="entry">
            <span className="entry-name">
              <strong>{label(v.payload)}</strong>
              <small dir="auto">{v.payload.text.slice(0, 80)}</small>
            </span>
            <Action
              tone="tonal"
              aria-label={`Learn ${label(v.payload)}`}
              onClick={() => model.learn(v, true)}
            >
              Learn this
            </Action>
          </li>
        ))}
      </ul>
    </details>
  );
  if (!practice.length)
    return (
      <>
        <Empty motif="quill">
          <h2>
            {free.length ? 'Choose a verse to carry with you.' : 'Bring a passage to practise.'}
          </h2>
          <p>
            {free.length
              ? 'Nothing is practised unless you choose it. The pauses grow from one day to half a year.'
              : 'Add the words of any saved verse from your own Bible, and practise recalling it here a little at a time.'}
          </p>
        </Empty>
        {chooseMore}
      </>
    );
  return (
    <div className="stack memory-desk">
      <div className="filters">
        <Action tone={due.length ? 'primary' : 'tonal'} onClick={() => practise()}>
          {due.length
            ? `Practise ${due.length === 1 ? 'one verse' : `${due.length} verses`}`
            : 'Practise anyway'}
        </Action>
      </div>
      <Freshness
        label="Verses you are learning"
        finding={ladderWords(due.length, practice.length - due.length)}
        ends={['Just said', 'Due', 'One pause later']}
        rows={rows.map(({ item, state }) => {
          const every = pauseOf(state.level);
          const left = Math.round((Date.parse(state.next) - Date.parse(today)) / 86_400_000);
          return {
            id: item.id,
            label: label(item.payload),
            since: Math.max(0, every - left),
            every,
            words: `${rungOf(state)} · ${left > 0 ? `comes back ${dayWords(state.next, today)}` : 'to say today'}`,
            open: () => practise(item.id),
          };
        })}
      />
      {chooseMore}
    </div>
  );
}
