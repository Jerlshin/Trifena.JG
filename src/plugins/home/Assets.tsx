import { Tip } from '@core/guide/Tip';
import { addressOf } from '@core/links/address';
import { cash } from '@core/ui/cash';
import { type LocalDateString as Day, formatLocalDate as format } from '@shared/dates/localDate';
import { QrCode } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { type ReactNode, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bars } from '../../design-system/Charts';
import { Dated } from '../../design-system/Dated';
import { Figure, Rows } from '../../design-system/Figure';
import { Action } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
import { type Fact, Facts, Time } from './Chore';
import {
  ageWords,
  countOnce,
  type Paid,
  paidFor,
  type Row,
  roomKey,
  totals,
  warrantyEnds,
  warrantyWords,
} from './engine';
import { DidForm } from './Form';
import { ChoreRow } from './House';
import { type Model, referTo, useLedger, type WorkLog } from './model';
import { dayOr } from './rhythm';

const many = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const typeOf = ({ payload: p }: Row) => [p.brand, p.model].filter(Boolean).join(' ');
/** Sums of different currencies stand beside each other. Nothing is converted here. */
const sumWords = (paid: readonly Paid[]) =>
  totals(paid)
    .map((t) => cash(t.minor, t.currency))
    .join(' and ');
const caresFor = (model: Model, id: string) =>
  model.chores.filter((c) => c.item.payload.asset?.targetId === id);
/** The records Money may know a cost of: the thing itself, and the chores that care for it. */
const urisOf = (model: Model, item: Row) =>
  [item, ...caresFor(model, item.id).map((c) => c.item)].flatMap(
    (r) => referTo(model, r).uri ?? [],
  );
/** An entry that names both the thing and its chore counts once. */
const heldFor = (ledger: Record<string, Paid[]>, uris: readonly string[]) => [
  ...new Map(uris.flatMap((uri) => (ledger[uri] ?? []).map((x) => [x.id, x] as const))).values(),
];

// ---- All of them ----

export function Assets({
  model,
  work,
  open,
  add,
  find,
  search,
  tools,
}: {
  model: Model;
  work: WorkLog;
  open: (id: string) => void;
  add: () => void;
  find: string;
  search: (text: string) => void;
  tools: ReactNode;
}) {
  const { assets, today } = model;
  if (!assets.length)
    return (
      <Empty motif="lantern">
        <h2>What would you want to know about this home in ten years?</h2>
        <p>Serial numbers, warranties, the right filter, and when it was last repaired.</p>
        {model.canAdd && (
          <Action tone="tonal" onClick={add}>
            Add first asset
          </Action>
        )}
      </Empty>
    );
  const wanted = find.trim().toLocaleLowerCase();
  const hits = assets.filter(({ payload: p }) =>
    [
      p.title,
      p.room,
      p.brand,
      p.model,
      p.serial,
      p.shop,
      ...p.tags,
      ...(p.parts ?? []).flatMap((x) => [x.name, x.code]),
    ].some((t) => t?.toLocaleLowerCase().includes(wanted)),
  );
  return (
    <div className="stack">
      <div className="finder">
        {assets.length > 8 && (
          <input
            type="search"
            className="input"
            aria-label="Find an asset"
            placeholder="Find a name, a serial number or a part"
            value={find}
            onChange={(e) => search(e.target.value)}
          />
        )}
        {tools}
      </div>
      {hits.length ? (
        <div className="things">
          {hits.map((item) => {
            const { title, room, warrantyUntil, serial } = item.payload;
            const ready = caresFor(model, item.id).filter((c) => c.ready).length;
            const endingSoon = warrantyEnds(item.payload, today);
            const warrantyText = warrantyWords(warrantyUntil, today);
            const warrantyState = !warrantyText
              ? undefined
              : endingSoon
                ? 'soon'
                : warrantyText.startsWith('Ended')
                  ? 'ended'
                  : 'active';
            return (
              <button key={item.id} type="button" onClick={() => open(item.id)}>
                <span className="things-tab">
                  <span className="edge" dir="auto">
                    {room}
                  </span>
                  {model.on('labels') && <QrCode size={15} aria-hidden="true" />}
                </span>
                <strong dir="auto">{title}</strong>
                {typeOf(item) && <span dir="auto">{typeOf(item)}</span>}
                {serial && <small className="serial">{serial}</small>}
                {warrantyUntil && warrantyText && (
                  <span className="warranty-tag" data-state={warrantyState}>
                    {endingSoon ? 'Warranty ends ' : 'Warranty '}
                    {warrantyText.replace(/^Ended/, 'ended')}
                  </span>
                )}
                {ready > 0 && <small>{many(ready, 'job')} ready for care</small>}
              </button>
            );
          })}
        </div>
      ) : (
        <Empty motif="lantern">
          <h2>No asset has “{find.trim()}” in it.</h2>
          <Action onClick={() => search('')}>Show all</Action>
        </Empty>
      )}
      {model.on('costs') && <Costs model={model} work={work} open={open} />}
    </div>
  );
}
/** Asks Money only once someone opens it. */
function Costs({ model, work, open }: { model: Model; work: WorkLog; open: (id: string) => void }) {
  const [seen, see] = useState(false);
  return (
    <details className="disclosure" onToggle={(e) => see(e.currentTarget.open)}>
      <summary>Cost by asset</summary>
      {seen && <CostBars model={model} work={work} open={open} />}
    </details>
  );
}
const most = 12;
function CostBars({
  model,
  work,
  open,
}: {
  model: Model;
  work: WorkLog;
  open: (id: string) => void;
}) {
  const ledger = useLedger(model.assets.flatMap((a) => urisOf(model, a)));
  const rows = model.assets.flatMap((item) => {
    const past = work.of(item.id, ...caresFor(model, item.id).map((c) => c.item.id));
    const { all } = countOnce(paidFor(item, past), heldFor(ledger, urisOf(model, item)));
    return totals(all).map(({ minor, currency }) => {
      const own = all.filter((x) => x.currency === currency);
      const price = own.find((x) => x.id === 'price');
      const later = own.length - (price ? 1 : 0);
      return {
        id: item.id,
        label: item.payload.title,
        value: minor,
        currency,
        note: [price && `Price ${cash(price.minor, currency)}`, later && many(later, 'later cost')]
          .filter(Boolean)
          .join(' · '),
        open: () => open(item.id),
      };
    });
  });
  const currencies = [...new Set(rows.map((r) => r.currency))].sort();
  if (!rows.length)
    return (
      <p>No price and no repair is written down yet. Both can be added on the page of an asset.</p>
    );
  return currencies.map((currency) => {
    const own = rows.filter((r) => r.currency === currency).sort((a, b) => b.value - a.value);
    const [first] = own;
    const label = currencies.length > 1 ? `Cost by asset, ${currency}` : 'Cost by asset';
    const sum = cash(
      own.reduce((n, r) => n + r.value, 0),
      currency,
    );
    return (
      <Figure
        key={currency}
        form="bars"
        label={label}
        finding={
          own.length > 1 && first
            ? `${sum} for ${own.length} assets so far. ${first.label} has cost the most.`
            : `${sum} for ${first?.label ?? ''} so far.`
        }
        after={
          <Rows
            label={label}
            head={['Asset', 'So far', 'Of which']}
            rows={() => own.map((r) => [r.label, cash(r.value, currency), r.note])}
          />
        }
      >
        <Bars rows={own.slice(0, most)} format={(n) => cash(n, currency)} />
        {own.length > most && <p>And {own.length - most} more in the table.</p>}
      </Figure>
    );
  });
}

// ---- One of them ----

export function AssetView({
  model,
  work,
  item,
  open,
  add,
  print,
  children,
}: {
  model: Model;
  work: WorkLog;
  item: Row;
  open: (id: string) => void;
  /** A new chore that belongs to it. */
  add: () => void;
  print: () => void;
  children: ReactNode;
}) {
  const { today } = model;
  const p = item.payload;
  const [telling, tell] = useState<'done' | 'repair'>();
  const cares = caresFor(model, item.id);
  const past = work.of(item.id, ...cares.map((c) => c.item.id));
  const costs = model.on('costs');
  const uris = urisOf(model, item);
  const ledger = useLedger(costs ? uris : []);
  const { all } = countOnce(costs ? paidFor(item, past) : [], heldFor(ledger, uris));
  const paid = new Map(all.map((x) => [x.id, x]));
  const price = paid.get('price');
  const may = work.open && model.canAdd;
  const today_ = past.some((x) => x.of.id === item.id && x.day === today);
  const bought = dayOr(p.purchaseDate);
  const age = ageWords(p.purchaseDate, today);
  const facts: Fact[] = [
    ['Kept in', p.room],
    ['Brand', p.brand],
    ['Model', p.model && <span className="serial">{p.model}</span>],
    ['Serial number', p.serial && <span className="serial">{p.serial}</span>],
    [
      'Bought',
      p.purchaseDate &&
        [bought ? format(bought, undefined, { dateStyle: 'long' }) : p.purchaseDate, p.shop]
          .filter(Boolean)
          .join(', '),
    ],
    ['Shop', !p.purchaseDate && p.shop],
    ['Price', price && cash(price.minor, price.currency)],
    ['Warranty', warrantyWords(p.warrantyUntil, today)],
  ];
  return (
    <>
      <div className="line">
        <div className="grow">
          <p className="lead" dir="auto">
            {typeOf(item) || p.room}
          </p>
          <p className="quiet">
            {[
              age && `${age} old`,
              work.open && !past.length && 'Nothing noted yet',
              cares.some((c) => c.ready) && 'Ready for care',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        {may &&
          (today_ ? (
            <span className="quiet">Noted today</span>
          ) : (
            <Action tone="primary" onClick={() => work.note(item, 'done', { day: today })}>
              Serviced today
            </Action>
          ))}
      </div>
      {may && (
        <div className="line">
          <Action
            tone="tonal"
            aria-expanded={telling === 'repair'}
            onClick={() => tell(telling === 'repair' ? undefined : 'repair')}
          >
            Note a repair
          </Action>
          <Action
            tone="ghost"
            aria-expanded={telling === 'done'}
            onClick={() => tell(telling === 'done' ? undefined : 'done')}
          >
            {costs ? 'Serviced, with day or cost' : 'Serviced on another day'}
          </Action>
        </div>
      )}
      {telling && (
        <DidForm
          key={telling}
          model={model}
          item={item}
          kind={telling}
          save={(did) => {
            tell(undefined);
            return work.note(item, telling, did);
          }}
        />
      )}
      <Facts rows={facts} />
      <Manual url={p.manual} />
      {!!p.parts?.length && (
        <section className="record-block" aria-label="Parts and supplies">
          <h3 className="eyebrow">Parts and supplies</h3>
          <Facts
            rows={p.parts.map((part) => [
              part.name,
              <span key={part.id} className="serial">
                {part.code ?? '–'}
              </span>,
            ])}
          />
        </section>
      )}
      {p.body && (
        <p className="record-text" dir="auto">
          {p.body}
        </p>
      )}
      {model.on('chores') && (cares.length > 0 || model.canAdd) && (
        <section className="record-block" aria-label="Its care">
          <h3 className="eyebrow">Its care</h3>
          {cares.length > 0 && (
            <div>
              {cares.map((care) => (
                <ChoreRow key={care.item.id} model={model} work={work} care={care} open={open} />
              ))}
            </div>
          )}
          {model.canAdd && (
            <Action className="start" onClick={add}>
              Add a chore for it
            </Action>
          )}
        </section>
      )}
      <Worth item={item} work={work} all={all} age={age} costs={costs} />
      <Life model={model} work={work} item={item} past={past} all={all} />
      {model.on('labels') && <Label model={model} item={item} print={print} />}
      {children}
    </>
  );
}
function Manual({ url }: { url?: string }) {
  if (!url) return null;
  if (!/^https?:\/\//i.test(url))
    return (
      <p className="quiet" dir="auto">
        Manual: {url}
      </p>
    );
  return (
    <a
      className="outlink start"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      referrerPolicy="no-referrer"
    >
      Open the manual
    </a>
  );
}
/** Age, repairs and cost side by side. The decision stays with the person. */
function Worth({
  item,
  work,
  all,
  age,
  costs,
}: {
  item: Row;
  work: WorkLog;
  all: readonly (Paid & { ledger: boolean })[];
  age?: string;
  costs: boolean;
}) {
  const repairs = work.of(item.id).filter((x) => x.work.kind === 'repair');
  const price = all.find((x) => x.id === 'price');
  const later = all.filter((x) => x.id !== 'price');
  if (!repairs.length && !later.length) return null;
  const spent = totals(later);
  const [only, second] = spent;
  const share =
    price && only && !second && only.currency === price.currency
      ? Math.round((only.minor / price.minor) * 100)
      : undefined;
  const title = repairs.length ? 'Repair or replace?' : 'What it cost so far';
  return (
    <section className="record-block" aria-label={title}>
      <h3 className="eyebrow">{title}</h3>
      <Facts
        rows={[
          ['Age', age],
          ['Repairs', repairs.length],
          ['Price', price && cash(price.minor, price.currency)],
          ['Spent since', costs && later.length > 0 && sumWords(later)],
          ['Together', costs && price && later.length > 0 && sumWords(all)],
        ]}
      />
      {share !== undefined && share > 0 && (
        <p className="quiet">What was spent since comes to {share}% of its price.</p>
      )}
    </section>
  );
}
/** Bought, cared for, repaired, and until when the warranty lasts. */
function Life({
  model,
  work,
  item,
  past,
  all,
}: {
  model: Model;
  work: WorkLog;
  item: Row;
  past: ReturnType<WorkLog['of']>;
  all: readonly (Paid & { ledger: boolean })[];
}) {
  const { today } = model;
  const [whole, show] = useState(false);
  const p = item.payload;
  const paid = new Map(all.map((x) => [x.id, x]));
  const [bought, until] = [dayOr(p.purchaseDate), dayOr(p.warrantyUntil)];
  const price = paid.get('price');
  const known = new Set(['price', ...past.map((x) => x.key)]);
  const line = (name: string, cost?: Paid & { ledger: boolean }) => (
    <div className="entry">
      <span className="entry-name">
        <strong dir="auto">{name}</strong>
      </span>
      {cost && (
        <span className="entry-value">
          {cash(cost.minor, cost.currency)}
          {cost.ledger && <small className="quiet"> in Money</small>}
        </span>
      )}
    </div>
  );
  const events: { id: string; day: Day; show: ReactNode }[] = [
    ...(until
      ? [
          {
            id: 'warranty',
            day: until,
            show: line(until < today ? 'The warranty ended' : 'The warranty ends'),
          },
        ]
      : []),
    ...past.map((x) => ({
      id: x.key ?? `${x.of.id} ${x.day}`,
      day: x.day,
      show: (
        <Time
          model={model}
          work={work}
          past={x}
          name={
            x.of.id !== item.id
              ? x.of.payload.title
              : x.work.kind === 'repair'
                ? 'Repaired'
                : 'Serviced'
          }
          said={x.work.kind === 'skip' ? 'Left out this time' : undefined}
          paid={paid.get(x.key ?? '')}
        />
      ),
    })),
    // Paid in Money for this thing, and never noted here.
    ...all.flatMap((x) =>
      known.has(x.id) || !dayOr(x.day)
        ? []
        : [{ id: x.id, day: x.day as Day, show: line(x.title, x) }],
    ),
    ...(bought ? [{ id: 'bought', day: bought, show: line('Bought', price) }] : []),
  ];
  const days = [...new Set(events.map((e) => e.day))].sort().reverse();
  if (!days.length) return null;
  const few = 6;
  const shown = whole || days.length <= few + 1 ? days : days.slice(0, few);
  return (
    <section className="record-block" aria-label="Its life so far">
      <h3 className="eyebrow">Its life so far</h3>
      <div>
        {shown.map((day) => (
          <Dated key={day} day={day} today={today}>
            {events
              .filter((e) => e.day === day)
              .map((e) => (
                <div key={e.id}>{e.show}</div>
              ))}
          </Dated>
        ))}
      </div>
      {shown.length < days.length && (
        <Action onClick={() => show(true)}>Show all {days.length} days</Action>
      )}
    </section>
  );
}

// ---- Labels ----

/** The address holds the space and the record, and no name. It opens nothing without access. */
const Code = ({ model, item }: { model: Model; item: Row }) => (
  <span className="qr">
    <QRCodeSVG
      title="Code that opens this page"
      value={addressOf(model.space, 'home', item.id)}
      size={112}
      marginSize={2}
    />
  </span>
);
function Label({ model, item, print }: { model: Model; item: Row; print: () => void }) {
  const { title, room, serial } = item.payload;
  return (
    <section className="record-block" aria-label="Label">
      <Tip about="home.labels" name="labels">
        <h3 className="eyebrow">Label</h3>
      </Tip>
      <div className="label-card">
        <Code model={model} item={item} />
        <div className="label-card-copy">
          <strong dir="auto">{title}</strong>
          <span className="edge" dir="auto">
            {room}
          </span>
          {serial && <small className="quiet serial">{serial}</small>}
          <p className="quiet">Point the camera of a phone at it, and this page opens there.</p>
          <Action className="start" onClick={print}>
            Print labels
          </Action>
        </div>
      </div>
    </section>
  );
}
/** Labels to choose. While this is open, printing gives a sheet of labels and nothing else. */
export function LabelSheet({
  model,
  start = [],
  close,
}: {
  model: Model;
  start?: string[];
  close: () => void;
}) {
  const { assets, rooms } = model;
  const [picked, pick] = useState<ReadonlySet<string>>(new Set(start));
  const [room, turn] = useState('');
  const shown = assets.filter((a) => !room || roomKey(a.payload.room) === room);
  const chosen = assets.filter((a) => picked.has(a.id));
  const every = shown.every((a) => picked.has(a.id));
  const set = (rows: readonly Row[], on: boolean) => {
    const next = new Set(picked);
    for (const { id } of rows)
      if (on) next.add(id);
      else next.delete(id);
    pick(next);
  };
  return (
    <Sheet title="Labels" close={close}>
      <p className="quiet">
        Each label shows a code, the name and the room. The code opens the page here, only for
        people who can see it anyway.
      </p>
      <div className="controls">
        <label className="field">
          Room
          <select value={room} onChange={(e) => turn(e.target.value)}>
            <option value="">All rooms</option>
            {rooms
              .filter((r) => r.items.some((i) => i.payload.kind === 'asset'))
              .map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
          </select>
        </label>
        {shown.length > 1 && (
          <Action tone="ghost" onClick={() => set(shown, !every)}>
            {every ? 'Choose none of these' : `Choose all ${shown.length}`}
          </Action>
        )}
      </div>
      <div>
        {shown.map((a) => (
          <TickRow
            choice
            key={a.id}
            label={a.payload.title}
            note={a.payload.room}
            on={picked.has(a.id)}
            set={(on) => set([a], on)}
          />
        ))}
      </div>
      <div className="sheet-actions">
        <Action tone="primary" disabled={!chosen.length} onClick={() => window.print()}>
          {chosen.length ? `Print ${many(chosen.length, 'label')}` : 'Print'}
        </Action>
      </div>
      {chosen.length > 0 &&
        createPortal(
          <ul className="labels">
            {chosen.map((a) => (
              <li key={a.id}>
                <Code model={model} item={a} />
                <span>
                  <strong dir="auto">{a.payload.title}</strong>
                  <small dir="auto">{a.payload.room}</small>
                </span>
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </Sheet>
  );
}
