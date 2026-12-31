import { formatLocalDate as format } from '@shared/dates/localDate';
import { Action } from '../../design-system/Primitives';
import { Empty } from '../../design-system/Surface';
import { Remaining } from './Event';
import { type Happening, nextOf, repeatWords, ruleOf } from './engine';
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
    <button type="button" className="leaf countdown-lead" data-stop onClick={() => open(h)}>
      <span className="eyebrow">{eyebrow}</span>
      <Remaining day={h.day} today={model.today} />
      <span className="lead">{h.entry.title}</span>
      {line && <span className="quiet">{line}</span>}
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
        <button key={h.id} type="button" className="countdown" data-stop onClick={() => open(h)}>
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
      {next && <Lead h={next} model={model} open={open} eyebrow={`Next · ${format(next.day)}`} />}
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
