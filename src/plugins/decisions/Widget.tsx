import { Crest } from '../../design-system/Crest';
import { casesOf, phaseOf, type Row, reviewDay } from './engine';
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
      ? `Decide by ${model.dayOf(day)}`
      : day <= model.today
        ? 'Waiting to be looked at again'
        : `Look back on ${model.dayOf(day)}`;
  // The ways someone is choosing between, as the ends of a path that parts. The one taken is drawn on.
  const ways = casesOf(p)
    .map((c) => c.option)
    .slice(0, 3);
  return (
    <li>
      <button
        type="button"
        className="entry-name"
        onClick={() => model.jump({ id: item.id, pluginId: 'decisions' })}
      >
        <strong>{p.title}</strong>
        <small>{when}</small>
      </button>
      {ways.length > 1 && (
        <ul className="ways" data-ways={ways.length} aria-label="Options">
          {ways.map((way) => (
            <li key={way} data-taken={p.chosen === way || undefined}>
              <span dir="auto">{way}</span>
            </li>
          ))}
        </ul>
      )}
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
      <Crest
        kicker="Decisions"
        title={
          due.length
            ? `${count} to look back on`
            : open.some((r) => r.payload.decideBy === today)
              ? 'To decide today'
              : open.length
                ? 'What you are weighing up'
                : 'Decisions'
        }
        door="Open decisions"
        go={() => model.navigate('/p/decisions')}
      />
      {size === '1x1' ? null : rows.length ? (
        <ul className="crossroads">
          {rows.map((item) => (
            <Line key={item.id} item={item} model={model} />
          ))}
        </ul>
      ) : (
        <p className="quiet">Questions with a date and pages to look back on wait here.</p>
      )}
    </div>
  );
}
