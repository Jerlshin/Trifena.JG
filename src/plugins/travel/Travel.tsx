import { emitCoreEvent } from '@core/automations/engine';
import { LoadMoreBar } from '@core/connections/Spaces';
import { type Item, makeItem, useItems } from '@core/data/items';
import { turns, useRoomVerbs } from '@core/layout/instruments';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import {
  addDaysLocalDate as addDays,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { X } from 'lucide-react';
import { useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { QuickAdd } from '../../design-system/Fields';
import { Meter } from '../../design-system/Figures';
import { Action, Heading } from '../../design-system/Primitives';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';

export interface Trip {
  title: string;
  destination: string;
  startDate: LocalDateString;
  endDate: LocalDateString;
  currency: string;
  phase: 'Planning' | 'Active' | 'Memory';
  envelopeTag: string;
  packing: Array<{ label: string; packed: boolean }>;
  bookings: Array<{
    kind: 'Flight' | 'Stay' | 'Transit' | 'Activity';
    title: string;
    code: string;
    date: string;
  }>;
  body: string;
  areaId?: string;
  tags: string[];
  links: Reference[];
  activity: Record<string, number>;
}

const PACKING_PRESETS: Record<string, string[]> = {
  'Weekend Carry-On': [
    'Passport / ID',
    'Charger & cable',
    'Toiletries',
    '2 outfits',
    'Water bottle',
  ],
  'International Flight': [
    'Passport & visa',
    'Universal adapter',
    'Travel card & local cash',
    'Medications',
    'Headphones',
    'Rain layer',
  ],
};

const phases = ['Planning', 'Active', 'Memory'] as const;
const bookingKinds = ['Flight', 'Stay', 'Transit', 'Activity'] as const;
type Row = Item<Trip>;

function useTravel() {
  const model = useItems<Trip>('travel');
  const trips = [...model.items].sort((a, b) =>
    a.payload.startDate.localeCompare(b.payload.startDate),
  );
  return { ...model, today: getTodayLocalDate(model.profile.timezone), trips };
}
type Model = ReturnType<typeof useTravel>;
const span = (t: Trip) =>
  t.startDate === t.endDate
    ? format(t.startDate, undefined, { dateStyle: 'medium' })
    : `${format(t.startDate, undefined, { day: 'numeric', month: 'short' })} to ${format(t.endDate, undefined, { dateStyle: 'medium' })}`;
const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
function when(t: Trip, today: LocalDateString) {
  if (today < t.startDate) return `${count(diff(today, t.startDate), 'day')} to go`;
  if (today > t.endDate) return `${count(diff(t.startDate, t.endDate) + 1, 'day')} away`;
  return `Day ${diff(t.startDate, today) + 1} of ${diff(t.startDate, t.endDate) + 1}`;
}

function TripForm({ model, item, done }: { model: Model; item?: Row; done: () => void }) {
  const { today } = model;
  const [opened] = useState(item);
  const old = opened?.payload;
  const [title, setTitle] = useState(old?.title ?? '');
  const [destination, setDest] = useState(old?.destination ?? '');
  const [startDate, setStart] = useState<string>(old?.startDate ?? addDays(today, 14));
  const [endDate, setEnd] = useState<string>(old?.endDate ?? addDays(today, 21));
  const [currency, setCurrency] = useState(old?.currency ?? model.profile.displayCurrency);
  const [preset, setPreset] = useState('International Flight');
  const [body, setBody] = useState(old?.body ?? '');
  const valid = !!title.trim() && isValidLocalDate(startDate) && isValidLocalDate(endDate);

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !isValidLocalDate(startDate) || !isValidLocalDate(endDate)) return;
        const facts = {
          title: title.trim(),
          destination: destination.trim() || title.trim(),
          startDate,
          endDate: endDate.localeCompare(startDate) < 0 ? startDate : endDate,
          currency,
          body: body.trim(),
        };
        if (opened && old) {
          if (model.edit(opened, { ...opened, payload: { ...old, ...facts } })) done();
          return;
        }
        const slug =
          facts.destination
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, '-')
            .replace(/^-|-$/g, '')
            .slice(0, 24) || 'trip';
        const trip: Trip = {
          ...facts,
          phase: startDate <= today && endDate >= today ? 'Active' : 'Planning',
          envelopeTag: slug,
          packing: (PACKING_PRESETS[preset] ?? []).map((label) => ({ label, packed: false })),
          bookings: [],
          tags: [slug],
          links: [],
          activity: { [today]: 1 },
        };
        void model.save(makeItem(model.uid, trip, !model.mine));
        done();
      }}
    >
      <label className="field">
        Trip title
        <input
          required
          maxLength={80}
          placeholder="Lisbon in Spring"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <label className="field">
        Destination
        <input
          maxLength={80}
          placeholder="Lisbon, Portugal"
          value={destination}
          onChange={(e) => setDest(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          Starts
          <input type="date" value={startDate} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field">
          Returns
          <input type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      <div className="controls">
        <label className="field">
          Local currency
          <select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {Object.values(ISO_4217_CURRENCIES).map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.name}
              </option>
            ))}
          </select>
        </label>
        {!item && (
          <label className="field">
            Starter packing list
            <select value={preset} onChange={(e) => setPreset(e.target.value)}>
              <option value="">Empty list</option>
              {Object.keys(PACKING_PRESETS).map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
        )}
      </div>
      <label className="field">
        Notes, or how it was
        <textarea maxLength={3000} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!valid}>
          {item ? 'Save trip' : 'Create trip hub'}
        </Action>
      </div>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <TripForm model={useTravel()} done={onComplete} />;
}

function Packed({ trip }: { trip: Trip }) {
  const packed = trip.packing.filter((p) => p.packed).length;
  return (
    <Meter
      label="Packing"
      ratio={trip.packing.length ? packed / trip.packing.length : 0}
      detail={`${packed} of ${trip.packing.length}`}
    />
  );
}
export function Widget() {
  const model = useTravel();
  const trip = (
    model.trips.find((t) => t.payload.phase === 'Active') ??
    model.trips.find((t) => t.payload.phase === 'Planning')
  )?.payload;
  return (
    <div className="widget stack">
      <span className="eyebrow">Travel</span>
      <h2>{trip ? trip.title : 'Next Journey'}</h2>
      {trip ? (
        <>
          <p className="quiet">
            {trip.destination} · {span(trip)}
          </p>
          <p className="lead">{when(trip, model.today)}</p>
          {trip.packing.length > 0 && <Packed trip={trip} />}
        </>
      ) : (
        <p className="quiet">Plan trips with an itinerary, a packing list and a Money envelope.</p>
      )}
      <Action onClick={() => model.navigate('/p/travel')}>Open travel</Action>
    </div>
  );
}

function BookingForm({ model, item, done }: { model: Model; item: Row; done: () => void }) {
  const [kind, setKind] = useState<Trip['bookings'][number]['kind']>('Flight');
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [date, setDate] = useState<string>(item.payload.startDate);
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !isValidLocalDate(date)) return;
        void model.update(item, {
          bookings: [
            ...item.payload.bookings,
            { kind, title: title.trim(), code: code.trim().toUpperCase(), date },
          ],
        });
        done();
      }}
    >
      <Tabs values={bookingKinds} value={kind} set={setKind} />
      <label className="field">
        Booking title
        <input
          required
          maxLength={120}
          placeholder="LH1166 · Hotel Alfama…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          Date
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="field">
          Confirmation code
          <input
            maxLength={40}
            placeholder="PNR / Ref"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </label>
      </div>
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!title.trim() || !isValidLocalDate(date)}>
          Save booking
        </Action>
      </div>
    </form>
  );
}

function Itinerary({ model, item }: { model: Model; item: Row }) {
  const [adding, setAdding] = useState(false);
  const { bookings, startDate } = item.payload;
  const editable = model.canEdit(item);
  const days = new Map<LocalDateString, { booking: Trip['bookings'][number]; at: number }[]>();
  for (const { booking, at, day } of bookings
    .map((booking, at) => ({
      booking,
      at,
      day: isValidLocalDate(booking.date) ? booking.date : startDate,
    }))
    .sort((a, b) => a.day.localeCompare(b.day)))
    days.set(day, [...(days.get(day) ?? []), { booking, at }]);
  return (
    <section aria-label="Itinerary" className="stack">
      <div className="chapter-line">
        <h3 className="eyebrow">Itinerary</h3>
        {editable && <Action onClick={() => setAdding(true)}>Add booking</Action>}
      </div>
      {days.size ? (
        <div className="itinerary-days">
          {[...days].map(([day, rows]) => (
            <Dated key={day} day={day} today={model.today}>
              {rows.map(({ booking, at }) => (
                <div key={at} className="entry">
                  <span className="entry-name">
                    <strong>{booking.title}</strong>
                    <small>{booking.kind}</small>
                  </span>
                  {booking.code && <code className="booking-code">{booking.code}</code>}
                  {editable && (
                    <Action
                      tone="ghost"
                      aria-label={`Remove booking ${booking.title}`}
                      onClick={() =>
                        void model.update(item, { bookings: bookings.filter((_, i) => i !== at) })
                      }
                    >
                      <X size={16} aria-hidden="true" />
                    </Action>
                  )}
                </div>
              ))}
            </Dated>
          ))}
        </div>
      ) : (
        <p className="quiet">No bookings yet. Codes stay readable here when you are offline.</p>
      )}
      {adding && (
        <Sheet stowable title="Add booking" close={() => setAdding(false)}>
          <BookingForm model={model} item={item} done={() => setAdding(false)} />
        </Sheet>
      )}
    </section>
  );
}
function Packing({ model, item }: { model: Model; item: Row }) {
  const { packing, title } = item.payload;
  const editable = model.canEdit(item);
  return (
    <section aria-label="Packing" className="leaf packing-folio">
      <Packed trip={item.payload} />
      {packing.length > 0 && (
        <div>
          {packing.map((p, at) => (
            <TickRow
              key={`${p.label}-${at}`}
              label={p.label}
              on={p.packed}
              disabled={!editable}
              set={(packed) =>
                void model.update(item, {
                  packing: packing.map((x, i) => (i === at ? { ...x, packed } : x)),
                })
              }
            />
          ))}
        </div>
      )}
      {editable && (
        <QuickAdd
          label={`Add packing item for ${title}`}
          placeholder="Rain layer, sketchbook…"
          add={(label) =>
            void model.update(item, { packing: [...packing, { label, packed: false }] })
          }
        />
      )}
    </section>
  );
}

function Journey({ model, item }: { model: Model; item: Row }) {
  const { settings } = model.context('travel');
  const [open, setOpen] = useState<'edit' | 'more'>();
  const t = item.payload;
  const memory = t.phase === 'Memory';
  const packing = featureEnabled(settings, 'packing', true) && !memory;
  const bookings = featureEnabled(settings, 'bookings', true);
  return (
    <article className="journey" data-phase={t.phase}>
      <header>
        <div className="grow">
          <p className="eyebrow">
            {t.destination} · {span(t)}
          </p>
          <h2>{t.title}</h2>
          <p className="lead">{when(t, model.today)}</p>
        </div>
        <div className="line">
          {model.canEdit(item) && (
            <select
              className="input"
              aria-label={`Phase for ${t.title}`}
              value={t.phase}
              onChange={(e) => {
                const phase = e.target.value as Trip['phase'];
                void model.update(item, { phase });
                emitCoreEvent({
                  event: 'trip.phase_changed',
                  pluginId: 'travel',
                  itemId: item.id,
                  data: { phase, title: t.title },
                });
              }}
            >
              {phases.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          )}
          <Action onClick={() => setOpen('more')}>Trip details</Action>
        </div>
      </header>
      {t.body && <p className="record-text memory">{t.body}</p>}
      {packing && bookings ? (
        <div className="spread">
          <Itinerary model={model} item={item} />
          <Packing model={model} item={item} />
        </div>
      ) : (
        <>
          {bookings && <Itinerary model={model} item={item} />}
          {packing && <Packing model={model} item={item} />}
        </>
      )}
      {open && (
        <Sheet stowable title={t.title} close={() => setOpen(undefined)}>
          {open === 'edit' ? (
            <TripForm model={model} item={item} done={() => setOpen('more')} />
          ) : (
            <>
              <dl className="facts">
                <dt>Where</dt>
                <dd>{t.destination}</dd>
                <dt>When</dt>
                <dd>{span(t)}</dd>
                <dt>Currency</dt>
                <dd>{t.currency}</dd>
                <dt>Money envelope</dt>
                <dd>#{t.envelopeTag}</dd>
              </dl>
              <p className="quiet">
                Tag spending in Money with #{t.envelopeTag} to keep this trip’s total together.
              </p>
              {memory && t.packing.length > 0 && <Packing model={model} item={item} />}
              <RecordFoot
                model={model}
                item={item}
                plugin="travel"
                edit={() => setOpen('edit')}
                close={() => setOpen(undefined)}
              />
            </>
          )}
        </Sheet>
      )}
    </article>
  );
}

const nothing = {
  Planning:
    'Plan your next trip here. Tag spending with its envelope in Money for a running total.',
  Active: 'No trip under way. Switch a planned trip to Active when you leave.',
  Memory: 'Past trips settle here, with their bookings and what you wrote about them.',
};
const emptyHeadings = {
  Planning: 'Where to next?',
  Active: 'No journey under way.',
  Memory: 'Past journeys settle here.',
};
export default function Travel() {
  const model = useTravel();
  const { active, open } = useOpenRecord(model, 'travel');
  const [chosen, setPhase] = useState<Trip['phase']>();
  const [adding, setAdding] = useState(false);
  // Whatever is under way comes first until another phase is picked.
  const phase =
    chosen ??
    active?.payload.phase ??
    (model.trips.some((t) => t.payload.phase === 'Active') ? 'Active' : 'Planning');
  const trips = model.trips.filter((t) => t.payload.phase === phase);
  if (phase === 'Memory') trips.reverse();
  const shown = trips.find((t) => t.id === active?.id) ?? trips[0];
  const others = trips.filter((t) => t !== shown);

  useRoomVerbs([model.canAdd && ['New trip', () => setAdding(true)], ...turns(phases, setPhase)]);
  return (
    <div className="page broad showcase">
      <Heading title="Travel" kicker={`${model.space.title} · ${format(model.today)}`}>
        <ModuleMenu pluginId="travel" />
        {model.canAdd && (
          <Action tone="primary" onClick={() => setAdding(true)}>
            New trip
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        <Tabs values={phases} value={phase} set={setPhase} />
        {shown ? (
          <Journey key={shown.id} model={model} item={shown} />
        ) : (
          <Empty motif="boat">
            <h2>{emptyHeadings[phase]}</h2>
            <p>{nothing[phase]}</p>
            {phase === 'Planning' && model.canAdd && (
              <Action tone="tonal" onClick={() => setAdding(true)}>
                Plan a trip
              </Action>
            )}
          </Empty>
        )}
        {others.length > 0 && (
          <section className="chapter">
            <h2>{phase === 'Memory' ? 'Earlier journeys' : 'Also ahead'}</h2>
            <div className="entries">
              {others.map((t) => (
                <div key={t.id} className="entry">
                  <button
                    type="button"
                    className="entry-name"
                    onClick={() => {
                      setPhase(phase);
                      open(t.id);
                      window.scrollTo({ top: 0 });
                    }}
                  >
                    <strong>{t.payload.title}</strong>
                    <small>
                      {t.payload.destination} · {span(t.payload)}
                    </small>
                  </button>
                  <span className="quiet">{when(t.payload, model.today)}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        <LoadMoreBar pluginId="travel" />
      </div>
      {adding && (
        <Sheet stowable title="New trip" close={() => setAdding(false)}>
          <TripForm model={model} done={() => setAdding(false)} />
        </Sheet>
      )}
    </div>
  );
}
