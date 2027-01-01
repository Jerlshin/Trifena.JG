import { linksOf } from '@core/capture/handoff';
import { entryId } from '@core/data/documents';
import { makeItem } from '@core/data/items';
import type { HandoffDraft } from '@core/plugins/types';
import { normalizeTag } from '@core/taxonomy/areas';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  getTodayLocalDate,
  isValidLocalDate,
} from '@shared/dates/localDate';
import {
  createMoney,
  formatMinorToPlainDecimal,
  ISO_4217_CURRENCIES,
  parseAmountInput,
} from '@shared/money/minorUnits';
import { useState } from 'react';
import { Action } from '../../design-system/Primitives';
import {
  addThings,
  count,
  dateTrouble,
  moneyTags,
  newTrip,
  type Row,
  retagged,
  type Stop,
  shifted,
  starters,
  type Trip,
  tagFor,
  takenTags,
  zoneName,
} from './engine';
import { type Travel, useTravel } from './store';

let zones: string[] | undefined;
const allZones = () => {
  zones ??=
    (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('timeZone') ??
    [];
  return zones;
};
/** The clock of a place. Nothing chosen means the one at home. */
export function ZoneSelect({
  label,
  value,
  set,
  home,
  usual = [],
}: {
  label: string;
  value?: string;
  set: (tz?: string) => void;
  home: string;
  /** Clocks this trip knows already. */
  usual?: readonly (string | undefined)[];
}) {
  const near = [...new Set([value, ...usual])].filter((z): z is string => !!z && z !== home);
  return (
    <label className="field">
      {label}
      <select
        value={value && value !== home ? value : ''}
        onChange={(e) => set(e.target.value || undefined)}
      >
        <option value="">{zoneName(home)}, as at home</option>
        {near.map((z) => (
          <option key={z} value={z}>
            {zoneName(z)}
          </option>
        ))}
        <optgroup label="All clocks">
          {allZones()
            .filter((z) => z !== home && !near.includes(z))
            .map((z) => (
              <option key={z} value={z}>
                {z.replaceAll('_', ' ')}
              </option>
            ))}
        </optgroup>
      </select>
    </label>
  );
}
export function CurrencySelect({
  label,
  value,
  set,
}: {
  label: string;
  value: string;
  set: (code: string) => void;
}) {
  return (
    <label className="field">
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {Object.values(ISO_4217_CURRENCIES).map((c) => (
          <option key={c.code} value={c.code}>
            {c.code} · {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}
/** Whole minor units, nothing for an empty field, or null for something that is no amount. */
export function amountOf(raw: string, currency: string): number | undefined | null {
  if (!raw.trim()) return undefined;
  try {
    const { minorUnits } = parseAmountInput(raw, currency);
    return minorUnits >= 0 ? minorUnits : null;
  } catch {
    return null;
  }
}
export const written = (minor: number | undefined, currency: string) =>
  minor === undefined ? '' : formatMinorToPlainDecimal(createMoney(minor, currency));

/** Place and two dates are enough to begin. */
export function StartForm({ model, done }: { model: Travel; done?: (id: string) => void }) {
  const today = getTodayLocalDate(model.home);
  const [place, setPlace] = useState('');
  const [startDate, setStart] = useState<string>('');
  const [endDate, setEnd] = useState<string>('');
  const trouble = startDate && endDate ? dateTrouble(startDate, endDate) : '';
  const ready = !!place.trim() && !!startDate && !!endDate && !trouble;
  return (
    <form
      className="stack where-next"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        const facts = {
          title: place.trim(),
          destination: place.trim(),
          startDate: startDate as Day,
          endDate: endDate as Day,
          currency: model.profile.displayCurrency,
        };
        const item = makeItem(
          model.uid,
          newTrip(facts, today, takenTags(model.trips)),
          !model.mine,
        );
        if (model.save(item)) done?.(item.id);
      }}
    >
      <label className="field">
        Place
        <input maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} />
      </label>
      <div className="controls">
        <label className="field">
          First day
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              setStart(e.target.value);
              if (!endDate || endDate < e.target.value) setEnd(e.target.value);
            }}
          />
        </label>
        <label className="field">
          Last day
          <input
            type="date"
            min={startDate}
            value={endDate}
            onChange={(e) => setEnd(e.target.value)}
          />
        </label>
      </div>
      {trouble && <p className="quiet">{trouble}</p>}
      <div className="form-end">
        <Action type="submit" tone="primary" disabled={!ready}>
          Plan this trip
        </Action>
      </div>
    </form>
  );
}

type StopDraft = Omit<Stop, 'from' | 'to'> & { from: string; to: string };
function stopTrouble(stops: readonly StopDraft[], startDate: string, endDate: string): string {
  for (const s of stops) {
    const name = s.place.trim();
    if (!name) return 'Please give every place a name.';
    if (!isValidLocalDate(s.from) || !isValidLocalDate(s.to)) return `When are you in ${name}?`;
    if (s.to < s.from) return `${name} ends before it begins.`;
    if (s.from < startDate || s.to > endDate) return `${name} lies outside the days of the trip.`;
  }
  return '';
}
function Stops({
  stops,
  set,
  home,
  startDate,
  endDate,
  destination,
}: {
  stops: StopDraft[];
  set: (stops: StopDraft[]) => void;
  home: string;
  startDate: string;
  endDate: string;
  destination: string;
}) {
  const patch = (id: string, more: Partial<StopDraft>) =>
    set(stops.map((s) => (s.id === id ? { ...s, ...more } : s)));
  const next = (): StopDraft => ({
    id: entryId(),
    place: stops.length ? '' : (destination.split(',')[0] ?? '').trim(),
    from: stops.at(-1)?.to ?? startDate,
    to: endDate,
    tz: stops.at(-1)?.tz,
  });
  return (
    <section className="stack tight" aria-label="Places">
      <h3 className="eyebrow">Places</h3>
      {!stops.length && (
        <p className="quiet">Several places, or another time zone? Add them with their days.</p>
      )}
      {stops.map((s, i) => (
        <fieldset key={s.id} className="stop-line">
          <legend className="sr-only">{s.place || `Place ${i + 1}`}</legend>
          <label className="field">
            Place
            <input
              maxLength={80}
              value={s.place}
              onChange={(e) => patch(s.id, { place: e.target.value })}
            />
          </label>
          <label className="field">
            From
            <input
              type="date"
              min={startDate}
              max={endDate}
              value={s.from}
              onChange={(e) => patch(s.id, { from: e.target.value })}
            />
          </label>
          <label className="field">
            To
            <input
              type="date"
              min={startDate}
              max={endDate}
              value={s.to}
              onChange={(e) => patch(s.id, { to: e.target.value })}
            />
          </label>
          <ZoneSelect
            label="Clock there"
            home={home}
            value={s.tz}
            usual={stops.map((o) => o.tz)}
            set={(tz) => patch(s.id, { tz })}
          />
          <Action
            tone="ghost"
            className="start"
            aria-label={`Remove ${s.place || `place ${i + 1}`}`}
            onClick={() => set(stops.filter((o) => o.id !== s.id))}
          >
            Remove
          </Action>
        </fieldset>
      ))}
      <Action className="start" onClick={() => set([...stops, next()])}>
        Add a place
      </Action>
    </section>
  );
}

export function TripForm({
  model,
  item,
  draft,
  done,
}: {
  model: Travel;
  item?: Row;
  draft?: HandoffDraft;
  done: (id?: string) => void;
}) {
  const { home, profile, trips, packs, on } = model;
  const today = getTodayLocalDate(home);
  // The record as it was when the form opened. Whatever changes meanwhile is kept beside it.
  const [opened] = useState(item);
  const old = opened?.payload;
  const [destination, setPlace] = useState(old?.destination ?? '');
  const [title, setTitle] = useState(old?.title ?? draft?.title ?? '');
  const [startDate, setStart] = useState<string>(old?.startDate ?? draft?.day ?? '');
  const [endDate, setEnd] = useState<string>(old?.endDate ?? draft?.endDay ?? draft?.day ?? '');
  const [currency, setCurrency] = useState(old?.currency ?? profile.displayCurrency);
  const [stops, setStops] = useState<StopDraft[]>(old?.stops ?? []);
  const [tag, setTag] = useState(old?.envelopeTag ?? '');
  const [follow, setFollow] = useState(true);
  const [body, setBody] = useState(old?.body ?? draft?.body ?? '');
  const [list, setList] = useState('');
  const budgetIn = old?.budgetCurrency ?? old?.currency ?? profile.displayCurrency;
  const [budgetCurrency, setBudgetCurrency] = useState(budgetIn);
  const [budget, setBudget] = useState(written(old?.budget, budgetIn));

  const minor = amountOf(budget, budgetCurrency);
  const nextTag = normalizeTag(tag);
  const taken = takenTags(trips, opened?.id);
  const tagged = !!old && nextTag !== old.envelopeTag;
  const trouble =
    (startDate || endDate ? dateTrouble(startDate, endDate) : '') ||
    stopTrouble(stops, startDate, endDate) ||
    (minor === null ? 'The budget is not an amount.' : '') ||
    (tagged && !nextTag ? 'Please give the tag a name.' : '') ||
    (tagged && taken.includes(nextTag) ? `#${nextTag} belongs to another trip already.` : '');
  const name = title.trim() || destination.trim();
  const ready = !!name && !!startDate && !!endDate && !trouble;
  // The same length on other days means the whole trip moves.
  const moved =
    old && ready && diff(startDate as Day, endDate as Day) === diff(old.startDate, old.endDate)
      ? diff(old.startDate, startDate as Day)
      : 0;
  const lists = [...packs, ...starters];

  function submit() {
    if (!ready) return;
    const facts = {
      title: name,
      destination: destination.trim() || name,
      startDate: startDate as Day,
      endDate: endDate as Day,
      currency,
      body: body.trim(),
      stops: stops.length ? stops.map((s) => ({ ...s, place: s.place.trim() }) as Stop) : undefined,
      budget: minor ?? undefined,
      budgetCurrency:
        minor !== undefined && budgetCurrency !== currency ? budgetCurrency : undefined,
    };
    if (opened && old) {
      const payload: Trip = {
        ...old,
        ...facts,
        ...(moved ? { plans: shifted(old, moved).plans } : {}),
        ...(tagged ? retagged(old, nextTag, follow) : {}),
      };
      if (model.edit(opened, { ...opened, payload })) done(opened.id);
      return;
    }
    const things = lists.find((p) => p.id === list)?.things ?? [];
    const payload = newTrip(
      {
        ...facts,
        ...(nextTag ? { envelopeTag: nextTag } : {}),
        packing: addThings([], things, entryId),
        tags: draft?.tags ?? [],
        links: linksOf(draft),
      },
      today,
      taken,
    );
    const made = makeItem(model.uid, payload, !model.mine);
    if (model.save(made)) done(made.id);
  }
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className="field">
        Place
        <input
          maxLength={80}
          placeholder="Lisbon, Portugal"
          value={destination}
          onChange={(e) => setPlace(e.target.value)}
        />
      </label>
      <div className="controls">
        <label className="field">
          First day
          <input
            type="date"
            value={startDate}
            onChange={(e) => {
              const next = e.target.value;
              setStart(next);
              if (!isValidLocalDate(next)) return;
              // The length stays while somebody looks for better days.
              const long =
                isValidLocalDate(startDate) && isValidLocalDate(endDate)
                  ? Math.max(0, diff(startDate, endDate))
                  : 0;
              setEnd(add(next, long));
              if (isValidLocalDate(startDate) && stops.length) {
                const by = diff(startDate, next);
                const shift = (d: string) => (isValidLocalDate(d) ? add(d, by) : d);
                setStops(stops.map((s) => ({ ...s, from: shift(s.from), to: shift(s.to) })));
              }
            }}
          />
        </label>
        <label className="field">
          Last day
          <input type="date" value={endDate} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      {!!moved && !!old?.plans?.some((p) => p.day) && (
        <p className="quiet">Plans move along. Bookings stay on their days.</p>
      )}
      <label className="field">
        Name of the trip
        <input
          maxLength={80}
          placeholder={destination.trim() || 'Lisbon in spring'}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      {!item && on('packing') && (
        <label className="field">
          Packing list to begin with
          <select value={list} onChange={(e) => setList(e.target.value)}>
            <option value="">Empty</option>
            {lists.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} · {count(p.things.length, 'thing')}
              </option>
            ))}
          </select>
        </label>
      )}
      <Stops
        stops={stops}
        set={setStops}
        home={home}
        startDate={startDate}
        endDate={endDate}
        destination={destination}
      />
      <details className="disclosure" open={!!item}>
        <summary>Money, tag and notes</summary>
        <div className="controls">
          <CurrencySelect label="Currency there" value={currency} set={setCurrency} />
        </div>
        {on('budget') && (
          <div className="controls">
            <label className="field">
              Budget
              <input
                inputMode="decimal"
                maxLength={16}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </label>
            <CurrencySelect label="Budget in" value={budgetCurrency} set={setBudgetCurrency} />
          </div>
        )}
        <label className="field">
          Tag for spending
          <input
            maxLength={33}
            placeholder={
              name && isValidLocalDate(startDate)
                ? tagFor(destination || name, startDate, taken)
                : 'lisbon-2027-05'
            }
            value={tag}
            onChange={(e) => setTag(e.target.value)}
          />
        </label>
        {tagged && nextTag && !trouble && (
          <fieldset className="stack tight">
            <legend className="quiet">
              Expenses cannot change, so those noted before keep #{old?.envelopeTag}.
            </legend>
            <label className="check-line">
              <input type="radio" name="tag" checked={follow} onChange={() => setFollow(true)} />
              <span>Count both tags for this trip</span>
            </label>
            <label className="check-line">
              <input type="radio" name="tag" checked={!follow} onChange={() => setFollow(false)} />
              <span>Count only #{nextTag} from now on</span>
            </label>
          </fieldset>
        )}
        {old && moneyTags(old).length > 1 && (
          <p className="quiet">
            Also counted:{' '}
            {moneyTags(old)
              .slice(1)
              .map((t) => `#${t}`)
              .join(', ')}
          </p>
        )}
        <label className="field">
          Notes, or how it was
          <textarea maxLength={8000} value={body} onChange={(e) => setBody(e.target.value)} />
        </label>
      </details>
      {trouble && (
        <p className="quiet" role="status">
          {trouble}
        </p>
      )}
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!ready}>
          {item ? 'Save trip' : 'Plan this trip'}
        </Action>
      </div>
    </form>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <TripForm model={useTravel()} draft={draft} done={() => onComplete()} />;
}
