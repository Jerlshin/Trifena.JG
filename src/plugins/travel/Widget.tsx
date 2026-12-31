import { addDaysLocalDate as add } from '@shared/dates/localDate';
import { Meter, Stat } from '../../design-system/Figures';
import { Action } from '../../design-system/Primitives';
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
function Face({ model, row, size }: { model: Travel; row: Row; size: string }) {
  const t = row.payload;
  const stage = model.stage(row);
  const things = packingOf(t);
  const booked = model.on('bookings') && t.bookings.length > 0;
  if (size === '1x1') {
    const { phase, left, nth, of } = stage;
    if (phase === 'Active') return <Stat label={t.title} value={`Day ${nth}`} note={`of ${of}`} />;
    if (left < 1) return <Stat label={t.title} value={whenWords(t, stage)} />;
    return (
      <Stat label={t.title} value={String(left)} note={left === 1 ? 'day to go' : 'days to go'} />
    );
  }
  if (size.startsWith('4x'))
    return (
      <>
        <p className="lead">{whenWords(t, stage)}</p>
        <JourneyLine
          model={model}
          row={row}
          table={false}
          open={() => model.jump({ pluginId: 'travel', id: row.id })}
        />
      </>
    );
  return (
    <>
      <p className="lead">{whenWords(t, stage)}</p>
      {size === '2x2' && (
        <p className="quiet">
          {span(t)}. {placeWords(t, stage)}
        </p>
      )}
      {booked ? (
        <Next model={model} row={row} />
      ) : (
        size !== '2x2' && <p className="quiet">{placeWords(t, stage)}</p>
      )}
      {size === '2x2' && model.on('packing') && things.length > 0 && stage.phase === 'Planning' && (
        <Meter label="Packing" ratio={packedShare(things)} detail={packingWords(things)} />
      )}
    </>
  );
}
export function Widget({ size = '2x1' }: { size?: string }) {
  const model = useTravel();
  const { first, jump, navigate } = model;
  useDepartures(model);
  return (
    <div className="widget stack">
      <span className="eyebrow">Travel</span>
      {size !== '1x1' && <h2>{first ? first.payload.title : 'Where next?'}</h2>}
      {first && size !== '1x1' && (
        <span className="phase-stamp start" data-phase={model.stage(first).phase}>
          {phaseLabels[model.stage(first).phase]}
        </span>
      )}
      {first ? (
        <Face model={model} row={first} size={size} />
      ) : (
        <p className="quiet">
          {model.ready
            ? 'A place and two dates are enough to begin.'
            : 'Still arriving on this device.'}
        </p>
      )}
      <Action
        onClick={() => (first ? jump({ pluginId: 'travel', id: first.id }) : navigate('/p/travel'))}
      >
        {first ? 'Open trip' : 'Open travel'}
      </Action>
    </div>
  );
}
