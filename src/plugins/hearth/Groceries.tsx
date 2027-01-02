import { Tip } from '@core/guide/Tip';
import { useShellStore } from '@core/state/shellStore';
import { Movable, Sort } from '@core/ui/Sort';
import { arrayMove } from '@dnd-kit/sortable';
import { diffDaysLocalDate as diff } from '@shared/dates/localDate';
import { ArrowUpDown, Pencil, Plus, ShoppingBasket, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { QuickAdd } from '../../design-system/Fields';
import { Freshness } from '../../design-system/Freshness';
import { Action } from '../../design-system/Primitives';
import { Empty, Sheet } from '../../design-system/Surface';
import { TickRow } from '../../design-system/Tick';
import {
  AISLES,
  amountText,
  boughtDay,
  dateWords,
  dueUsuals,
  inAisles,
  type Remembered,
  type Row,
  restingRows,
  type Usual,
  usualsOf,
  usualWords,
} from './engine';
import { type Model, useAwake } from './model';
import { Whole } from './Whole';

const things = (n: number) => `${n} ${n === 1 ? 'thing' : 'things'}`;
/** The small words at the end of a row. */
const noteOf = ({ payload: p }: Row, list = false) =>
  [amountText(p), p.for && `for ${p.for}`, list && p.list, p.body].filter(Boolean).join(' · ');

export function GroceryRow({
  model,
  item,
  open,
  list,
  ticked,
}: {
  model: Model;
  item: Row;
  open?: (id: string) => void;
  /** Names the list as well, where rows of several stand together. */
  list?: boolean;
  ticked?: (item: Row, on: boolean) => void;
}) {
  const line = (
    <TickRow
      label={item.payload.title}
      note={noteOf(item, list)}
      on={!!item.payload.checked}
      disabled={!model.canTick(item)}
      set={(on) => {
        ticked?.(item, on);
        // Where a ticked row leaves at once, a notice offers the way back.
        void model.tick(item, on, ticked ? undefined : `Bought ${item.payload.title}`);
      }}
    />
  );
  if (!open) return line;
  return (
    <div className="removable">
      {line}
      <Action tone="ghost" aria-label={`Open ${item.payload.title}`} onClick={() => open(item.id)}>
        <Pencil size={16} aria-hidden="true" />
      </Action>
    </div>
  );
}
/**
 * Rows ticked a moment ago stay where they are, crossed out, so a slip can be corrected with the
 * thumb still there. Then they fold into the basket.
 */
function useLinger(ms: number) {
  const [held, set] = useState<ReadonlySet<string>>(new Set());
  const timers = useRef(new Map<string, number>());
  useEffect(() => {
    const { current: all } = timers;
    return () => {
      for (const t of all.values()) window.clearTimeout(t);
    };
  }, []);
  const drop = (id: string) => {
    window.clearTimeout(timers.current.get(id));
    timers.current.delete(id);
    set((now) => new Set([...now].filter((x) => x !== id)));
  };
  return {
    held,
    ticked(item: Row, on: boolean) {
      drop(item.id);
      if (!on) return;
      set((now) => new Set([...now, item.id]));
      timers.current.set(
        item.id,
        window.setTimeout(() => drop(item.id), ms),
      );
    },
  };
}
function useListed(model: Model, list: string | undefined, ms: number) {
  const { held, ticked } = useLinger(ms);
  const mine = (i: Row) => list === undefined || (i.payload.list ?? '') === list;
  const rows = [...model.toBuy, ...model.bought.filter((i) => held.has(i.id))].filter(mine);
  const order = model.stored.aisles?.[list ?? ''] ?? model.stored.aisles?.[''] ?? AISLES;
  const byName = (a: Row, b: Row) => a.payload.title.localeCompare(b.payload.title);
  const groups = inAisles(rows.sort(byName), (i) => i.payload.aisle ?? 'Other', order);
  return { rows, groups, order, ticked, left: model.toBuy.filter(mine).length };
}

/** Which list is shown. There is only one until someone names a second one. */
function useLists(model: Model) {
  const names = [
    ...new Set([...model.toBuy, ...model.bought.slice(0, 200)].map((i) => i.payload.list ?? '')),
  ].sort();
  const [chosen, choose] = useState<string>();
  const list = chosen !== undefined && names.includes(chosen) ? chosen : undefined;
  return { names, list, choose };
}
export function Groceries({
  model,
  open,
  shopping,
  shop,
}: {
  model: Model;
  open: (id: string) => void;
  shopping: boolean;
  shop: (on: boolean) => void;
}) {
  const { names, list, choose } = useLists(model);
  const { groups, ticked, left, order } = useListed(model, list, 2500);
  const [sorting, sort] = useState(false);
  const { today, bought } = model;
  const zone = model.profile.timezone;
  const dated = useMemo(
    () =>
      bought
        .map((row) => ({ row, day: boughtDay(row, zone) ?? today }))
        .sort(
          (a, b) => b.day.localeCompare(a.day) || b.row.updatedAt.localeCompare(a.row.updatedAt),
        ),
    [bought, zone, today],
  );
  const inList = dated.filter(({ row }) => list === undefined || (row.payload.list ?? '') === list);
  const held = new Set(groups.flatMap((g) => g.rows.map((r) => r.id)));
  const basket = inList.filter(({ row, day }) => diff(day, today) < 2 && !held.has(row.id));
  const before = inList.filter(({ day }) => diff(day, today) >= 2);
  return (
    <div className="chapter hearth-groceries">
      {(model.canAdd || left > 0 || names.length > 1) && (
        <div className="kitchen-bar">
          {model.canAdd && (
            <div className="hearth-add">
              <QuickAdd
                label="Add groceries"
                placeholder="Milk, 6 eggs, bread…"
                maxLength={500}
                add={(line) => model.addLine(line, list || undefined)}
              />
            </div>
          )}
          <div className="kitchen-meta">
            <p className="quiet" aria-live="polite">
              {left ? `${things(left)} to buy` : ''}
            </p>
            {names.length > 1 && (
              <div className="filters">
                <Action aria-pressed={list === undefined} onClick={() => choose(undefined)}>
                  All
                </Action>
                {names.map((name) => (
                  <Action key={name} aria-pressed={list === name} onClick={() => choose(name)}>
                    {name || 'Main list'}
                  </Action>
                ))}
              </div>
            )}
            {left > 0 && (
              <Action tone="tonal" onClick={() => shop(true)}>
                <ShoppingBasket size={17} aria-hidden="true" />
                Shop
              </Action>
            )}
            {left > 0 && model.updateModuleSettings && (
              <Action tone="ghost" aria-label="Order of the aisles" onClick={() => sort(true)}>
                <ArrowUpDown size={16} aria-hidden="true" />
              </Action>
            )}
          </div>
        </div>
      )}
      {groups.length ? (
        <div className="aisles">
          {groups.map(({ name, rows }) => (
            <section key={name}>
              <h2 className="eyebrow line">
                <span className="grow">{name}</span>
                <span className="aisle-count">{rows.filter((r) => !r.payload.checked).length}</span>
              </h2>
              {rows.map((item) => (
                <GroceryRow
                  key={item.id}
                  model={model}
                  item={item}
                  open={open}
                  list={list === undefined && names.length > 1}
                  ticked={ticked}
                />
              ))}
            </section>
          ))}
        </div>
      ) : list !== undefined ? (
        <p className="quiet">Nothing is left on this list.</p>
      ) : (
        <Empty motif="wheat">
          <h2>Your grocery list is clear.</h2>
          <p>Write what the kitchen needs in one line, such as “milk, 6 eggs, bread”.</p>
        </Empty>
      )}
      {basket.length > 0 && (
        <details className="disclosure" open={!left}>
          <summary>In the basket · {basket.length}</summary>
          <div>
            {basket.map(({ row }) => (
              <GroceryRow key={row.id} model={model} item={row} open={open} ticked={ticked} />
            ))}
          </div>
        </details>
      )}
      {before.length > 0 && <Before model={model} rows={before} open={open} />}
      {sorting && (
        <AisleOrder model={model} list={list ?? ''} order={order} close={() => sort(false)} />
      )}
      {shopping && (
        <Shop model={model} list={list} name={list || 'Shopping'} close={() => shop(false)} />
      )}
    </div>
  );
}
/** What was bought earlier. Buying it again makes a new row, so what happened stays true. */
function Before({
  model,
  rows,
  open,
}: {
  model: Model;
  rows: { row: Row; day: ReturnType<typeof boughtDay> & string }[];
  open: (id: string) => void;
}) {
  const [shown, show] = useState(20);
  const { today, profile } = model;
  const old = restingRows(
    rows.map((r) => r.row),
    today,
    profile.timezone,
  ).filter(model.canEdit);
  function clear() {
    // The rhythm of what is bought is worked out from these rows, so it is written down first.
    const usuals = usualsOf(model.every, today, {
      remembered: model.remembered,
      timezone: profile.timezone,
    });
    const kept: Remembered = { ...model.remembered };
    for (const { key, title, every, last } of usuals.slice(0, 80))
      kept[key] = { ...kept[key], title, every, last };
    model.set({ usuals: { ...model.stored.usuals, [model.space.root]: kept } });
    model.trash(...old);
  }
  return (
    <details className="disclosure">
      <summary>Bought before · {rows.length}</summary>
      <ul className="entries">
        {rows.slice(0, shown).map(({ row, day }) => (
          <li className="entry" key={row.id}>
            <button type="button" className="entry-name" onClick={() => open(row.id)}>
              <strong dir="auto">{row.payload.title}</strong>
              <small>{[dateWords(day), noteOf(row, true)].filter(Boolean).join(' · ')}</small>
            </button>
            {model.canAdd && (
              <Action
                tone="ghost"
                aria-label={`Buy ${row.payload.title} again`}
                onClick={() => {
                  const { title, qty, unit, list, url } = row.payload;
                  model.addGoods([{ title, qty, unit, url, tags: row.payload.tags }], list);
                }}
              >
                <Plus size={17} aria-hidden="true" />
              </Action>
            )}
          </li>
        ))}
      </ul>
      <div className="line">
        {rows.length > shown && (
          <Action onClick={() => show(shown + 60)}>
            Show {Math.min(60, rows.length - shown)} more
          </Action>
        )}
        {old.length > 0 && (
          <Action tone="ghost" onClick={clear}>
            Clear {things(old.length)} bought over 60 days ago
          </Action>
        )}
      </div>
    </details>
  );
}
function AisleOrder({
  model,
  list,
  order,
  close,
}: {
  model: Model;
  list: string;
  order: readonly string[];
  close: () => void;
}) {
  const used = model.items.flatMap((i) => (i.payload.kind === 'grocery' && i.payload.aisle) || []);
  const names = [...new Set([...order, ...AISLES, ...used])];
  const save = (next: string[]) => model.set({ aisles: { ...model.stored.aisles, [list]: next } });
  return (
    <Sheet title={list ? `Aisles in ${list}` : 'Order of the aisles'} close={close}>
      <p className="quiet">
        Put them in the order you walk through the shop. This is kept for you alone.
      </p>
      <Sort ids={names} drop={(from, to) => save(arrayMove(names, from, to))}>
        {names.map((name) => (
          <Movable key={name} id={name} label={name} className="line one-row">
            <span className="grow">{name}</span>
          </Movable>
        ))}
      </Sort>
    </Sheet>
  );
}
/** The list for one hand: large rows, in the order of the shop, and a screen that stays on. */
function Shop({
  model,
  list,
  name,
  close,
}: {
  model: Model;
  list?: string;
  name: string;
  close: () => void;
}) {
  const awake = useAwake();
  const online = useShellStore((s) => s.isOnline);
  const { rows, groups, ticked, left } = useListed(model, list, 4000);
  const done = rows.length - left;
  return (
    <Whole
      title={name}
      note={[
        left ? `${things(left)} left` : '',
        awake ? 'The screen stays on' : '',
        online ? '' : 'Offline. Everything you tick is kept',
      ]
        .filter(Boolean)
        .join(' · ')}
      close={close}
    >
      {groups.map((group) => (
        <section key={group.name} className="shop-aisle">
          <h3 className="eyebrow line">
            <span className="grow">{group.name}</span>
            <span className="aisle-count">
              {group.rows.filter((r) => !r.payload.checked).length}
            </span>
          </h3>
          {group.rows.map((item) => (
            <GroceryRow key={item.id} model={model} item={item} list={!list} ticked={ticked} />
          ))}
        </section>
      ))}
      {!left && !done && (
        <div className="empty">
          <h3 className="lead">That is everything.</h3>
          <Action tone="primary" onClick={close}>
            Back to the kitchen
          </Action>
        </div>
      )}
    </Whole>
  );
}

/** What it is nearly time for again. It is offered here and never added by itself. */
export function Usuals({ model }: { model: Model }) {
  const { today, toBuy, every, remembered, profile, space } = model;
  const usuals = useMemo(
    () => usualsOf(every, today, { remembered, timezone: profile.timezone }),
    [every, today, remembered, profile.timezone],
  );
  const due = dueUsuals(usuals, toBuy);
  const off = Object.entries(remembered).filter(([, kept]) => kept.off);
  if (!usuals.length && !off.length) return null;
  const put = (key: string, kept: Remembered[string]) =>
    model.set({
      usuals: { ...model.stored.usuals, [space.root]: { ...remembered, [key]: kept } },
    });
  const lasting = ({ title, every: gap, last }: Usual) => ({ title, every: gap, last });
  return (
    <section className="leaf plain usuals-sheet" aria-label="Usuals">
      <Tip about="hearth.usuals" name="what you buy regularly">
        <h2 className="eyebrow">About time again</h2>
      </Tip>
      {due.length ? (
        <ul className="entries">
          {due.slice(0, 6).map((u) => (
            <li className="entry" key={u.key}>
              <span className="entry-name">
                <strong dir="auto">{u.title}</strong>
                <small>{usualWords(u)}</small>
              </span>
              {model.canAdd && (
                <Action
                  tone="tonal"
                  aria-label={`Add ${u.title} to the list`}
                  onClick={() => model.addGoods([{ title: u.title, tags: [] }])}
                >
                  Add
                </Action>
              )}
              {model.updateModuleSettings && (
                <Action
                  tone="ghost"
                  aria-label={`Stop offering ${u.title}`}
                  onClick={() => put(u.key, { ...lasting(u), off: true })}
                >
                  <X size={16} aria-hidden="true" />
                </Action>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="quiet">Nothing you buy regularly is due.</p>
      )}
      <details className="disclosure">
        <summary>Everything with a rhythm · {usuals.length}</summary>
        <Freshness
          label="What you buy regularly"
          finding={
            usuals.length
              ? `${usuals.length} ${usuals.length === 1 ? 'thing comes' : 'things come'} back on your list about as often as before.`
              : undefined
          }
          rows={usuals.slice(0, 40).map((u) => ({
            id: u.key,
            label: u.title,
            since: u.since,
            every: u.every,
            words: usualWords(u),
          }))}
          ends={['Just bought', 'Usual time', 'One rhythm later']}
        />
        {off.map(([key, { off: _, ...kept }]) => (
          <div className="line" key={key}>
            <span className="grow" dir="auto">
              {kept.title} is not offered
            </span>
            <Action tone="ghost" onClick={() => put(key, kept)}>
              Offer again
            </Action>
          </div>
        ))}
      </details>
    </section>
  );
}
