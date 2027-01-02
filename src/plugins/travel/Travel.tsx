import { useHandoff } from '@core/capture/handoff';
import { Tip } from '@core/guide/Tip';
import { useRoomVerbs } from '@core/layout/instruments';
import { ModuleMenu } from '@core/ui/ModuleMenu';
import { RecordFoot, useOpenRecord } from '@core/ui/Record';
import {
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  getTodayLocalDate,
} from '@shared/dates/localDate';
import { type ReactNode, useState } from 'react';
import { Action, Heading } from '../../design-system/Primitives';
import { Print } from '../../design-system/Print';
import { Empty, Sheet, Tabs } from '../../design-system/Surface';
import { useMedia } from '../../design-system/useMedia';
import { Costs } from './Costs';
import { Board } from './Days';
import { NextTime } from './Diary';
import {
  type Booking,
  bookingsOf,
  isUsed,
  momentsOf,
  moneyTags,
  type Phase,
  packingOf,
  phases,
  placeWords,
  type Row,
  span,
  stopsOf,
  whenWords,
} from './engine';
import { StartForm, TripForm } from './Forms';
import { JourneyLine, Years } from './Journeys';
import { Now, Today } from './Now';
import { Packing } from './Packing';
import { Papers } from './Papers';
import { type Travel as Model, useDepartures, useNames, useTravel } from './store';
import { BookingForm, MapButton, PasteForm, Ticket } from './Tickets';

type Known = Booking & { id: string };
type Open = 'more' | 'edit' | 'book' | 'paste' | Known;
export const phaseNames: Record<Phase, string> = {
  Planning: 'Planning',
  Active: 'On the way',
  Memory: 'Memory',
};

function Bookings({ model, row, open }: { model: Model; row: Row; open: (what: Open) => void }) {
  const t = row.payload;
  const { home, now } = model;
  const editable = model.canEdit(row);
  const order = [...new Set(momentsOf(t, home).map((m) => m.booking.id))];
  const all = bookingsOf(t).sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  const over = model.stage(row).phase === 'Memory';
  const used = over ? [] : all.filter((b) => isUsed(b, t, home, now));
  const ahead = all.filter((b) => !used.includes(b));
  const ticket = (b: Known) => (
    <Ticket key={b.id} model={model} row={row} booking={b} edit={editable ? open : undefined} />
  );
  if (!editable && !all.length) return null;
  return (
    <section aria-label="Bookings" className="stack">
      <div className="bookings-head">
        <Tip about="travel.bookings" name="bookings">
          <h3 className="eyebrow">Bookings</h3>
        </Tip>
        {editable && (
          <div className="bookings-actions">
            <Action onClick={() => open('book')}>Add booking</Action>
            {!over && <Action onClick={() => open('paste')}>Paste a confirmation</Action>}
          </div>
        )}
      </div>
      {ahead.map(ticket)}
      {!all.length && (
        <p className="quiet">
          Flights, rooms, tables. Their codes stay readable without a connection.
        </p>
      )}
      {used.length > 0 && (
        <details className="disclosure">
          <summary>Used · {used.length}</summary>
          {used.map(ticket)}
        </details>
      )}
    </section>
  );
}
/** One tap opens each place in the map of the device. */
function Places({ row }: { row: Row }) {
  const places = [...new Set(stopsOf(row.payload).map((s) => s.place))].filter(Boolean);
  return (
    <section aria-label="Maps" className="stack tight">
      <h3 className="eyebrow">Maps</h3>
      <div className="line">
        {places.map((place) => (
          <MapButton key={place} place={place}>
            {place}
          </MapButton>
        ))}
      </div>
    </section>
  );
}

/** Everything about the trip itself, and who sees it. */
function Details({ model, row, open }: { model: Model; row: Row; open: (what?: Open) => void }) {
  const t = row.payload;
  const hand = useHandoff('travel');
  const editable = model.canEdit(row);
  const { tz } = model.stage(row);
  const { title, body, startDate, endDate, tags } = t;
  const countdown = hand('rhythm', { title, day: startDate, endDay: endDate, tags }, row);
  return (
    <>
      <dl className="facts">
        <dt>Where</dt>
        <dd>{t.destination}</dd>
        <dt>When</dt>
        <dd>{span(t)}</dd>
        <dt>Currency</dt>
        <dd>{t.currency}</dd>
        <dt>Tag for spending</dt>
        <dd>
          {moneyTags(t)
            .map((tag) => `#${tag}`)
            .join(', ')}
        </dd>
      </dl>
      {editable && (
        <label className="field">
          Where this trip stands
          <select
            value={t.phaseSet ? t.phase : ''}
            onChange={(e) => model.stand(row, (e.target.value || undefined) as Phase | undefined)}
          >
            <option value="">By its days</option>
            {phases.map((p) => (
              <option key={p} value={p}>
                {phaseNames[p]}
              </option>
            ))}
          </select>
        </label>
      )}
      {body && <p className="record-text">{body}</p>}
      <Places row={row} />
      {countdown && getTodayLocalDate(tz, model.now) < startDate && (
        <Action className="start" onClick={countdown}>
          Put it in Time
        </Action>
      )}
      <RecordFoot
        model={model}
        item={row}
        plugin="travel"
        edit={() => open('edit')}
        close={() => open(undefined)}
      />
    </>
  );
}

const phoneTabs = {
  Planning: ['Days', 'Bookings', 'Packing', 'Money'],
  Active: ['Now', 'Today', 'Packing', 'All'],
} as const;
type Tab = (typeof phoneTabs)[keyof typeof phoneTabs][number];

function Journey({
  model,
  row,
  tab: chosen,
  setTab,
  stay,
}: {
  model: Model;
  row: Row;
  tab?: Tab;
  /** Whatever changes in a sheet, also where the trip stands, this one remains on the page. */
  stay: () => void;
  setTab: (tab: Tab) => void;
}) {
  const wide = useMedia('(min-width: 768px)');
  const roomy = useMedia('(min-width: 1241px)');
  const [what, show] = useState<Open>();
  const open = (next?: Open) => {
    if (next) stay();
    show(next);
  };
  const t = row.payload;
  const { on } = model;
  const stage = model.stage(row);
  const { phase, left } = stage;
  const editable = model.canEdit(row);
  const [bookings, packing, plans, diary] = [
    on('bookings'),
    on('packing'),
    on('plans'),
    on('diary'),
  ];
  const booked = what && typeof what === 'object' ? what : undefined;
  const edit = editable && bookings ? open : undefined;
  const comment = () => open('more');

  // One element each, placed by the size of the screen and by where the trip stands.
  const parts = {
    tickets: bookings && <Bookings model={model} row={row} open={open} />,
    packing: packing && <Packing model={model} row={row} />,
    money: on('budget') && <Costs model={model} row={row} edit={() => open('edit')} />,
    papers: on('papers') && <Papers model={model} row={row} />,
    line: (stopsOf(t).length > 1 || (bookings && t.bookings.length > 0)) && (
      <JourneyLine
        model={model}
        row={row}
        open={edit && ((id) => open(bookingsOf(t).find((b) => b.id === id)))}
      />
    ),
    now: <Now model={model} row={row} edit={edit} comment={comment} />,
  };
  const spine = bookings || plans || diary;
  const maps = <Places row={row} />;

  const has: Partial<Record<Tab, boolean>> = {
    Days: spine,
    Bookings: bookings,
    Packing: packing,
    Money: on('budget') || on('papers'),
    Now: true,
    Today: plans || diary || bookings,
    All: true,
  };
  let tabs: Tab[] = phase === 'Memory' ? [] : phoneTabs[phase].filter((tab) => has[tab]);
  // In the last two days before a trip the bag is what someone comes here for.
  if (phase === 'Planning' && left >= 0 && left <= 2 && packing)
    tabs = ['Packing', ...tabs.filter((tab) => tab !== 'Packing')];
  const tab = chosen && tabs.includes(chosen) ? chosen : tabs[0];

  function layout({ ideas, days }: { ideas: ReactNode; days: ReactNode }) {
    const spineOf = spine && days;
    if (phase === 'Memory')
      return (
        <div className="trip-table">
          <div className="stack">
            {t.body && <p className="record-text memory">{t.body}</p>}
            {spineOf}
          </div>
          <div className="stack">
            {packing && <NextTime model={model} row={row} />}
            {parts.money}
            {parts.tickets}
            {packing && packingOf(t).length > 0 && (
              <details className="disclosure">
                <summary>What was in the bag</summary>
                {parts.packing}
              </details>
            )}
          </div>
        </div>
      );
    if (!wide)
      return (
        <div className="stack">
          {tabs.length > 1 && tab && <Tabs values={tabs} value={tab} set={setTab} />}
          {tab === 'Now' && parts.now}
          {tab === 'Today' && <Today model={model} row={row} edit={edit} comment={comment} />}
          {tab === 'Packing' && parts.packing}
          {tab === 'Bookings' && (
            <>
              {parts.tickets}
              {maps}
            </>
          )}
          {tab === 'Money' && (
            <>
              {parts.money}
              {parts.papers}
            </>
          )}
          {tab === 'Days' && (
            <>
              {parts.line}
              {ideas}
              {spineOf}
            </>
          )}
          {tab === 'All' && (
            <>
              {parts.line}
              {spineOf}
              {ideas}
              {parts.tickets}
              {parts.money}
              {parts.papers}
              {maps}
            </>
          )}
        </div>
      );
    if (phase === 'Active')
      return (
        <div className="trip-table">
          <div className="stack">
            {parts.now}
            {parts.line}
            {spineOf}
          </div>
          <div className="stack">
            {parts.packing}
            {ideas}
            {parts.tickets}
            {parts.money}
            {parts.papers}
            {maps}
          </div>
        </div>
      );
    const planning = (
      <>
        {parts.money}
        {parts.tickets}
        {parts.papers}
        {maps}
      </>
    );
    return (
      <>
        {parts.line}
        <div className={roomy ? 'planning-table' : 'trip-table'}>
          {roomy && (
            <div className="stack">
              {ideas}
              {parts.packing}
            </div>
          )}
          <div className="stack">{spineOf || (!roomy && parts.packing)}</div>
          <div className="stack">
            {!roomy && ideas}
            {!roomy && spineOf && parts.packing}
            {planning}
          </div>
        </div>
      </>
    );
  }
  // With a suitcase in one hand the cover makes room for what comes next.
  const slim = !wide && phase === 'Active';
  return (
    <article className="journey" data-phase={phase} data-slim={slim} aria-label={t.title}>
      <header>
        <div className="grow">
          {!slim && (
            <div className="journey-kicker">
              <span className="phase-stamp" data-phase={phase}>
                {phaseNames[phase]}
              </span>
              <p className="eyebrow">
                {t.destination === t.title ? span(t) : `${t.destination} · ${span(t)}`}
              </p>
            </div>
          )}
          <h2>{t.title}</h2>
          <p className="lead">{whenWords(t, stage)}</p>
          {!slim && <p className="quiet">{placeWords(t, stage)}</p>}
        </div>
        {!slim && <Print motif="boat" />}
        <div className="line">
          <Action onClick={() => open('more')}>Trip details</Action>
          {editable && !slim && (
            <Action tone="ghost" onClick={() => open('edit')}>
              Edit
            </Action>
          )}
        </div>
      </header>
      <Board model={model} row={row} open={edit}>
        {layout}
      </Board>
      {what && (
        <Sheet
          stowable={what !== 'more'}
          title={
            what === 'more'
              ? t.title
              : what === 'edit'
                ? `Edit ${t.title}`
                : what === 'paste'
                  ? 'Paste a confirmation'
                  : what === 'book'
                    ? 'Add booking'
                    : 'Change booking'
          }
          close={() => open(undefined)}
        >
          {what === 'more' && <Details model={model} row={row} open={open} />}
          {what === 'edit' && <TripForm model={model} item={row} done={() => open(undefined)} />}
          {what === 'paste' && <PasteForm model={model} row={row} done={() => open(undefined)} />}
          {(what === 'book' || booked) && (
            <BookingForm
              key={booked?.id ?? 'new'}
              model={model}
              row={row}
              booking={booked}
              save={(booking) => {
                const kept = model.change(row, ({ bookings: list }) => ({
                  bookings: booked
                    ? list.map((b) => (b.id === booking.id ? booking : b))
                    : [...list, booking],
                }));
                if (kept) open(undefined);
                return kept;
              }}
              remove={
                booked &&
                (() => {
                  model.change(
                    row,
                    ({ bookings: list }) => ({ bookings: list.filter((b) => b.id !== booked.id) }),
                    `${booked.title} removed`,
                  );
                  open(undefined);
                })
              }
            />
          )}
        </Sheet>
      )}
    </article>
  );
}

/** Days after a trip in which its page still comes first when no other trip is planned. */
const justHome = 14;
export default function Travel() {
  const model = useTravel();
  const { active, open, missing } = useOpenRecord(model, 'travel');
  const [adding, add] = useState(false);
  const [tab, setTab] = useState<Tab>();
  const { trips, stage, first } = model;
  const today = getTodayLocalDate(model.home, model.now);
  // Nothing ahead: whoever has just come home still finds the trip to finish its page.
  const home = trips.filter((r) => {
    const days = diff(r.payload.endDate, today);
    return stage(r).phase === 'Memory' && days >= 0 && days <= justHome;
  });
  const shown = active ?? (missing ? undefined : (first ?? home.at(-1)));
  useDepartures(model);
  useNames(model, shown);
  const ahead = trips.filter((r) => r.id !== shown?.id && stage(r).phase !== 'Memory');
  const been = trips.filter((r) => stage(r).phase !== 'Planning');
  const visit = (id?: string) => {
    setTab(undefined);
    open(id);
    window.scrollTo({ top: 0 });
  };
  const phase = shown && stage(shown).phase;
  /** The tab on a phone, the part of the page elsewhere. */
  const show = (next: Tab, part: string) => () => {
    setTab(next);
    requestAnimationFrame(() =>
      document.querySelector(`.journey [aria-label="${part}"]`)?.scrollIntoView({ block: 'start' }),
    );
  };
  useRoomVerbs([
    phase === 'Active' && ['Today on this trip', show('Now', 'Next')],
    phase === 'Planning' && model.on('packing') && ['Pack', show('Packing', 'Packing')],
    model.canAdd && ['New trip', () => add(true)],
    phase === 'Active' && model.on('packing') && ['Packing list', show('Packing', 'Packing')],
  ]);
  return (
    <div className="page broad showcase">
      <Heading
        room="travel"
        title="Travel"
        kicker={`${model.space.title} · ${format(today)}`}
        tip={<Tip about="travel.room" name="Travel" />}
      >
        <ModuleMenu pluginId="travel" />
        {model.canAdd && trips.length > 0 && (
          <Action tone="primary" onClick={() => add(true)}>
            New trip
          </Action>
        )}
      </Heading>
      <div className="page-stock">
        {missing && <p className="quiet">This trip is not here any more.</p>}
        {shown ? (
          <Journey
            key={shown.id}
            model={model}
            row={shown}
            tab={tab}
            setTab={setTab}
            stay={() => open(shown.id)}
          />
        ) : (
          (model.ready || trips.length > 0) && (
            <Empty motif="swallows">
              <h2>{model.canAdd ? 'Where next?' : 'No trip is planned here.'}</h2>
              {model.canAdd && <StartForm model={model} done={visit} />}
            </Empty>
          )
        )}
        {ahead.length > 0 && (
          <section className="chapter" aria-label="Other trips">
            <h2>
              {ahead.some((r) => stage(r).phase === 'Active') ? 'Your other trips' : 'Also ahead'}
            </h2>
            <div className="entries">
              {ahead.map((r) => (
                <div key={r.id} className="entry">
                  <button type="button" className="entry-name" onClick={() => visit(r.id)}>
                    <strong>{r.payload.title}</strong>
                    <small>{span(r.payload)}</small>
                  </button>
                  <span className="quiet">{whenWords(r.payload, stage(r))}</span>
                </div>
              ))}
            </div>
          </section>
        )}
        <Years model={model} trips={been} open={visit} />
      </div>
      {adding && (
        <Sheet stowable title="New trip" close={() => add(false)}>
          <TripForm
            model={model}
            done={(id) => {
              add(false);
              if (id) visit(id);
            }}
          />
        </Sheet>
      )}
    </div>
  );
}
