import { Square, Timer as Watch } from 'lucide-react';
import { useState } from 'react';
import { Meter } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
import { Stars } from './Ending';
import {
  atEnd,
  type Ending,
  formatOf,
  isPercent,
  leftOf,
  leftWords,
  loanWords,
  placeWords,
  type Row,
  ratioOf,
  type Shelved,
  standingIn,
  timesOf,
  type Work,
} from './engine';
import { PlaceForm } from './Place';
import {
  finishWork,
  type Library,
  noteProgress,
  type Reach,
  saveTime,
  type Told,
  tell,
} from './store';
import type { Timer } from './timer';

export function Far({ item, now }: Shelved) {
  const p = item.payload;
  const ratio = ratioOf(p, now.progress);
  return ratio === undefined ? null : (
    <Meter bare ratio={ratio} label={`${p.title}: ${placeWords({ ...p, ...now }, now.progress)}`} />
  );
}
/** How long it still takes, once three days of reading say how fast someone reads. */
export function TimeLeft({ model, item, now }: Shelved & { model: Library }) {
  const pace = model.paceFor(item);
  const left = pace && leftOf(item.payload, now.progress, pace, model.today);
  return left ? <p className="quiet">{leftWords(item.payload, left, model.today)}</p> : null;
}
/** Where the others in a circle are, in one line. */
function othersIn(model: Library, item: Row) {
  const past = model.pastOf(item);
  return model.people.flatMap(({ uid }) => {
    const now = uid === model.uid ? undefined : standingIn(item, past, uid);
    if (!now) return [];
    const where =
      now.status === 'Finished'
        ? 'has finished it'
        : `is on ${low(placeWords(short(item, now), now.progress))}`;
    return [`${model.nameOf(uid)} ${where}`];
  });
}
const low = (text: string) => text.charAt(0).toLocaleLowerCase() + text.slice(1);
/** A place without the length, which stands beside it already. */
const short = ({ payload: p }: Row, now: Pick<Work, 'season' | 'episode'>) => ({
  ...p,
  ...now,
  total: isPercent(p) ? p.total : 0,
});

/** The daily line of a work, with the timer for those who want it, and the question at the end. */
export function Reading({
  model,
  item,
  now,
  timer,
  told,
  finished,
}: Shelved & {
  model: Library;
  timer: Timer;
  told: Told;
  finished: (item: Row) => void;
}) {
  const [later, wait] = useState(false);
  const p = item.payload;
  const { ctx } = model;
  const running = timer.timed?.id === item.id && timer.timed.root === model.space.root;
  if (!model.mayRead(item)) return null;
  const save = (to: Reach) => {
    const mins = running ? timer.read() : 0;
    if (!tell(noteProgress(ctx, item, { ...to, ...(mins ? { mins } : {}) }, told))) return;
    if (running) timer.end();
    wait(false);
  };
  const finish = () => {
    if (!tell(finishWork(ctx, item, {}, told))) return;
    if (running) timer.end();
    finished(item);
  };
  if (atEnd(p, now.progress) && !later)
    return (
      <div className="stack tight" role="status">
        <p className="lead">Finished?</p>
        <div className="line">
          <Action tone="primary" onClick={finish}>
            Yes, finished
          </Action>
          <Action onClick={() => wait(true)}>Not yet</Action>
        </div>
      </div>
    );
  return (
    <>
      <PlaceForm item={item} now={now} save={save} mins={running ? timer.mins : 0} />
      <div className="line">
        {model.on('sessions') &&
          (running ? (
            <>
              <span className="grow" role="timer">
                {timer.mins ? `${timer.mins} min so far` : 'Just begun'}
              </span>
              <Action
                aria-label={`Stop the timer of ${p.title} without saving`}
                onClick={timer.end}
              >
                <Square size={16} aria-hidden="true" />
                Stop
              </Action>
            </>
          ) : (
            <Action
              tone="ghost"
              aria-label={`Start a timer for ${p.title}`}
              onClick={() => timer.begin(model.space.root, item.id)}
            >
              <Watch size={16} aria-hidden="true" />
              Timer
            </Action>
          ))}
        <Action tone="ghost" aria-label={`Finish ${p.title}`} onClick={finish}>
          Finish
        </Action>
      </div>
    </>
  );
}

/** Asked once, right after the end, and never in the way of anything. */
export function Afterwards({
  model,
  item,
  told: { write, past },
  close,
}: {
  model: Library;
  item: Row;
  told: Told;
  close: () => void;
}) {
  const [rating, rate] = useState(0);
  const [line, setLine] = useState('');
  const time = past && timesOf(item, past).findLast((t) => !t.by || t.by === model.uid);
  const { title } = item.payload;
  function keep() {
    if (time && (rating || line.trim())) {
      const { key: _, by: __, ...was } = time;
      const said: Ending = { ...was, rating, line };
      if (!tell(saveTime(model.ctx, item, said, { write, past }, time))) return;
    }
    close();
  }
  return (
    <form
      className="leaf plain"
      aria-label={`How was ${title}?`}
      onSubmit={(e) => {
        e.preventDefault();
        keep();
      }}
    >
      <p className="lead">How was {title}?</p>
      <Stars value={rating} set={rate} />
      <label className="field">
        One line about it
        <input maxLength={300} value={line} onChange={(e) => setLine(e.target.value)} />
      </label>
      <div className="line">
        <Action type="submit" tone="primary" disabled={!rating && !line.trim()}>
          Keep
        </Action>
        <Action onClick={close}>Nothing to add</Action>
      </div>
    </form>
  );
}

/** One work that is open: large title, how far along it is, and the daily line. */
export function Volume({
  model,
  shelved,
  timer,
  open,
  finished,
  brief = false,
}: {
  model: Library;
  shelved: Shelved;
  timer: Timer;
  open: (id: string) => void;
  finished: (item: Row) => void;
  /** Only its name and place, while another work is in front. */
  brief?: boolean;
}) {
  const { item, now } = shelved;
  const p = item.payload;
  const loan = model.on('borrowed') && loanWords(p, model.today);
  const others = model.space.circle ? othersIn(model, item) : [];
  return (
    <article className="volume" data-brief={brief} aria-label={p.title}>
      <p className="eyebrow">{formatOf(p)}</p>
      <h2 dir="auto">
        <button type="button" onClick={() => open(item.id)}>
          {p.title}
        </button>
      </h2>
      {p.creator && !brief && (
        <p className="author" dir="auto">
          {p.creator}
        </p>
      )}
      <div className="volume-foot">
        <p>{placeWords({ ...p, ...now }, now.progress)}</p>
        <Far {...shelved} />
        {loan && <p className="quiet">{loan}.</p>}
        {!brief && (
          <>
            <TimeLeft model={model} {...shelved} />
            {others.length > 0 && <p className="quiet">{others.join('. ')}.</p>}
            <Reading
              model={model}
              {...shelved}
              timer={timer}
              told={model.told(item)}
              finished={finished}
            />
          </>
        )}
      </div>
    </article>
  );
}
