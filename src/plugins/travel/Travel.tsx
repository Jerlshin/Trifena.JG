import { emitCoreEvent } from '@core/automations/engine';
import { LoadMoreBar } from '@core/connections/Spaces';
import { makeItem, useItems } from '@core/data/items';
import { Related } from '@core/links/Related';
import type { Reference } from '@core/links/types';
import { featureEnabled } from '@core/plugins/live';
import { Meter } from '@core/ui/Figures';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { Comments, Sharing } from '@core/ui/Sharing';
import { Empty, Sheet, Tabs } from '@core/ui/Surface';
import {
  addDaysLocalDate as addDays,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
  isValidLocalDate,
  type LocalDateString,
} from '@shared/dates/localDate';
import { ISO_4217_CURRENCIES } from '@shared/money/minorUnits';
import { useState } from 'react';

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

function TripForm({ model, done }: { model: ReturnType<typeof useItems<Trip>>; done: () => void }) {
  const today = getTodayLocalDate(model.profile.timezone);
  const [title, setTitle] = useState('');
  const [destination, setDest] = useState('');
  const [startDate, setStart] = useState<string>(addDays(today, 14));
  const [endDate, setEnd] = useState<string>(addDays(today, 21));
  const [currency, setCurrency] = useState(model.profile.displayCurrency);
  const [preset, setPreset] = useState('International Flight');

  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !isValidLocalDate(startDate) || !isValidLocalDate(endDate)) return;
        const slug = `${destination || title}`
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 24);
        const trip: Trip = {
          title: title.trim(),
          destination: destination.trim() || title.trim(),
          startDate,
          endDate: endDate.localeCompare(startDate) >= 0 ? endDate : startDate,
          currency,
          phase: startDate <= today && endDate >= today ? 'Active' : 'Planning',
          envelopeTag: slug || 'trip',
          packing: (PACKING_PRESETS[preset] ?? []).map((label) => ({ label, packed: false })),
          bookings: [],
          body: '',
          tags: [slug || 'trip'],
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
      <div className="split">
        <label className="field">
          Destination
          <input
            maxLength={80}
            placeholder="Lisbon, Portugal"
            value={destination}
            onChange={(e) => setDest(e.target.value)}
          />
        </label>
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
      </div>
      <div className="split">
        <label className="field">
          Starts
          <input type="date" value={startDate} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="field">
          Returns
          <input type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      <label className="field">
        Starter packing list
        <select value={preset} onChange={(e) => setPreset(e.target.value)}>
          <option value="">Empty list</option>
          {Object.keys(PACKING_PRESETS).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <button type="submit" className="action primary" disabled={!title.trim()}>
        Create trip hub
      </button>
    </form>
  );
}

export function Capture({ onComplete }: { onComplete: () => void }) {
  return <TripForm model={useItems<Trip>('travel')} done={onComplete} />;
}

export function Widget() {
  const model = useItems<Trip>('travel');
  const today = getTodayLocalDate(model.profile.timezone);
  const current =
    model.items.find((t) => t.payload.phase === 'Active') ??
    [...model.items]
      .filter((t) => t.payload.phase === 'Planning')
      .sort((a, b) => a.payload.startDate.localeCompare(b.payload.startDate))[0];

  return (
    <div className="widget stack">
      <span className="eyebrow">Travel</span>
      <h2>{current ? current.payload.title : 'Next Journey'}</h2>
      {current ? (
        <>
          <span className="quiet">
            {current.payload.destination} · {format(current.payload.startDate)} –{' '}
            {format(current.payload.endDate)} · {current.payload.currency}
          </span>
          <Meter
            label="Packing"
            ratio={
              current.payload.packing.length
                ? current.payload.packing.filter((p) => p.packed).length /
                  current.payload.packing.length
                : 0
            }
            detail={`${current.payload.packing.filter((p) => p.packed).length}/${current.payload.packing.length}`}
          />
          <span className="pill accent">
            {current.payload.phase === 'Active'
              ? 'Active now'
              : `In ${Math.max(0, diff(today, current.payload.startDate))} days · #${current.payload.envelopeTag}`}
          </span>
        </>
      ) : (
        <p className="quiet">
          Plan trips with smart phases, packing checklists, and Money envelopes.
        </p>
      )}
      <button type="button" className="action" onClick={() => model.navigate('/p/travel')}>
        Open travel
      </button>
    </div>
  );
}

export default function Travel() {
  const model = useItems<Trip>('travel');
  const ctx = model.context('travel');
  const showPacking = featureEnabled(ctx.settings, 'packing', true);
  const showBookings = featureEnabled(ctx.settings, 'bookings', true);
  const [phaseTab, setPhaseTab] = useState<'Planning' | 'Active' | 'Memory'>('Planning');
  const [adding, setAdding] = useState(false);
  const [packItem, setPackItem] = useState('');
  const [bookingTitle, setBookingTitle] = useState('');
  const [bookingCode, setBookingCode] = useState('');

  const trips = model.items.filter((t) => t.payload.phase === phaseTab);

  return (
    <div className="page">
      <span className="eyebrow">{model.space.title} · Smart Trip Hubs</span>
      <div className="line">
        <h1 className="grow">Travel &amp; Packing</h1>
        <ModuleMenu pluginId="travel" />
        {model.canAdd && (
          <button type="button" className="action primary" onClick={() => setAdding(true)}>
            New trip
          </button>
        )}
      </div>
      <Tabs values={['Planning', 'Active', 'Memory'] as const} value={phaseTab} set={setPhaseTab} />

      {trips.length ? (
        <div className="stack">
          {trips.map((item) => {
            const t = item.payload;
            const packed = t.packing.filter((p) => p.packed).length;
            return (
              <section key={item.id} className="panel stack">
                <div className="line">
                  <div className="grow">
                    <h2>{t.title}</h2>
                    <span className="quiet">
                      {t.destination} · {format(t.startDate)} to {format(t.endDate)} · {t.currency}{' '}
                      · Money envelope <strong>#{t.envelopeTag}</strong>
                    </span>
                  </div>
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
                      <option value="Planning">Planning</option>
                      <option value="Active">Active</option>
                      <option value="Memory">Memory</option>
                    </select>
                  )}
                </div>

                {showPacking && (
                  <div className="stack tight">
                    <Meter
                      label="Packing checklist"
                      ratio={t.packing.length ? packed / t.packing.length : 0}
                      detail={`${packed} of ${t.packing.length}`}
                    />
                    <div className="chips">
                      {t.packing.map((p, idx) => (
                        <button
                          key={`${p.label}-${idx}`}
                          type="button"
                          className="action"
                          aria-pressed={p.packed}
                          disabled={!model.canEdit(item)}
                          onClick={() =>
                            void model.update(item, {
                              packing: t.packing.map((x, j) =>
                                j === idx ? { ...x, packed: !x.packed } : x,
                              ),
                            })
                          }
                        >
                          {p.packed ? '✓ ' : '○ '}
                          {p.label}
                        </button>
                      ))}
                    </div>
                    {model.canEdit(item) && (
                      <form
                        className="line"
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!packItem.trim()) return;
                          void model.update(item, {
                            packing: [...t.packing, { label: packItem.trim(), packed: false }],
                          });
                          setPackItem('');
                        }}
                      >
                        <input
                          className="input grow"
                          aria-label={`Add packing item for ${t.title}`}
                          placeholder="Add packing item…"
                          value={packItem}
                          onChange={(e) => setPackItem(e.target.value)}
                        />
                        <button type="submit" className="action">
                          Add
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {showBookings && (
                  <details>
                    <summary>Bookings &amp; confirmation codes ({t.bookings.length})</summary>
                    <div className="stack tight">
                      {t.bookings.map((b, i) => (
                        <div key={`${b.title}-${i}`} className="line rule">
                          <span className="pill">{b.kind}</span>
                          <strong className="grow">{b.title}</strong>
                          <span className="tabular-nums quiet">{b.code}</span>
                        </div>
                      ))}
                      {model.canEdit(item) && (
                        <form
                          className="line"
                          onSubmit={(e) => {
                            e.preventDefault();
                            if (!bookingTitle.trim()) return;
                            void model.update(item, {
                              bookings: [
                                ...t.bookings,
                                {
                                  kind: 'Flight',
                                  title: bookingTitle.trim(),
                                  code: bookingCode.trim().toUpperCase(),
                                  date: t.startDate,
                                },
                              ],
                            });
                            setBookingTitle('');
                            setBookingCode('');
                          }}
                        >
                          <input
                            className="input grow"
                            aria-label="Booking title"
                            placeholder="LH1166 · Hotel Alfama…"
                            value={bookingTitle}
                            onChange={(e) => setBookingTitle(e.target.value)}
                          />
                          <input
                            className="input w-32"
                            aria-label="Confirmation code"
                            placeholder="PNR / Ref"
                            value={bookingCode}
                            onChange={(e) => setBookingCode(e.target.value)}
                          />
                          <button type="submit" className="action">
                            Add
                          </button>
                        </form>
                      )}
                    </div>
                  </details>
                )}

                <Related id={item.id} pluginId="travel" />
                {model.canEdit(item) && (
                  <div className="line">
                    <Sharing item={item} edit={(next) => void model.save(next)} />
                    <button
                      type="button"
                      className="action ghost"
                      onClick={() => model.trash(item)}
                    >
                      Remove trip
                    </button>
                  </div>
                )}
                {(model.space.circle || item.shared) && <Comments item={item} plugin="travel" />}
              </section>
            );
          })}
        </div>
      ) : (
        <Empty>
          {phaseTab === 'Active'
            ? 'No trip active right now. Switch a planned trip to Active when you depart.'
            : phaseTab === 'Memory'
              ? 'Past trips settle here alongside your Money #trip envelope.'
              : 'Plan your next trip — tag expenses with its #envelope in Money for automatic totals.'}
        </Empty>
      )}
      <LoadMoreBar pluginId="travel" />

      {adding && (
        <Sheet title="New trip" close={() => setAdding(false)}>
          <TripForm model={model} done={() => setAdding(false)} />
        </Sheet>
      )}
    </div>
  );
}
