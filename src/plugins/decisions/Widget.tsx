import { formatLocalDate as format } from '@shared/dates/localDate';
import { Action } from '../../design-system/Primitives';
import { phaseOf, type Row, reviewDay } from './engine';
import { type Model, useDecisions } from './store';

const dayOf = ({ payload: p }: Row) =>
  (phaseOf(p) === 'weighing' ? p.decideBy : reviewDay(p)) ?? '9999';
function Line({ item, model }: { item: Row; model: Model }) {
  const p = item.payload;
  const open = phaseOf(p) === 'weighing';
  const day = open ? p.decideBy : reviewDay(p);
  const when = !day
    ? 'No date'
    : open
      ? `Decide by ${format(day)}`
      : day <= model.today
        ? 'Waiting to be looked at again'
        : `Look back on ${format(day)}`;
  return (
    <li className="entry">
      <button
        type="button"
        className="entry-name"
        onClick={() => model.jump({ id: item.id, pluginId: 'decisions' })}
      >
        <strong>{p.title}</strong>
        <small>{when}</small>
      </button>
    </li>
  );
}
/** Small: how many wait. Wide: the next one. Large: open questions and what comes back. */
export function Widget({ size = '2x1' }: { size?: string }) {
  const model = useDecisions();
  const { due, planned, open, today } = model;
  const rows =
    size === '2x2' || size === '4x2'
      ? [...due, ...open, ...planned.filter((r) => !due.includes(r))].slice(0, 4)
      : [...due, ...[...open, ...planned].sort((a, b) => dayOf(a).localeCompare(dayOf(b)))].slice(
          0,
          1,
        );
  // The dashboard holds only the first few, so a full hand may not be all of them.
  const count = `${due.length}${due.length > 3 && !model.whole ? ' or more' : ''}`;
  return (
    <div className="widget stack">
      <span className="eyebrow">Decisions</span>
      <h2>
        {due.length
          ? `${count} to look back on`
          : open.some((r) => r.payload.decideBy === today)
            ? 'To decide today'
            : open.length
              ? 'What you are weighing up'
              : 'Decisions'}
      </h2>
      {size === '1x1' ? null : rows.length ? (
        <ul className="entries">
          {rows.map((item) => (
            <Line key={item.id} item={item} model={model} />
          ))}
        </ul>
      ) : (
        <p className="quiet">Questions with a date and pages to look back on wait here.</p>
      )}
      <Action className="start" onClick={() => model.navigate('/p/decisions')}>
        Open decisions
      </Action>
    </div>
  );
}
