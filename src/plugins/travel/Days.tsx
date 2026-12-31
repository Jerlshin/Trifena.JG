import { entryId } from '@core/data/documents';
import {
  type CollisionDetection,
  DndContext,
  PointerSensor,
  pointerWithin,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  type LocalDateString as Day,
  diffDaysLocalDate as diff,
  formatLocalDate as format,
  listDaysLocalDate,
} from '@shared/dates/localDate';
import { GripVertical } from 'lucide-react';
import { type KeyboardEvent, type ReactNode, useState } from 'react';
import { Dated } from '../../design-system/Dated';
import { QuickAdd } from '../../design-system/Fields';
import { Action } from '../../design-system/Primitives';
import { Sheet } from '../../design-system/Surface';
import { Tick } from '../../design-system/Tick';
import { Lines } from './Diary';
import {
  type Booking,
  clockWords,
  dayGap,
  dayOrder,
  daysOf,
  ideasOf,
  isUsed,
  kindOf,
  type Moment,
  movePlan,
  moves,
  type Plan,
  type Row,
  shortDay,
  stopsOf,
  webAddress,
} from './engine';
import type { Travel } from './store';
import { icons, LinkButton, MapButton } from './Tickets';

const longDay = (day: Day) =>
  format(day, undefined, { weekday: 'long', day: 'numeric', month: 'long' });

/** What to do, with or without a day. */
export function PlanForm({
  model,
  row,
  plan,
  done,
}: {
  model: Travel;
  row: Row;
  plan: Partial<Plan>;
  done: () => void;
}) {
  const [id] = useState(plan.id ?? entryId());
  const [draft, set] = useState({ title: '', place: '', url: '', at: '', ...plan });
  const known = !!plan.id;
  const link = draft.url.trim();
  const url = link ? webAddress(link) : undefined;
  const patch = (more: Partial<typeof draft>) => set({ ...draft, ...more });
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!draft.title.trim() || (link && !url)) return;
        const next: Plan = {
          id,
          title: draft.title.trim(),
          ...(draft.day ? { day: draft.day } : {}),
          ...(draft.day && draft.at ? { at: draft.at } : {}),
          ...(draft.place.trim() ? { place: draft.place.trim() } : {}),
          ...(url ? { url } : {}),
          ...(draft.done ? { done: true } : {}),
        };
        const kept = model.change(row, ({ plans = [] }) => ({
          plans: plans.some((p) => p.id === id)
            ? plans.map((p) => (p.id === id ? next : p))
            : [...plans, next],
        }));
        if (kept) done();
      }}
    >
      <label className="field">
        What
        <input
          maxLength={120}
          value={draft.title}
          onChange={(e) => patch({ title: e.target.value })}
        />
      </label>
      <div className="controls">
        <label className="field">
          Day
          <select
            value={draft.day ?? ''}
            onChange={(e) => patch({ day: (e.target.value || undefined) as Day | undefined })}
          >
            <option value="">No day yet</option>
            {optionsOf(row, draft.day).map((day) => (
              <option key={day} value={day}>
                {longDay(day)}
              </option>
            ))}
          </select>
        </label>
        {draft.day && (
          <label className="field">
            Time, if it has one
            <input type="time" value={draft.at} onChange={(e) => patch({ at: e.target.value })} />
          </label>
        )}
      </div>
      <label className="field">
        Place or address
        <input
          maxLength={200}
          value={draft.place}
          onChange={(e) => patch({ place: e.target.value })}
        />
      </label>
      <label className="field">
        Web page
        <input
          inputMode="url"
          maxLength={500}
          value={draft.url}
          onChange={(e) => patch({ url: e.target.value })}
        />
      </label>
      {link && !url && <p className="quiet">This does not look like a web address.</p>}
      <div className="sheet-actions">
        <Action type="submit" tone="primary" disabled={!draft.title.trim() || (!!link && !url)}>
          {known ? 'Save plan' : draft.day ? 'Add plan' : 'Add idea'}
        </Action>
        {known && (
          <Action
            tone="ghost"
            onClick={() => {
              model.change(
                row,
                ({ plans = [] }) => ({ plans: plans.filter((p) => p.id !== id) }),
                `${plan.title} removed`,
              );
              done();
            }}
          >
            Remove
          </Action>
        )}
      </div>
    </form>
  );
}
const optionsOf = ({ payload: t }: Row, own?: Day) => [
  ...new Set([...listDaysLocalDate(t.startDate, t.endDate), ...(own ? [own] : [])]),
];

/** Type the date, or its weekday, and Enter puts the plan there. */
function DayPicker({
  row,
  plan,
  put,
}: {
  row: Row;
  plan: Plan;
  put: (day: Day | undefined) => void;
}) {
  const [text, type] = useState('');
  const wanted = text.trim().toLocaleLowerCase();
  const days = optionsOf(row).filter((day) =>
    longDay(day)
      .toLocaleLowerCase()
      .split(/[\s,.]+/)
      .some((word) =>
        /^\d+$/.test(wanted) ? word === String(Number(wanted)) : word.startsWith(wanted),
      ),
  );
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (days[0]) put(days[0]);
      }}
    >
      <label className="field">
        Date or weekday
        <input
          // biome-ignore lint/a11y/noAutofocus: the sheet asks for this one thing
          autoFocus
          autoComplete="off"
          placeholder={String(Number(row.payload.startDate.slice(8)))}
          value={text}
          onChange={(e) => type(e.target.value)}
        />
      </label>
      <div className="stack tight">
        {days.map((day) => (
          <Action key={day} aria-pressed={plan.day === day} onClick={() => put(day)}>
            {longDay(day)}
          </Action>
        ))}
        {!days.length && <p className="quiet">The trip has no such day.</p>}
        {plan.day && !wanted && <Action onClick={() => put(undefined)}>No day yet</Action>}
      </div>
    </form>
  );
}

interface Actions {
  model: Travel;
  row: Row;
  editable: boolean;
  edit: (plan: Partial<Plan>) => void;
  pick: (plan: Plan) => void;
  /** One place up or down on its day. */
  step: (plan: Plan, by: 1 | -1) => void;
}
export function PlanLine({
  plan,
  actions,
  children,
}: {
  plan: Plan;
  actions: Pick<Actions, 'model' | 'row' | 'editable' | 'edit'> & Partial<Actions>;
  children?: ReactNode;
}) {
  const { model, row, editable, edit, pick, step } = actions;
  const { title, at, place, url } = plan;
  const planning = model.stage(row).phase === 'Planning';
  const keys = (e: KeyboardEvent) => {
    if (!editable || e.metaKey || e.ctrlKey) return;
    if (e.key === 'd' && !e.altKey && pick) pick(plan);
    else if (e.altKey && step && (e.key === 'ArrowUp' || e.key === 'ArrowDown'))
      step(plan, e.key === 'ArrowUp' ? -1 : 1);
    else return;
    e.preventDefault();
  };
  const words = (
    <>
      <strong>{title}</strong>
      {(at || place) && <small>{[at, place].filter(Boolean).join(' · ')}</small>}
    </>
  );
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keys for the button inside
    <div className="entry plan-line" data-done={!!plan.done} data-plan={plan.id} onKeyDown={keys}>
      {children}
      {!planning && plan.day && (
        <Tick
          label={`${title} is done`}
          on={!!plan.done}
          disabled={!editable}
          set={(done) =>
            model.change(row, ({ plans = [] }) => ({
              plans: plans.map((p) => (p.id === plan.id ? { ...p, done: done || undefined } : p)),
            }))
          }
        />
      )}
      {editable ? (
        <button
          type="button"
          className="entry-name"
          aria-keyshortcuts={pick ? 'd Alt+ArrowUp Alt+ArrowDown' : undefined}
          onClick={() => edit(plan)}
        >
          {words}
        </button>
      ) : (
        <span className="entry-name">{words}</span>
      )}
      {place && <MapButton place={place} />}
      <LinkButton url={url} title={title} />
    </div>
  );
}
function MovablePlan({ plan, actions }: { plan: Plan; actions: Actions }) {
  const { editable, pick } = actions;
  const drag = useDraggable({ id: plan.id, disabled: !editable });
  const drop = useDroppable({ id: `plan:${plan.id}`, disabled: !editable });
  const { transform } = drag;
  return (
    <div
      ref={(node) => {
        drag.setNodeRef(node);
        drop.setNodeRef(node);
      }}
      data-dragging={drag.isDragging}
      data-over={drop.isOver && !drag.isDragging}
      className="plan-slot"
      style={transform ? { transform: `translate(${transform.x}px, ${transform.y}px)` } : undefined}
    >
      <PlanLine plan={plan} actions={actions}>
        {editable && (
          <button
            type="button"
            className="action drag"
            aria-label={`Move ${plan.title}`}
            onPointerDown={drag.listeners?.onPointerDown as never}
            onClick={() => pick(plan)}
          >
            <GripVertical size={17} aria-hidden="true" />
          </button>
        )}
      </PlanLine>
    </div>
  );
}
function BookedLine({
  model,
  row,
  moment,
  open,
}: {
  model: Travel;
  row: Row;
  moment: Moment;
  open?: (booking: Booking & { id: string }) => void;
}) {
  const { booking, label, at, tz, edge } = moment;
  const { home, now } = model;
  const kind = kindOf(booking);
  const Icon = icons[kind];
  const gap = edge === 'end' && moves(kind) ? dayGap(booking) : '';
  const words = (
    <>
      <strong>{booking.title}</strong>
      <small>{[label, clockWords(at, tz, home), gap].filter(Boolean).join(' · ')}</small>
    </>
  );
  return (
    <div
      className="entry booked"
      data-kind={kind}
      data-used={isUsed(booking, row.payload, home, now)}
    >
      <Icon size={18} aria-hidden="true" />
      {open ? (
        <button type="button" className="entry-name" onClick={() => open(booking)}>
          {words}
        </button>
      ) : (
        <span className="entry-name">{words}</span>
      )}
    </div>
  );
}

function DaySlot({ day, empty, children }: { day: Day; empty?: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `day:${day}` });
  return (
    <div ref={setNodeRef} className="day-slot" data-over={isOver} data-day={day} data-empty={empty}>
      {children}
    </div>
  );
}
function IdeaSlot({ children }: { children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: 'ideas' });
  return (
    <div ref={setNodeRef} className="stack tight idea-slot" data-over={isOver}>
      {children}
    </div>
  );
}
/** A plan under the pointer is more exact than the day around it. Outside of both nothing moves. */
const under: CollisionDetection = (args) => {
  const found = pointerWithin(args).filter((c) => c.id !== `plan:${args.active.id}`);
  const plan = found.find((c) => String(c.id).startsWith('plan:'));
  return plan ? [plan] : found;
};

/**
 * The ideas and the days of a trip. Both are one surface, because an idea is carried from one to the
 * other, but they stand in different columns. So whoever draws the page places them.
 */
export function Board({
  model,
  row,
  open,
  children,
}: {
  model: Travel;
  row: Row;
  open?: (booking: Booking & { id: string }) => void;
  children: (parts: { ideas: ReactNode; days: ReactNode }) => ReactNode;
}) {
  const t = row.payload;
  const { home, change } = model;
  const editable = model.canEdit(row);
  const stage = model.stage(row);
  const bookings = model.on('bookings');
  const diary = model.on('diary');
  const [editing, edit] = useState<Partial<Plan>>();
  const [picking, pick] = useState<Plan>();
  const [all, showAll] = useState(false);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const move = (plan: Plan, day: Day | undefined, before?: string) => {
    if (plan.day === day && !before) return;
    change(
      row,
      ({ plans = [] }) => ({ plans: movePlan(plans, plan.id, day, before) }),
      plan.day === day
        ? undefined
        : day
          ? `${plan.title} is on ${longDay(day)}`
          : `${plan.title} has no day now`,
    );
  };
  const step = (plan: Plan, by: 1 | -1) => {
    const list = (t.plans ?? []).filter((p) => p.day === plan.day);
    const at = list.findIndex((p) => p.id === plan.id);
    const other = list[at + by];
    if (!other) return;
    const before = by < 0 ? other.id : list[at + 2]?.id;
    change(row, ({ plans = [] }) => ({ plans: movePlan(plans, plan.id, plan.day, before) }));
  };
  const actions: Actions = { model, row, editable, edit, pick, step };

  const ideas = ideasOf(t);
  const stops = t.stops?.length ? stopsOf(t) : [];
  const over = stage.phase === 'Memory';
  const every = daysOf(t, home, bookings);
  const entries = new Map(
    every.map((day) => [
      day,
      dayOrder(t, day, home, bookings).filter((e) => e.type === 'booking' || model.on('plans')),
    ]),
  );
  const told = new Set(diary ? t.lines?.map((l) => l.day) : []);
  // Afterwards only the days that hold something are worth reading.
  const worth = every.filter((day) => !over || entries.get(day)?.length || told.has(day));
  const long = worth.length > 21 && !all;
  const from = long ? Math.max(0, worth.findIndex((d) => d >= stage.day) - 1) : 0;
  const shown = long ? worth.slice(from, from + 14) : worth;

  const spine = (
    <section aria-label="Days" className="itinerary-days">
      {shown.map((day) => {
        const list = entries.get(day) ?? [];
        const arrived = stops.filter((s) => s.from === day);
        const empty = !list.length && !arrived.length && !told.has(day);
        return (
          <DaySlot key={day} day={day} empty={empty}>
            <Dated day={day} today={stage.day}>
              {arrived.map((s) => (
                <p key={s.id} className="day-place">
                  {s.place}
                </p>
              ))}
              {list.map((e) =>
                e.type === 'booking' ? (
                  <BookedLine
                    key={e.id}
                    model={model}
                    row={row}
                    moment={e.moment}
                    open={editable ? open : undefined}
                  />
                ) : (
                  <MovablePlan key={e.id} plan={e.plan} actions={actions} />
                ),
              )}
              {diary && <Lines model={model} row={row} day={day} />}
              {editable && model.on('plans') && !over && diff(t.startDate, day) >= 0 && (
                <Action
                  tone="ghost"
                  className="start"
                  aria-label={`Add a plan on ${longDay(day)}`}
                  onClick={() => edit({ day })}
                >
                  Add
                </Action>
              )}
              {!list.length && !told.has(day) && (!editable || !model.on('plans')) && (
                <p className="quiet">Nothing planned.</p>
              )}
            </Dated>
          </DaySlot>
        );
      })}
      {!worth.length && (
        <p className="quiet">No bookings, plans or lines were kept for these days.</p>
      )}
      {worth.length > 21 && (
        <Action className="start" onClick={() => showAll(!all)}>
          {all ? 'Show fewer days' : `Show all ${worth.length} days`}
        </Action>
      )}
    </section>
  );
  const shelf = model.on('plans') && !over && (editable || ideas.length > 0) && (
    <section aria-label="Ideas without a day" className="leaf plain">
      <h3 className="eyebrow">Ideas without a day</h3>
      <IdeaSlot>
        {ideas.map((plan) => (
          <MovablePlan key={plan.id} plan={plan} actions={actions} />
        ))}
        {!ideas.length && (
          <p className="quiet">What would you like to see? The day can come later.</p>
        )}
      </IdeaSlot>
      {editable && (
        <QuickAdd
          label={`Add an idea for ${t.title}`}
          placeholder="Tile museum"
          add={(title) =>
            change(row, ({ plans = [] }) => ({ plans: [...plans, { id: entryId(), title }] }))
          }
        />
      )}
    </section>
  );
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={under}
      onDragEnd={({ active, over: at }) => {
        const plan = t.plans?.find((p) => p.id === active.id);
        if (!plan || !at) return;
        const place = String(at.id);
        if (place === 'ideas') return move(plan, undefined);
        if (place.startsWith('day:')) return move(plan, place.slice(4) as Day);
        const other = t.plans?.find((p) => `plan:${p.id}` === place);
        if (other) move(plan, other.day, other.id);
      }}
    >
      {children({ ideas: shelf, days: spine })}
      {editing && (
        <Sheet
          stowable
          title={editing.id ? 'Change plan' : editing.day ? shortDay(editing.day) : 'New idea'}
          close={() => edit(undefined)}
        >
          <PlanForm model={model} row={row} plan={editing} done={() => edit(undefined)} />
        </Sheet>
      )}
      {picking && (
        <Sheet title={`Which day for ${picking.title}?`} close={() => pick(undefined)}>
          <DayPicker
            row={row}
            plan={picking}
            put={(day) => {
              move(picking, day);
              pick(undefined);
            }}
          />
        </Sheet>
      )}
    </DndContext>
  );
}
