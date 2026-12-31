import { wallAt } from '@shared/calendar/zones';
import { diffDaysLocalDate as diff } from '@shared/dates/localDate';
import { Clock, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { PlanForm, PlanLine } from './Days';
import { DiaryLine, Lines } from './Diary';
import {
  type Booking,
  clockWords,
  type DayEntry,
  dayGap,
  dayOrder,
  isUsed,
  kindNames,
  kindOf,
  moves,
  nextMoment,
  type Plan,
  placeWords,
  type Row,
  shortDay,
  zoneName,
} from './engine';
import { type Travel, useOnline } from './store';
import { Code, icons, LinkButton, MapButton, Ticket } from './Tickets';

type Edit = (booking: Booking & { id: string }) => void;
interface Props {
  model: Travel;
  row: Row;
  edit?: Edit;
  comment: () => void;
}
const dayWords = (days: number) =>
  days === 0 ? '' : days === 1 ? 'tomorrow' : days === -1 ? 'yesterday' : undefined;

/** One day as it happens. Whole tickets, because the code is needed at the counter. */
function Entries({
  model,
  row,
  entries,
  edit,
}: {
  model: Travel;
  row: Row;
  entries: DayEntry[];
  edit?: Edit;
}) {
  const [plan, open] = useState<Partial<Plan>>();
  const seen = new Set<string>();
  return (
    <>
      {entries.map((e) => {
        if (e.type === 'plan')
          return (
            <PlanLine
              key={e.id}
              plan={e.plan}
              actions={{ model, row, editable: model.canEdit(row), edit: open }}
            />
          );
        // A booking that begins and ends today is one ticket.
        const { booking } = e.moment;
        if (seen.has(booking.id)) return null;
        seen.add(booking.id);
        return <Ticket key={e.id} model={model} row={row} booking={booking} edit={edit} />;
      })}
      {plan && (
        <Sheet
          stowable
          title={plan.id ? 'Change plan' : 'Add to today'}
          close={() => open(undefined)}
        >
          <PlanForm model={model} row={row} plan={plan} done={() => open(undefined)} />
        </Sheet>
      )}
    </>
  );
}

/** What someone needs with a suitcase in one hand. Everything here is on the device already. */
export function Now({ model, row, edit, comment }: Props) {
  const { home, now } = model;
  const t = row.payload;
  const stage = model.stage(row);
  const online = useOnline();
  const bookings = model.on('bookings');
  const next = bookings ? nextMoment(t, home, now) : undefined;
  const rest = dayOrder(t, stage.day, home, bookings).filter((e) =>
    e.type === 'plan'
      ? model.on('plans') && !e.plan.done
      : e.moment.booking.id !== next?.booking.id && !isUsed(e.moment.booking, t, home, now),
  );
  const booking = next?.booking;
  const kind = booking && kindOf(booking);
  const Icon = kind && icons[kind];
  const ahead = next ? diff(stage.day, next.day) : 0;
  const when = dayWords(ahead) ?? (next ? shortDay(next.day) : '');
  const place = booking?.address;
  return (
    <div className="stack">
      {!online && (
        <p className="offline-ready" role="status">
          <WifiOff size={15} aria-hidden="true" />
          No connection. Everything for today is here.
        </p>
      )}
      {next && booking && kind && Icon ? (
        <section className="now-card" data-kind={kind} aria-label="Next">
          <p className="eyebrow">
            <Icon size={16} aria-hidden="true" /> {next.label}
            {when && ` ${when}`}
          </p>
          {next.at && <p className="now-time">{next.at}</p>}
          <h3>{booking.title}</h3>
          <p className="quiet">
            {[
              kindNames[kind],
              next.tz !== home && next.at ? `${zoneName(next.tz)} time` : '',
              next.edge === 'start' && moves(kind) && booking.endAt
                ? `lands ${clockWords(booking.endAt, booking.endTz ?? next.tz, home)}${
                    dayGap(booking) ? `, ${dayGap(booking)}` : ''
                  }`.replace(/^lands/, kind === 'Flight' ? 'lands' : 'arrives')
                : '',
              booking.seat,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {booking.code && (
            <div className="now-code">
              <Code large code={booking.code} title={booking.title} />
            </div>
          )}
          <div className="line">
            {place && <MapButton place={place}>{place}</MapButton>}
            <LinkButton url={booking.url} title={booking.title} />
            {edit && (
              <Action tone="ghost" onClick={() => edit(booking)}>
                Change
              </Action>
            )}
          </div>
          {booking.note && <p className="pre">{booking.note}</p>}
        </section>
      ) : (
        <section className="now-card" aria-label="Next">
          <h3>{placeWords(t, stage)}</h3>
          {bookings && <p className="quiet">Nothing else is booked.</p>}
        </section>
      )}
      <Clocks model={model} row={row} />
      <section className="stack tight" aria-label="Rest of today">
        <h3 className="eyebrow">Rest of today</h3>
        <Entries model={model} row={row} entries={rest} edit={edit} />
        {!rest.length && <p className="quiet">Nothing else for today.</p>}
      </section>
      {model.on('diary') && <DiaryLine model={model} row={row} day={stage.day} comment={comment} />}
    </div>
  );
}
/** Both clocks, as long as they differ. */
function Clocks({ model, row }: { model: Travel; row: Row }) {
  const { tz } = model.stage(row);
  const { home, now } = model;
  const [here, there] = [tz, home].map((z) => wallAt(now.getTime(), z).time);
  if (tz === home || here === there) return null;
  return (
    <p className="travel-clocks">
      <Clock size={14} aria-hidden="true" />
      {here} in {zoneName(tz)}, {there} in {zoneName(home)}
    </p>
  );
}

export function Today({ model, row, edit, comment }: Props) {
  const { home } = model;
  const t = row.payload;
  const { day } = model.stage(row);
  const [adding, add] = useState(false);
  const bookings = model.on('bookings');
  const plans = model.on('plans');
  const entries = dayOrder(t, day, home, bookings).filter((e) => e.type === 'booking' || plans);
  return (
    <section className="stack" aria-label="Today">
      <h3 className="eyebrow">Today, {shortDay(day)}</h3>
      <Entries model={model} row={row} entries={entries} edit={edit} />
      {!entries.length && <p className="quiet">Nothing is planned. That can be a plan as well.</p>}
      {plans && model.canEdit(row) && (
        <Action className="start" onClick={() => add(true)}>
          Add to today
        </Action>
      )}
      {model.on('diary') && (
        <>
          <DiaryLine model={model} row={row} day={day} comment={comment} />
          {model.space.circle && <Lines model={model} row={row} day={day} />}
        </>
      )}
      {adding && (
        <Sheet stowable title="Add to today" close={() => add(false)}>
          <PlanForm model={model} row={row} plan={{ day }} done={() => add(false)} />
        </Sheet>
      )}
    </section>
  );
}
