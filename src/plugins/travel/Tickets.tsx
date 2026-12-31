import { entryId } from '@core/data/documents';
import { useShellStore } from '@core/state/shellStore';
import { cash } from '@core/ui/cash';
import { type LocalDateString as Day, isValidLocalDate } from '@shared/dates/localDate';
import {
  BedDouble,
  Car,
  Check,
  Copy,
  ExternalLink,
  MapPin,
  Plane,
  Ticket as TicketIcon,
  TrainFront,
  Utensils,
} from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import { Tick } from '../../design-system/Tick';
import {
  asKind,
  type Booking,
  begins,
  bookingTrouble,
  clockWords,
  count,
  dayGap,
  ends,
  guessClocks,
  howLong,
  isUsed,
  type Kind,
  kindNames,
  kindOf,
  kinds,
  lasting,
  listed,
  mapLink,
  moves,
  nightsOf,
  type Row,
  shortDay,
  webAddress,
} from './engine';
import { amountOf, CurrencySelect, written, ZoneSelect } from './Forms';
import type { Travel } from './store';

export const icons = {
  Flight: Plane,
  Stay: BedDouble,
  Transit: TrainFront,
  Car,
  Restaurant: Utensils,
  Activity: TicketIcon,
};
type Known = Booking & { id: string };

/** The code in type of its own. A tap copies it, and it can be selected as well. */
export function Code({ code, title, large }: { code: string; title: string; large?: boolean }) {
  const { pushToast } = useShellStore.getState();
  const [copied, say] = useState(false);
  const copy = () =>
    void navigator.clipboard.writeText(code).then(
      () => say(true),
      () => pushToast({ message: 'This could not be copied. The code can be selected.' }),
    );
  return (
    <span className="ticket-code" data-large={!!large} data-copied={copied}>
      <code>{code}</code>
      <Action
        tone={large ? 'tonal' : 'ghost'}
        onClick={copy}
        aria-label={copied ? `Copied code of ${title}` : `Copy code of ${title}`}
      >
        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        {copied ? 'Copied' : large ? 'Copy code' : ''}
      </Action>
      <span className="sr-only" role="status">
        {copied ? 'Copied' : ''}
      </span>
    </span>
  );
}
export function MapButton({ place, children }: { place: string; children?: ReactNode }) {
  return (
    <a
      className="action"
      href={mapLink(place, navigator.userAgent)}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      aria-label={`Open ${place} in a map`}
    >
      <MapPin size={16} aria-hidden="true" />
      {children ?? 'Map'}
    </a>
  );
}
export function LinkButton({ url, title }: { url?: string; title: string }) {
  const address = url && webAddress(url);
  if (!address) return null;
  const site = new URL(address).hostname.replace(/^www\./, '');
  return (
    <a
      className="action"
      href={address}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
      aria-label={`${site}, about ${title}`}
    >
      <ExternalLink size={16} aria-hidden="true" />
      {site}
    </a>
  );
}
/** "12 May, 10:05 to 12:10, Lisbon time". */
export function bookedWords(b: Booking, home: string): string {
  const kind = kindOf(b);
  const day = (d?: string) => (d && isValidLocalDate(d) ? shortDay(d) : '');
  const at = (time?: string, tz?: string) => clockWords(time, tz, home);
  const later = b.endDate && b.endDate !== b.date;
  // One clock for both ends is named once, at the end.
  const same = !!b.at && !!b.endAt && (b.endTz ?? b.tz) === b.tz;
  const from = [day(b.date), same ? b.at : at(b.at, b.tz)].filter(Boolean).join(', ');
  const to = [
    later ? day(b.endDate) : '',
    at(b.endAt, b.endTz ?? b.tz),
    later && b.endAt && moves(kind) ? dayGap(b) : '',
  ]
    .filter(Boolean)
    .join(', ');
  return to ? `${from} to ${to}` : from;
}

export function Ticket({
  model,
  row,
  booking,
  edit,
}: {
  model: Travel;
  row: Row;
  booking: Known;
  edit?: (booking: Known) => void;
}) {
  const { home, now } = model;
  const { title, code, seat, address, url, note, minor } = booking;
  const kind = kindOf(booking);
  const Icon = icons[kind];
  const used = isUsed(booking, row.payload, home, now);
  const long = moves(kind) ? lasting(booking, home) : undefined;
  const startDate = isValidLocalDate(booking.date) ? booking.date : undefined;
  const endDate =
    booking.endDate && isValidLocalDate(booking.endDate) ? booking.endDate : undefined;
  const nights = kind === 'Stay' && startDate && endDate ? nightsOf({ startDate, endDate }) : 0;
  const more = [
    long && howLong(long),
    nights > 0 && count(nights, 'night'),
    seat,
    minor !== undefined && cash(minor, booking.currency ?? row.payload.currency),
  ].filter(Boolean);
  const name = (
    <>
      <strong>{title}</strong>
      <small>{bookedWords(booking, home)}</small>
      {more.length > 0 && <small>{more.join(' · ')}</small>}
    </>
  );
  return (
    <article className="ticket" data-kind={kind} data-used={used} aria-label={title}>
      <div className="ticket-main">
        <p className="eyebrow">
          <Icon size={15} aria-hidden="true" /> {kindNames[kind]}
          {used && ' · used'}
        </p>
        {edit ? (
          <button type="button" className="entry-name" onClick={() => edit(booking)}>
            {name}
          </button>
        ) : (
          <div className="entry-name">{name}</div>
        )}
        {(address || url) && (
          <div className="line">
            {address && <MapButton place={address}>{address}</MapButton>}
            <LinkButton url={url} title={title} />
          </div>
        )}
        {note && <p className="quiet pre">{note}</p>}
      </div>
      {(code || edit) && (
        <div className="ticket-stub" data-bare={!code}>
          {code && <Code code={code} title={title} />}
          {edit && (
            <span className="ticket-used">
              <Tick
                label={`${title} is used`}
                on={used}
                set={(on) =>
                  model.change(row, (t) => ({
                    bookings: t.bookings.map((b) => (b.id === booking.id ? { ...b, used: on } : b)),
                  }))
                }
              />
              <small aria-hidden="true">Used</small>
            </span>
          )}
        </div>
      )}
    </article>
  );
}

const seats: Record<Kind, string> = {
  Flight: 'Seat',
  Stay: 'Room',
  Transit: 'Coach and seat',
  Car: 'Kind of car',
  Restaurant: 'Table, or for how many',
  Activity: 'Seat or entrance',
};
/** One booking. `save` gets it checked, and answers whether it was kept. */
export function BookingForm({
  model,
  row,
  booking,
  save,
  remove,
  action = 'Save booking',
}: {
  model: Travel;
  row: Row;
  booking?: Partial<Known>;
  save: (booking: Known) => boolean;
  remove?: () => void;
  action?: string;
}) {
  const { home, on } = model;
  const t = row.payload;
  const [id] = useState(booking?.id ?? entryId());
  const [draft, set] = useState<Omit<Known, 'id'>>(() => ({
    kind: 'Flight',
    title: '',
    code: '',
    date: t.startDate,
    ...booking,
  }));
  const currency = draft.currency ?? t.currency;
  const [price, setPrice] = useState(written(draft.minor, currency));
  const [ownClocks, chooseClocks] = useState(!!booking?.title);
  const patch = (more: Partial<Booking>) => set({ ...draft, ...more });
  const kind = kindOf(draft);
  const { tz, endTz } = ownClocks
    ? draft
    : guessClocks(t, kind, draft.date, draft.endDate ?? '', home);
  const minor = amountOf(price, currency);
  const link = draft.url?.trim();
  const next: Known = {
    ...draft,
    id,
    title: draft.title.trim(),
    code: draft.code.trim(),
    at: draft.at || undefined,
    endAt: draft.endAt || undefined,
    endDate: draft.endDate && draft.endDate !== draft.date ? draft.endDate : undefined,
    tz,
    endTz: draft.endAt || draft.endDate ? endTz : undefined,
    address: draft.address?.trim() || undefined,
    url: link ? webAddress(link) : undefined,
    seat: draft.seat?.trim() || undefined,
    note: draft.note?.trim() || undefined,
    minor: minor ?? undefined,
    currency: minor !== undefined && currency !== t.currency ? currency : undefined,
    paid: minor !== undefined && draft.paid ? true : undefined,
  };
  const trouble =
    (next.title ? bookingTrouble(next, home) : '') ||
    (minor === null ? 'The price is not an amount.' : '') ||
    (link && !next.url ? 'This does not look like a web address.' : '');
  const outside =
    isValidLocalDate(draft.date) && (draft.date < t.startDate || draft.date > t.endDate);
  const clocks = kind === 'Flight' || !!tz || !!endTz || !!t.stops?.some((s) => s.tz);
  const usual = [
    ...(t.stops ?? []).map((s) => s.tz),
    ...t.bookings.flatMap((b) => [b.tz, b.endTz]),
  ];
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (next.title && !trouble) save(next);
      }}
    >
      <Tabs values={kinds} value={kind} set={(k) => patch(asKind(k))} />
      <label className="field">
        Name
        <input
          maxLength={120}
          placeholder={kind === 'Stay' ? 'Name of the house' : 'LH1166 FRA → LIS'}
          value={draft.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      <label className="field">
        Confirmation code
        <input
          maxLength={40}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          value={draft.code}
          onChange={(e) => patch({ code: e.target.value })}
        />
      </label>
      <fieldset className="booked-when">
        <legend className="eyebrow">{begins[kind]}</legend>
        <label className="field">
          Day
          <input type="date" value={draft.date} onChange={(e) => patch({ date: e.target.value })} />
        </label>
        <label className="field">
          Time
          <input
            type="time"
            value={draft.at ?? ''}
            onChange={(e) => patch({ at: e.target.value })}
          />
        </label>
        {clocks && (
          <ZoneSelect
            label="Clock"
            home={home}
            value={tz}
            usual={usual}
            set={(value) => {
              chooseClocks(true);
              patch({ tz: value, endTz });
            }}
          />
        )}
      </fieldset>
      <fieldset className="booked-when">
        <legend className="eyebrow">{ends[kind]}</legend>
        <label className="field">
          Day
          <input
            type="date"
            value={draft.endDate ?? ''}
            onChange={(e) => patch({ endDate: (e.target.value || undefined) as Day | undefined })}
          />
        </label>
        <label className="field">
          Time
          <input
            type="time"
            value={draft.endAt ?? ''}
            onChange={(e) => patch({ endAt: e.target.value })}
          />
        </label>
        {clocks && moves(kind) && (
          <ZoneSelect
            label="Clock"
            home={home}
            value={endTz ?? tz}
            usual={usual}
            set={(value) => {
              chooseClocks(true);
              // The start may be elsewhere, so home is written down here by its name.
              const own = value ?? home;
              patch({ tz, endTz: own === (tz ?? home) ? undefined : own });
            }}
          />
        )}
      </fieldset>
      <details className="disclosure" open={!!booking?.title}>
        <summary>Address, seat, price and note</summary>
        <label className="field">
          Address
          <input
            maxLength={200}
            value={draft.address ?? ''}
            onChange={(e) => patch({ address: e.target.value })}
          />
        </label>
        <label className="field">
          {seats[kind]}
          <input
            maxLength={80}
            value={draft.seat ?? ''}
            onChange={(e) => patch({ seat: e.target.value })}
          />
        </label>
        <label className="field">
          Web page
          <input
            inputMode="url"
            maxLength={500}
            value={draft.url ?? ''}
            onChange={(e) => patch({ url: e.target.value })}
          />
        </label>
        <div className="controls">
          <label className="field">
            Price
            <input
              inputMode="decimal"
              maxLength={16}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </label>
          <CurrencySelect
            label="Price in"
            value={currency}
            set={(code) => patch({ currency: code })}
          />
        </div>
        {on('budget') && !!price.trim() && (
          <label className="check-line">
            <input
              type="checkbox"
              checked={!!draft.paid}
              onChange={(e) => patch({ paid: e.target.checked || undefined })}
            />
            <span>Paid already, so no longer counted as planned</span>
          </label>
        )}
        <label className="field">
          Note
          <textarea
            maxLength={1000}
            value={draft.note ?? ''}
            onChange={(e) => patch({ note: e.target.value })}
          />
        </label>
      </details>
      {(trouble || outside) && (
        <p className="quiet" role="status">
          {trouble || 'This day lies outside the trip. It will be shown beside it.'}
        </p>
      )}
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!next.title || !!trouble}>
          {action}
        </Action>
        {remove && (
          <Action tone="ghost" onClick={remove}>
            Remove
          </Action>
        )}
      </div>
    </form>
  );
}

const example = 'LH1166 Frankfurt (FRA) 10:05 – Lisbon (LIS) 12:10';
interface Found {
  booking: Known;
  take: boolean;
  /** It stands on this trip already. */
  known: boolean;
}
/** Reads a confirmation on the device. Whoever pasted it checks each booking before it is kept. */
export function PasteForm({ model, row, done }: { model: Travel; row: Row; done: () => void }) {
  const { home, profile } = model;
  const [text, setText] = useState('');
  const [found, setFound] = useState<Found[]>();
  const [at, open] = useState<number>();
  const [trouble, tell] = useState('');
  const { startDate, endDate, bookings } = row.payload;
  async function read() {
    tell('');
    const { readConfirmation } = await import('./confirmation').catch(() => ({
      readConfirmation: undefined,
    }));
    if (!readConfirmation)
      return tell('This part of Trifena is not on this device yet. Please try again when online.');
    const list = readConfirmation(text, {
      today: model.stage(row).day,
      home,
      currency: profile.displayCurrency,
      trip: { startDate, endDate },
    }).map((b) => {
      const known = bookings.some(
        (o) => o.date === b.date && (o.title === b.title || (!!b.code && o.code === b.code)),
      );
      return { booking: { ...b, id: entryId() }, take: !known, known };
    });
    if (!list.length)
      return tell('No day was found in this text. You can write the booking down yourself.');
    setFound(list);
  }
  const editing = at === undefined ? undefined : found?.[at];
  if (editing && found)
    return (
      <BookingForm
        key={editing.booking.id}
        model={model}
        row={row}
        booking={editing.booking}
        action="Looks right"
        save={(booking) => {
          setFound(found.map((f, i) => (i === at ? { ...f, booking, take: true } : f)));
          open(undefined);
          return true;
        }}
      />
    );
  if (found) {
    const chosen = found.filter((f) => f.take).map((f) => f.booking);
    const wrong = chosen.filter((b) => bookingTrouble(b, home));
    return (
      <div className="stack">
        <p>Please check what was read. Nothing is saved yet.</p>
        <div className="entries">
          {found.map((f, i) => (
            <div key={f.booking.id} className="entry">
              <Tick
                label={`Keep ${f.booking.title || 'this booking'}`}
                on={f.take}
                set={(take) => setFound(found.map((o, k) => (k === i ? { ...o, take } : o)))}
              />
              <button type="button" className="entry-name" onClick={() => open(i)}>
                <strong>{f.booking.title || 'Without a name'}</strong>
                <small>{bookedWords(f.booking, home)}</small>
                <small>
                  {[
                    f.known && 'On this trip already',
                    kindNames[kindOf(f.booking)],
                    f.booking.code && `Code ${f.booking.code}`,
                    f.booking.minor !== undefined &&
                      cash(f.booking.minor, f.booking.currency ?? row.payload.currency),
                    bookingTrouble(f.booking, home),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </small>
              </button>
              <Action onClick={() => open(i)} aria-label={`Check ${f.booking.title}`}>
                Check
              </Action>
            </div>
          ))}
        </div>
        <div className="sheet-actions">
          <Action
            tone="primary"
            disabled={!chosen.length || wrong.length > 0}
            onClick={() => {
              const kept = model.change(
                row,
                (t) => ({
                  bookings: [
                    ...t.bookings,
                    ...chosen.map((b) => ({
                      ...b,
                      currency: b.currency === t.currency ? undefined : b.currency,
                    })),
                  ],
                }),
                `${listed(chosen.slice(0, 2).map((b) => b.title))} added`,
              );
              if (kept) done();
            }}
          >
            {chosen.length > 1 ? `Save ${chosen.length} bookings` : 'Save booking'}
          </Action>
          <Action onClick={() => setFound(undefined)}>Back to the text</Action>
        </div>
      </div>
    );
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        void read();
      }}
    >
      <label className="field">
        Text of the confirmation
        <textarea
          maxLength={20_000}
          rows={8}
          placeholder={example}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <p className="quiet">It is read on this device. Nothing is sent, and the text is not kept.</p>
      {trouble && (
        <p className="quiet" role="status">
          {trouble}
        </p>
      )}
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!text.trim()}>
          Read it
        </Action>
      </div>
    </form>
  );
}
