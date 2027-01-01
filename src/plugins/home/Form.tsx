import { linksOf } from '@core/capture/handoff';
import { entryId } from '@core/data/documents';
import type { HandoffDraft } from '@core/plugins/types';
import { cash } from '@core/ui/cash';
import { TagInput } from '@core/ui/TagInput';
import { findMoney } from '@shared/capture';
import {
  addDaysLocalDate as add,
  type LocalDateString as Day,
  formatLocalDate as format,
} from '@shared/dates/localDate';
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { Action } from '../../design-system/Primitives';
import { Tabs } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
import {
  type Amount,
  careOf,
  careWords,
  type HomeEntry,
  onDay,
  type Part,
  type Past,
  type Row,
  rhythmFields,
  rhythmWords,
  roomKey,
} from './engine';
import { firstDay, type Model, referTo, useHome } from './model';
import { dayOr, lastTime, type Rhythm, type Unit } from './rhythm';
import type { Did } from './work';

/** Empty fields are left out, so an old record and a new one look the same. */
const some = (text: string) => text.trim() || undefined;
const whole = (text: string, most: number) => {
  const n = Math.round(Number(text));
  return n > 0 ? Math.min(most, n) : undefined;
};
/** An amount as it is typed: "89", "12,50 €", "CHF 40". */
export function readAmount(text: string, currency: string): Amount | null | undefined {
  if (!text.trim()) return undefined;
  const found = findMoney(text, currency, { bare: /^[\d.,'’ ]+$/.test(text.trim()) });
  return found ? { minor: found.value.minorUnits, currency: found.value.currency } : null;
}
export const amountOf = (p: Partial<Amount>) =>
  p.minor && p.currency ? cash(p.minor, p.currency) : '';
function AmountField({
  label,
  text,
  set,
  wrong,
}: {
  label: string;
  text: string;
  set: (text: string) => void;
  wrong: boolean;
}) {
  const id = useId();
  return (
    <label className="field">
      {label}
      <input
        maxLength={30}
        inputMode="decimal"
        value={text}
        aria-invalid={wrong}
        aria-describedby={wrong ? id : undefined}
        onChange={(e) => set(e.target.value)}
      />
      {wrong && <small id={id}>Write an amount such as 89 or 12.50 €.</small>}
    </label>
  );
}
function Save({ label, ready = true }: { label: string; ready?: boolean }) {
  return (
    <div className="sheet-actions">
      <Action type="submit" tone="primary" disabled={!ready}>
        {label}
      </Action>
    </div>
  );
}
function RoomField({ model, room, set }: { model: Model; room: string; set: (v: string) => void }) {
  const id = useId();
  return (
    <label className="field">
      Room or place
      <input
        maxLength={60}
        list={id}
        dir="auto"
        placeholder="Kitchen, attic, garden…"
        value={room}
        onChange={(e) => set(e.target.value)}
      />
      <datalist id={id}>
        {model.rooms.map((r) => (
          <option key={r.key} value={r.name} />
        ))}
      </datalist>
    </label>
  );
}
/** Written like the room that is there already, so "kitchen" makes no second one. */
const roomFor = (model: Model, typed: string) => {
  const name = typed.trim() || 'Home';
  return model.rooms.find((r) => r.key === roomKey(name))?.name ?? name;
};

interface Props {
  model: Model;
  item?: Row;
  draft?: HandoffDraft;
  /** The thing a new chore belongs to. */
  about?: Row;
  done: () => void;
}
/** Saves the form. It stays open when the record is not complete, or changed meanwhile. */
function keep({ model, item, draft, done }: Props, entry: Partial<HomeEntry>) {
  const saved = item
    ? model.edit(item, {
        ...item,
        payload: {
          // What this form does not show stays as it is.
          ...Object.fromEntries(Object.entries(item.payload).filter(([name]) => !(name in entry))),
          ...entry,
        } as HomeEntry,
      })
    : model.add({ ...(entry as HomeEntry), links: linksOf(draft) });
  if (saved) done();
}

const monthNames = Array.from({ length: 12 }, (_, i) =>
  format(`2024-${String(i + 1).padStart(2, '0')}-01` as Day, undefined, { month: 'long' }),
);
type How = 'last' | 'months' | 'date';
function ChoreForm(props: Props) {
  const { model, item, draft, about } = props;
  const { today, active, uid } = model;
  const old = item?.payload;
  // Once a day is counted, the history is the one place to put it right.
  const counted = !!old && Object.values(old.activity).some(Boolean);
  const [title, setTitle] = useState(old?.title ?? draft?.title ?? '');
  const [room, setRoom] = useState(
    old?.room ?? about?.payload.room ?? model.rooms.find((r) => r.items.length)?.name ?? '',
  );
  const [how, setHow] = useState<How>(
    old?.fixed ? 'date' : old?.months?.length ? 'months' : 'last',
  );
  const [n, setN] = useState(String(old?.every?.n ?? old?.cadenceDays ?? 1));
  const [unit, setUnit] = useState<Unit>(old ? (old.every?.unit ?? 'day') : 'month');
  const [months, setMonths] = useState<number[]>(old?.months ?? []);
  const [fixed, setFixed] = useState(old?.fixed ?? { m: Number(today.slice(5, 7)), d: 1 });
  const [last, setLast] = useState<string>((old && lastTime(old)) ?? '');
  const [first, setFirst] = useState(
    old ? (lastTime(old) ? '' : (old.snoozeUntil ?? '')) : (draft?.day ?? ''),
  );
  const [mins, setMins] = useState(old?.mins ? String(old.mins) : '');
  const [thing, setThing] = useState(old?.asset?.targetId ?? about?.id ?? '');
  const [who, setWho] = useState(old?.turns?.length ? 'turns' : (old?.assignee ?? ''));
  const [turns, setTurns] = useState<string[]>(old?.turns ?? active);
  const [turn, setTurn] = useState(old?.turn ?? uid);
  const [body, setBody] = useState(old?.body ?? draft?.body ?? '');
  const [tags, setTags] = useState(old?.tags ?? draft?.tags ?? []);
  const count = whole(n, 999);
  const rhythm: Rhythm =
    how === 'months' ? { months } : how === 'date' ? { fixed } : { every: { n: count ?? 1, unit } };
  const complete = how === 'months' ? months.length > 0 : how === 'date' || !!count;
  const timed = {
    ...rhythmFields(rhythm),
    lastDone: dayOr(last),
    notYet: dayOr(last) ? undefined : (true as const),
    snoozeUntil: dayOr(last)
      ? // A later date someone chose stays, unless the form just gave the rhythm a new start.
        old && last === lastTime(old) && rhythmWords(rhythm) === rhythmWords(old)
        ? old.snoozeUntil
        : undefined
      : (dayOr(first) ?? firstDay(rhythm, today)),
  };
  const known = model.assets.find((a) => a.id === thing);
  const people = model.people.filter((p) => active.includes(p.uid));
  const inTurn = turns.filter((t) => active.includes(t));
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || !complete) return;
        keep(props, {
          kind: 'chore',
          title: title.trim(),
          room: roomFor(model, room),
          body: body.trim(),
          tags,
          mins: whole(mins, 6000),
          ...timed,
          ...(model.on('assets')
            ? {
                asset: known
                  ? referTo(model, known, 'part_of')
                  : thing === old?.asset?.targetId
                    ? old.asset
                    : undefined,
              }
            : {}),
          ...(model.on('turns')
            ? {
                assignee: who && who !== 'turns' ? who : undefined,
                turns: who === 'turns' && inTurn.length ? turns : undefined,
                turn:
                  who === 'turns' && inTurn.length
                    ? inTurn.includes(turn)
                      ? turn
                      : inTurn[0]
                    : undefined,
              }
            : {}),
        });
      }}
    >
      <label className="field">
        Upkeep or chore
        <input
          required
          maxLength={120}
          dir="auto"
          placeholder="Descale the kettle"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <RoomField model={model} room={room} set={setRoom} />
        <label className="field">
          How often
          <select value={how} onChange={(e) => setHow(e.target.value as How)}>
            <option value="last">Counted from the last time</option>
            <option value="months">In certain months</option>
            <option value="date">On one date a year</option>
          </select>
        </label>
      </div>
      {how === 'last' && (
        <div className="controls">
          <label className="field">
            Every
            <input
              type="number"
              min={1}
              max={999}
              required
              value={n}
              onChange={(e) => setN(e.target.value)}
            />
          </label>
          <label className="field">
            Unit
            <select value={unit} onChange={(e) => setUnit(e.target.value as Unit)}>
              <option value="day">Days</option>
              <option value="week">Weeks</option>
              <option value="month">Months</option>
              <option value="year">Years</option>
            </select>
          </label>
        </div>
      )}
      {how === 'months' && (
        <fieldset>
          <legend>Which months</legend>
          <div className="chips">
            {monthNames.map((name, i) => (
              <Action
                key={name}
                tone={months.includes(i + 1) ? 'tonal' : 'ghost'}
                aria-pressed={months.includes(i + 1)}
                onClick={() =>
                  setMonths((all) =>
                    all.includes(i + 1) ? all.filter((m) => m !== i + 1) : [...all, i + 1],
                  )
                }
              >
                {name}
              </Action>
            ))}
          </div>
        </fieldset>
      )}
      {how === 'date' && (
        <div className="controls">
          <label className="field">
            Day
            <input
              type="number"
              min={1}
              max={31}
              required
              value={fixed.d}
              onChange={(e) => setFixed({ ...fixed, d: whole(e.target.value, 31) ?? 1 })}
            />
          </label>
          <label className="field">
            Month
            <select
              value={fixed.m}
              onChange={(e) => setFixed({ ...fixed, m: Number(e.target.value) })}
            >
              {monthNames.map((name, i) => (
                <option key={name} value={i + 1}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className="controls">
        {!counted && (
          <label className="field">
            Last done
            <input type="date" max={today} value={last} onChange={(e) => setLast(e.target.value)} />
            <small>Leave it empty if it was not done yet.</small>
          </label>
        )}
        {!last && (
          <label className="field">
            First time
            <input type="date" value={first} onChange={(e) => setFirst(e.target.value)} />
          </label>
        )}
        <label className="field">
          Usual minutes
          <input
            type="number"
            min={1}
            max={6000}
            value={mins}
            onChange={(e) => setMins(e.target.value)}
          />
        </label>
      </div>
      {complete && (
        <p className="quiet" role="status">
          {rhythmWords(rhythm)}.{' '}
          {careWords(
            careOf({ ...(item ?? ({} as Row)), payload: { ...timed, title } as HomeEntry }, today),
            today,
          )}
          .
          {counted && dayOr(last) && (
            <> Last done on {onDay(last as Day, today)}. The history on its page puts that right.</>
          )}
        </p>
      )}
      {model.on('assets') && model.assets.length > 0 && (
        <label className="field">
          Belongs to
          <select value={thing} onChange={(e) => setThing(e.target.value)}>
            <option value="">Nothing in particular</option>
            {thing && !known && (
              <option value={thing}>{old?.asset?.label ?? 'A former asset'}</option>
            )}
            {model.assets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.payload.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {model.on('turns') && (
        <label className="field">
          Who does it
          <select value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Anyone</option>
            {people.map((p) => (
              <option key={p.uid} value={p.uid}>
                {model.nameOf(p.uid)}
              </option>
            ))}
            <option value="turns">Everyone in turn</option>
          </select>
        </label>
      )}
      {model.on('turns') && who === 'turns' && (
        <>
          <fieldset>
            <legend>In turn</legend>
            {people.map((p) => (
              <TickRow
                choice
                key={p.uid}
                label={model.nameOf(p.uid)}
                on={turns.includes(p.uid)}
                set={(on) =>
                  setTurns((all) => (on ? [...all, p.uid] : all.filter((t) => t !== p.uid)))
                }
              />
            ))}
          </fieldset>
          {inTurn.length > 1 && (
            <label className="field">
              Next
              <select
                value={inTurn.includes(turn) ? turn : inTurn[0]}
                onChange={(e) => setTurn(e.target.value)}
              >
                {inTurn.map((t) => (
                  <option key={t} value={t}>
                    {model.nameOf(t)}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
      <label className="field">
        Notes
        <textarea
          maxLength={1500}
          dir="auto"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <Save label="Save chore" ready={!!title.trim() && complete} />
    </form>
  );
}

function AssetForm(props: Props) {
  const { model, item, draft } = props;
  const { today } = model;
  const old = item?.payload;
  const { displayCurrency } = model.profile;
  const [title, setTitle] = useState(old?.title ?? draft?.title ?? '');
  const [room, setRoom] = useState(old?.room ?? '');
  const [brand, setBrand] = useState(old?.brand ?? '');
  const [type, setType] = useState(old?.model ?? '');
  const [serial, setSerial] = useState(old?.serial ?? '');
  const [bought, setBought] = useState(old?.purchaseDate ?? draft?.day ?? '');
  const [price, setPrice] = useState(
    amountOf(old ?? { minor: draft?.minorUnits, currency: draft?.currency }),
  );
  const [shop, setShop] = useState(old?.shop ?? '');
  const [until, setUntil] = useState(old?.warrantyUntil ?? '');
  const [manual, setManual] = useState(old?.manual ?? draft?.url ?? '');
  const [parts, setParts] = useState<Part[]>(old?.parts ?? []);
  const [body, setBody] = useState(old?.body ?? draft?.body ?? '');
  const [tags, setTags] = useState(old?.tags ?? draft?.tags ?? []);
  const amount = readAmount(price, displayCurrency);
  const costs = model.on('costs');
  // Earlier versions took any words as a date. They stay until someone chooses a real one.
  const words = (text: string) => (text && !dayOr(text) ? text : undefined);
  const part = (id: string, patch: Partial<Part>) =>
    setParts((all) => all.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim() || amount === null) return;
        const kept = parts.flatMap(({ id, name, code }) =>
          name.trim() ? [{ id, name: name.trim(), code: some(code ?? '') }] : [],
        );
        keep(props, {
          kind: 'asset',
          title: title.trim(),
          room: roomFor(model, room),
          brand: some(brand),
          model: some(type),
          serial: some(serial),
          purchaseDate: some(bought),
          ...(costs ? { minor: amount?.minor, currency: amount?.currency } : {}),
          shop: some(shop),
          warrantyUntil: some(until),
          manual: some(manual),
          parts: kept.length ? kept : undefined,
          body: body.trim(),
          tags,
        });
      }}
    >
      <label className="field">
        Name
        <input
          required
          maxLength={120}
          dir="auto"
          placeholder="Boiler, bicycle, passport…"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </label>
      <div className="controls">
        <RoomField model={model} room={room} set={setRoom} />
        <label className="field">
          Brand
          <input maxLength={80} value={brand} onChange={(e) => setBrand(e.target.value)} />
        </label>
        <label className="field">
          Model
          <input maxLength={80} value={type} onChange={(e) => setType(e.target.value)} />
        </label>
        <label className="field">
          Serial number
          <input maxLength={80} value={serial} onChange={(e) => setSerial(e.target.value)} />
        </label>
        <label className="field">
          Bought on
          <input
            type="date"
            max={today}
            value={dayOr(bought) ?? ''}
            onChange={(e) => setBought(e.target.value)}
          />
          {words(bought) && <small>Until now: {bought}</small>}
        </label>
        {costs && <AmountField label="Price" text={price} set={setPrice} wrong={amount === null} />}
        <label className="field">
          Shop
          <input maxLength={120} value={shop} onChange={(e) => setShop(e.target.value)} />
        </label>
        <label className="field">
          Warranty until
          <input
            type="date"
            value={dayOr(until) ?? ''}
            onChange={(e) => setUntil(e.target.value)}
          />
          {words(until) && <small>Until now: {until}</small>}
        </label>
      </div>
      <label className="field">
        Link to the manual
        <input
          type="url"
          maxLength={2000}
          value={manual}
          onChange={(e) => setManual(e.target.value)}
        />
      </label>
      <fieldset>
        <legend>Parts and supplies</legend>
        {parts.map((p, i) => (
          <div className="part" key={p.id}>
            <input
              className="input"
              aria-label={`Part ${i + 1}`}
              placeholder="Filter"
              maxLength={120}
              dir="auto"
              value={p.name}
              onChange={(e) => part(p.id, { name: e.target.value })}
            />
            <input
              className="input"
              aria-label={`Number of part ${i + 1}`}
              placeholder="F7"
              maxLength={80}
              value={p.code ?? ''}
              onChange={(e) => part(p.id, { code: e.target.value })}
            />
            <Action
              tone="ghost"
              aria-label={`Remove ${p.name || `part ${i + 1}`}`}
              onClick={() => setParts((all) => all.filter((x) => x.id !== p.id))}
            >
              <X size={18} aria-hidden="true" />
            </Action>
          </div>
        ))}
        <Action
          disabled={parts.length >= 40}
          onClick={() => setParts((all) => [...all, { id: entryId(), name: '' }])}
        >
          Add a part
        </Action>
      </fieldset>
      <label className="field">
        Notes
        <textarea
          maxLength={1500}
          dir="auto"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
      </label>
      <TagInput value={tags} onChange={setTags} />
      <Save label="Save asset" ready={!!title.trim() && amount !== null} />
    </form>
  );
}

const heads = { done: 'Mark as done', skip: 'Mark as done', repair: 'Save repair' } as const;
/** When it was done, by whom, how long it took and what it cost. Only the day is needed. */
export function DidForm({
  model,
  item,
  past,
  kind = 'done',
  save,
}: {
  model: Model;
  item: Row;
  past?: Past;
  kind?: 'done' | 'repair';
  /** Answers whether it was kept. */
  save: (did: Did) => boolean;
}) {
  const { today, uid } = model;
  const old = past?.work;
  const [day, setDay] = useState<string>(past?.day ?? today);
  const [who, setWho] = useState(old?.who ?? (old?.by || uid));
  const [mins, setMins] = useState(String(old?.mins ?? (past ? '' : (item.payload.mins ?? ''))));
  const [cost, setCost] = useState(amountOf(old ?? {}));
  const [line, setLine] = useState(old?.line ?? '');
  const amount = readAmount(cost, model.profile.displayCurrency);
  const people = model.people.filter((p) => model.active.includes(p.uid) || p.uid === who);
  const on = dayOr(day);
  const ready = !!on && on <= today && amount !== null;
  const near = [
    ['Today', today],
    ['Yesterday', add(today, -1)],
  ] as const;
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready || !on) return;
        save({
          day: on,
          ...(model.space.circle ? { who } : {}),
          mins: whole(mins, 6000),
          cost: model.on('costs')
            ? (amount ?? undefined)
            : old?.minor && old.currency
              ? { minor: old.minor, currency: old.currency }
              : undefined,
          line,
        });
      }}
    >
      <div className="line">
        {near.map(([name, value]) => (
          <Action
            key={name}
            tone={day === value ? 'tonal' : 'ghost'}
            aria-pressed={day === value}
            onClick={() => setDay(value)}
          >
            {name}
          </Action>
        ))}
        <label className="field">
          <span className="sr-only">Day</span>
          <input
            type="date"
            required
            max={today}
            value={day}
            onChange={(e) => setDay(e.target.value)}
          />
        </label>
      </div>
      <div className="controls">
        {model.space.circle && people.length > 1 && (
          <label className="field">
            Who did it
            <select value={who} onChange={(e) => setWho(e.target.value)}>
              {people.map((p) => (
                <option key={p.uid} value={p.uid}>
                  {model.nameOf(p.uid)}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field">
          Minutes
          <input
            type="number"
            min={1}
            max={6000}
            value={mins}
            onChange={(e) => setMins(e.target.value)}
          />
        </label>
        {model.on('costs') && (
          <AmountField label="Cost" text={cost} set={setCost} wrong={amount === null} />
        )}
      </div>
      <label className="field">
        Note
        <input
          maxLength={200}
          dir="auto"
          placeholder={kind === 'repair' ? 'What was repaired, and by whom' : ''}
          value={line}
          onChange={(e) => setLine(e.target.value)}
        />
      </label>
      {on && on > today && <p className="quiet">Choose a day that has begun.</p>}
      <Save
        label={
          past ? 'Save' : on && on < today ? `${heads[kind]}, ${onDay(on, today)}` : heads[kind]
        }
        ready={ready}
      />
    </form>
  );
}

const names = { chore: 'Chore', asset: 'Asset' } as const;
const partOf = { chore: 'chores', asset: 'assets' } as const;
type Kind = HomeEntry['kind'];
export function Form({ start, ...props }: Props & { start?: Kind }) {
  const { model, item, draft } = props;
  const open = (Object.keys(names) as Kind[]).filter((k) => model.on(partOf[k]));
  const guess = draft?.minorUnits || draft?.url ? 'asset' : open[0];
  const [chosen, choose] = useState<Kind | undefined>(start ?? guess);
  const kind = item ? item.payload.kind : chosen && open.includes(chosen) ? chosen : open[0];
  if (!kind) return <p>Every part of this module is hidden. Your records are safe.</p>;
  return (
    <>
      {!item && open.length > 1 && !props.about && (
        <Tabs
          values={open.map((k) => names[k])}
          value={names[kind]}
          set={(name) => choose(open.find((k) => names[k] === name))}
        />
      )}
      {kind === 'chore' ? <ChoreForm {...props} /> : <AssetForm {...props} />}
    </>
  );
}
export function Capture({ onComplete, draft }: { onComplete: () => void; draft?: HandoffDraft }) {
  return <Form model={useHome()} draft={draft} done={onComplete} />;
}
