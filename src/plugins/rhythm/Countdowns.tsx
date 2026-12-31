import { addDaysLocalDate as add, formatLocalDate as format } from '@shared/dates/localDate';
import { Action } from '../../design-system/Primitives';
import { Spans } from '../../design-system/Spans';
import { Empty } from '../../design-system/Surface';
import { Dial } from './Dial';
import { Remaining } from './Event';
import { countWords, type Happening, laterDay, nextOf, repeatWords, ruleOf } from './engine';
import type { Model, Row } from './useTime';

/** Every countdown at the day that counts: the coming one, or the last one there was. */
export function countdownsOf(model: Model, rows: Row[]) {
  const { today, now, zone } = model;
  const all = rows
    .filter((r) => r.payload.kind === 'countdown')
    .map((r) => nextOf(r, today, zone, now))
    .sort((a, b) => a.day.localeCompare(b.day));
  return {
    ahead: all.filter((h) => h.endDay >= today),
    since: all.filter((h) => h.endDay < today && h.entry.since).reverse(),
    passed: all.filter((h) => h.endDay < today && !h.entry.since).reverse(),
  };
}
export function Lead({
  h,
  model,
  open,
  eyebrow,
}: {
  h: Happening;
  model: Model;
  open: (h: Happening) => void;
  eyebrow: string;
}) {
  const [line] = h.entry.body.split('\n');
  return (
    <button type="button" className="leaf countdown-lead" data-row onClick={() => open(h)}>
      <Dial large day={h.day} today={model.today} />
      <span className="countdown-words">
        <span className="eyebrow">{eyebrow}</span>
        <Remaining day={h.day} today={model.today} />
        <span className="lead">{h.entry.title}</span>
        {line && <span className="quiet">{line}</span>}
      </span>
    </button>
  );
}
function Cards({
  list,
  model,
  open,
}: {
  list: Happening[];
  model: Model;
  open: (h: Happening) => void;
}) {
  return (
    <div className="countdowns">
      {list.map((h) => (
        <button key={h.id} type="button" className="countdown" data-row onClick={() => open(h)}>
          <Dial day={h.day} today={model.today} />
          <Remaining day={h.day} today={model.today} since={h.entry.since} />
          <strong>{h.entry.title}</strong>
          <small>
            {format(h.day, undefined, { dateStyle: 'medium' })}
            {ruleOf(h.entry) && ` · ${repeatWords(h.entry)}`}
          </small>
        </button>
      ))}
    </div>
  );
}
/** The way to every day ahead: to scale for ninety days, pressed together after that. */
function Horizon({
  list,
  model,
  open,
}: {
  list: Happening[];
  model: Model;
  open: (h: Happening) => void;
}) {
  const { today } = model;
  const near = list.filter((h) => h.day <= add(today, 365));
  // Twelve rows can be told apart. The sentence speaks of what is drawn.
  const rows = near.slice(0, 12);
  const far = rows.at(-1);
  if (rows.length < 2 || !far) return null;
  return (
    <Spans
      axis="dates"
      label="The next twelve months"
      finding={`${far.entry.title} ${countWords(far.day, today)}.${near.length > rows.length ? ` The next ${rows.length} of ${near.length} are drawn.` : ''}`}
      today={today}
      near={90}
      range={[today, far.endDay]}
      rows={rows.map((h) => ({
        id: h.id,
        label: h.entry.title,
        from: laterDay(h.day, today),
        to: h.endDay,
        words: h.day < today ? 'on now' : countWords(h.day, today),
        open: () => open(h),
      }))}
    />
  );
}
export function Countdowns({
  model,
  rows,
  open,
  create,
}: {
  model: Model;
  rows: Row[];
  open: (h: Happening) => void;
  create?: () => void;
}) {
  const { ahead, since, passed } = countdownsOf(model, rows);
  const [next, ...others] = ahead;
  if (!next && !since.length && !passed.length)
    return (
      <Empty motif="boat">
        <h2>A day worth looking forward to.</h2>
        <p>Name a trip, an anniversary or an exam, and see how far away it is.</p>
        {create && (
          <Action tone="tonal" onClick={create}>
            Add a countdown
          </Action>
        )}
      </Empty>
    );
  return (
    <>
      <div className="countdown-first">
        {next && <Lead h={next} model={model} open={open} eyebrow={`Next · ${format(next.day)}`} />}
        <Horizon list={ahead} model={model} open={open} />
      </div>
      {others.length > 0 && <Cards list={others} model={model} open={open} />}
      {since.length > 0 && (
        <section className="stack" aria-label="Counting on">
          <h2 className="eyebrow">Counting on</h2>
          <Cards list={since} model={model} open={open} />
        </section>
      )}
      {passed.length > 0 && (
        <details className="disclosure">
          <summary>Passed · {passed.length}</summary>
          <Cards list={passed} model={model} open={open} />
        </details>
      )}
    </>
  );
}
