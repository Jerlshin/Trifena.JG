import { addDaysLocalDate as add } from '@shared/dates/localDate';
import { Crest } from '../../design-system/Crest';
import { Meter } from '../../design-system/Figures';
import {
  nextMoment,
  packedShare,
  packingOf,
  packingWords,
  placeWords,
  type Row,
  shortDay,
  span,
  whenWords,
} from './engine';
import { JourneyLine } from './Journeys';
import { type Travel, useDepartures, useTravel } from './store';
import { Code } from './Tickets';

const phaseLabels = { Planning: 'Planning', Active: 'On the way', Memory: 'Memory' } as const;

/** "Tomorrow, 10:05". */
function Next({ model, row }: { model: Travel; row: Row }) {
  const next = nextMoment(row.payload, model.home, model.now);
  if (!next) return null;
  const { day } = model.stage(row);
  const when =
    next.day === day ? 'today' : next.day === add(day, 1) ? 'tomorrow' : shortDay(next.day);
  const { title, code } = next.booking;
  return (
    <div className="stack tight">
      <p>
        <strong>{title}</strong>
        <small className="quiet under">
          {next.label} {when}
          {next.at && `, ${next.at}`}
        </small>
      </p>
      {code && <Code code={code} title={title} />}
    </div>
  );
}
/** What the stub of the ticket says: one number, and what it counts. */
function Stub({ model, row }: { model: Travel; row: Row }) {
  const t = row.payload;
  const stage = model.stage(row);
  const { phase, left, nth, of } = stage;
  const [before, value, after] =
    phase === 'Active'
      ? ['Day', String(nth), `of ${of}`]
      : left > 0
        ? ['', String(left), left === 1 ? 'day to go' : 'days to go']
        : ['', whenWords(t, stage), ''];
  return (
    <p className="stub">
      {before && <small>{before} </small>}
      <strong data-long={value.length > 4 || undefined}>{value}</strong>
      {after && <small> {after}</small>}
    </p>
  );
}
function Face({ model, row, size }: { model: Travel; row: Row; size: string }) {
  const t = row.payload;
  const stage = model.stage(row);
  const things = packingOf(t);
  const booked = model.on('bookings') && t.bookings.length > 0;
  const wide = size.startsWith('4x');
  return (
    <div className="boarding">
      <div className="fare">
        <svg className="flight" viewBox="0 0 320 54" aria-hidden="true">
          <circle cx="8" cy="44" r="4" />
          <path d="M12 41Q160 -26 306 40" pathLength="100" />
          <path className="flight-goes" d="M150 1L164 7.6L150 14L153.4 7.6Z" />
          <circle cx="311" cy="44" r="5" />
        </svg>
        {size !== '1x1' && (
          <>
            {booked && !wide && <Next model={model} row={row} />}
            {wide ? (
              <JourneyLine
                model={model}
                row={row}
                table={false}
                open={() => model.jump({ pluginId: 'travel', id: row.id })}
              />
            ) : (
              <p className="quiet">
                {size === '2x2' && `${span(t)}. `}
                {placeWords(t, stage)}
              </p>
            )}
            {size === '2x2' &&
              model.on('packing') &&
              things.length > 0 &&
              stage.phase === 'Planning' && (
                <Meter label="Packing" ratio={packedShare(things)} detail={packingWords(things)} />
              )}
          </>
        )}
      </div>
      <Stub model={model} row={row} />
    </div>
  );
}
export function Widget({ size = '2x1' }: { size?: string }) {
  const model = useTravel();
  const { first, jump, navigate } = model;
  useDepartures(model);
  return (
    <div className="widget stack">
      <Crest
        kicker={first ? phaseLabels[model.stage(first).phase] : 'Travel'}
        title={first ? first.payload.title : 'Where next?'}
        door={first ? 'Open trip' : 'Open travel'}
        go={() => (first ? jump({ pluginId: 'travel', id: first.id }) : navigate('/p/travel'))}
      />
      {first ? (
        <Face model={model} row={first} size={size} />
      ) : (
        <p className="quiet">
          {model.ready
            ? 'A place and two dates are enough to begin.'
            : 'Still arriving on this device.'}
        </p>
      )}
    </div>
  );
}
